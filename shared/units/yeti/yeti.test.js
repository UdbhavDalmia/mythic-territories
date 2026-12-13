import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { YetiUnit, GROUND_STOMP_VALUES } from './index.js';
import { ASCENSION_CHOICES, PIECE_TYPES, TEAM_PIECES } from '../../constants.js';
import { executeAscensionChoice } from '../../ascension.js';

describe('Yeti Unit (snowYeti)', () => {
  it('registers with key snowYeti, name Yeti, and Balanced Bruiser stats', () => {
    assert.equal(YetiUnit.key, 'snowYeti');
    assert.equal(YetiUnit.name, 'Yeti');
    assert.equal(YetiUnit.role, 'Brawler');
    assert.equal(PIECE_TYPES.snowYeti.name, 'Yeti');
    assert.deepEqual(PIECE_TYPES.snowYeti.stats, {
      hp: 11,
      def: 3,
      strength: 3.5,
      range: 1.5,
      agility: 1.3,
      control: 0.6
    });
    assert.equal(TEAM_PIECES.snow.Brawler, 'snowYeti');
  });

  it('Glacial Cleave damages target and adjacent enemies and applies Frostbite', () => {
    const yeti = { id: 'y1', key: 'snowYeti', team: 'snow', row: 4, col: 4, currentHp: 11, maxHp: 11 };
    const e1 = { id: 'e1', key: 'ashAshStrider', team: 'ash', row: 4, col: 5, currentHp: 6, maxHp: 6 };
    const e2 = { id: 'e2', key: 'ashCinderScout', team: 'ash', row: 5, col: 5, currentHp: 5, maxHp: 5 };
    const farEnemy = { id: 'e3', key: 'ashMagmaShaper', team: 'ash', row: 7, col: 7, currentHp: 7, maxHp: 7 };
    const gs = { pieces: [yeti, e1, e2, farEnemy], debuffs: [] };

    YetiUnit.abilities.GroundStomp.effect(yeti, { r: 4, c: 5 }, gs);

    assert.equal(e1.currentHp, 6 - GROUND_STOMP_VALUES.damage);
    assert.equal(e2.currentHp, 5 - GROUND_STOMP_VALUES.damage);
    assert.equal(farEnemy.currentHp, 7);
    assert.equal(gs.debuffs.some((d) => d.pieceId === 'e1' && d.type === 'frostbite'), true);
    assert.equal(gs.debuffs.some((d) => d.pieceId === 'e2' && d.type === 'frostbite'), true);
  });

  it('executes Avalanche Vanguard and Brittle Impact ascension paths', () => {
    assert.equal(ASCENSION_CHOICES.snowYeti.A.key, 'AvalancheVanguard');
    assert.equal(ASCENSION_CHOICES.snowYeti.B.key, 'BrittleImpact');

    const gsA = {
      pendingAscension: { sacrificedPieceId: 'y1', sacrificedPieceKey: 'snowYeti', role: 'Brawler', team: 'snow' },
      pieces: [
        { id: 'y1', key: 'snowYeti', team: 'snow', currentHp: 11, maxHp: 11, strength: 3.5, range: 1.5 },
        { id: 'fl', key: 'snowFrostLord', team: 'snow', currentHp: 12, maxHp: 12, strength: 4.5, range: 1.5 },
        { id: 'gm', key: 'snowGlacialMage', team: 'snow', currentHp: 7, maxHp: 7, strength: 2.5, range: 3.5 }
      ],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsA, 'PathA');
    assert.equal(gsA.pieces[1].maxHp, 13);
    assert.equal(gsA.pieces[1].strength, 5);
    assert.equal(gsA.pieces[2].maxHp, 7);

    const gsB = {
      pendingAscension: { sacrificedPieceId: 'y1', sacrificedPieceKey: 'snowYeti', role: 'Brawler', team: 'snow' },
      pieces: [],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsB, 'PathB');
    assert.equal(gsB.factionPassives.snow.ascension.brittleImpact, true);
  });
});
