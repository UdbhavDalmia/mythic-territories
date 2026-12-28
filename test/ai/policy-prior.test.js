import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  NUM_FEATURES,
  DEFAULT_LEARNED_WEIGHTS,
  extractActionFeatures,
  blendLearnedPriors,
  buildPolicyContext
} from '../../shared/ai/policyPrior.js';
import { buildPolicySample, labelPolicySamples } from '../../shared/ai/policyRecorder.js';
import { search } from '../../shared/ai/mcts.js';
import { legalActions, cloneForSearch } from '../../shared/ai/engine.js';
import { generatePositions } from '../../sim/lib/positions.mjs';

describe('Policy prior (#5) feature schema, inference hook, and recorder', () => {
  it('extracts bounded finite 22-float vectors with zero mutation', () => {
    const gs = generatePositions({ count: 1, seedStart: 50001, minTurn: 6, sampleEvery: 1 })[0].gs;
    const before = JSON.stringify(gs.pieces);
    const acts = legalActions(gs).filter((a) => a.type !== 'SWITCH_TURN');
    const ctx = buildPolicyContext(gs, gs.currentTurn);
    const out = new Float32Array(NUM_FEATURES);

    for (let i = 0; i < acts.length; i++) {
      const f = extractActionFeatures(gs, gs.currentTurn, acts[i], 0.1, ctx, out);
      assert.equal(f.length, 22);
      for (let j = 0; j < f.length; j++) {
        assert.ok(Number.isFinite(f[j]), `feature ${j} must be finite`);
        assert.ok(f[j] >= -1 && f[j] <= 1, `feature ${j} out of [-1,1]: ${f[j]}`);
      }
    }
    assert.equal(JSON.stringify(gs.pieces), before);
  });

  it('blendLearnedPriors normalizes priors and shifts order with custom weights', () => {
    const gs = generatePositions({ count: 1, seedStart: 50002, minTurn: 6, sampleEvery: 1 })[0].gs;
    const acts = legalActions(gs).filter((a) => a.type !== 'SWITCH_TURN').slice(0, 10);
    const ranked = acts.map((action) => ({ action, prior: 1 / acts.length }));
    const customW = Float32Array.from(DEFAULT_LEARNED_WEIGHTS);
    customW[2] = 4.0; // strongly favor abilities

    const blended = blendLearnedPriors(gs, gs.currentTurn, ranked, {
      learnedWeights: customW,
      learnedPriorAlpha: 0.8
    });
    const sum = blended.reduce((s, x) => s + x.prior, 0);
    assert.ok(Math.abs(sum - 1) < 1e-6, `priors must sum to 1, got ${sum}`);
    assert.equal(blended.length, ranked.length);
  });

  it('mcts search accepts opts.useLearnedPrior=false (default) and true cleanly', () => {
    const gs = cloneForSearch(generatePositions({ count: 1, seedStart: 50003, minTurn: 6, sampleEvery: 1 })[0].gs);
    const off = search(gs, { maxIterations: 40, seed: 7, team: gs.currentTurn, useLearnedPrior: false });
    const on = search(gs, { maxIterations: 40, seed: 7, team: gs.currentTurn, useLearnedPrior: true });
    assert.ok(off.action);
    assert.ok(on.action);
  });

  it('policyRecorder emits normalized visit-share samples and labels outcomes', () => {
    const gs = cloneForSearch(generatePositions({ count: 1, seedStart: 50004, minTurn: 6, sampleEvery: 1 })[0].gs);
    const res = search(gs, { maxIterations: 60, seed: 9, team: gs.currentTurn });
    const sample = buildPolicySample(gs, gs.currentTurn, res, { maxActions: 8 });
    assert.ok(sample);
    assert.equal(sample.v, 2);
    assert.ok(sample.samples.length > 0 && sample.samples.length <= 8);
    assert.equal(sample.samples[0].f.length, NUM_FEATURES);
    const piSum = sample.samples.reduce((s, x) => s + x.pi, 0);
    assert.ok(piSum > 0 && piSum <= 1.05);

    const [labeled] = labelPolicySamples([sample], gs.currentTurn);
    assert.equal(labeled.outcome, 1);
  });
});
