/**
 * shared/ai/terms/leaderPressure.js
 *
 * Evaluates offensive pressure against the enemy Leader from EvalCtx only.
 * Combines:
 *   1. Smooth progress: average of 1 / (1 + max(0, dist - reach) / 3) over the nearest 3 units.
 *   2. Enemy Leader missing HP fraction: 1 - (enemyLeader.hp / enemyLeader.maxHp).
 *   3. Direct threat: sum of dmgFrac against enemy Leader for units within reach.
 *
 * Pure: reads only `ctx`, no hardcoded unit keys.
 */

export const name = 'leaderPressure';

const clamp01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

function teamScore(ctx, team, enemyTeam) {
  const enemyLeaderIdx = ctx.leaders[enemyTeam];
  if (enemyLeaderIdx < 0) return 1;

  const enemyLeader = ctx.units[enemyLeaderIdx];
  const enemyMissingHp = enemyLeader.maxHp > 0
    ? clamp01(1 - enemyLeader.hp / enemyLeader.maxHp)
    : 1;

  const idxs = ctx.byTeam[team];
  if (idxs.length === 0) return 0;

  let threat = 0;
  // Track top 3 highest progress values without sorting the whole array
  let p1 = 0, p2 = 0, p3 = 0;
  for (let k = 0; k < idxs.length; k++) {
    const i = idxs[k];
    const u = ctx.units[i];
    const d = ctx.dist(i, enemyLeaderIdx);
    const gap = d > u.reach ? d - u.reach : 0;
    const prog = 1 / (1 + gap / 3);
    if (prog >= p1) { p3 = p2; p2 = p1; p1 = prog; }
    else if (prog >= p2) { p3 = p2; p2 = prog; }
    else if (prog > p3) { p3 = prog; }
    if (u.reach >= d) {
      threat += ctx.dmgFrac(i, enemyLeaderIdx);
    }
  }
  const denom = Math.min(3, idxs.length);
  const progress = (p1 + p2 + p3) / denom;
  const threatPart = threat >= 1 ? 1 : threat;

  return clamp01(0.35 * progress + 0.35 * enemyMissingHp + 0.30 * threatPart);
}

export function term(ctx) {
  return {
    snow: teamScore(ctx, 'snow', 'ash'),
    ash: teamScore(ctx, 'ash', 'snow')
  };
}
