// SECTION: IMPORTS
import { INACTIVITY_TIMEOUT_MS, LOBBY_WAIT_TIMEOUT_MS } from '../shared/roomConfig.js';
import * as Logic from '../shared/logic.js';
import { parseGameState, serializeGameState } from './gameState.js';
import { getDb, roomTtl } from './db.js';
import { writeSummary } from './rooms.js';

// SECTION: CLEANUP STALE ROOMS
export async function runCleanupStaleRooms() {
  const firestore = getDb();
  const baseQuery = firestore.collection('rooms')
    .where('status', 'in', ['WAITING', 'PLAYING']);
  let lastDoc = null;
  const now = Date.now();
  let processed = 0;
  let updated = 0;
  let errors = 0;

  for (let page = 0; page < 5; page += 1) {
    let queryRef = baseQuery.limit(100);
    if (lastDoc) queryRef = queryRef.startAfter(lastDoc);
    const snapshot = await queryRef.get();
    if (snapshot.empty) break;

    for (let i = 0; i < snapshot.docs.length; i += 10) {
      const chunk = snapshot.docs.slice(i, i + 10);
      const results = await Promise.allSettled(chunk.map((document) => {
        const roomRef = document.ref;
        return firestore.runTransaction(async (transaction) => {
          const current = await transaction.get(roomRef);
          if (!current.exists) return false;
          const room = current.data();
          if (!['WAITING', 'PLAYING'].includes(room.status)) return false;
          const players = room.players || [];
          const active = players.filter((player) => (
            now - (player.lastSeen || room.updatedAt || room.createdAt || 0) <= INACTIVITY_TIMEOUT_MS
          ));
          const waitingExpired = room.status === 'WAITING'
            && now - (room.createdAt || 0) > LOBBY_WAIT_TIMEOUT_MS;
          const playingAbandoned = room.status === 'PLAYING' && active.length === 0;
          const disconnected = room.status === 'PLAYING' && players.length === 2 && active.length === 1;
          if (!waitingExpired && !playingAbandoned && !disconnected) return false;

          let status = 'DISBANDED';
          let gameState = room.gameState;
          let disbandReason = waitingExpired ? 'WAIT_TIMEOUT' : 'INACTIVITY';
          if (disconnected && active[0]?.team) {
            const state = parseGameState(room.gameState);
            if (state) {
              Logic.withGameState(state, () => Logic.endGame(active[0].team, state));
              gameState = serializeGameState(state);
              status = 'FINISHED';
              disbandReason = 'OPPONENT_DISCONNECTED';
            } else {
              console.warn('cleanupStaleRooms encountered null gameState:', { roomId: room.id });
            }
          }
          const nextRoom = {
            ...room,
            status,
            gameState,
            disbandReason,
            updatedAt: now,
            expireAt: roomTtl(status)
          };
          transaction.update(roomRef, {
            status,
            gameState,
            disbandReason,
            updatedAt: now,
            expireAt: nextRoom.expireAt
          });
          writeSummary(transaction, nextRoom);
          return true;
        });
      }));

      for (let j = 0; j < results.length; j += 1) {
        processed += 1;
        const result = results[j];
        if (result.status === 'fulfilled') {
          if (result.value) updated += 1;
        } else {
          errors += 1;
          console.error('Failed to clean up stale room:', {
            roomId: chunk[j]?.id || null,
            message: result.reason?.message || String(result.reason)
          });
        }
      }
    }

    lastDoc = snapshot.docs[snapshot.docs.length - 1];
    if (snapshot.docs.length < 100) break;
  }

  return { processed, updated, errors };
}
