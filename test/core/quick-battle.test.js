import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '../../shared/logic.js';
import { cloneForSearch, legalActions, applyAction } from '../../shared/ai/engine.js';
import { fullStateKey, positionalKey, zobristStateKey } from '../../shared/ai/helpers.js';
import { buildCtx } from '../../shared/ai/ctx.js';
import { getValidMoves, getFormationSynergyBonuses } from '../../shared/utils.js';
import { serializeGameStatePayload, parseAndRehydrateState } from '../../shared/gameStateCodec.js';
import { syncTerritorySetsDirect } from '../../shared/voronoi.js';

function quick() {
  const gs = Logic.initGame({ quiet: true }, 'quick');
  gs.gameStarted = true;
  return gs;
}

function checkBoard(gs) {
  for (const key of [...gs.snowTerritory, ...gs.ashTerritory]) assert.match(key, /^[1-8],[1-8]$/);
  for (const p of gs.pieces) {
    assert.ok(p.row >= 1 && p.row <= 8 && p.col >= 1 && p.col <= 8);
    for (const m of getValidMoves(p, gs)) {
      assert.ok(m.row >= 1 && m.row <= 8 && m.col >= 1 && m.col <= 8);
    }
  }
}

test('Quick starts with mirrored deployments and resets to Classic by default', () => {
  const gs = quick();
  const team = side => gs.pieces.filter(p => p.team === side);
  assert.equal(team('snow').length, 6);
  assert.equal(team('ash').length, 6);
  for (const p of team('snow')) assert.ok(team('ash').some(q => p.row + q.row === 9 && p.col + q.col === 9));
  checkBoard(gs);
  const clone = cloneForSearch(gs);
  syncTerritorySetsDirect(clone);
  assert.deepEqual(clone.snowTerritory, gs.snowTerritory);
  assert.deepEqual(clone.ashTerritory, gs.ashTerritory);
  Logic.initGame(gs);
  assert.equal(gs.pieces.length, 16);
  assert.equal(gs.battleFormat, 'classic9');
  assert.throws(() => Logic.initGame(gs, 'unknown'), RangeError);
});

test('Quick survives save and simulation without sharing Classic search keys', () => {
  const gs = quick();
  const restored = parseAndRehydrateState(serializeGameStatePayload(gs));
  assert.equal(restored.battleFormat, 'quick');
  const clone = cloneForSearch(restored);
  assert.equal(clone.battleFormat, 'quick');
  for (const key of [fullStateKey, positionalKey, zobristStateKey]) {
    assert.notEqual(key(clone), key({ ...clone, battleFormat: undefined }));
  }
  assert.deepEqual(legalActions(clone), legalActions(gs));
});

test('Quick excludes the outer ring from moves, abilities and evaluation', () => {
  const gs = quick();
  const leader = gs.pieces[0];
  assert.equal(Logic.movePiece(leader, 9, 4, false, gs), false);
  assert.equal(Logic.executeAbility(leader, { r: 9, c: 4 }, leader.ability.key, gs), false);
  const ctx = buildCtx(gs);
  assert.equal(ctx.isTileOpen(9, 4), false);
  assert.ok(ctx.units.every(u => !u.synergyActive && !u.saveReady));
  for (const p of gs.pieces) {
    assert.equal(getFormationSynergyBonuses(p, gs).ctrlBonus, 0);
    if (p.key === 'snowFrostLord' || p.key === 'ashAshTyrant') {
      p.currentHp = 0;
      assert.equal(Logic.applyAoeLethalPassives(p, gs), false);
    }
  }
});

test('both Quick armies can use opening actions inside the arena', () => {
  for (const side of ['snow', 'ash']) {
    const gs = quick();
    gs.currentTurn = side;
    const actions = legalActions(gs);
    assert.ok(actions.some(a => a.type === 'MOVE'));
    assert.ok(!actions.some(a => a.type === 'ABILITY'));
    for (const action of actions) {
      const target = action.data.target;
      if (target) assert.ok(target.r >= 1 && target.r <= 8 && target.c >= 1 && target.c <= 8);
      const child = cloneForSearch(gs);
      assert.equal(applyAction(child, action).applied, true, JSON.stringify(action));
      checkBoard(child);
      assert.equal(child.pendingAscension, null);
    }
  }
});
