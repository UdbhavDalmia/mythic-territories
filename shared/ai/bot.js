/**
 * shared/ai/bot.js
 *
 * Production AI bot entry point. Implements BOT INTERFACE:
 *   chooseAction(gs, opts) -> { action, info: { ms, iterations, note? } }
 *
 * Assembles:
 *   - LEVELS / resolveBudget from ./levels.js
 *   - PROFILES from ./profiles.js
 *   - rollout from ./rollout.js
 *   - search from ./mcts.js
 *
 * Pure and deterministic for the same (gs, opts). Never mutates `gs`,
 * never returns SWITCH_TURN when another legal action exists, and catches
 * internal errors with a safe legal fallback.
 */

import { legalActions } from './engine.js';
import { actionSig } from './candidates.js';
import { LEVELS, resolveBudget } from './levels.js';
import { PROFILES } from './profiles.js';
import { rollout } from './rollout.js';
import { search } from './mcts.js';

const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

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

const PERSONALITY_CPUCT_MULT = Object.freeze({
  balanced: 1.0,
  aggressor: 0.9,
  turtle: 1.1
});

// Single-slot per-worker subtree cache (used only when opts.reuseTree === true)
let cachedTree = null;

export function resetBotCache() {
  cachedTree = null;
}

export function chooseAction(gs, opts = {}) {
  const t0 = nowMs();
  let rawActs;
  try {
    rawActs = legalActions(gs);
  } catch {
    return { action: null, info: { ms: nowMs() - t0, iterations: 0, note: 'legal-actions-error' } };
  }
  if (!rawActs || rawActs.length === 0) {
    return { action: null, info: { ms: nowMs() - t0, iterations: 0, note: 'no-legal-actions' } };
  }

  const nonSwitch = rawActs.filter((a) => a && a.type !== 'SWITCH_TURN');
  const fallback = nonSwitch[0] || rawActs[0] || null;

  const levelName = LEVELS[opts.level] ? opts.level : 'normal';
  const levelCfg = LEVELS[levelName];
  const personality = PROFILES[opts.personality] ? opts.personality : 'balanced';
  const budgetCap = resolveBudget(levelName, gs);
  const timeMs = typeof opts.timeMs === 'number' && opts.timeMs > 0
    ? Math.min(opts.timeMs, budgetCap)
    : budgetCap;
  const maxIterations = typeof opts.maxIterations === 'number' && opts.maxIterations > 0
    ? opts.maxIterations
    : levelCfg.maxIterations;
  const seed = typeof opts.seed === 'number' ? opts.seed : 1;
  const rng = typeof opts.rng === 'function' ? opts.rng : seededRng(seed);

  try {
    const rolloutFn = levelCfg.leafMode === 'rollout' && levelCfg.rolloutDepth > 0
      ? (state, side) => rollout(state, {
          team: side,
          depth: levelCfg.rolloutDepth,
          rng,
          profile: personality
        })
      : null;

    const cPuct = levelCfg.cPuct * (PERSONALITY_CPUCT_MULT[personality] || 1.0);
    const res = search(gs, {
      team: gs.currentTurn,
      profile: personality,
      timeMs,
      maxIterations,
      seed,
      cPuct,
      widening: levelCfg.widening,
      leafMode: rolloutFn ? 'rollout' : 'static',
      rollout: rolloutFn,
      prevTree: opts.reuseTree ? cachedTree : null,
      history: Array.isArray(opts.history) ? opts.history : undefined
    });
    if (opts.reuseTree) {
      cachedTree = res.tree || null;
    }

    let chosen = res.action;
    // Optional seeded noise on Easy/Normal among well-visited top root children
    if (levelCfg.noise > 0 && Array.isArray(res.stats?.top) && res.stats.top.length > 1) {
      const maxVisits = Math.max(1, ...res.stats.top.map((t) => t.visits || 0));
      let bestScore = -Infinity;
      for (let i = 0; i < res.stats.top.length; i++) {
        const entry = res.stats.top[i];
        if (!entry?.action || (entry.action.type === 'SWITCH_TURN' && nonSwitch.length > 0)) continue;
        if ((entry.visits || 0) < maxVisits * 0.25) continue;
        const pen = entry.repetitionPenalty || 0;
        const noisy = (entry.value - pen) + (rng() * 2 - 1) * levelCfg.noise;
        if (noisy > bestScore) {
          bestScore = noisy;
          chosen = entry.action;
        }
      }
    }

    const rawLegalSigs = new Set(rawActs.map((a) => actionSig(a)));
    const action = chosen &&
      rawLegalSigs.has(actionSig(chosen)) &&
      (chosen.type !== 'SWITCH_TURN' || nonSwitch.length === 0)
      ? chosen
      : fallback;

    return {
      action,
      info: {
        ms: nowMs() - t0,
        iterations: res.stats?.iterations ?? 0,
        nodes: res.stats?.nodes ?? 0,
        depthAvg: res.stats?.depthAvg ?? 0,
        rootValue: res.stats?.rootValue ?? 0,
        note: `mcts-${levelName}-${personality}-${rolloutFn ? `r${levelCfg.rolloutDepth}` : 'static'}${res.stats?.reused ? '-reused' : ''}`
      }
    };
  } catch (err) {
    return {
      action: fallback,
      info: {
        ms: nowMs() - t0,
        iterations: 0,
        note: `error-fallback: ${err?.message || 'unknown'}`
      }
    };
  }
}
