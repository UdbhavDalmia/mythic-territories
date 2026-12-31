import { BASE_ROSTERS } from '../registry.js';
// SECTION: IMPORTS
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ObsidianBinderUnit, MOLTEN_TETHER_VALUES } from './index.js';
import { ASCENSION_CHOICES, PIECE_TYPES } from '../../constants.js';
import { executeAscensionChoice } from '../../ascension.js';
import { computeCombatDamage, getEffectiveAgility, getSynergyTier } from '../../utils.js';
import { handlePieceCapture } from '../../logic.js';

// SECTION: REGISTRATION TESTS
describe('Obsidian Binder Unit (ashObsidianBinder)', () => {
  it('registers with key ashObsidianBinder, name Obsidian Binder, T3 Mage, and no passive', () => {
    assert.equal(ObsidianBinderUnit.key, 'ashObsidianBinder');
    assert.equal(ObsidianBinderUnit.name, 'Obsidian Binder');
    assert.equal(ObsidianBinderUnit.passiveDescription, null);
    assert.equal(getSynergyTier({ key: 'ashObsidianBinder' }), 'apex');
    assert.deepEqual(PIECE_TYPES.ashObsidianBinder.stats, {
      hp: 8.5,
      def: 2,
      strength: 2.5,
      range: 2.5,
      agility: 1.5,
      control: 0.8
    });
    assert.ok(BASE_ROSTERS.ash.includes('ashObsidianBinder'));
  });

  // SECTION: MOLTEN TETHER TESTS
  it('Molten Tether pulls enemies toward midpoint, collides them for damage + Daze, and slows Agility', () => {
    const ob = { id: 'ob1', key: 'ashObsidianBinder', team: 'ash', row: 2, col: 2, isVeteran: false };
    const e1 = { id: 'e1', key: 'snowIcebladeDuelist', team: 'snow', row: 4, col: 2, agility: 1.5, currentHp: 9, maxHp: 9 };
    const e2 = { id: 'e2', key: 'snowFrostArcher', team: 'snow', row: 4, col: 4, agility: 1.5, currentHp: 7, maxHp: 7 };
    const gs = { pieces: [ob, e1, e2], boardRows: 10, boardCols: 10 };

    const res = ObsidianBinderUnit.abilities.MoltenTether.effect(ob, { r: 4, c: 2 }, gs);
    assert.ok(res);
    assert.equal(res.unitAId, 'e1');
    assert.equal(res.unitBId, 'e2');
    assert.equal(e1.col, 3);
    assert.equal(e2.col, 4);
    assert.equal(e1.currentHp, 7.5);
    assert.equal(e2.currentHp, 5.5);
    assert.equal(e1.isDazed, true);
    assert.equal(e1.dazedFor, 1);
    assert.equal(e2.isDazed, true);
    assert.equal(e2.dazedFor, 1);
    assert.equal(gs.moltenTethers.length, 1);
    assert.equal(gs.moltenTethers[0].echoRatio, MOLTEN_TETHER_VALUES.echoRatio);
    assert.equal(getEffectiveAgility(e1, gs), 1.0);
  });

  it('Molten Tether cannot pull Yeti, keeping it unmoved and Daze-immune while still tethering and slowing Agility', () => {
    const ob = { id: 'ob1', key: 'ashObsidianBinder', team: 'ash', row: 2, col: 2, isVeteran: false };
    const yeti = { id: 'y1', key: 'snowYeti', team: 'snow', row: 4, col: 2, agility: 1.5, currentHp: 11, maxHp: 11 };
    const archer = { id: 'a1', key: 'snowFrostArcher', team: 'snow', row: 4, col: 4, agility: 1.5, currentHp: 7, maxHp: 7 };
    const gs = { pieces: [ob, yeti, archer], boardRows: 10, boardCols: 10 };

    const res = ObsidianBinderUnit.abilities.MoltenTether.effect(ob, { r: 4, c: 2 }, gs);
    assert.ok(res);
    assert.equal(yeti.col, 2); // Yeti is pull-immune
    assert.equal(archer.col, 3); // Partner still gets pulled
    assert.equal(yeti.currentHp, 9.5);
    assert.equal(archer.currentHp, 5.5);
    assert.equal(Boolean(yeti.isDazed), false); // Yeti is immune to Daze
    assert.equal(archer.isDazed, true);
    assert.equal(getEffectiveAgility(yeti, gs), 1.0);
  });

  // SECTION: CHAIN SNAP TESTS
  it('Chain Snap deals 2.0 damage and Roots the surviving partner when a tethered unit dies', () => {
    const ob = { id: 'ob1', key: 'ashObsidianBinder', team: 'ash', row: 0, col: 6 };
    const e1 = { id: 'e1', key: 'snowYeti', team: 'snow', row: 4, col: 2, currentHp: 0, maxHp: 11 };
    const e2 = { id: 'e2', key: 'snowFrostArcher', team: 'snow', row: 4, col: 3, currentHp: 7, maxHp: 7 };
    const gs = {
      pieces: [ob, e1, e2],
      moltenTethers: [{ casterId: 'ob1', team: 'ash', unitAId: 'e1', unitBId: 'e2', duration: 2, echoRatio: 0.5 }],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } },
      ashTerritory: new Set(),
      snowTerritory: new Set(),
      territoryCaptureTurn: {}
    };

    handlePieceCapture(e1, ob, gs);
    assert.equal(e2.currentHp, 5);
    assert.equal(e2.isRooted, true);
    assert.equal(e2.rootedFor, 1);
    assert.equal(gs.moltenTethers.length, 0);
  });

  // SECTION: ASCENSION TESTS
  it('executes SharedAgony and IronShackles ascension paths', () => {
    assert.equal(ASCENSION_CHOICES.ashObsidianBinder.A.key, 'SharedAgony');
    assert.equal(ASCENSION_CHOICES.ashObsidianBinder.B.key, 'IronShackles');

    const gsA = {
      pendingAscension: { sacrificedPieceId: 'ob1', sacrificedPieceKey: 'ashObsidianBinder', role: 'Mage', team: 'ash' },
      pieces: [],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsA, 'PathA');
    assert.equal(gsA.factionPassives.ash.ascension.sharedAgony, true);

    const gsB = {
      pendingAscension: { sacrificedPieceId: 'ob1', sacrificedPieceKey: 'ashObsidianBinder', role: 'Mage', team: 'ash' },
      pieces: [],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsB, 'PathB');
    assert.equal(gsB.factionPassives.ash.ascension.ironShackles, true);

    const attacker = { id: 'a1', key: 'ashAshblade', team: 'ash', strength: 2, row: 3, col: 3 };
    const tetheredTarget = { id: 's1', key: 'snowYeti', team: 'snow', def: 0, currentHp: 11, maxHp: 11, row: 3, col: 4 };
    gsB.moltenTethers = [{ unitAId: 's1', unitBId: 'ob1', duration: 2 }];
    assert.equal(computeCombatDamage(attacker, tetheredTarget, gsB), 2.5);
  });
});
