/**
 * bench/ctx_bench.mjs
 *
 * Benchmarks buildCtx(gs) on 1,000 DIFFERENT mid-game positions (each produced
 * by cloneForSearch(base) + one applyAction so caches are cold as in search),
 * and compares against warm-cache calls on the same position.
 */

import * as Logic from '../shared/logic.js';
import { cloneForSearch, legalActions, applyAction } from '../shared/ai/engine.js';
import { buildCtx } from '../shared/ai/ctx.js';

function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeBaseMidgame(seed) {
  const rng = seededRng(seed);
  const gs = { testMode: false, quiet: true };
  Logic.initGame(gs);
  for (let ply = 0; ply < 10; ply++) {
    const acts = legalActions(gs);
    if (!acts.length) break;
    const pick = acts[Math.floor(rng() * acts.length)];
    const next = applyAction(gs, pick);
    if (!next || next.gameOver) break;
    Object.assign(gs, next);
  }
  return gs;
}

const N = 1000;
const rng = seededRng(999);
const basePositions = [];
for (let i = 0; i < 20; i++) {
  const b = makeBaseMidgame(100 + i);
  const acts = legalActions(b);
  basePositions.push({ gs: b, acts });
}

// Build 1,000 distinct cold states via cloneForSearch(base) + one applyAction
const coldStates = [];
for (let i = 0; i < N; i++) {
  const entry = basePositions[i % basePositions.length];
  const c = cloneForSearch(entry.gs);
  const pick = entry.acts[Math.floor(rng() * entry.acts.length)];
  try {
    Logic.withGameState(c, () => applyAction(c, pick));
  } catch {
    // fallback if random action fails on clone
  }
  coldStates.push(c);
}

// Warmup
for (let i = 0; i < 20; i++) buildCtx(coldStates[i]);

// Cold benchmark
const coldUs = new Float64Array(N);
for (let i = 0; i < N; i++) {
  const t0 = process.hrtime.bigint();
  buildCtx(coldStates[i]);
  coldUs[i] = Number(process.hrtime.bigint() - t0) / 1e3;
}

// Warm benchmark (same state repeated)
const warmTarget = coldStates[0];
const warmUs = new Float64Array(N);
for (let i = 0; i < N; i++) {
  const t0 = process.hrtime.bigint();
  buildCtx(warmTarget);
  warmUs[i] = Number(process.hrtime.bigint() - t0) / 1e3;
}

function stats(arr) {
  const s = Float64Array.from(arr).sort();
  let sum = 0;
  for (let i = 0; i < s.length; i++) sum += s[i];
  return {
    mean_us: +(sum / s.length).toFixed(2),
    p50_us: +s[Math.floor(s.length * 0.5)].toFixed(2),
    p95_us: +s[Math.floor(s.length * 0.95)].toFixed(2)
  };
}

console.log('=== buildCtx BENCHMARK (n=1000) ===');
console.log('cold (clone + applyAction):', stats(coldUs));
console.log('warm (repeated state):     ', stats(warmUs));
