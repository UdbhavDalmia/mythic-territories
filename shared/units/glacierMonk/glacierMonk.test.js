// SECTION: IMPORTS
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GlacierMonkUnit, COUNTER_STANCE_VALUES } from './index.js';
import { ASCENSION_CHOICES, PIECE_TYPES, isRangedAttacker } from '../../constants.js';
import { getEffectiveDefense, getPieceAttackRadius, getPieceMoveRadius } from '../../utils.js';
import { executeAscensionChoice } from '../../ascension.js';

// SECTION: REGISTRATION TESTS
describe('Glacier Monk Unit (snowGlacierMonk)', () => {
  it('registers with key snowGlacierMonk, name Glacier Monk, melee Mystic stats', () => {
    assert.equal(GlacierMonkUnit.key, 'snowGlacierMonk');
    assert.equal(GlacierMonkUnit.name, 'Glacier Monk');
    assert.equal(isRangedAttacker('snowGlacierMonk'), false);
    assert.deepEqual(PIECE_TYPES.snowGlacierMonk.stats, {
      hp: 7.5,
      def: 1.5,
      strength: 2,
      range: 1.5,
      agility: 1.5,
      control: 0.7
    });
  });

  // SECTION: COUNTER-STANCE TESTS
  it('Counter-Stance grants +1.0 Defence, Steadfast, and Veteran heals 0.5 HP', () => {
    const monk = {
      id: 'gm1',
      key: 'snowGlacierMonk',
      team: 'snow',
      def: 1.5,
      currentHp: 5,
      maxHp: 6.5,
      isVeteran: true
    };
    const gs = { pieces: [monk] };

    GlacierMonkUnit.abilities.CounterStance.effect(monk, null, gs);

    assert.equal(monk.isCounterStance, true);
    assert.equal(monk.isSteadfast, true);
    assert.equal(monk.def, 2.5);
    assert.equal(monk.range, 2.5);
    assert.equal(isRangedAttacker(monk), true);
    assert.equal(getPieceAttackRadius(monk, gs), 2.1);
    assert.equal(monk.currentHp, 5.5);
    assert.equal(gs.counterStances[0].reflectDamage, COUNTER_STANCE_VALUES.veteranReflectDamage);

    GlacierMonkUnit.abilities.CounterStance.effect(monk, null, gs);
    assert.equal(monk.isCounterStance, false);
    assert.equal(monk.range, 1.5);
    assert.equal(isRangedAttacker(monk), false);
    assert.equal(getPieceAttackRadius(monk, gs), getPieceMoveRadius(monk, gs) - 0.1);
  });

  it('Broken Focus suppresses Counter-Stance Defence bonus when an enemy is within melee range', () => {
    const monk = { id: 'gm1', key: 'snowGlacierMonk', team: 'snow', row: 4, col: 4, def: 1.5, currentHp: 6.5, maxHp: 6.5 };
    const farEnemy = { id: 'a1', key: 'ashAshblade', team: 'ash', row: 4, col: 7, currentHp: 7, maxHp: 7 };
    const gs = { pieces: [monk, farEnemy] };
    GlacierMonkUnit.abilities.CounterStance.effect(monk, null, gs);
    assert.equal(getEffectiveDefense(monk, gs), 2.5);
    farEnemy.col = 5;
    assert.equal(getEffectiveDefense(monk, gs), 1.5);
  });

  // SECTION: ASCENSION TESTS
  it('executes Monastic Ward and Chi Resonance ascension paths', () => {
    assert.equal(ASCENSION_CHOICES.snowGlacierMonk.A.key, 'MonasticWard');
    assert.equal(ASCENSION_CHOICES.snowGlacierMonk.B.key, 'ChiResonance');

    const gsA = {
      pendingAscension: { sacrificedPieceId: 'gm1', sacrificedPieceKey: 'snowGlacierMonk', team: 'snow' },
      pieces: [
        { id: 'gm1', key: 'snowGlacierMonk', team: 'snow', def: 1.5, range: 1.5, currentHp: 7 },
        { id: 'fa1', key: 'snowFrostArcher', team: 'snow', def: 1, range: 3.2, currentHp: 7 },
        { id: 'fl1', key: 'snowFrostLord', team: 'snow', def: 3, range: 1.5, currentHp: 13 },
        { id: 'y1', key: 'snowYeti', team: 'snow', def: 3, range: 1.5, currentHp: 11 }
      ],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsA, 'PathA');
    assert.equal(gsA.pieces[1].def, 1.5);
    assert.equal(gsA.pieces[2].def, 3.5);
    assert.equal(gsA.pieces[3].def, 3);

    const gsB = {
      pendingAscension: { sacrificedPieceId: 'gm1', sacrificedPieceKey: 'snowGlacierMonk', team: 'snow' },
      pieces: [],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsB, 'PathB');
    assert.equal(gsB.factionPassives.snow.ascension.chiResonance, true);
  });
});
