import { BASE_ROSTERS } from '../registry.js';
// SECTION: IMPORTS
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BloodWingUnit } from './index.js';
import { ASCENSION_CHOICES, PASSIVE_DESCRIPTIONS, PIECE_TYPES } from '../../constants.js';
import { executeAscensionChoice } from '../../ascension.js';
import { getSynergyTier } from '../../utils.js';
import { initGame, switchTurn } from '../../logic.js';

// SECTION: REGISTRATION TESTS
describe('Blood Wing Unit (ashBloodWing)', () => {
  it('registers with key ashBloodWing, name Blood Wing, and Tier-1 Brawler', () => {
    assert.equal(BloodWingUnit.key, 'ashBloodWing');
    assert.equal(BloodWingUnit.name, 'Blood Wing');
    assert.equal(getSynergyTier({ key: 'ashBloodWing' }), 'light');
    assert.ok(PASSIVE_DESCRIPTIONS.ashBloodWing);
    assert.deepEqual(PIECE_TYPES.ashBloodWing.stats, {
      hp: 8.5,
      def: 1.5,
      strength: 2.5,
      range: 1.5,
      agility: 2.6,
      control: 0.4
    });
    assert.ok(BASE_ROSTERS.ash.includes('ashBloodWing'));
  });

  // SECTION: COILED STRIKE TESTS
  it('Coiled Strike charges after 2 non-attacking turns and grants +1.0 range', () => {
    const gs = {};
    initGame(gs);
    const reaver = gs.pieces.find((p) => p.key === 'ashBloodWing');
    assert.ok(reaver);
    assert.equal(reaver.coiledCharges || 0, 0);

    switchTurn(gs);
    switchTurn(gs);
    assert.equal(reaver.coiledCharges, 1);
    assert.equal(BloodWingUnit.handlers.getDynamicStats(reaver), null);

    switchTurn(gs);
    switchTurn(gs);
    assert.equal(reaver.coiledCharges, 2);
    assert.deepEqual(BloodWingUnit.handlers.getDynamicStats(reaver), { rangeBonus: 1.0 });
  });

  // SECTION: CINDER SWARM TESTS
  it('Cinder Swarm fires a wide piercing wave, dealing Veteran 2.5 dmg and healing per hit', () => {
    const reaver = { id: 'ar1', key: 'ashBloodWing', team: 'ash', row: 3, col: 3, currentHp: 4, maxHp: 8.5, isVeteran: true };
    const e1 = { id: 'e1', key: 'snowYeti', team: 'snow', row: 3, col: 4, currentHp: 11, maxHp: 11 };
    const e2 = { id: 'e2', key: 'snowFrostArcher', team: 'snow', row: 3, col: 5, currentHp: 7, maxHp: 7 };
    const gs = { pieces: [reaver, e1, e2], boardRows: 10, boardCols: 10 };

    const res = BloodWingUnit.abilities.CinderSwarm.effect(reaver, { r: 3, c: 5 }, gs);
    assert.equal(res.hits, 2);
    assert.equal(e1.currentHp, 8.5);
    assert.equal(e2.currentHp, 4.5);
    assert.equal(reaver.currentHp, 7);
  });

  // SECTION: ASCENSION TESTS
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

it('Cinder Swarm reduces leader damage and applies Quick reduction once per hit', () => {
  for (const battleFormat of ['quick', 'classic9']) {
    for (const isVeteran of [false, true]) {
      const wing = { team: 'ash', row: 3, col: 3, currentHp: 3, maxHp: 8.5, isVeteran };
      const lord = { team: 'snow', key: 'snowFrostLord', row: 3, col: 4, currentHp: 10 };
      const ally = { ...lord, col: 5, key: 'snowYeti' };
      const gs = { battleFormat, pieces: [wing, lord, ally] };
      BloodWingUnit.abilities.CinderSwarm.effect(wing, { r: 3, c: 5 }, gs);
      const damage = (battleFormat === 'quick' ? 1.5 : 2) + (isVeteran ? 0.5 : 0);
      assert.equal(ally.currentHp, 10 - damage);
      assert.equal(lord.currentHp, 10 - damage + 0.5);
      assert.equal(wing.currentHp, isVeteran ? 6 : 5);
    }
  }
});
