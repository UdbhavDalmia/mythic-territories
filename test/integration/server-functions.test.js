import { ABILITY_VALUES, TERRITORY_UNLOCK_THRESHOLD } from '../../shared/constants.js';
import { territoryThreshold } from '../../shared/modes/battleConfig.js';
import { applyGameAction } from '../../shared/actions.js';
import { createPiece, updateVoronoiState } from '../../shared/logic.js';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';
import { clearDocuments, getFirestore } from '../helpers/mockAdminFirestore.js';
import { parseGameState, serializeGameState } from '../../server/gameState.js';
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

const roomId = 'FROST-AB23-CD45';
const host = 'host-account';
const guest = 'guest-account';
const outsider = 'outsider-account';
const run = (uid, command, data = {}) => handleRoomCommand(uid, { roomId, command, ...data });
const create = (options = {}) => run(host, 'CREATE', {
  playerId: 'host-display',
  customCode: ' frost-ab23-cd45 ',
  preferredFaction: 'snow',
  ...options
});
const status = async () => (await run(host, 'CHECK_STATUS')).room;
const rawRoom = async (id = roomId) => (await getFirestore().collection('rooms').doc(id).get()).data();
const summary = () => getFirestore().collection('roomSummaries').doc(roomId).get();

beforeEach((t) => {
  clearDocuments();
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 0, 1) });
});

test('publishes only matchmaking fields for a public room and removes the listing when a guest joins', async () => {
  const created = await create();
  assert.equal(created.roomId, roomId);
  assert.equal(created.room.hostId, 'host-display');
  assert.equal(created.room.hostUid, undefined);
  assert.equal(created.room.playerUids, undefined);
  assert.equal((await rawRoom()).hostUid, host);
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
  assert.equal(room.lastAction.senderUid, undefined);
  assert.equal((await rawRoom()).lastAction.senderUid, host);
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
  assert.equal(room.players[0].uid, undefined);
  assert.equal(room.playerUids, undefined);
  const stored = await rawRoom();
  assert.deepEqual(stored.players.map(({ uid }) => uid), [guest]);
  assert.deepEqual(stored.playerUids, [host, guest]);
  assert.ok((await status()).gameState === room.gameState);
  await assert.rejects(run(outsider, 'CHECK_STATUS'), { code: 'permission-denied' });
});

test('stale-room cleanup removes expired listings and awards a win to the connected player', async (t) => {
  await startMatch();
  const waiting = await create({ customCode: 'EMBER-AB23-CD45' });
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
    const serialized = serializeGameState(gs);
    tx.update(ref, { gameState: serialized });
  });
}

