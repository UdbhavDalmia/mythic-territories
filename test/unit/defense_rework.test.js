import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCombatDamage,
  dealDamage,
  previewDamage,
  getPieceAttackRadius,
  getPieceMoveRadius,
  getPushbackDistance,
  isCaptureSuccessful
} from '../../shared/utils.js';

function makeState(pieces = []) {
  return {
    pieces,
    shields: [],
    debuffs: [],
    temporaryBoosts: [],
    events: [],
    snowTerritory: new Set(),
    ashTerritory: new Set(),
    factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } },
    currentTurn: 'snow',
    turnCount: 1
  };
}

describe('Base Stat & Combat Rework', () => {
  it('computes exact 0.1-rounded damage with percentage defense (def / (def + 6))', () => {
    const gs = makeState();
    const attacker = (strength) => ({ id: 'a', key: 'snowFrostLord', team: 'snow', strength, row: 0, col: 0 });
    const defender = (def) => ({ id: 'd', key: 'ashAshTyrant', team: 'ash', def, currentHp: 12, maxHp: 12, row: 1, col: 0 });

    assert.equal(computeCombatDamage(attacker(3), defender(0), gs), 3);
    assert.equal(computeCombatDamage(attacker(2), defender(2), gs), 1.5);
    assert.equal(computeCombatDamage(attacker(3), defender(3), gs), 2);
    assert.equal(computeCombatDamage(attacker(5), defender(3), gs), 3.3);
    assert.equal(computeCombatDamage(attacker(5), defender(4), gs), 3);
    assert.equal(computeCombatDamage(attacker(2), defender(3), gs), 1.3);
    assert.equal(computeCombatDamage(attacker(0), defender(3), gs), 0);
  });

  it('supports fractional strength without integer rounding', () => {
    const gs = makeState();
    const attacker = { id: 'a', key: 'snowFrostLord', team: 'snow', strength: 2.5, row: 0, col: 0 };
    const defender = { id: 'd', key: 'ashAshTyrant', team: 'ash', def: 0, currentHp: 10, maxHp: 10, row: 1, col: 0 };
    assert.equal(computeCombatDamage(attacker, defender, gs), 2.5);

    const defender3 = { id: 'd2', key: 'ashAshTyrant', team: 'ash', def: 3, currentHp: 10, maxHp: 10, row: 1, col: 0 };
    // 2.5 * 6 / (3 + 6) = 1.666... -> 1.7
    assert.equal(computeCombatDamage(attacker, defender3, gs), 1.7);
  });

  it('applies +15% Momentum damage for melee attackers charging >= 2 tiles, not ranged attackers', () => {
    const gs = makeState();
    const melee = { id: 'm', key: 'snowFrostLord', team: 'snow', strength: 3, row: 0, col: 0 };
    const ranged = { id: 'r', key: 'snowGlacialMage', team: 'snow', strength: 3, range: 3.5, row: 0, col: 0 };
    const farDefender = { id: 'd1', key: 'ashAshTyrant', team: 'ash', def: 3, currentHp: 12, maxHp: 12, row: 2, col: 0 };
    const adjDefender = { id: 'd2', key: 'ashAshTyrant', team: 'ash', def: 3, currentHp: 12, maxHp: 12, row: 1, col: 0 };

    // Melee from 2 tiles away: 3 * 1.15 * 6 / 9 = 2.3
    assert.equal(computeCombatDamage(melee, farDefender, gs), 2.3);
    // Melee from 1 tile away: 3 * 6 / 9 = 2.0
    assert.equal(computeCombatDamage(melee, adjDefender, gs), 2);
    // Ranged from 2 tiles away: no momentum -> 3 * 6 / 9 = 2.0
    assert.equal(computeCombatDamage(ranged, farDefender, gs), 2);
  });

  it('cleanly separates weapon range from movement agility', () => {
    const gs = makeState();
    const fastRanged = { id: 'r1', key: 'snowGlacialMage', team: 'snow', agility: 4, range: 2.5 };
    const slowRanged = { id: 'r2', key: 'snowGlacialMage', team: 'snow', agility: 1.4, range: 3.5 };

    assert.equal(getPieceMoveRadius(fastRanged, gs), 4);
    assert.equal(getPieceAttackRadius(fastRanged, gs), 2.5);
    assert.equal(getPieceMoveRadius(slowRanged, gs), 1.4);
    assert.equal(getPieceAttackRadius(slowRanged, gs), 3.5);
  });

  it('previewDamage matches dealDamage HP deduction and isCaptureSuccessful resolves via HP', () => {
    const a = { id: 'a', key: 'snowFrostLord', team: 'snow', strength: 5, row: 0, col: 0 };
    const d = { id: 'd', key: 'ashAshTyrant', team: 'ash', def: 3, currentHp: 12, maxHp: 12, row: 1, col: 0 };
    const gs = makeState([a, d]);

    const preview = previewDamage(a, d, gs);
    assert.equal(preview.dmg, 3.3);
    assert.equal(preview.isFatal, false);

    const dealt = dealDamage(a, d, gs);
    assert.equal(dealt, 3.3);
    assert.equal(d.currentHp, 8.7);
    assert.equal(isCaptureSuccessful(a, d, gs), false);
    assert.equal(d.currentHp, 5.4);
  });

  it('applies Point-Blank (-15%) for ranged attackers at <= 1 tile and Glancing (-15%) when defender agility >= +1.5', () => {
    const gs = makeState();
    const ranged = { id: 'r', key: 'snowGlacialMage', team: 'snow', strength: 4, agility: 1.4, range: 3.5, row: 0, col: 0 };
    const slowAdj = { id: 'd1', key: 'ashAshTyrant', team: 'ash', def: 0, agility: 1.4, currentHp: 12, maxHp: 12, row: 1, col: 0 };
    const fastAdj = { id: 'd2', key: 'ashAshStrider', team: 'ash', def: 0, agility: 3.5, currentHp: 10, maxHp: 10, row: 1, col: 0 };
    const fastFar = { id: 'd3', key: 'ashAshStrider', team: 'ash', def: 0, agility: 3.5, currentHp: 10, maxHp: 10, row: 3, col: 0 };

    // Point-Blank only: 4 * 0.85 = 3.4
    assert.equal(computeCombatDamage(ranged, slowAdj, gs), 3.4);
    // Point-Blank + Glancing (3.5 - 1.4 = 2.1 >= 1.5): 4 * 0.85 * 0.85 = 2.89 -> 2.9
    assert.equal(computeCombatDamage(ranged, fastAdj, gs), 2.9);
    // Glancing only (at range 3): 4 * 0.85 = 3.4
    assert.equal(computeCombatDamage(ranged, fastFar, gs), 3.4);
  });

  it('reduces pushback by 1 tile for heavier units (Control >= 1.0) and blocks all for Steadfast', () => {
    const gs = makeState();
    const light = { id: 'l', key: 'snowIceWeaver', team: 'snow', control: 0.6 };
    const heavy = { id: 'h', key: 'snowFrostLord', team: 'snow', control: 1.3 };
    const steadfast = { id: 's', key: 'snowIceWeaver', team: 'snow', control: 0.6, isSteadfast: true };

    assert.equal(getPushbackDistance(light, 2, gs), 2);
    assert.equal(getPushbackDistance(light, 1, gs), 1);
    assert.equal(getPushbackDistance(heavy, 2, gs), 1);
    assert.equal(getPushbackDistance(heavy, 1, gs), 0);
    assert.equal(getPushbackDistance(steadfast, 2, gs), 0);
  });
});
