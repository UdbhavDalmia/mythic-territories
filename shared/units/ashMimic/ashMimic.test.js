import { BASE_ROSTERS } from '../registry.js';
// SECTION: IMPORTS
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AshMimicUnit } from './index.js';
import { ASCENSION_CHOICES, PASSIVE_DESCRIPTIONS, PIECE_TYPES } from '../../constants.js';
import { executeAscensionChoice } from '../../ascension.js';
import { computeCombatDamage, getEffectiveAgility, getSynergyTier } from '../../utils.js';
import { handlePieceCapture, createPiece, initGame, switchTurn } from '../../logic.js';

// SECTION: REGISTRATION TESTS
describe('Ash Mimic Unit (ashAshMimic)', () => {
  it('registers with key ashAshMimic, name Ash Mimic, and Tier-1 Shaper', () => {
    assert.equal(AshMimicUnit.key, 'ashAshMimic');
    assert.equal(AshMimicUnit.name, 'Ash Mimic');
    assert.equal(getSynergyTier({ key: 'ashAshMimic' }), 'light');
    assert.ok(PASSIVE_DESCRIPTIONS.ashAshMimic);
    assert.deepEqual(PIECE_TYPES.ashAshMimic.stats, {
      hp: 7,
      def: 1.5,
      strength: 2.5,
      range: 1.5,
      agility: 2.4,
      control: 0.5
    });
    assert.ok(BASE_ROSTERS.ash.includes('ashAshMimic'));
  });

  // SECTION: SHADOW PROJECTION TESTS
  it('Shadow Projection spawns an Ash Clone (3 HP, 1 Def; 4 HP, 1.5 Def Veteran) that marches toward enemies', () => {
    const gs = {};
    initGame(gs);
    const mimic = createPiece(3, 3, 'ashAshMimic', 'ash', gs);
    const enemy = gs.pieces.find((p) => p.team === 'snow');
    assert.ok(mimic && enemy);

    mimic.row = 3;
    mimic.col = 3;
    mimic.isVeteran = true;
    enemy.row = 6;
    enemy.col = 6;
    gs.pieces = [mimic, enemy];

    const clone = AshMimicUnit.abilities.ShadowProjection.effect(mimic, { r: 4, c: 4 }, gs);
    assert.equal(clone.key, 'ashAshClone');
    assert.equal(clone.currentHp, 4);
    assert.equal(clone.def, 1.5);
    assert.equal(clone.cloneTurns, 4);
    assert.equal(clone.backfireDamage, 1.5);

    enemy.currentHp = 10;
    gs.currentTurn = 'snow';
    switchTurn(gs);
    assert.equal(clone.row, 5);
    assert.equal(clone.col, 5);
    assert.equal(enemy.currentHp, 9);
  });

  // SECTION: BACKFIRE TESTS
  it('Backfire Roots the attacker for 1 turn and deals burn damage when Clone is destroyed', () => {
    const clone = {
      id: 'c1',
      key: 'ashAshClone',
      team: 'ash',
      row: 5,
      col: 5,
      currentHp: 0,
      maxHp: 2,
      backfireDamage: 1.0
    };
    const attacker = { id: 's1', key: 'snowIcebladeDuelist', team: 'snow', row: 5, col: 4, currentHp: 7, maxHp: 7 };
    const gs = {
      pieces: [clone, attacker],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } },
      ashTerritory: new Set(),
      snowTerritory: new Set(),
      territoryCaptureTurn: {}
    };

    handlePieceCapture(clone, attacker, gs);
    assert.equal(attacker.currentHp, 6);
    assert.equal(attacker.isDazed, true);
    assert.equal(attacker.dazedFor, 1);
  });

  // SECTION: ASCENSION TESTS
  it('executes PhantomVanguard and Smokescreen ascension paths', () => {
    assert.equal(ASCENSION_CHOICES.ashAshMimic.A.key, 'PhantomVanguard');
    assert.equal(ASCENSION_CHOICES.ashAshMimic.B.key, 'Smokescreen');

    const gsA = {
      pendingAscension: { sacrificedPieceId: 'am1', sacrificedPieceKey: 'ashAshMimic', role: 'Shaper', team: 'ash' },
      pieces: [],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsA, 'PathA');
    assert.equal(gsA.factionPassives.ash.ascension.phantomVanguard, true);

    const tier1Ash = { id: 'a1', key: 'ashAshblade', team: 'ash', agility: 2.5 };
    assert.equal(getEffectiveAgility(tier1Ash, gsA), 2.8);

    const gsB = {
      pendingAscension: { sacrificedPieceId: 'am1', sacrificedPieceKey: 'ashAshMimic', role: 'Shaper', team: 'ash' },
      pieces: [],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsB, 'PathB');
    assert.equal(gsB.factionPassives.ash.ascension.smokescreen, true);

    const rangedAttacker = { id: 's1', key: 'snowFrostArcher', team: 'snow', strength: 2, range: 3.2, row: 0, col: 0 };
    const ashTarget = { id: 'a2', key: 'ashAshblade', team: 'ash', def: 0, currentHp: 6, maxHp: 6, row: 0, col: 3 };
    assert.equal(computeCombatDamage(rangedAttacker, ashTarget, gsB), 1.5);
  });
});
