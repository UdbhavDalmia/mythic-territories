import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, resolveBudget } from '../../shared/ai/levels.js';

describe('AI difficulty levels and clock budget cap', () => {
  it('uses shorter Quick defaults and respects the active clock in both formats', () => {
    for (const [level, quick, classic] of [['easy', 300, 500], ['normal', 1000, 1500], ['hard', 2000, 3000]]) {
      for (const [battleFormat, expected] of [['quick', quick], ['classic9', classic]]) {
        assert.equal(resolveBudget(level, { battleFormat }), expected);
        assert.equal(resolveBudget(level, { battleFormat, currentTurn: 'ash', timers: { ash: 2 } }), 200);
      }
    }
    assert.equal(resolveBudget('unknown', { battleFormat: 'quick' }), 1000);
  });

  it('defines easy, normal, and hard with required fields and exact timeMs', () => {
    assert.equal(LEVELS.easy.timeMs, 500);
    assert.equal(LEVELS.normal.timeMs, 1500);
    assert.equal(LEVELS.hard.timeMs, 3000);
    for (const key of ['easy', 'normal', 'hard']) {
      const cfg = LEVELS[key];
      assert.equal(cfg.maxIterations, Infinity);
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
      500
    );
  });

  it('falls back to normal for unknown levels', () => {
    assert.equal(resolveBudget('mythic', { currentTurn: 'snow', timers: { snow: 600 } }), 1500);
    assert.equal(resolveBudget(undefined, null), 1500);
    assert.equal(resolveBudget('unknown', { currentTurn: 'snow', timers: { snow: 4 } }), 400);
  });
});
