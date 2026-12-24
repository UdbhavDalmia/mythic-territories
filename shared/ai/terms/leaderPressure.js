export const name = 'leaderPressure';

const clamp01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

function teamScore(ctx, team, enemyTeam) {
  const ownLeaderIdx = ctx.leaders[team];
  let ownLeaderHpFrac = 0;
  if (ownLeaderIdx >= 0) {
    const l = ctx.units[ownLeaderIdx];
    ownLeaderHpFrac = l.maxHp > 0 ? clamp01(l.hp / l.maxHp) : 0;
  }

  const enemyLeaderIdx = ctx.leaders[enemyTeam];
  let threatPart = 1;
  if (enemyLeaderIdx >= 0) {
    const idxs = ctx.byTeam[team];
    let threat = 0;
    for (let k = 0; k < idxs.length; k++) {
      const i = idxs[k];
      const u = ctx.units[i];
      if (u.reach >= ctx.dist(i, enemyLeaderIdx)) {
        threat += ctx.dmgFrac(i, enemyLeaderIdx);
      }
    }
    threatPart = threat >= 1 ? 1 : threat;
  }

  return clamp01(0.5 * ownLeaderHpFrac + 0.5 * threatPart);
}

export function term(ctx) {
  return {
    snow: teamScore(ctx, 'snow', 'ash'),
    ash: teamScore(ctx, 'ash', 'snow')
  };
}