test('rejects illegal moves and computes isHighway server-side instead of trusting client flags', async (t) => {
  const state = await startMatch('classic9');
  t.mock.timers.tick(7000);
  const piece = state.pieces.find((p) => p.team === 'snow' && p.key === 'snowYeti');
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
  await startMatch('classic9');
  t.mock.timers.tick(7000);

  let ravagerId;
  await patchRoomGameState((gs) => {
    // Inject the charge ability fixture without changing the standard roster.
    const ravager = createPiece(6, 3, 'snowPermafrostRavager', 'snow', gs);
    gs.pieces.push(ravager);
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

test('incompatible rooms cannot be joined or recovered', async () => {
  await create();
  const db = getFirestore();
  const ref = db.collection('rooms').doc(roomId);
  await db.runTransaction(async tx => tx.update(ref, { battleFormat: null }));
  await assert.rejects(run(guest, 'JOIN'), { code: 'failed-precondition' });
  assert.equal((await run(host, 'CHECK_STATUS')).active, false);
  await db.runTransaction(async tx => tx.update(ref, { battleFormat: 'classic9' }));
  await assert.rejects(run(guest, 'JOIN'), { code: 'failed-precondition' });
});

for (const format of ['quick', 'classic9']) {
  test(format + ' excludes private rooms and reuses a public waiting room', async () => {
    await create({ battleFormat: format, isPublic: false });
    const waiting = await run(guest, 'QUICK_MATCH', { battleFormat: format });
    assert.notEqual(waiting.roomId, roomId);
    assert.equal(waiting.matched, false);
    const retry = await run(guest, 'QUICK_MATCH', { battleFormat: format });
    assert.equal(retry.roomId, waiting.roomId);
    const joined = await run(outsider, 'QUICK_MATCH', { battleFormat: format });
    assert.equal(joined.matched, true);
    assert.equal(joined.roomId, waiting.roomId);
    assert.equal(joined.room.players.length, 2);
    assert.equal((await status()).players.length, 1);
  });

  test(format + ' rejects stale and off-board commands and synchronizes both turns', async t => {
    let state = await startMatch(format);
    t.mock.timers.tick(6000);
    for (let index = 0; index < 4; index++) {
      const uid = index % 2 ? guest : host;
      const move = legalActions(state).find(a => a.type === 'MOVE');
      const cmd = { actionType: 'MOVE', data: move.data, expectedMoveIndex: index };
      for (const r of (format === 'quick' ? [0, 9] : [-1, 9])) {
        await assert.rejects(run(uid, 'ACTION', { ...cmd, data: { ...move.data, r } }), { code: 'invalid-argument' });
      }
      await run(uid, 'ACTION', cmd);
      await assert.rejects(run(uid, 'ACTION', cmd), { code: 'aborted' });
      const after = await status();
      const other = await run(uid === guest ? host : guest, 'CHECK_STATUS');
      assert.equal(after.gameState, other.room.gameState);
      assert.equal(after.moveIndex, index + 1);
      state = parseGameState(after.gameState);
      assert.equal(state.currentTurn, index % 2 ? 'snow' : 'ash');
      assert.equal(state.battleFormat, format);
      t.mock.timers.tick(1000);
    }
  });
}

// Deterministic, inexpensive attack policy. Exercise the actual command and
// persistence boundary without measuring AI strength or waiting on real clocks.
function matchAction(gs, random) {
  const pool = legalActions(gs).filter(a => a.type !== 'ABILITY');
  const enemies = gs.pieces.filter(p => p.team !== gs.currentTurn);
  const leader = enemies.find(p => p.key === 'snowFrostLord' || p.key === 'ashAshTyrant');
  let best, high = -Infinity;
  for (const action of pool) {
    const { r, c, pieceId } = action.data || {};
    let score = random();
    if (action.type === 'MOVE') {
      const piece = gs.pieces.find(p => p.id === pieceId);
      const distance = p => Math.hypot(p.row - r, p.col - c);
      const target = enemies.find(p => distance(p) < 0.7);
      if (target) score += target === leader ? 100 : 40 - target.currentHp;
      else if (leader) score += Math.hypot(piece.row - leader.row, piece.col - leader.col) - 1.6 * distance(leader);
    }
    if (score > high) { best = action; high = score; }
  }
  return best ?? legalActions(gs).find(a => a.type === 'ABILITY');
}

for (const format of ['classic9', 'quick']) {
  test(format + ' plays complete server matches with two readers and reconnects', async t => {
    const { seededRng } = await import('../../shared/ai/helpers.js');
    const count = process.env.MP_EXTENDED === '1' ? 50 : 1;
    let commands = 0, bytes = 0;
    for (let seed = 1; seed <= count; seed++) {
      clearDocuments();
      const random = seededRng(seed);
      let gs = await startMatch(format);
      t.mock.timers.tick(5000);
      for (let index = 0; !gs.gameOver && index < 300; index++) {
        const uid = gs.currentTurn === 'snow' ? host : guest;
        const a = matchAction(gs, random);
        assert.ok(a, 'no action at seed ' + seed + ' command ' + index);
        t.mock.timers.tick(250);
        const reply = await run(uid, 'ACTION', { actionType: a.type, data: a.data, expectedMoveIndex: index });
        const room = await status();
        const other = (await run(guest, index === 8 && room.status === 'PLAYING' ? 'JOIN' : 'CHECK_STATUS')).room;
        assert.equal(reply.moveIndex, index + 1);
        assert.equal(other.moveIndex, reply.moveIndex);
        assert.ok(room.gameState === other.gameState);
        gs = parseGameState(other.gameState);
        assert.equal(gs.battleFormat, format);
        assert.equal(room.status, gs.gameOver ? 'FINISHED' : 'PLAYING');
        const threshold = territoryThreshold(gs, TERRITORY_UNLOCK_THRESHOLD);
        for (const [team, flag] of [['snow', 'IcyHighways'], ['ash', 'ScorchedEarth']]) {
          assert.equal(Boolean(gs.factionPassives[team].territory[flag]),
            format === 'classic9' && gs[team + 'Territory'].size >= threshold);
        }
        if (format === 'quick') {
          assert.ok(!gs.shrineIsOverloaded && !gs.pendingAscension);
          assert.equal(gs.shrineChargeLevel, 0);
        }
        bytes = Math.max(bytes, Buffer.byteLength(room.gameState));
        commands++;
      }
      assert.ok(gs.gameOver && ['snow', 'ash'].includes(gs.winner), 'unfinished seed ' + seed);
      const final = await status();
      await assert.rejects(run(host, 'ACTION', { actionType: 'TIMEOUT', expectedMoveIndex: final.moveIndex }), { code: 'failed-precondition' });
      assert.ok((await status()).gameState === final.gameState);
    }
    t.diagnostic(JSON.stringify({ format, count, commands, maxStateBytes: bytes }));
  });
}

async function oneCommit(requests, code) {
  const results = await Promise.allSettled(requests);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.find(r => r.status === 'rejected').reason.code, code);
}

const command = (uid, expectedMoveIndex, actionType, data = {}) =>
  run(uid, 'ACTION', { expectedMoveIndex, actionType, data });

for (const format of ['classic9', 'quick']) {
  test(format + ' admits one guest in a contested join', async () => {
    await create({ battleFormat: format });
    await oneCommit([run(guest, 'JOIN'), run(outsider, 'JOIN')], 'resource-exhausted');
    assert.equal((await status()).players.length, 2);
    assert.equal((await summary()).exists, false);
  });

  test(format + ' commits a duplicate move once and rejects a late move racing timeout', async t => {
    const gs = await startMatch(format);
    t.mock.timers.tick(6000);
    const move = legalActions(gs).find(a => a.type === 'MOVE');
    await assert.rejects(command(outsider, 0, 'MOVE', move.data), { code: 'permission-denied' });
    await oneCommit([command(host, 0, 'MOVE', move.data), command(host, 0, 'MOVE', move.data)], 'aborted');
    const next = parseGameState((await status()).gameState);
    assert.equal(next.timers.snow, 599);
    const reply = legalActions(next).find(a => a.type === 'MOVE');
    t.mock.timers.tick(600001);
    await oneCommit([command(guest, 1, 'MOVE', reply.data), command(host, 1, 'TIMEOUT')], 'failed-precondition');
    const room = await status();
    assert.equal(room.status, 'FINISHED');
    assert.equal(room.moveIndex, 2);
    assert.equal(parseGameState(room.gameState).winner, 'snow');
  });

  test(format + ' preserves targeting and clock on reconnect, cancel and recast', async t => {
    const gs = await startMatch(format);
    t.mock.timers.tick(5000);
    const archer = gs.pieces.find(p => p.key === 'snowFrostArcher');
    const cast = { pieceId: archer.id, abilityKey: 'FrostShower' };
    await assert.rejects(command(host, 0, 'ABILITY', cast), { code: 'failed-precondition' });
    await patchRoomGameState(state => {
      const p = state.pieces.find(u => u.id === archer.id);
      p.ability.cooldown = 0;
      Object.assign(p, { row: 5, col: 4 });
      Object.assign(state.pieces.find(u => u.key === 'ashAshblade'), { row: 3, col: 4 });
    });
    await command(host, 0, 'ABILITY', cast);
    t.mock.timers.tick(4000);
    const resumed = parseGameState((await run(host, 'JOIN')).room.gameState);
    assert.equal(resumed.abilityContext.piece.id, archer.id);
    await command(host, 1, 'CANCEL_TARGETING');
    const cancelled = parseGameState((await status()).gameState);
    assert.ok(!cancelled.abilityContext);
    assert.equal(cancelled.timers.snow, 596);
    assert.equal(cancelled.currentTurn, 'snow');
    await command(host, 2, 'ABILITY', cast);
    await command(host, 3, 'HANDLE_CLICK', { r: 3.5, c: 4.5 });
    const after = parseGameState((await run(guest, 'CHECK_STATUS')).room.gameState);
    assert.equal(after.currentTurn, 'ash');
    assert.ok(after.pieces.find(p => p.id === archer.id).ability.cooldown > 0);
    const hp = state => state.pieces.find(p => p.key === 'ashAshblade').currentHp;
    assert.ok(hp(after) < hp(cancelled));
  });
}

test('Classic reconnect retains trapped leader ID zero and allows release', async t => {
  await startMatch('classic9');
  t.mock.timers.tick(5000);
  await patchRoomGameState(gs => {
    const leader = gs.pieces.find(p => p.key === 'snowFrostLord');
    assert.equal(leader.id, 0);
    Object.assign(leader, { row: 4, col: 4, isTrapped: true });
    gs.shrineIsOverloaded = true;
    gs.trappedPiece = leader.id;
  });
  const gs = parseGameState((await run(host, 'JOIN')).room.gameState);
  assert.equal(gs.trappedPiece, 0);
  const release = legalActions(gs).find(a => a.type === 'RELEASE');
  assert.equal(release.data.pieceId, 0);
  await command(host, 0, 'RELEASE', release.data);
  const result = parseGameState((await run(guest, 'JOIN')).room.gameState);
  assert.equal(result.trappedPiece, null);
  assert.ok(!result.pieces.find(p => p.id === 0).isTrapped);
});

test('Classic Glacial Fracture matches local damage, summon and zone state across rejoin', async t => {
  await startMatch('classic9');
  t.mock.timers.tick(5000);
  let mage;
  await patchRoomGameState(gs => {
    mage = gs.pieces.find(p => p.key === 'snowGlacialMage');
    Object.assign(mage, { row: 5, col: 4 });
    mage.ability.cooldown = 0;
    gs.glacialWalls = [{ row: 4, col: 4, duration: 3 }];
    Object.assign(gs.pieces.find(p => p.key === 'ashAshblade'), { row: 3, col: 4 });
  });
  const local = parseGameState((await status()).gameState);
  const cast = { pieceId: mage.id, abilityKey: 'GlacialFracture', target: { r: 3, c: 4 } };
  applyGameAction(local, 'ABILITY', cast);
  await command(host, 0, 'ABILITY', cast);
  const gs = parseGameState((await run(guest, 'JOIN')).room.gameState);
  assert.equal(gs.pieces.filter(p => p.key === 'snowIceWisp').length, 1);
  assert.equal(gs.glacialFractureZones.length, 1);
  assert.deepEqual(gs.glacialFractureZones, local.glacialFractureZones);
  const victim = gs.pieces.find(p => p.key === 'ashAshblade');
  const hp = victim.currentHp;
  const units = state => state.pieces.map(p => [p.id, p.key, p.currentHp, p.row, p.col]);
  assert.deepEqual(units(gs), units(local));
  assert.equal(gs.currentTurn, 'ash');
  const reply = legalActions(gs).find(a => a.type === 'MOVE' && a.data.pieceId !== victim.id &&
    !gs.pieces.some(p => p.row === a.data.r && p.col === a.data.c));
  applyGameAction(local, reply.type, reply.data);
  await command(guest, 1, reply.type, reply.data);
  const after = parseGameState((await status()).gameState);
  assert.deepEqual(after.glacialFractureZones, []);
  assert.equal(after.pieces.find(p => p.id === victim.id).currentHp, hp - 1);
  assert.deepEqual(units(after), units(local));
});

test('Classic reconnect restores a pending ascension and permits cancellation and retry', async t => {
  await startMatch('classic9');
  t.mock.timers.tick(5000);
  let pieceId;
  await patchRoomGameState(gs => {
    const yeti = gs.pieces.find(p => p.key === 'snowYeti');
    Object.assign(yeti, { row: 4, col: 4, isTrapped: true });
    pieceId = yeti.id;
    gs.shrineIsOverloaded = true;
    gs.trappedPiece = pieceId;
  });
  await command(host, 0, 'SACRIFICE', { pieceId });
  const pending = parseGameState((await run(host, 'JOIN')).room.gameState);
  assert.equal(pending.pendingAscension.sacrificedPieceId, pieceId);
  await assert.rejects(command(host, 1, 'MOVE', { pieceId: 0, r: 7, c: 4 }), { code: 'failed-precondition' });
  await command(host, 1, 'CANCEL_ASCENSION');
  await command(host, 2, 'SACRIFICE', { pieceId });
  await command(host, 3, 'ASCENSION_CHOICE', { choice: 'PathA' });
  const gs = parseGameState((await run(guest, 'CHECK_STATUS')).room.gameState);
  assert.ok(gs.factionPassives.snow.ascension.isChosen);
  assert.ok(!gs.pendingAscension && !gs.pieces.some(p => p.id === pieceId));
  assert.equal(gs.currentTurn, 'ash');
});

test('Quick rejects Classic commands without advancing the room', async t => {
  await startMatch('quick');
  t.mock.timers.tick(5000);
  const before = await status();
  for (const action of ['SACRIFICE', 'RELEASE', 'ASCENSION_CHOICE', 'CANCEL_ASCENSION']) {
    await assert.rejects(command(host, 0, action, { pieceId: 0, choice: 'PathA' }), { code: 'failed-precondition' });
  }
  assert.ok((await status()).gameState === before.gameState);
  assert.equal((await status()).moveIndex, 0);
});

test('Classic center capture triggers overload on both room snapshots', async t => {
  await startMatch('classic9');
  t.mock.timers.tick(5000);
  let pieceId;
  await patchRoomGameState(gs => {
    const yeti = gs.pieces.find(p => p.key === 'snowYeti');
    pieceId = yeti.id;
    Object.assign(yeti, { row: 5, col: 4, strength: 5 });
    Object.assign(gs.pieces.find(p => p.key === 'ashAshblade'), { row: 4, col: 4, currentHp: 1 });
    gs.shrineChargeLevel = ABILITY_VALUES.Shrine.overloadCharges - 1;
  });
  await command(host, 0, 'MOVE', { pieceId, r: 4, c: 4 });
  for (const uid of [host, guest]) {
    const state = parseGameState((await run(uid, 'CHECK_STATUS')).room.gameState);
    assert.equal(state.shrineIsOverloaded, true);
    assert.equal(state.shrineChargeLevel, ABILITY_VALUES.Shrine.overloadCharges);
    assert.ok(!state.pieces.some(p => p.key === 'ashAshblade'));
  }
});

test('simultaneous forfeits preserve the first committed result for both players', async () => {
  await startMatch();
  await Promise.all([run(host, 'LEAVE'), run(guest, 'LEAVE')]);
  const room = await status();
  assert.equal(room.status, 'FINISHED');
  assert.equal(parseGameState(room.gameState).winner, room.players[0].team);
  assert.ok(room.gameState === (await run(guest, 'CHECK_STATUS')).room.gameState);
});

for (const format of ['quick', 'classic9']) {
  test(format + ' enforces reduced attack reach without spending a rejected turn', async t => {
    await startMatch(format);
    t.mock.timers.tick(5000);
    let pieceId;
    await patchRoomGameState(gs => {
      const archer = gs.pieces.find(p => p.key === 'snowFrostArcher');
      pieceId = archer.id;
      Object.assign(archer, { row: 6, col: 4 });
      Object.assign(gs.pieces.find(p => p.key === 'ashAshblade'), { row: 3, col: 4 });
    });
    const before = await status();
    const attack = { pieceId, r: 3, c: 4 };
    await assert.rejects(command(host, 0, 'MOVE', attack), { code: 'permission-denied' });
    assert.ok((await status()).gameState === before.gameState);
    await patchRoomGameState(gs => { gs.pieces.find(p => p.id === pieceId).row = 5; });
    await command(host, 0, 'MOVE', attack);
    const after = parseGameState((await run(guest, 'JOIN')).room.gameState);
    assert.equal(after.currentTurn, 'ash');
    assert.ok(after.pieces.find(p => p.key === 'ashAshblade').currentHp <
      parseGameState(before.gameState).pieces.find(p => p.key === 'ashAshblade').currentHp);
  });
}

test('Trapped caster has no local, AI or multiplayer ability action', async t => {
  await startMatch('classic9');
  t.mock.timers.tick(5000);
  await patchRoomGameState(gs => {
    const monk = gs.pieces.find(p => p.key === 'snowGlacierMonk');
    Object.assign(monk, { isTrapped: true, row: 4, col: 4 });
    monk.ability.cooldown = 0;
    gs.shrineIsOverloaded = true;
    gs.trappedPiece = monk.id;
  });
  const gs = parseGameState((await status()).gameState);
  const data = { pieceId: gs.trappedPiece, abilityKey: 'CounterStance' };
  assert.ok(legalActions(gs).some(a => a.type === 'RELEASE'));
  assert.ok(!legalActions(gs).some(a => a.type === 'ABILITY' && a.data.pieceId === data.pieceId));
  assert.equal(applyGameAction(gs, 'ABILITY', data).turnEnded, false);
  await assert.rejects(command(host, 0, 'ABILITY', data), { code: 'failed-precondition' });
  await command(host, 0, 'RELEASE', { pieceId: data.pieceId });
});

for (const jump of [true, false]) {
  test((jump ? 'Acrobat capture' : 'Icy Highway move') + ' agrees across AI, local and multiplayer', async t => {
    await startMatch('classic9');
    t.mock.timers.tick(5000);
    let id;
    await patchRoomGameState(gs => {
      const p = gs.pieces.find(p => p.key === 'snowYeti');
      id = p.id;
      Object.assign(p, { row: 5, col: 2, isAcrobat: jump });
      if (jump) Object.assign(gs.pieces.find(u => u.key === 'ashAshblade'), { row: 3, col: 2 });
      if (jump) Object.assign(gs.pieces.find(u => u.key === 'snowGlacierMonk'), { row: 4, col: 2 });
      else {
        gs.factionPassives.snow.territory.IcyHighways = true;
        p.control = 6;
        p.agility = 1;
        updateVoronoiState(gs, true);
      }
    });
    const gs = parseGameState((await status()).gameState);
    const move = legalActions(gs).find(a => a.type === 'MOVE' && a.data.pieceId === id && a.data.r === 3 && a.data.c === 2);
    assert.ok(move);
    assert.equal(move.data.isHighway, !jump);
    assert.equal(applyGameAction(gs, 'MOVE', move.data).turnEnded, true);
    await command(host, 0, 'MOVE', move.data);
    const remote = parseGameState((await status()).gameState);
    const units = state => state.pieces.map(p => [p.id, p.currentHp, p.row, p.col]);
    assert.deepEqual(units(remote), units(gs));
  });
}

test('Quick Frostfall Blessing crosses a wall for AI, local and server casting', async t => {
  await startMatch('quick');
  t.mock.timers.tick(5000);
  let pieceId;
  await patchRoomGameState(gs => {
    const lord = gs.pieces.find(p => p.key === 'snowFrostLord');
    Object.assign(lord, { row: 5, col: 3 });
    pieceId = lord.id;
    lord.ability.cooldown = 0;
    gs.glacialWalls = [{ row: 4, col: 3, duration: 3 }];
  });
  const gs = parseGameState((await status()).gameState);
  const cast = { pieceId, abilityKey: 'FrostfallBlessing', target: { r: 3, c: 3 } };
  assert.ok(legalActions(gs).some(a => a.type === 'ABILITY' && a.data.abilityKey === cast.abilityKey &&
    a.data.target.r === 3 && a.data.target.c === 3));
  assert.equal(applyGameAction(gs, 'ABILITY', cast).turnEnded, true);
  await command(host, 0, 'ABILITY', cast);
  const remote = parseGameState((await status()).gameState);
  assert.equal(remote.frostfallBlessings.length, 1);
  assert.deepEqual(remote.frostfallBlessings, gs.frostfallBlessings);
});

for (const format of ['quick', 'classic9']) {
  test(format + ' reconnect preserves Frost durability and Cinder Swarm leader damage', async t => {
    const initial = await startMatch(format);
    for (const stat of ['maxHp', 'def']) {
      const sum = team => initial.pieces.filter(p => p.team === team).reduce((s, p) => s + p[stat], 0);
      assert.ok(sum('snow') > sum('ash'));
    }
    t.mock.timers.tick(5000);
    await patchRoomGameState(gs => {
      gs.currentTurn = 'ash';
      const wing = gs.pieces.find(p => p.key === 'ashBloodWing');
      Object.assign(wing, { row: 4, col: 4 });
      wing.ability.cooldown = 0;
      Object.assign(gs.pieces.find(p => p.key === 'snowFrostLord'), { row: 5, col: 4 });
      Object.assign(gs.pieces.find(p => p.key === 'snowYeti'), { row: 6, col: 4 });
    });
    const local = parseGameState((await status()).gameState);
    const wing = local.pieces.find(p => p.key === 'ashBloodWing');
    const cast = { pieceId: wing.id, abilityKey: 'CinderSwarm', target: { r: 6, c: 4 } };
    applyGameAction(local, 'ABILITY', cast);
    await command(guest, 0, 'ABILITY', cast);
    const remote = parseGameState((await run(host, 'JOIN')).room.gameState);
    assert.equal(remote.currentTurn, 'snow');
    for (const key of ['snowFrostLord', 'snowYeti']) {
      const hp = state => state.pieces.find(p => p.key === key).currentHp;
      assert.equal(hp(remote), hp(local));
      const damage = (format === 'quick' ? 1.5 : 2) - (key === 'snowFrostLord' ? 0.5 : 0);
      assert.equal(hp(initial) - hp(remote), damage);
    }
  });
}

test('Classic Pillar survives rejoin for two Frost replies and expires on schedule', async t => {
  const initial = await startMatch('classic9');
  t.mock.timers.tick(5000);
  const shaper = initial.pieces.find(p => p.key === 'ashMagmaShaper');
  const leader = initial.pieces.find(p => p.key === 'ashAshTyrant');
  await patchRoomGameState(gs => {
    gs.currentTurn = 'ash';
    gs.pieces.find(p => p.id === shaper.id).ability.cooldown = 0;
  });
  await command(guest, 0, 'ABILITY', {
    pieceId: shaper.id, abilityKey: 'ObsidianPillar', target: { r: leader.row, c: leader.col }
  });
  for (let i = 1; i <= 5; i++) {
    const uid = i % 2 ? host : guest;
    const gs = parseGameState((await run(uid, 'JOIN')).room.gameState);
    const shield = gs.shields.find(s => s.name === 'ObsidianPillarShield' && s.pieceId === leader.id);
    if (i === 5) {
      assert.equal(shield, undefined);
      break;
    }
    assert.equal(shield.hp, 2);
    assert.equal(shield.duration, i <= 2 ? 2 : 1);
    const move = legalActions(gs).find(a => a.type === 'MOVE' && a.data.pieceId !== leader.id);
    await command(uid, i, 'MOVE', move.data);
  }
});
