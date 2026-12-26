// SECTION: IMPORTS
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ScorchPriestUnit, FIRE_STORM_VALUES } from './index.js';
import { ASCENSION_CHOICES, PIECE_TYPES, isRangedAttacker } from '../../constants.js';
import { executeAscensionChoice } from '../../ascension.js';
import { movePiece, switchTurn } from '../../logic.js';
import { getEffectiveDefense } from '../../utils.js';

// SECTION: REGISTRATION TESTS
describe('Scorch Priest Unit (ashScorchPriest)', () => {
  it('registers with key ashScorchPriest, name Scorch Priest, ranged Priest stats', () => {
    assert.equal(ScorchPriestUnit.key, 'ashScorchPriest');
    assert.equal(ScorchPriestUnit.name, 'Scorch Priest');
    assert.equal(isRangedAttacker('ashScorchPriest'), true);
    assert.deepEqual(PIECE_TYPES.ashScorchPriest.stats, {
      hp: 7,
      def: 1,
      strength: 2.5,
      range: 3.2,
      agility: 2,
      control: 0.9
    });
  });

  // SECTION: FIRE STORM TESTS
  it('Fire Storm deals AoE damage, applies -1 DEF scorch, creates Unstable Ground, and scales radius on Veteran', () => {
    const sp = { id: 'sp1', key: 'ashScorchPriest', team: 'ash', row: 5, col: 5, isVeteran: true };
    const closeEnemy = { id: 'e1', key: 'snowYeti', team: 'snow', row: 5, col: 7, def: 1, currentHp: 8, maxHp: 8 };
    const outerEnemy = { id: 'e2', key: 'snowFrostArcher', team: 'snow', row: 5, col: 9, def: 1, currentHp: 7, maxHp: 7 };
    const gs = {
      pieces: [sp, closeEnemy, outerEnemy],
      debuffs: [],
      unstableGrounds: []
    };

    ScorchPriestUnit.abilities.FireStorm.effect(sp, { r: 5, c: 7 }, gs);

    assert.equal(closeEnemy.currentHp, 5);
    assert.equal(outerEnemy.currentHp, 4);
    assert.equal(getEffectiveDefense(closeEnemy, gs), 0);
    assert.equal(gs.unstableGrounds.length, 1);
    assert.equal(gs.unstableGrounds[0].row, 5);
    assert.equal(gs.unstableGrounds[0].col, 7);
    assert.equal(gs.unstableGrounds[0].creatorTeam, 'ash');
    assert.equal(gs.unstableGrounds[0].duration, FIRE_STORM_VALUES.hazardDuration);
  });

  // SECTION: HEAT WAVE TESTS
  it('Heat Wave scorches -0.3 DEF on ranged attack and burns adjacent enemies at end of turn', () => {
    const sp = {
      id: 'sp1',
      key: 'ashScorchPriest',
      team: 'ash',
      row: 5,
      col: 5,
      strength: 2.5,
      range: 3.2,
      def: 1,
      currentHp: 7,
      maxHp: 7,
      isVeteranHeartOfTheInferno: true
    };
    const enemy = {
      id: 'e1',
      key: 'snowYeti',
      team: 'snow',
      row: 5,
      col: 6,
      def: 1,
      currentHp: 10,
      maxHp: 10
    };
    const gs = {
      gameStarted: true,
      currentTurn: 'ash',
      pieces: [sp, enemy],
      debuffs: [],
      temporaryBoosts: [],
      markedPieces: [],
      shields: [],
      shrines: [],
      specialTerrains: [],
      unstableGrounds: [],
      voidSquares: [],
      glacialWalls: [],
      factionPassives: { snow: { territory: {}, ascension: {} }, ash: { territory: {}, ascension: {} } },
      animations: []
    };

    movePiece(sp, 5, 6, false, gs);
    assert.equal(getEffectiveDefense(enemy, gs), 0.7);

    gs.currentTurn = 'snow';
    const hpBeforeBurn = enemy.currentHp;
    switchTurn(gs);
    assert.equal(enemy.currentHp, Math.round((hpBeforeBurn - 1.0) * 10) / 10);
  });

  // SECTION: ASCENSION TESTS
  it('executes Ember Blessing and Wildfire ascension paths', () => {
    assert.equal(ASCENSION_CHOICES.ashScorchPriest.A.key, 'EmberBlessing');
    assert.equal(ASCENSION_CHOICES.ashScorchPriest.B.key, 'Wildfire');

    const gsA = {
      pendingAscension: { sacrificedPieceId: 'sp1', sacrificedPieceKey: 'ashScorchPriest', team: 'ash' },
      pieces: [
        { id: 'sp1', key: 'ashScorchPriest', team: 'ash', strength: 2.5, range: 3.2, currentHp: 7 },
        { id: 'at1', key: 'ashAshTyrant', team: 'ash', strength: 5, range: 1.5, currentHp: 12 },
        { id: 'ms1', key: 'ashMagmaShaper', team: 'ash', strength: 2, range: 3, currentHp: 8 },
        { id: 'mp1', key: 'ashMagmaProwler', team: 'ash', strength: 3, range: 1, currentHp: 8 }
      ],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsA, 'PathA');
    assert.equal(gsA.pieces[1].strength, 5.5);
    assert.equal(gsA.pieces[2].strength, 2.5);
    assert.equal(gsA.pieces[3].strength, 3);

    const gsB = {
      pendingAscension: { sacrificedPieceId: 'sp1', sacrificedPieceKey: 'ashScorchPriest', team: 'ash' },
      pieces: [],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsB, 'PathB');
    assert.equal(gsB.factionPassives.ash.ascension.wildfire, true);
  });
});
