let firestoreDepsPromise = null;
let cachedTimestamp = null;

export async function getFirestoreDeps() {
  if (!firestoreDepsPromise) {
    firestoreDepsPromise = (async () => {
      const [firestore, { getDb, getAuthUser }] = await Promise.all([
        import('firebase/firestore'),
        import('./firebase.js')
      ]);
      const db = await getDb();
      cachedTimestamp = firestore.Timestamp;
      return {
        db,
        getAuthUser,
        ...firestore
      };
    })();
  }
  return firestoreDepsPromise;
}
import { insideBoard, isBattleFormat } from '@shared/modes/battleConfig.js';
import * as E from '@shared/utils.js';
import { RENDER_STATE_KEYS } from '@shared/stateCache.js';
import {
  serializeGameStatePayload,
  rehydrateGameStateObject,
  parseAndRehydrateState
} from '@shared/gameStateCodec.js';
import {
  REALM_WORDS,
  INACTIVITY_TIMEOUT_MS,
  LOBBY_WAIT_TIMEOUT_MS,
  generateRoomCode,
  formatRoomCodeInput,
  isValidRoomCode,
  getOrCreatePlayerId,
  getPlayerId,
  saveActiveSession,
  getActiveSession,
  clearActiveSession
} from './roomCode.js';
export {
  REALM_WORDS,
  INACTIVITY_TIMEOUT_MS,
  LOBBY_WAIT_TIMEOUT_MS,
  generateRoomCode,
  formatRoomCodeInput,
  isValidRoomCode,
  getOrCreatePlayerId,
  getPlayerId,
  saveActiveSession,
  getActiveSession,
  clearActiveSession
};

// Automated TTL (Time-To-Live) generator for native Cloud Firestore retention policies
export const getRoomTtl = (status = 'WAITING') => {
  const now = Date.now();
  const ts = cachedTimestamp;
  if (ts) {
    if (status === 'DISBANDED') return ts.fromMillis(now + 60 * 60 * 1000); // 1 hour for disbanded rooms
    if (status === 'FINISHED') return ts.fromMillis(now + 2 * 60 * 60 * 1000); // 2 hours for finished games
    if (status === 'PLAYING') return ts.fromMillis(now + 6 * 60 * 60 * 1000); // 6 hours for active games
    return ts.fromMillis(now + 24 * 60 * 60 * 1000); // 24 hours for waiting rooms
  }
  if (status === 'DISBANDED') return new Date(now + 60 * 60 * 1000);
  if (status === 'FINISHED') return new Date(now + 2 * 60 * 60 * 1000);
  if (status === 'PLAYING') return new Date(now + 6 * 60 * 60 * 1000);
  return new Date(now + 24 * 60 * 60 * 1000);
};

// Serialize GameState to JSON string for Firestore (bypassing Firestore nested-array restrictions)
export const serializeGameState = (gs) => {
  if (!gs) return null;
  const { images: _images, boardImgs: _boardImgs, ...rest } = gs;
  const RENDER_STATE_KEY_SET = new Set(RENDER_STATE_KEYS);
  for (const key of RENDER_STATE_KEY_SET) {
    delete rest[key];
  }
  return JSON.stringify(rest, (key, value) => {
    if (value instanceof Set) return Array.from(value);
    return value;
  });
};

// Serialize only mutable gameplay delta to JSON string for Firestore turn sync
export const serializeDelta = (gs) => serializeGameStatePayload(gs);

// Rehydrate GameState when loaded from Firestore (re-linking Sets and ability functions)
export function rehydrateGameState(state) {
  return rehydrateGameStateObject(state);
}

export function parseAndRehydrateGameState(rawOrStr) {
  return parseAndRehydrateState(rawOrStr, { logError: true });
}

// ── Trusted multiplayer commands ─────────────────────────────────────────────
async function command(payload) {
  const { callRoomCommand } = await import('./firebase.js');
  try {
    return await callRoomCommand(payload);
  } catch (error) {
    const message = error?.message?.replace(/^FirebaseError:\s*/, '') || 'Multiplayer request failed.';
    throw new Error(message, { cause: error });
  }
}

function hydrateRoomResult(result) {
  if (result?.room?.gameState) {
    result.room.gameState = parseAndRehydrateGameState(result.room.gameState);
  }
  if (result?.room) result.playerCount = result.room.players?.length || 0;
  return result;
}

export async function createRoom(playerId, options = {}) {
  return hydrateRoomResult(await command({
    command: 'CREATE',
    battleFormat: options.battleFormat ?? 'quick',
    playerId,
    isPublic: options.isPublic !== false,
    customCode: options.customCode || null,
    preferredFaction: options.preferredFaction || null
  }));
}

export async function quickMatch(playerId, battleFormat = 'quick') {
  return hydrateRoomResult(await command({ command: 'QUICK_MATCH', playerId, battleFormat }));
}

export const findQuickMatch = quickMatch;

export async function createCustomRoom(code, isPublic, playerId, battleFormat) {
  return createRoom(playerId, { customCode: code, isPublic, battleFormat });
}

export function subscribeToOpenRooms(callback, onError) {
  let unsubscribe = null;
  let cancelled = false;

  getFirestoreDeps().then(({ collection, query, where, limit, onSnapshot, db }) => {
    if (cancelled) return;
    const openRooms = query(
      collection(db, 'roomSummaries'),
      where('status', '==', 'WAITING'),
      where('isPublic', '==', true),
      limit(30)
    );
    unsubscribe = onSnapshot(openRooms, (snapshot) => {
      const rooms = snapshot.docs
        .map((document) => ({ id: document.id, ...document.data() }))
        .filter((room) => isBattleFormat(room.battleFormat) && room.playerCount === 1)
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      callback?.(rooms);
    }, onError);
  }).catch((error) => {
    if (!cancelled) onError?.(error);
  });

  return () => {
    cancelled = true;
    unsubscribe?.();
  };
}

