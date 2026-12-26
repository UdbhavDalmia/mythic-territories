import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, resolveBudget } from '../../shared/ai/levels.js';

describe('P4c: levels and budget cap (shared/ai/levels.js)', () => {
  it('defines easy, normal, and hard with required fields and exact timeMs', () => {
    assert.equal(LEVELS.easy.timeMs, 300);
    assert.equal(LEVELS.normal.timeMs, 1000);
    assert.equal(LEVELS.hard.timeMs, 3000);
    for (const key of ['easy', 'normal', 'hard']) {
      const cfg = LEVELS[key];
      assert.equal(typeof cfg.maxIterations, 'number');
      assert.equal(typeof cfg.cPuct, 'number');
      assert.ok(cfg.widening && typeof cfg.widening.w0 === 'number');
      assert.ok(cfg.leafMode === 'static' || cfg.leafMode === 'rollout');
      assert.equal(typeof cfg.rolloutDepth, 'number');
      assert.equal(typeof cfg.noise, 'number');
      assert.equal(typeof cfg.useShrinePlanning, 'boolean');
      assert.equal(cfg.clockFraction, 0.1);
    }
  });

  it('caps budget at 10% of remaining clock when clock is nearly empty', () => {
    assert.equal(
      resolveBudget('hard', { currentTurn: 'snow', timers: { snow: 5, ash: 600 } }),
      500
    );
    assert.equal(
      resolveBudget('normal', { currentTurn: 'ash', timers: { snow: 600, ash: 2.5 } }),
      250
    );
    assert.equal(
      resolveBudget('hard', { currentTurn: 'snow', timers: { snow: 0.005, ash: 600 } }),
      1
    );
    assert.equal(
      resolveBudget('easy', { currentTurn: 'snow', timers: { snow: 600, ash: 600 } }),
      300
    );
  });

  it('falls back to normal for unknown levels', () => {
    assert.equal(resolveBudget('mythic', { currentTurn: 'snow', timers: { snow: 600 } }), 1000);
    assert.equal(resolveBudget(undefined, null), 1000);
    assert.equal(resolveBudget('unknown', { currentTurn: 'snow', timers: { snow: 4 } }), 400);
  });
});
