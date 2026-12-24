/**
 * sim/bots/random.mjs
 * Seeded uniform random baseline bot implementing BOT INTERFACE:
 *   chooseAction(gs, opts) -> { action, info: { ms, iterations, note? } }
 */

import { legalActions } from '../../shared/ai/engine.js';

function seededRng(seed) {
  let a = (seed ?? 1) >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function chooseAction(gs, opts = {}) {
  const t0 = Number(process.hrtime.bigint()) / 1e6;
  const acts = legalActions(gs);
  if (!acts || acts.length === 0) {
    return { action: null, info: { ms: Number(process.hrtime.bigint()) / 1e6 - t0, iterations: 0, note: 'no-legal-actions' } };
  }
  const rng = opts.rng || seededRng(opts.seed ?? 1);
  const idx = Math.floor(rng() * acts.length);
  const action = acts[Math.min(idx, acts.length - 1)];
  return {
    action,
    info: { ms: Number(process.hrtime.bigint()) / 1e6 - t0, iterations: 1 }
  };
}
