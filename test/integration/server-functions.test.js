import { initGame, initGameState } from '../../shared/logic.js';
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
    battleFormat: 'quick', hostFaction: 'snow', createdAt: Date.now(), updatedAt: Date.now()
  });
  await assert.rejects(create(), { code: 'already-exists' });
  await assert.rejects(run(outsider, 'CHECK_STATUS'), { code: 'permission-denied' });

  await run(guest, 'JOIN');
  assert.equal((await summary()).exists, false);
  await assert.rejects(run(outsider, 'JOIN'), { code: 'resource-exhausted' });
  await assert.rejects(run(guest, 'SELECT_FACTION', { faction: 'snow' }), { code: 'already-exists' });
  assert.equal((await status()).status, 'WAITING');
});

async function startMatch(battleFormat = 'quick') {
  await create({ isPublic: false, battleFormat });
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

async function patchRoomGameState(patchFn) {
  const db = getFirestore();
  const ref = db.collection('rooms').doc(roomId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data();
    const gs = parseGameState(data.gameState);
    patchFn(gs);
    const serialized = JSON.stringify(gs, (_k, v) => (v instanceof Set ? Array.from(v) : v));
    tx.update(ref, { gameState: serialized });
  });
}

// These abilities belong to units in pre-format rooms only.
async function startLegacyMatch() {
  await startMatch();
  const ref = getFirestore().collection('rooms').doc(roomId);
  await getFirestore().runTransaction(async tx => {
    const room = (await tx.get(ref)).data();
    const state = {};
    initGameState(state);
    initGame(state);
    state.gameStarted = true;
    state.battleStartTime = room.turnStartedAt;
    delete room.battleFormat;
    tx.set(ref, { ...room, gameState: JSON.stringify(state) });
  });
  return parseGameState((await status()).gameState);
}

test('rejects illegal moves and computes isHighway server-side instead of trusting client flags', async (t) => {
  const state = await startLegacyMatch();
  t.mock.timers.tick(7000);
  const piece = state.pieces.find((p) => p.team === 'snow' && p.key === 'snowIceWeaver');
  assert.ok(piece);

  // Far out-of-range move must be rejected
  await assert.rejects(
    run(host, 'ACTION', {
      actionType: 'MOVE',
      data: { pieceId: piece.id, r: 0, c: 0, isHighway: true },
      expectedMoveIndex: 0
    }),
    { code: 'permission-denied' }
  );

  // Valid legal move with spoofed isHighway=true succeeds and records non-highway server-side
  const move = legalActions(state).find((a) => a.type === 'MOVE' && a.data.pieceId === piece.id);
  assert.ok(move);
  const res = await run(host, 'ACTION', {
    actionType: 'MOVE',
    data: { ...move.data, isHighway: true },
    expectedMoveIndex: 0
  });
  assert.equal(res.success, true);
  assert.equal(res.moveIndex, 1);
  const savedRoom = await status();
  assert.equal(savedRoom.lastAction.isHighway, false);
});

test('allows non-moving abilities while Rooted and rejects AvalancheCharge while Rooted', async (t) => {
  await startLegacyMatch();
  t.mock.timers.tick(7000);

  let ravagerId;
  await patchRoomGameState((gs) => {
    const ravager = gs.pieces.find((p) => p.team === 'snow' && p.key === 'snowPermafrostRavager');
    ravagerId = ravager.id;
    ravager.isRooted = true;
    ravager.rootedFor = 2;
    ravager.ability.cooldown = 0;
  });

  // Movement ability AvalancheCharge must be blocked while Rooted
  await assert.rejects(
    run(host, 'ACTION', {
      actionType: 'ABILITY',
      data: { pieceId: ravagerId, abilityKey: 'AvalancheCharge', target: { r: 6, c: 2 } },
      expectedMoveIndex: 0
    }),
    { code: 'failed-precondition' }
  );

  // Non-moving ability (Glacier Monk CounterStance) must be allowed while Rooted
  let monkId;
  await patchRoomGameState((gs) => {
    const monk = gs.pieces.find((p) => p.team === 'snow' && p.key === 'snowGlacierMonk');
    monkId = monk.id;
    monk.isRooted = true;
    monk.rootedFor = 2;
    monk.ability.cooldown = 0;
  });
  const ok = await run(host, 'ACTION', {
    actionType: 'ABILITY',
    data: { pieceId: monkId, abilityKey: 'CounterStance' },
    expectedMoveIndex: 0
  });
  assert.equal(ok.success, true);
});

