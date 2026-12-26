import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { name as arName, term as abilityReadiness } from '../../shared/ai/terms/abilityReadiness.js';
import { name as exName, term as exposure } from '../../shared/ai/terms/exposure.js';

function makeCtx(units) {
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
    side: 'snow'
  };
}

const mk = (o) => ({
  id: 1, team: 'snow', key: 'u', row: 0, col: 0, hp: 6, maxHp: 6, ehp: 6,
  str: 2, def: 0, agi: 2, rng: 1.5, reach: 2, isRanged: false, isLeader: false,
  value: 0.5, hasActive: true, activeReady: true, heat: 0, synergyActive: false, ...o
});

describe('terms: abilityReadiness & exposure', () => {
  it('exports expected names', () => {
    assert.equal(arName, 'abilityReadiness');
    assert.equal(exName, 'exposure');
  });

  it('abilityReadiness distinguishes ready vs not-ready and adds Furnace Golem heat bonus', () => {
    const r1 = abilityReadiness(makeCtx([mk({ activeReady: true }), mk({ id: 2, activeReady: false })]));
    assert.equal(r1.snow, 0.45);
    assert.equal(r1.ash, 0);

    const rHeat = abilityReadiness(makeCtx([mk({ team: 'ash', key: 'ashFurnaceGolem', heat: 3, activeReady: false })]));
    assert.ok(Math.abs(rHeat.ash - 0.1) < 1e-9);
  });

  it('exposure penalizes exposed high-value units and is symmetric', () => {
    const safe = exposure(makeCtx([
      mk({ id: 1, team: 'snow', row: 0, col: 0, value: 1.0 }),
      mk({ id: 2, team: 'ash', row: 9, col: 9, value: 1.0 })
    ]));
    assert.deepEqual(safe, { snow: 1, ash: 1 });

    const exposedHi = exposure(makeCtx([
      mk({ id: 1, team: 'snow', row: 0, col: 0, value: 1.0 }),
      mk({ id: 2, team: 'snow', row: 9, col: 9, value: 0.2 }),
      mk({ id: 3, team: 'ash', row: 0, col: 1, value: 0.5 })
    ]));
    const exposedLo = exposure(makeCtx([
      mk({ id: 1, team: 'snow', row: 0, col: 0, value: 0.2 }),
      mk({ id: 2, team: 'snow', row: 9, col: 9, value: 1.0 }),
      mk({ id: 3, team: 'ash', row: 0, col: 1, value: 0.5 })
    ]));
    assert.ok(exposedHi.snow < exposedLo.snow);
  });
});
