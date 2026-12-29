/**
 * shared/ai/terms/leaderDanger.js
 *
 * Evaluates Leader safety for each team from EvalCtx only ("higher = safer for team").
 * Combines:
 *   1. Sum of enemy dmgFrac against our Leader within (agi + reach).
 *   2. Whether our Leader has at least one adjacent escape tile outside all enemy reach.
 *
 * Pure: reads only `ctx`, no hardcoded unit keys.
 */

export const name = 'leaderDanger';

const clamp01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

const DIRS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1]
];

function hasEscapeTile(leader, enemies, ctx) {
  const lr = leader.row;
  const lc = leader.col;
  const min = ctx.origin ?? 0;
  const maxR = min + (ctx.rows ?? 10) - 1;
  const maxC = min + (ctx.cols ?? 10) - 1;
  for (let d = 0; d < DIRS.length; d++) {
    const r = Math.round(lr + DIRS[d][0]);
    const c = Math.round(lc + DIRS[d][1]);
    if (r < min || r > maxR || c < min || c > maxC) continue;
    if (typeof ctx.isTileOpen === 'function' && !ctx.isTileOpen(r, c)) continue;
    let safe = true;
    for (let k = 0; k < enemies.length; k++) {
      const e = ctx.units[enemies[k]];
      const dr = e.row - r;
      const dc = e.col - c;
      const reach = e.reach;
      if (dr * dr + dc * dc <= reach * reach) {
        safe = false;
        break;
      }
    }
    if (safe) return true;
  }
  return false;
}

function teamScore(ctx, team, enemyTeam) {
  const leaderIdx = ctx.leaders[team];
  if (leaderIdx < 0) return 0;
  const leader = ctx.units[leaderIdx];
  const enemies = ctx.byTeam[enemyTeam];
  if (enemies.length === 0) return 1;

  let incomingDmgFrac = 0;
  let nearestProx = 0;
  for (let k = 0; k < enemies.length; k++) {
    const ei = enemies[k];
    const e = ctx.units[ei];
    const threatRadius = (e.agi || 0) + (e.reach || 0);
    const d = ctx.dist(ei, leaderIdx);
    if (d <= e.reach) {
      incomingDmgFrac += ctx.dmgFrac(ei, leaderIdx);
      nearestProx = 1;
    } else if (d <= threatRadius) {
      incomingDmgFrac += ctx.dmgFrac(ei, leaderIdx) * 0.7;
      nearestProx = Math.max(nearestProx, 0.85);
    } else {
      const gap = d - threatRadius;
      const prox = 1 / (1 + gap / 3);
      if (prox > nearestProx) nearestProx = prox;
    }
  }

  // Only apply the no-escape-tile penalty when an enemy is actually threatening
  // or adjacent to the Leader's reach; friendly bodyguards around a safe corner
  // Leader are protection, not a trap.
  const underThreat = incomingDmgFrac > 0 || nearestProx >= 0.7;
  const trappedPenalty = underThreat && !hasEscapeTile(leader, enemies, ctx) ? 0.25 : 0;
  const rawDanger = incomingDmgFrac * 0.55 + nearestProx * 0.20 + trappedPenalty;
  const danger = clamp01(1 - Math.exp(-rawDanger * 1.15));
  return clamp01(1 - danger);
}

export function term(ctx) {
  return {
    snow: teamScore(ctx, 'snow', 'ash'),
    ash: teamScore(ctx, 'ash', 'snow')
  };
}
