import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GlacialBruteUnit, CHAIN_OF_DEATH_VALUES } from './index.js';
import { ASCENSION_CHOICES, PIECE_TYPES, TEAM_PIECES } from '../../constants.js';
import { executeAscensionChoice } from '../../ascension.js';

describe('Glacial Brute Unit (snowGlacialBrute)', () => {
  it('registers with key snowGlacialBrute, name Glacial Brute, and updated stats', () => {
    assert.equal(GlacialBruteUnit.key, 'snowGlacialBrute');
    assert.equal(GlacialBruteUnit.name, 'Glacial Brute');
    assert.equal(GlacialBruteUnit.role, 'Warrior');
    assert.deepEqual(PIECE_TYPES.snowGlacialBrute.stats, {
      hp: 10,
      def: 2,
      strength: 3.5,
      range: 1.5,
      agility: 1.5,
      control: 0.7
    });
    assert.equal(TEAM_PIECES.snow.Warrior, 'snowGlacialBrute');
  });

  it('Chain of Death pulls target 1 tile, deals 1.5 damage, and Dazes for 1 turn', () => {
    const brute = { id: 'gb1', key: 'snowGlacialBrute', team: 'snow', row: 4, col: 4, currentHp: 10, maxHp: 10 };
    const enemy = { id: 'e1', key: 'ashAshStrider', team: 'ash', row: 4, col: 7, currentHp: 6, maxHp: 6 };
    const gs = { pieces: [brute, enemy] };

    GlacialBruteUnit.abilities.ChainOfDeath.effect(brute, { r: 4, c: 7 }, gs);

    assert.equal(enemy.currentHp, 6 - CHAIN_OF_DEATH_VALUES.damage);
    assert.equal(enemy.row, 4);
    assert.equal(enemy.col, 5.35);
    assert.equal(enemy.isDazed, true);
    assert.equal(enemy.dazedFor, 1);
  });

  it('executes Frostforged Armor and Shattered Guard ascension paths', () => {
    assert.equal(ASCENSION_CHOICES.snowGlacialBrute.A.key, 'FrostforgedArmor');
    assert.equal(ASCENSION_CHOICES.snowGlacialBrute.B.key, 'ShatteredGuard');

    const gsA = {
      pendingAscension: { sacrificedPieceId: 'gb1', sacrificedPieceKey: 'snowGlacialBrute', role: 'Warrior', team: 'snow' },
      pieces: [
        { id: 'gb1', key: 'snowGlacialBrute', team: 'snow', def: 2, currentHp: 10 },
        { id: 'iw1', key: 'snowIceWeaver', team: 'snow', def: 1, currentHp: 8 },
        { id: 'gm1', key: 'snowGlacialMage', team: 'snow', def: 2, currentHp: 7 },
        { id: 'fl1', key: 'snowFrostLord', team: 'snow', def: 3, currentHp: 13 }
      ],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsA, 'PathA');
    assert.equal(gsA.pieces[1].def, 2);
    assert.equal(gsA.pieces[2].def, 3);
    assert.equal(gsA.pieces[3].def, 3);

    const gsB = {
      pendingAscension: { sacrificedPieceId: 'gb1', sacrificedPieceKey: 'snowGlacialBrute', role: 'Warrior', team: 'snow' },
      pieces: [],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsB, 'PathB');
    assert.equal(gsB.factionPassives.snow.ascension.shatteredGuard, true);
  });
});