test('rejects unowned abilities, out-of-bounds targets, and abilities on cooldown', async (t) => {
  const state = await startMatch();
  t.mock.timers.tick(7000);
  const monk = state.pieces.find((p) => p.team === 'snow' && p.key === 'snowGlacierMonk');
  assert.ok(monk);

  await assert.rejects(
    run(host, 'ACTION', {
      actionType: 'ABILITY',
      data: { pieceId: monk.id, abilityKey: 'DeathMeteor' },
      expectedMoveIndex: 0
    }),
    { code: 'permission-denied' }
  );

  await assert.rejects(
    run(host, 'ACTION', {
      actionType: 'ABILITY',
      data: { pieceId: monk.id, abilityKey: 'CounterStance', target: { r: 99, c: 99 } },
      expectedMoveIndex: 0
    }),
    { code: 'invalid-argument' }
  );

  await patchRoomGameState((gs) => {
    const m = gs.pieces.find((p) => p.id === monk.id);
    m.ability.cooldown = 3;
  });
  await assert.rejects(
    run(host, 'ACTION', {
      actionType: 'ABILITY',
      data: { pieceId: monk.id, abilityKey: 'CounterStance' },
      expectedMoveIndex: 0
    }),
    { code: 'failed-precondition' }
  );
});

test('accepts CANCEL_HIT_AND_RUN action through the server allowlist', async (t) => {
  await startMatch();
  t.mock.timers.tick(7000);
  await patchRoomGameState((gs) => {
    const duelist = gs.pieces.find((p) => p.team === 'snow' && p.key === 'snowIcebladeDuelist');
    gs.pendingHitAndRun = { pieceId: duelist.id };
  });
  const res = await run(host, 'ACTION', {
    actionType: 'CANCEL_HIT_AND_RUN',
    data: {},
    expectedMoveIndex: 0
  });
  assert.equal(res.success, true);
  assert.equal(parseGameState((await status()).gameState).pendingHitAndRun, null);
});

test('matchmaking separates formats and direct joins inherit the host format', async () => {
  await assert.rejects(create({ battleFormat: 'classic' }), { code: 'invalid-argument' });
  await assert.rejects(run(host, 'QUICK_MATCH', { battleFormat: 'unknown' }), { code: 'invalid-argument' });
  await create({ battleFormat: 'classic9' });
  const waiting = await run(guest, 'QUICK_MATCH', { battleFormat: 'quick' });
  assert.equal(waiting.matched, false);
  assert.equal(waiting.room.battleFormat, 'quick');
  assert.notEqual(waiting.roomId, roomId);
  const matched = await run(outsider, 'QUICK_MATCH', { battleFormat: 'classic9' });
  assert.equal(matched.matched, true);
  assert.equal(matched.roomId, roomId);
  const joined = await run('another-account', 'JOIN', { roomId: waiting.roomId, battleFormat: 'classic9' });
  assert.equal(parseGameState(joined.room.gameState).battleFormat, 'quick');
});

for (const [format, count, edge] of [['quick', 12, 0], ['classic9', 16, 9]]) {
  test(format + ' keeps both players on the same board after a move and reconnect', async t => {
    const state = await startMatch(format);
    assert.equal(state.pieces.length, count);
    assert.equal(state.battleFormat, format);
    t.mock.timers.tick(7000);
    await assert.rejects(run(host, 'ACTION', {
      actionType: 'HANDLE_CLICK', data: { r: edge, c: 4 }, expectedMoveIndex: 0
    }), { code: 'invalid-argument' });
    const move = legalActions(state).find(a => a.type === 'MOVE');
    await run(host, 'ACTION', { actionType: 'MOVE', data: move.data, expectedMoveIndex: 0 });
    const resumed = await run(guest, 'JOIN');
    assert.equal(resumed.room.gameState, (await status()).gameState);
    assert.equal(resumed.room.moveIndex, 1);
    assert.equal(parseGameState(resumed.room.gameState).battleFormat, format);
  });
}
