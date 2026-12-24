import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { name as matName, term as materialEHP } from '../../shared/ai/terms/materialEHP.js';
import { name as lpName, term as leaderPressure } from '../../shared/ai/terms/leaderPressure.js';

function makeCtx(units, overrides = {}) {
  const byTeam = { snow: [], ash: [] };
  const leaders = { snow: -1, ash: -1 };
  for (let i = 0; i < units.length; i++) {
    byTeam[units[i].team].push(i);
    if (units[i].isLeader) leaders[units[i].team] = i;
  }
  return {
    units,
    byTeam,
    leaders,
    teamMaxEhp: { snow: 100, ash: 100 },
    dist: (i, j) => Math.hypot(units[i].row - units[j].row, units[i].col - units[j].col),
    dmgFrac: (i, j) => {
      const a = units[i], b = units[j];
      const raw = (a.str * 6 / (b.def + 6)) / (b.hp || 1);
      return raw <= 0 ? 0 : raw >= 1 ? 1 : raw;
    },
    territory: { snow: 0, ash: 0, threshold: 30, exact: true },
    shrine: null,
    ascensionChosen: { snow: false, ash: false },
    turn: 1,
    side: 'snow',
    ...overrides
  };
}

describe('terms: materialEHP & leaderPressure', () => {
  it('exports expected names', () => {
    assert.equal(matName, 'materialEHP');
    assert.equal(lpName, 'leaderPressure');
  });

  it('materialEHP decreases with lower HP and handles zero maxEhp / empty teams', () => {
    const uFull = { id: 1, team: 'snow', key: 'x', row: 0, col: 0, hp: 10, maxHp: 10, ehp: 20, str: 2, def: 6, agi: 2, rng: 1.5, reach: 2, isRanged: false, isLeader: true, value: 1, hasActive: false, activeReady: false, heat: 0, synergyActive: false };
    const uLow = { ...uFull, hp: 5, ehp: 10 };
    const rFull = materialEHP(makeCtx([uFull]));
    const rLow = materialEHP(makeCtx([uLow]));
    assert.ok(rLow.snow < rFull.snow);
    assert.equal(rFull.ash, 0);

    const rZero = materialEHP(makeCtx([], { teamMaxEhp: { snow: 0, ash: 0 } }));
    assert.deepEqual(rZero, { snow: 0, ash: 0 });
  });

  it('leaderPressure rises when melee unit is in reach of enemy Leader, handles dead leaders', () => {
    const sLead = { id: 1, team: 'snow', key: 'snowFrostLord', row: 0, col: 0, hp: 10, maxHp: 10, ehp: 15, str: 3, def: 3, agi: 2, rng: 1.5, reach: 2, isRanged: false, isLeader: true, value: 1, hasActive: true, activeReady: true, heat: 0, synergyActive: false };
    const aLead = { ...sLead, id: 2, team: 'ash', key: 'ashAshTyrant', row: 0, col: 1 };
    const aFar = { ...aLead, row: 9, col: 9 };

    const near = leaderPressure(makeCtx([sLead, aLead]));
    const far = leaderPressure(makeCtx([sLead, aFar]));
    assert.ok(near.snow > far.snow);

    // Dead enemy leader -> threat part = 1
    const deadEnemy = leaderPressure(makeCtx([sLead]));
    assert.equal(deadEnemy.snow, 1);
    assert.equal(deadEnemy.ash, 0);
  });
});
