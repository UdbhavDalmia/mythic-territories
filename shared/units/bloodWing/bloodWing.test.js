import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BloodWingUnit } from './index.js';
import { ASCENSION_CHOICES, PASSIVE_DESCRIPTIONS, PIECE_TYPES, SHAPES } from '../../constants.js';
import { executeAscensionChoice } from '../../ascension.js';
import { getSynergyTier } from '../../utils.js';
import { initGame, switchTurn } from '../../logic.js';

describe('Blood Wing Unit (ashBloodWing)', () => {
  it('registers with key ashBloodWing, name Blood Wing, and Tier-1 Brawler slot', () => {
    assert.equal(BloodWingUnit.key, 'ashBloodWing');
    assert.equal(BloodWingUnit.name, 'Blood Wing');
    assert.equal(getSynergyTier({ key: 'ashBloodWing' }), 'light');
    assert.ok(PASSIVE_DESCRIPTIONS.ashBloodWing);
    assert.deepEqual(PIECE_TYPES.ashBloodWing.stats, {
      hp: 6,
      def: 1,
      strength: 2,
      range: 1.5,
      agility: 2.6,
      control: 0.3
    });
    assert.ok(SHAPES.topLayout.some(([r, c, k]) => r === 2 && c === 7 && k === 'ashBloodWing'));
  });

  it('Coiled Strike charges after 2 non-attacking turns and grants +1.0 range', () => {
    const gs = {};
    initGame(gs);
    const reaver = gs.pieces.find((p) => p.key === 'ashBloodWing');
    assert.ok(reaver);
    assert.equal(reaver.coiledCharges || 0, 0);

    // 1st Ash turn without attacking
    switchTurn(gs); // snow -> ash
    switchTurn(gs); // ash -> snow
    assert.equal(reaver.coiledCharges, 1);
    assert.equal(BloodWingUnit.handlers.getDynamicStats(reaver), null);

    // 2nd Ash turn without attacking -> Coiled Strike ready
    switchTurn(gs); // snow -> ash
    switchTurn(gs); // ash -> snow
    assert.equal(reaver.coiledCharges, 2);
    assert.deepEqual(BloodWingUnit.handlers.getDynamicStats(reaver), { rangeBonus: 1.0 });
  });

  it('Cinder Swarm damages enemies in a 2.5-tile line and heals per enemy hit', () => {
    const reaver = { id: 'ar1', key: 'ashBloodWing', team: 'ash', row: 3, col: 3, currentHp: 4, maxHp: 6, isVeteran: true };
    const e1 = { id: 'e1', key: 'snowYeti', team: 'snow', row: 3, col: 4, currentHp: 11, maxHp: 11 };
    const e2 = { id: 'e2', key: 'snowFrostArcher', team: 'snow', row: 3, col: 5, currentHp: 7, maxHp: 7 };
    const gs = { pieces: [reaver, e1, e2], boardRows: 10, boardCols: 10 };

    const res = BloodWingUnit.abilities.CinderSwarm.effect(reaver, { r: 3, c: 5 }, gs);
    assert.equal(res.hits, 2);
    assert.equal(e1.currentHp, 9); // 11 - 2.0 (Veteran)
    assert.equal(e2.currentHp, 5); // 7 - 2.0 (Veteran)
    assert.equal(reaver.currentHp, 5.6); // 4 + 2 * 0.8
  });

  it('executes NightLunge and SiphoningEmbers ascension paths', () => {
    assert.equal(ASCENSION_CHOICES.ashBloodWing.A.key, 'NightLunge');
    assert.equal(ASCENSION_CHOICES.ashBloodWing.B.key, 'SiphoningEmbers');

    const gsA = {
      pendingAscension: { sacrificedPieceId: 'ar1', sacrificedPieceKey: 'ashBloodWing', role: 'Brawler', team: 'ash' },
      pieces: [],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsA, 'PathA');
    assert.equal(gsA.factionPassives.ash.ascension.nightLunge, true);

    const gsB = {
      pendingAscension: { sacrificedPieceId: 'ar1', sacrificedPieceKey: 'ashBloodWing', role: 'Brawler', team: 'ash' },
      pieces: [],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsB, 'PathB');
    assert.equal(gsB.factionPassives.ash.ascension.siphoningEmbers, true);
  });
});
