import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { name as tName, term as territory } from '../../shared/ai/terms/territory.js';
import { name as sName, term as shrineAscension } from '../../shared/ai/terms/shrineAscension.js';
import { name as fName, term as formation } from '../../shared/ai/terms/formation.js';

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
    dmgFrac: () => 0,
    territory: { snow: 30, ash: 10, threshold: 30, exact: true },
    shrine: null,
    ascensionChosen: { snow: false, ash: false },
    turn: 1,
    side: 'snow',
    ...overrides
  };
}

describe('terms: territory, shrineAscension, formation', () => {
  it('exports expected names', () => {
    assert.equal(tName, 'territory');
    assert.equal(sName, 'shrineAscension');
    assert.equal(fName, 'formation');
  });

  it('territory is smooth and shrinks sigmoid when exact is false', () => {
    const exact = territory(makeCtx([], { territory: { snow: 30, ash: 30, threshold: 30, exact: true } }));
    const est = territory(makeCtx([], { territory: { snow: 30, ash: 30, threshold: 30, exact: false } }));
    assert.ok(exact.snow > est.snow);
    assert.ok(exact.snow >= 0 && exact.snow <= 1);
  });

  it('shrineAscension handles null shrine, chosen ascension, and overloaded trap', () => {
    const nullShrine = shrineAscension(makeCtx([], { shrine: null, ascensionChosen: { snow: true, ash: false } }));
    assert.deepEqual(nullShrine, { snow: 0.5, ash: 0 });

    const trapped = shrineAscension(makeCtx([
      { id: 1, team: 'snow', row: 4.5, col: 4.5, isLeader: false, synergyActive: true }
    ], {
      shrine: { row: 4.5, col: 4.5, overloaded: true, trappedTeam: 'snow', trappedCanSacrifice: true },
      ascensionChosen: { snow: false, ash: false }
    }));
    assert.ok(Math.abs(trapped.snow - 0.5) < 1e-9);
    assert.equal(trapped.ash, 0);
  });

  it('formation returns active share and 0 for empty teams', () => {
    const r = formation(makeCtx([
      { id: 1, team: 'snow', synergyActive: true },
      { id: 2, team: 'snow', synergyActive: false }
    ]));
    assert.deepEqual(r, { snow: 0.5, ash: 0 });
  });
});
