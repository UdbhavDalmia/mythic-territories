import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FurnaceGolemUnit } from './index.js';
import { ASCENSION_CHOICES, PIECE_TYPES } from '../../constants.js';
import { executeAscensionChoice } from '../../ascension.js';
import { getEffectiveStrength } from '../../utils.js';
import { initGame, switchTurn } from '../../logic.js';

describe('Furnace Golem Unit (ashFurnaceGolem)', () => {
  it('registers with key ashFurnaceGolem, name Furnace Golem, and midline Skirmisher slot', () => {
    assert.equal(FurnaceGolemUnit.key, 'ashFurnaceGolem');
    assert.equal(FurnaceGolemUnit.name, 'Furnace Golem');
    assert.deepEqual(PIECE_TYPES.ashFurnaceGolem.stats, {
      hp: 10,
      def: 2,
      strength: 1.5,
      range: 1.5,
      agility: 1.5,
      control: 0.6
    });
  });

  it('prevents spawn Heat farming and gains +1 Heat only when an enemy is within 3 tiles', () => {
    const gs = {};
    initGame(gs);
    const golem = gs.pieces.find((p) => p.key === 'ashFurnaceGolem');
    assert.ok(golem);
    assert.equal(golem.heat || 0, 0);

    // Move to Ash turn and end turn with no enemies within 3 tiles -> stays at 0 Heat
    switchTurn(gs); // snow -> ash
    assert.equal(gs.currentTurn, 'ash');
    switchTurn(gs); // ash -> snow (upkeep runs for ash)
    assert.equal(golem.heat || 0, 0);

    // Place an enemy within 3 tiles and end Ash turn without attacking -> +1 Heat (+0.5 Strength)
    const strBefore = getEffectiveStrength(golem, gs);
    const enemy = gs.pieces.find((p) => p.team === 'snow');
    enemy.row = golem.row + 2;
    enemy.col = golem.col;
    switchTurn(gs); // snow -> ash
    switchTurn(gs); // ash -> snow
    assert.equal(golem.heat, 1);
    assert.equal(getEffectiveStrength(golem, gs), strBefore + 0.5);
  });

  it('Furnace Beam requires >=1 Heat, hits across the whole board scaled by Defence, and resets Heat', () => {
    const golem = {
      id: 'fg1',
      key: 'ashFurnaceGolem',
      team: 'ash',
      row: 2,
      col: 2,
      heat: 0,
      currentHp: 7,
      maxHp: 9,
      isVeteran: true,
      ability: { key: 'FurnaceBeam', cooldown: 0 }
    };
    const e1 = { id: 'e1', key: 'snowFrostArcher', team: 'snow', row: 2, col: 5, def: 1, currentHp: 7, maxHp: 7 };
    const e2 = { id: 'e2', key: 'snowYeti', team: 'snow', row: 2, col: 9, def: 3, currentHp: 11, maxHp: 11 };
    const gs = { pieces: [golem, e1, e2], boardRows: 10, boardCols: 10, currentTurn: 'ash' };

    // Cannot cast at 0 Heat
    assert.equal(FurnaceGolemUnit.abilities.FurnaceBeam.canUse(golem), false);

    // At 4 Heat (Veteran): raw = 2 + 0.5*4 = 4.0 -> e1 (DEF 1) takes 3.4, e2 (DEF 3) takes 2.7, golem heals +2.0 (7 -> 9)
    golem.heat = 4;
    const res = FurnaceGolemUnit.abilities.FurnaceBeam.effect(golem, { r: 2, c: 9 }, gs);
    assert.equal(res.heatSpent, 4);
    assert.equal(e1.currentHp, 3.6);
    assert.equal(e2.currentHp, 8.3);
    assert.equal(golem.currentHp, 9);
    assert.equal(golem.heat, 0);
  });

  it('Core Rupture explodes on death when holding >=2 Heat', () => {
    const golem = { id: 'fg1', key: 'ashFurnaceGolem', team: 'ash', row: 4, col: 4, heat: 3 };
    const adj = { id: 'e1', key: 'snowGlacialBrute', team: 'snow', row: 4, col: 5, currentHp: 8, maxHp: 8 };
    const far = { id: 'e2', key: 'snowGlacialBrute', team: 'snow', row: 4, col: 7, currentHp: 8, maxHp: 8 };
    const gs = { pieces: [golem, adj, far] };

    FurnaceGolemUnit.handlers.onDeath(golem, adj, gs);
    assert.equal(adj.currentHp, 6); // 2.0 damage at 3 Heat
    assert.equal(far.currentHp, 8); // out of 1.5 radius
  });

  it('executes Afterburn and VolatileAsh ascension paths', () => {
    assert.equal(ASCENSION_CHOICES.ashFurnaceGolem.A.key, 'Afterburn');
    assert.equal(ASCENSION_CHOICES.ashFurnaceGolem.B.key, 'VolatileAsh');

    const gsA = {
      pendingAscension: { sacrificedPieceId: 'fg1', sacrificedPieceKey: 'ashFurnaceGolem', team: 'ash' },
      pieces: [],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsA, 'PathA');
    assert.equal(gsA.factionPassives.ash.ascension.afterburn, true);

    const gsB = {
      pendingAscension: { sacrificedPieceId: 'fg1', sacrificedPieceKey: 'ashFurnaceGolem', team: 'ash' },
      pieces: [],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsB, 'PathB');
    assert.equal(gsB.factionPassives.ash.ascension.volatileAsh, true);
  });
});
