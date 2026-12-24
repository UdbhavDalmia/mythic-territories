/**
 * sim/bots/random.mjs
 * Seeded uniform random baseline bot.
 */

export function chooseAction(gs, legalActions, opts = {}) {
  if (!legalActions || legalActions.length === 0) return null;
  const rng = opts.rng || Math.random;
  const idx = Math.floor(rng() * legalActions.length);
  return legalActions[Math.min(idx, legalActions.length - 1)];
}
