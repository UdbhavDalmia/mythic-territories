import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '@shared/utils.js';
import {
  previewAttack,
  previewMove,
  previewAbility,
  createPreviewCache
} from '@shared/preview.js';
import { createBaseGameState } from '../helpers/fixtureState.js';
const cloneState = (s) => structuredClone(s);
const createTestState = (overrides = {}) => ({ ...createBaseGameState(), ...overrides });

function makePiece(overrides) {
  return {
    id: overrides.id,
    key: overrides.key,
    name: overrides.name || overrides.key,
    team: overrides.team,
    row: overrides.row,
    col: overrides.col,
    strength: overrides.strength ?? 3,
    def: overrides.def ?? 1,
    agility: overrides.agility ?? 2,
    control: overrides.control ?? 0.5,
    currentHp: overrides.currentHp ?? 5,
    maxHp: overrides.maxHp ?? 5,
    ...overrides
  };
}

describe('shared/preview.js', () => {
  test('previewAttack matches live dealDamage on cloned state and never mutates input', () => {
    const attacker = makePiece({ id: 'a1', key: 'snowYeti', name: 'Yeti', team: 'snow', row: 4, col: 4, strength: 3, def: 2, agility: 2 });
    const defender = makePiece({ id: 'd1', key: 'ashAshblade', name: 'Ashblade', team: 'ash', row: 4, col: 5, strength: 2, def: 1, currentHp: 5, maxHp: 5 });
    const state = createTestState({ pieces: [attacker, defender], currentTurn: 'snow' });
    const snapshot = JSON.stringify(state);

    const preview = previewAttack(attacker, defender, state);
    assert.equal(JSON.stringify(state), snapshot, 'previewAttack must not mutate state');
    assert.equal(preview.kind, 'attack');
    assert.equal(preview.beforeHp, 5);
    assert.equal(preview.lethal, false);

    const live = cloneState(state);
    const liveAttacker = live.pieces.find((p) => p.id === 'a1');
    const liveDefender = live.pieces.find((p) => p.id === 'd1');
    E.dealDamage(liveAttacker, liveDefender, live);

    assert.equal(preview.afterHp, liveDefender.currentHp);
    assert.equal(preview.damage, Number((5 - liveDefender.currentHp).toFixed(1)));
    assert.match(preview.compactLine, /damage · 5 →/);
  });

  test('previewAttack reports lethal and flags Counter-Stance / FateLink as conditional', () => {
    const attacker = makePiece({ id: 'a1', key: 'snowYeti', name: 'Yeti', team: 'snow', row: 4, col: 4, strength: 8 });
    const defender = makePiece({ id: 'd1', key: 'ashAshblade', name: 'Ashblade', team: 'ash', row: 4, col: 5, currentHp: 2, maxHp: 5, def: 0 });
    const state = createTestState({ pieces: [attacker, defender], currentTurn: 'snow' });

    const lethal = previewAttack(attacker, defender, state);
    assert.equal(lethal.lethal, true);
    assert.equal(lethal.conditional, false);
    assert.equal(lethal.compactLine, 'Projected defeat');

    const counterDef = makePiece({ id: 'd2', key: 'snowGlacierMonk', name: 'Glacier Monk', team: 'snow', row: 4, col: 5, currentHp: 5, maxHp: 5, isCounterStance: true });
    const ashAttacker = makePiece({ id: 'a2', key: 'ashAshblade', name: 'Ashblade', team: 'ash', row: 4, col: 4, strength: 3 });
    const counterState = createTestState({ pieces: [ashAttacker, counterDef], currentTurn: 'ash' });
    const conditional = previewAttack(ashAttacker, counterDef, counterState);
    assert.equal(conditional.conditional, true);
    assert.ok(conditional.conditionalReasons.length >= 1);
  });

  test('previewAttack accounts for shields without mutating shield HP', () => {
    const attacker = makePiece({ id: 'a1', key: 'snowYeti', name: 'Yeti', team: 'snow', row: 4, col: 4, strength: 3 });
    const defender = makePiece({ id: 'd1', key: 'ashAshblade', name: 'Ashblade', team: 'ash', row: 4, col: 5, currentHp: 5, maxHp: 5, def: 0 });
    const state = createTestState({
      pieces: [attacker, defender],
      shields: [{ pieceId: 'd1', hp: 2, permanent: false, name: 'TestShield' }]
    });

    const preview = previewAttack(attacker, defender, state);
    assert.equal(state.shields[0].hp, 2, 'shield HP must not be mutated');
    assert.equal(preview.absorbed, 2);
  });

  test('previewMove detects immediate enemy attackers and never mutates state', () => {
    const yeti = makePiece({ id: 's1', key: 'snowYeti', name: 'Yeti', team: 'snow', row: 5, col: 4, agility: 2 });
    const enemy = makePiece({ id: 'e1', key: 'ashAshblade', name: 'Ashblade', team: 'ash', row: 3, col: 4, agility: 2 });
    const state = createTestState({ pieces: [yeti, enemy], currentTurn: 'snow' });
    const snapshot = JSON.stringify(state);

    const risky = previewMove(yeti, 4, 4, state);
    assert.equal(JSON.stringify(state), snapshot);
    assert.equal(risky.inEnemyRange, true);
    assert.equal(risky.compactLine, 'Move · In enemy range');
    assert.equal(risky.immediateAttackers[0].id, 'e1');

    const safe = previewMove(yeti, 8, 8, state);
    assert.equal(safe.inEnemyRange, false);
    assert.equal(safe.compactLine, 'Move');
  });

  test('previewAbility handles instant stance and targeted AoE footprints', () => {
    const monk = makePiece({ id: 'm1', key: 'snowGlacierMonk', name: 'Glacier Monk', team: 'snow', row: 4, col: 4 });
    const archer = makePiece({ id: 'ar1', key: 'snowFrostArcher', name: 'Frost Archer', team: 'snow', row: 6, col: 4 });
    const e1 = makePiece({ id: 'e1', key: 'ashAshblade', name: 'Ashblade', team: 'ash', row: 3, col: 4 });
    const e2 = makePiece({ id: 'e2', key: 'ashAshReaper', name: 'Ash Reaper', team: 'ash', row: 3, col: 5 });
    const state = createTestState({ pieces: [monk, archer, e1, e2], currentTurn: 'snow' });

    const stance = previewAbility(monk, 'CounterStance', null, state);
    assert.equal(stance.instant, true);
    assert.equal(stance.compactLine, 'Activate stance · No movement');

    const shower = previewAbility(archer, 'FrostShower', { r: 3, c: 4 }, state);
    assert.equal(shower.instant, false);
    assert.equal(shower.affectedEnemies, 2);
    assert.equal(shower.affectedAllies, 1);
    assert.equal(shower.compactLine, 'Hits 2 enemies · 1 ally affected');
  });

  test('createPreviewCache caches within position and invalidates on boardKey change', () => {
    const cache = createPreviewCache();
    cache.set('k1', 'move:4,4', { compactLine: 'Move' });
    assert.deepEqual(cache.get('k1', 'move:4,4'), { compactLine: 'Move' });
    assert.equal(cache.get('k2', 'move:4,4'), undefined);
    cache.set('k2', 'move:4,5', { compactLine: 'Move · In enemy range' });
    assert.equal(cache.size(), 1);
    cache.clear();
    assert.equal(cache.size(), 0);
  });
});
