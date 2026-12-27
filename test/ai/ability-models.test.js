import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../shared/constants.js';
import { ABILITY_MODELS, getAbilityModel, FALLBACK_ABILITY_MODEL } from '../../shared/ai/abilityModels.js';

describe('AI ability models', () => {
  it('has an explicit model for every ability in C.ABILITIES', () => {
    const missing = Object.keys(C.ABILITIES).filter((k) => !Object.prototype.hasOwnProperty.call(ABILITY_MODELS, k));
    assert.deepEqual(missing, []);
  });

  it('returns fallback model for unknown ability keys without throwing', () => {
    const m = getAbilityModel('__UnknownAbilityKeyForTest__');
    assert.equal(m, FALLBACK_ABILITY_MODEL);
  });
});