export async function joinOrCreateRoom(roomId, playerId) {
  return hydrateRoomResult(await command({ command: 'JOIN', roomId, playerId }));
}

export async function selectFaction(roomId, playerId, faction) {
  return command({ command: 'SELECT_FACTION', roomId, playerId, faction });
}

export function subscribeToRoom(roomId, onUpdate, onError) {
  let unsubscribe = null;
  let cancelled = false;

  getFirestoreDeps().then(({ doc, db, onSnapshot }) => {
    if (cancelled) return;
    const normalizedId = roomId.trim().toUpperCase();
    unsubscribe = onSnapshot(doc(db, 'rooms', normalizedId), (snapshot) => {
      if (!snapshot.exists()) {
        onError?.(new Error('Room does not exist.'));
        return;
      }
      const room = snapshot.data();
      if (room.gameState) room.gameState = parseAndRehydrateGameState(room.gameState);
      onUpdate?.(room);
    }, onError);
  }).catch((error) => {
    if (!cancelled) onError?.(error);
  });

  return () => {
    cancelled = true;
    unsubscribe?.();
  };
}

export async function dispatchGameAction(roomId, playerId, actionType, data = {}, expectedMoveIndex = null) {
  const payload = { command: 'ACTION', roomId, playerId, actionType, data };
  if (expectedMoveIndex !== null && expectedMoveIndex !== undefined) payload.expectedMoveIndex = expectedMoveIndex;
  return command(payload);
}

export async function leaveRoom(roomId, playerId) {
  if (!roomId) return;
  try {
    return await command({ command: 'LEAVE', roomId, playerId });
  } catch (error) {
    console.warn('Failed to leave room:', error);
  }
}

export async function disbandRoom(roomId, reason = 'INACTIVITY') {
  if (!roomId) return;
  try {
    return await command({ command: 'DISBAND', roomId, reason });
  } catch (error) {
    console.warn('Failed to disband room:', error);
  }
}

export async function updatePlayerHeartbeat(roomId, playerId) {
  if (!roomId || !playerId) return;
  try {
    return await command({ command: 'HEARTBEAT', roomId, playerId });
  } catch {
    // Heartbeats are best effort; room recovery handles a transient failure.
  }
}

export async function checkRoomStatus(roomId, playerId) {
  if (!roomId) return { exists: false, active: false };
  try {
    const result = hydrateRoomResult(await command({ command: 'CHECK_STATUS', roomId, playerId }));
    if (!result.active) return { ...result, reason: result.room?.disbandReason || result.status };
    return {
      ...result,
      gameStarted: !!result.room?.gameState?.gameStarted,
      isMember: true
    };
  } catch (error) {
    console.warn('Failed to check recoverable room status:', error);
    return { exists: false, active: false };
  }
}

// ── Peer Move Verification (Anti-Cheat) ───────────────────────────────────────
export function validatePeerAction(prevGameState, lastAction, reportedGameState) {
  if (!prevGameState || !lastAction || !reportedGameState) {
    return { valid: true };
  }

  const { type, pieceId, r, c, abilityKey } = lastAction;

  // 1. Actions can only happen while match is active
  if (!prevGameState.gameStarted || prevGameState.gameOver) {
    return { valid: false, reason: 'Action dispatched while match was inactive' };
  }

  // 2. Turn validation: acting piece must match current turn in previous state
  const actingTeam = prevGameState.currentTurn;
  const findPiece = (state, id) => state.pieces?.find(p => p.id === id);
  const prevPiece = pieceId !== null && pieceId !== undefined ? findPiece(prevGameState, pieceId) : null;

  if (prevPiece && prevPiece.team !== actingTeam) {
    return { valid: false, reason: `Action attempted on unit (${pieceId}) not owned by active team (${actingTeam})` };
  }

  // 3. Movement range and boundary validation
  if (type === 'MOVE') {
    if (!prevPiece) {
      return { valid: false, reason: 'Move targeted non-existent piece' };
    }
    if (!insideBoard(prevGameState, Math.floor(r), Math.floor(c))) {
      return { valid: false, reason: 'Target coordinates out of arena bounds' };
    }
    const validMoves = E.getValidMoves ? E.getValidMoves(prevPiece, prevGameState) : [];
    const isLegalTarget = validMoves.some(m => {
      const mr = m.row !== undefined ? m.row : m.r;
      const mc = m.col !== undefined ? m.col : m.c;
      return Math.hypot(mr - r, mc - c) < 0.75;
    });
    if (!isLegalTarget) {
      return { valid: false, reason: `Illegal move: (${r}, ${c}) is outside unit's valid movement paths` };
    }
  }

  // 4. Ability readiness validation
  if (type === 'ABILITY') {
    const isSecondary = abilityKey && prevPiece?.secondaryAbilityKey === abilityKey;
    const prevCd = isSecondary ? (prevPiece?.secondaryAbilityCooldown || 0) : (prevPiece?.ability?.cooldown || 0);
    if (prevPiece && prevCd > 0) {
      return { valid: false, reason: 'Ability triggered while still on cooldown' };
    }
  }

  // 5. Piece Count Tampering (Opponent cannot arbitrarily eliminate pieces)
  const prevOpponentCount = prevGameState.pieces?.filter(p => p.team !== actingTeam).length || 0;
  const repOpponentCount = reportedGameState.pieces?.filter(p => p.team !== actingTeam).length || 0;

  if (prevOpponentCount - repOpponentCount > 5) {
    return { valid: false, reason: 'Abnormal elimination of multiple units in a single action' };
  }

  return { valid: true };
}
