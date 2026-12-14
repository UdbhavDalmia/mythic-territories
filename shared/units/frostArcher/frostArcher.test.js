import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FrostArcherUnit } from './index.js';
import { ASCENSION_CHOICES, PIECE_TYPES, TEAM_PIECES } from '../../constants.js';
import { executeAscensionChoice } from '../../ascension.js';

describe('Frost Archer Unit (snowFrostArcher)', () => {
  it('registers with key snowFrostArcher, name Frost Archer, and updated stats', () => {
    assert.equal(FrostArcherUnit.key, 'snowFrostArcher');
    assert.equal(FrostArcherUnit.name, 'Frost Archer');
    assert.equal(FrostArcherUnit.role, 'Priest');
    assert.deepEqual(PIECE_TYPES.snowFrostArcher.stats, {
      hp: 7,
      def: 1,
      strength: 2.5,
      range: 3.2,
      agility: 2,
      control: 0.9
    });
    assert.equal(TEAM_PIECES.snow.Priest, 'snowFrostArcher');
  });

  it('Frost Shower deals 4 base damage minus Def and sets Frost territory without pushing', () => {
    const sf = { id: 'sf1', key: 'snowFrostArcher', team: 'snow', row: 4, col: 2, currentHp: 7, maxHp: 7 };
    const e1 = { id: 'e1', key: 'ashAshStrider', team: 'ash', row: 4, col: 5, def: 1, currentHp: 6, maxHp: 6 };
    const e2 = { id: 'e2', key: 'ashMagmaShaper', team: 'ash', row: 5, col: 5, def: 2, currentHp: 7, maxHp: 7 };
    const territory = Array.from({ length: 10 }, () => Array(10).fill(null));
    const gs = { pieces: [sf, e1, e2], territory };

    FrostArcherUnit.abilities.FrostShower.effect(sf, { r: 4, c: 5 }, gs);

    assert.equal(e1.currentHp, 3); // 6 - (4 - 1)
    assert.equal(e1.col, 5); // no pushback
    assert.equal(e2.currentHp, 5); // 7 - (4 - 2)
    assert.equal(e2.row, 5); // no pushback
    assert.equal(e2.col, 5); // no pushback
    assert.equal(territory[4][5], 'snow');
  });

  it('executes Tailwind of Winter and Biting Crosswind ascension paths', () => {
    assert.equal(ASCENSION_CHOICES.snowFrostArcher.A.key, 'TailwindOfWinter');
    assert.equal(ASCENSION_CHOICES.snowFrostArcher.B.key, 'BitingCrosswind');

    const gsA = {
      pendingAscension: { sacrificedPieceId: 'sf1', sacrificedPieceKey: 'snowFrostArcher', role: 'Priest', team: 'snow' },
      pieces: [
        { id: 'sf1', key: 'snowFrostArcher', team: 'snow', range: 3.2, agility: 2, currentHp: 7 },
        { id: 'gm1', key: 'snowGlacialMage', team: 'snow', range: 3.5, agility: 1.4, currentHp: 7 },
        { id: 'fl1', key: 'snowFrostLord', team: 'snow', range: 1.5, agility: 1.8, currentHp: 13 },
        { id: 'y1', key: 'snowYeti', team: 'snow', range: 1.5, agility: 1.3, currentHp: 11 }
      ],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsA, 'PathA');
    assert.equal(gsA.pieces[1].agility, 1.7);
    assert.equal(gsA.pieces[1].range, 4.0);
    assert.equal(gsA.pieces[2].agility, 1.8); // Frost Lord excluded
    assert.equal(gsA.pieces[3].agility, 1.3); // Melee excluded

    const gsB = {
      pendingAscension: { sacrificedPieceId: 'sf1', sacrificedPieceKey: 'snowFrostArcher', role: 'Priest', team: 'snow' },
      pieces: [],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsB, 'PathB');
    assert.equal(gsB.factionPassives.snow.ascension.bitingCrosswind, true);
  });
});
