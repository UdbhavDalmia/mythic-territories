import test from 'node:test';
import assert from 'node:assert/strict';
import { createStopCheck } from '../../shared/ai/earlyStop.js';
import { createAiLimits } from '../../client/src/services/aiLimits.js';
import { createAiFallbackTracker } from '../../client/src/services/aiTelemetry.js';

function simulate(depths, changes = {}) {
  const check = createStopCheck();
  let depthSum = 0;
  return depths.map((depth, i) => {
    const iterations = (i + 1) * 128;
    depthSum += 128 * depth;
    return check({ iterations, depthSum, leader: 'a', visits: 0.75 * iterations,
      second: 0.25 * iterations, total: iterations, elapsed: 300 + i * 100,
      deadline: 1000, gap: 0.1, dynamic: true, ...changes });
  });
}

test('deep stable leads settle sooner than shallow ones at equal confidence', () => {
  assert.equal(simulate([8,8,8,8]).at(-1), 'obvious');
  assert.equal(simulate([4,4,4,4]).at(-1), null);
  assert.equal(simulate([4,4,4,4,4,4,4]).at(-1), 'lead');
  assert.equal(simulate([4,5,6,7,8,9,10]).at(-1), null);
});

test('inherited leads, close evaluations and a changing leader cannot force a stop', () => {
  const depths = [8,8,8,8,8,8];
  assert.ok(simulate(depths, { visits: 9000, total: 10000 }).every(v => !v));
  assert.ok(simulate(depths, { gap: 0.01 }).every(v => !v));
  assert.ok(simulate(depths, { get leader() { return {}; } }).every(v => !v));
});

test('repeated pressure pauses pondering first, respects clocks and recovers gradually', () => {
  const limits = createAiLimits(true);
  const sample = (n, iterations) => {
    for (let i = 0; i < n; i++) limits.observe({ exitReason: 'deadline', iterations, ms: 980 }, 1000, 1000);
  };
  sample(2, 600);
  assert.ok(limits.canPonder());
  sample(1, 600);
  assert.ok(!limits.canPonder());
  assert.equal(limits.budget(2000, 2000), 2000);
  sample(3, 600);
  assert.equal(limits.budget(2000, 2000), 1800);
  sample(12, 600);
  assert.equal(limits.budget(2000, 2000), 1400);
  assert.equal(limits.budget(97, 2000), 97);
  sample(5, 2000);
  assert.equal(limits.budget(3000, 3000), 2400);
  sample(15, 2000);
  assert.ok(limits.canPonder());
  sample(6, 600);
  limits.reset();
  assert.ok(limits.canPonder());
});

test('shortcuts and disabled limits preserve full strength, watchdog uses actual cap', () => {
  const off = createAiLimits();
  const on = createAiLimits(true);
  const tracker = createAiFallbackTracker();
  for (let i = 0; i < 6; i++) {
    off.observe({ exitReason: 'deadline', iterations: 200, ms: 980 }, 1000, 1000);
    on.observe({ iterations: 0, ms: 800 }, 1200, 1000);
  }
  assert.ok(off.canPonder() && on.canPonder());
  for (let i = 0; i < 6; i++) on.observe({ exitReason: 'deadline', iterations: 200, ms: 980 }, 1000, 1000);
  for (let i = 0; i < 3; i++) tracker.recordMove(1900, on.budget(1000, 1000));
  assert.ok(tracker.isFallbackActive());
});
