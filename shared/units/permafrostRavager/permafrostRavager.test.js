import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PermafrostRavagerUnit } from './index.js';
import { ASCENSION_CHOICES, PIECE_TYPES, TEAM_PIECES } from '../../constants.js';
import { executeAscensionChoice } from '../../ascension.js';

describe('Permafrost Ravager Unit (snowPermafrostRavager)', () => {
  it('registers with key snowPermafrostRavager, name Permafrost Ravager, and Ravager stats', () => {
    assert.equal(PermafrostRavagerUnit.key, 'snowPermafrostRavager');
    assert.equal(PermafrostRavagerUnit.name, 'Permafrost Ravager');
    assert.equal(PermafrostRavagerUnit.role, 'Striker');
    assert.deepEqual(PIECE_TYPES.snowPermafrostRavager.stats, {
      hp: 9,
      def: 2,
      strength: 3.5,
      range: 1.5,
      agility: 1.4,
      control: 0.8
    });
    assert.equal(TEAM_PIECES.snow.Striker, 'snowPermafrostRavager');
  });

  it('Avalanche Charge smashes walls, moves to target, deals 2 damage and knocks enemies aside', () => {
    const ravager = { id: 'pr1', key: 'snowPermafrostRavager', team: 'snow', row: 4, col: 2, currentHp: 9, maxHp: 9 };
    const enemy = { id: 'e1', key: 'ashAshTyrant', team: 'ash', row: 4, col: 4, def: 3, currentHp: 12, maxHp: 12 };
    const gs = {
      pieces: [ravager, enemy],
      glacialWalls: [{ row: 4, col: 3 }],
      obsidianPillars: [{ row: 4, col: 3.5 }]
    };

    PermafrostRavagerUnit.abilities.AvalancheCharge.effect(ravager, { r: 4, c: 5 }, gs);

    assert.equal(ravager.row, 4);
    assert.equal(ravager.col, 5);
    assert.equal(gs.glacialWalls.length, 0);
    assert.equal(gs.obsidianPillars.length, 0);
    assert.equal(enemy.currentHp, 10);
    assert.notEqual(enemy.row, 4);
  });

  it('executes Frozen Fangs and Armor Shred ascension paths', () => {
    assert.equal(ASCENSION_CHOICES.snowPermafrostRavager.A.key, 'FrozenFangs');
    assert.equal(ASCENSION_CHOICES.snowPermafrostRavager.B.key, 'ArmorShred');

    const gsA = {
      pendingAscension: { sacrificedPieceId: 'pr1', sacrificedPieceKey: 'snowPermafrostRavager', role: 'Striker', team: 'snow' },
      pieces: [
        { id: 'pr1', key: 'snowPermafrostRavager', team: 'snow', range: 1.5, strength: 3.5, currentHp: 9 },
        { id: 'id1', key: 'snowIcebladeDuelist', team: 'snow', range: 1.5, strength: 2.5, currentHp: 7 },
        { id: 'sl1', key: 'snowSoulLinker', team: 'snow', range: 1.4, strength: 3, currentHp: 9 },
        { id: 'fl1', key: 'snowFrostLord', team: 'snow', range: 1.5, strength: 4.5, currentHp: 13 }
      ],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsA, 'PathA');
    assert.equal(gsA.pieces[1].strength, 3.0);
    assert.equal(gsA.pieces[2].strength, 3.5);
    assert.equal(gsA.pieces[3].strength, 4.5);

    const gsB = {
      pendingAscension: { sacrificedPieceId: 'pr1', sacrificedPieceKey: 'snowPermafrostRavager', role: 'Striker', team: 'snow' },
      pieces: [],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsB, 'PathB');
    assert.equal(gsB.factionPassives.snow.ascension.armorShred, true);
  });
});
