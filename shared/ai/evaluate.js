/**
 * shared/ai/evaluate.js
 *
 * Combines buildCtx(gs) + the 7 pure terms + PROFILES into a single scalar
 * evaluation from the perspective of `team` (default `gs.currentTurn`).
 */

import { buildCtx } from './ctx.js';
import { PROFILES } from './profiles.js';
import { term as leaderPressure } from './terms/leaderPressure.js';
import { term as materialEHP } from './terms/materialEHP.js';
import { term as abilityReadiness } from './terms/abilityReadiness.js';
import { term as territory } from './terms/territory.js';
import { term as shrineAscension } from './terms/shrineAscension.js';
import { term as exposure } from './terms/exposure.js';
import { term as formation } from './terms/formation.js';

const TERM_FNS = {
  leaderPressure,
  materialEHP,
  abilityReadiness,
  territory,
  shrineAscension,
  exposure,
  formation
};

export function evaluate(gs, team = gs?.currentTurn || 'snow', profileName = 'balanced') {
  const profile = PROFILES[profileName] || PROFILES.balanced;
  const opp = team === 'snow' ? 'ash' : 'snow';
  const ctx = buildCtx(gs);
  const w = profile.weights;

  let diff = 0;
  for (const [k, fn] of Object.entries(TERM_FNS)) {
    const weight = w[k] || 0;
    if (weight === 0) continue;
    const v = fn(ctx);
    diff += weight * (v[team] - v[opp]);
  }
  return diff * profile.scale;
}
