import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../shared/constants.js';
import * as Logic from '../../shared/logic.js';
import { legalActions } from '../../shared/ai/engine.js';
import { candidates, actionSig } from '../../shared/ai/candidates.js';
import { ABILITY_MODELS, getAbilityModel, FALLBACK_ABILITY_MODEL } from '../../shared/ai/abilityModels.js';

function makeInitialState() {
  const gs = { testMode: false, quiet: true };
  Logic.initGame(gs);
  return gs;
}

describe('candidates speed and abilityModels', () => {
  it('has an explicit model for every ability in C.ABILITIES', () => {
    const missing = Object.keys(C.ABILITIES).filter((k) => !Object.prototype.hasOwnProperty.call(ABILITY_MODELS, k));
    assert.deepEqual(missing, []);
  });

  it('returns fallback model for unknown ability keys without throwing', () => {
    const m = getAbilityModel('__UnknownAbilityKeyForTest__');
    assert.equal(m, FALLBACK_ABILITY_MODEL);
  });

  it('is pure and deterministic (does not mutate gs, same output across calls)', () => {
    const gs = makeInitialState();
    const before = JSON.stringify(gs.pieces.map((p) => [p.id, p.row, p.col, p.currentHp]));
    const acts = legalActions(gs);
    const r1 = candidates(gs, acts);
    const r2 = candidates(gs, acts);
    const after = JSON.stringify(gs.pieces.map((p) => [p.id, p.row, p.col, p.currentHp]));

    assert.equal(before, after);
    assert.deepEqual(
      r1.map((o) => actionSig(o.action)),
      r2.map((o) => actionSig(o.action))
    );
    assert.deepEqual(
      r1.map((o) => o.prior),
      r2.map((o) => o.prior)
    );
  });

  it('keeps priors normalized and within MAX_KEEP', () => {
    const gs = makeInitialState();
    const acts = legalActions(gs);
    const out = candidates(gs, acts);
    assert.ok(out.length > 0 && out.length <= 20);
    const sum = out.reduce((s, o) => s + o.prior, 0);
    assert.ok(Math.abs(sum - 1) < 1e-6);
    assert.ok(out.stats && typeof out.stats.ms === 'number');
  });
});
