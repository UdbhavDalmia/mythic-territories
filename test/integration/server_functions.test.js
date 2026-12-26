import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';
import { clearDocuments, getFirestore } from '../helpers/mockAdminFirestore.js';
import { parseGameState } from '../../server/gameState.js';
import { legalActions } from '../../shared/ai/engine.js';

const serverUrl = new URL('../../server/functions.js', import.meta.url).href;
const mockUrl = new URL('../helpers/mockAdminFirestore.js', import.meta.url).href;
const hook = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL === serverUrl && ['firebase-admin/app', 'firebase-admin/firestore'].includes(specifier)) {
      return nextResolve(mockUrl, context);
    }
    return nextResolve(specifier, context);
  }
});
const { handleRoomCommand, runCleanupStaleRooms } = await import(serverUrl).finally(() => hook.deregister());

const roomId = 'FROST-234';
const host = 'host-account';
const guest = 'guest-account';
const outsider = 'outsider-account';
const run = (uid, command, data = {}) => handleRoomCommand(uid, { roomId, command, ...data });
const create = (options = {}) => run(host, 'CREATE', {
  playerId: 'host-display',
  customCode: ' frost-234 ',
  preferredFaction: 'snow',
  ...options
});
const status = async () => (await run(host, 'CHECK_STATUS')).room;
const summary = () => getFirestore().collection('roomSummaries').doc(roomId).get();

beforeEach((t) => {
  clearDocuments();
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 0, 1) });
});

test('publishes only matchmaking fields for a public room and removes the listing when a guest joins', async () => {
  const created = await create();
  assert.equal(created.roomId, roomId);
  assert.equal(created.room.hostId, 'host-display');
  assert.equal(created.room.hostUid, host);
  assert.ok(created.room.expireAt > Date.now());
  assert.deepEqual((await summary()).data(), {
    id: roomId, status: 'WAITING', isPublic: true, playerCount: 1,
    hostFaction: 'snow', createdAt: Date.now(), updatedAt: Date.now()
  });
  await assert.rejects(create(), { code: 'already-exists' });
  await assert.rejects(run(outsider, 'CHECK_STATUS'), { code: 'permission-denied' });

  await run(guest, 'JOIN');
  assert.equal((await summary()).exists, false);
  await assert.rejects(run(outsider, 'JOIN'), { code: 'resource-exhausted' });
  await assert.rejects(run(guest, 'SELECT_FACTION', { faction: 'snow' }), { code: 'already-exists' });
  assert.equal((await status()).status, 'WAITING');
});

async function startMatch() {
  await create({ isPublic: false });
  assert.equal((await summary()).exists, false);
  await run(guest, 'JOIN');
  const result = await run(guest, 'SELECT_FACTION', { faction: 'ash' });
  assert.equal(result.status, 'PLAYING');
  return parseGameState((await status()).gameState);
}

test('enforces countdown, turn ownership and move indexes before persisting a legal move', async (t) => {
  const state = await startMatch();
  assert.equal(state.battleStartTime, Date.now() + 5000);
  const move = legalActions(state).find((action) => action.type === 'MOVE');
  assert.ok(move);
  const action = { actionType: move.type, data: move.data, expectedMoveIndex: 0 };

  await assert.rejects(run(host, 'ACTION', action), { code: 'failed-precondition' });
  t.mock.timers.tick(7000);
  await assert.rejects(run(outsider, 'ACTION', action), { code: 'permission-denied' });
  await assert.rejects(run(guest, 'ACTION', action), { code: 'permission-denied' });
  assert.equal((await status()).moveIndex, 0);

  assert.deepEqual(await run(host, 'ACTION', action), { success: true, moveIndex: 1, status: 'PLAYING' });
  await assert.rejects(run(host, 'ACTION', action), { code: 'aborted' });
  const room = await status();
  const next = parseGameState(room.gameState);
  const movedPiece = next.pieces.find((piece) => piece.id === move.data.pieceId);
  assert.deepEqual([movedPiece.row, movedPiece.col], [move.data.r, move.data.c]);
  assert.equal(next.currentTurn, 'ash');
  assert.deepEqual(next.timers, { snow: 598, ash: 600 });
  assert.equal(room.moveIndex, 1);
  assert.equal(room.lastAction.senderUid, host);
});

test('rejects premature timeout and awards the match when the active clock expires', async (t) => {
  await startMatch();
  t.mock.timers.tick(5000);
  const timeout = { actionType: 'TIMEOUT', expectedMoveIndex: 0 };
  await assert.rejects(run(guest, 'ACTION', timeout), { code: 'failed-precondition' });
  assert.equal((await status()).moveIndex, 0);

  t.mock.timers.tick(600_000);
  assert.deepEqual(await run(guest, 'ACTION', timeout), { success: true, moveIndex: 1, status: 'FINISHED' });
  const finalState = parseGameState((await status()).gameState);
  assert.equal(finalState.gameOver, true);
  assert.equal(finalState.winner, 'ash');
  assert.equal(finalState.timers.snow, 0);
  assert.equal((await run(guest, 'CHECK_STATUS')).active, false);
});

test('forfeiting finishes the match and preserves access to the result for both players', async () => {
  await startMatch();
  await assert.rejects(run(outsider, 'LEAVE'), { code: 'permission-denied' });
  assert.equal((await status()).status, 'PLAYING');

  assert.deepEqual(await run(host, 'LEAVE'), { success: true });
  const room = (await run(guest, 'CHECK_STATUS')).room;
  assert.equal(room.status, 'FINISHED');
  assert.equal(room.disbandReason, 'SNOW_FORFEIT');
  assert.equal(parseGameState(room.gameState).winner, 'ash');
  assert.deepEqual(room.players.map(({ uid }) => uid), [guest]);
  assert.deepEqual(room.playerUids, [host, guest]);
  await assert.rejects(run(outsider, 'CHECK_STATUS'), { code: 'permission-denied' });
});

test('stale-room cleanup removes expired listings and awards a win to the connected player', async (t) => {
  await startMatch();
  const waiting = await create({ customCode: 'EMBER-234' });
  assert.equal((await getFirestore().collection('roomSummaries').doc(waiting.roomId).get()).exists, true);

  t.mock.timers.tick(181_000);
  await run(guest, 'HEARTBEAT');
  await runCleanupStaleRooms();

  const finished = await status();
  assert.equal(finished.status, 'FINISHED');
  assert.equal(finished.disbandReason, 'OPPONENT_DISCONNECTED');
  assert.equal(parseGameState(finished.gameState).winner, 'ash');
  const expired = await run(host, 'CHECK_STATUS', { roomId: waiting.roomId });
  assert.equal(expired.status, 'DISBANDED');
  assert.equal(expired.room.disbandReason, 'WAIT_TIMEOUT');
  assert.equal((await getFirestore().collection('roomSummaries').doc(waiting.roomId).get()).exists, false);
});
