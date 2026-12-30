/**
 * shared/ai/levels.js
 *
 * Central configuration for AI difficulty levels and clock-aware budget capping.
 * Pure ESM, browser/Web-Worker-safe, zero imports from mcts.js or evaluate.js.
 *
 * Exports:
 *   - LEVELS: { easy, normal, hard }
 *   - resolveBudget(level, gameState) -> number (actual timeMs after clock cap)
 */

import { isQuick } from '../modes/battleConfig.js';

export const LEVELS = Object.freeze({
  easy: Object.freeze({
    // Maximum wall-clock search budget per move (ms)
    timeMs: 500,
    quickTimeMs: 300,
    // Uncapped by default; search runs until timeMs (tests may still pass opts.maxIterations)
    maxIterations: Infinity,
    // Higher exploration makes Easy consider suboptimal lines more often
    cPuct: 2.2,
    // Progressive widening: tighter branching pushes tree depth deeper
    widening: Object.freeze({ w0: 3, k: 1.0, alpha: 0.45 }),
    // Leaf evaluation mode: 'static' (fast evaluate) or 'rollout'
    leafMode: 'static',
    // Plies simulated per rollout when leafMode === 'rollout'
    rolloutDepth: 0,
    // Seeded choice noise amplitude added to root action scores (softer play)
    noise: 0.15,
    // Whether to apply shrine/ascension lookahead prioritization
    useShrinePlanning: false,
    // Cap move time at 10% of the active side's remaining clock
    clockFraction: 0.1
  }),
  normal: Object.freeze({
    // Maximum wall-clock search budget per move (ms)
    timeMs: 1500,
    quickTimeMs: 1000,
    // Uncapped by default; search runs until timeMs (tests may still pass opts.maxIterations)
    maxIterations: Infinity,
    // Balanced exploration vs exploitation
    cPuct: 1.4,
    // Progressive widening parameters (tuned for >= 4 ply average depth)
    widening: Object.freeze({ w0: 3, k: 1.0, alpha: 0.45 }),
    // Static evaluate() is ~15x faster than depth-2 rollouts, giving much deeper trees
    leafMode: 'static',
    // Plies simulated per rollout when leafMode === 'rollout'
    rolloutDepth: 0,
    // Mild seeded noise for variety
    noise: 0.02,
    // Enable shrine/ascension planning
    useShrinePlanning: true,
    // Cap move time at 10% of the active side's remaining clock
    clockFraction: 0.1
  }),
  hard: Object.freeze({
    // Maximum wall-clock search budget per move (ms)
    timeMs: 3000,
    quickTimeMs: 2000,
    // Uncapped by default; search runs until timeMs (tests may still pass opts.maxIterations)
    maxIterations: Infinity,
    // Tighter exploitation for strongest play
    cPuct: 1.2,
    // Expand quiet branches more slowly after the first reply. Root and
    // tactical positions retain the standard widening rate.
    widening: Object.freeze({ w0: 3, k: 1.0, alpha: 0.45, quietK: 0.5 }),
    // Static evaluate() is ~21x faster than depth-3 rollouts, giving much deeper trees
    leafMode: 'static',
    // Plies simulated per rollout when leafMode === 'rollout'
    rolloutDepth: 0,
    // Zero choice noise on Hard (always pick best searched move)
    noise: 0,
    // Enable shrine/ascension planning
    useShrinePlanning: true,
    // Cap move time at 10% of the active side's remaining clock
    clockFraction: 0.1
  })
});

/**
 * Returns the actual timeMs budget for `level` after applying the
 * `clockFraction` cap (10% of the active side's remaining clock in ms).
 * Unknown levels fall back to `LEVELS.normal`.
 */
export function resolveBudget(level, gameState) {
  const cfg = Object.hasOwn(LEVELS, level) ? LEVELS[level] : LEVELS.normal;
  const baseMs = isQuick(gameState) ? cfg.quickTimeMs : cfg.timeMs;
  const side = gameState?.currentTurn;
  const timers = gameState?.timers;
  if (!side || !timers || typeof timers[side] !== 'number' || !Number.isFinite(timers[side])) {
    return baseMs;
  }
  const remainingSec = Math.max(0, timers[side]);
  const clockCapMs = remainingSec * 1000 * cfg.clockFraction;
  return Math.max(1, Math.min(baseMs, Math.floor(clockCapMs)));
}
