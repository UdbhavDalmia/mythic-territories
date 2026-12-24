export const name = 'exposure';

const clamp01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

function teamScore(ctx, team, enemyTeam) {
  const own = ctx.byTeam[team];
  const enemies = ctx.byTeam[enemyTeam];
  if (own.length === 0) return 1;

  let valueSum = 0;
  let weightedThreat = 0;
  for (let a = 0; a < own.length; a++) {
    const ui = own[a];
    const u = ctx.units[ui];
    const val = u.value;
    valueSum += val;
    let threat = 0;
    for (let b = 0; b < enemies.length; b++) {
      const ei = enemies[b];
      const e = ctx.units[ei];
      if (ctx.dist(ei, ui) <= e.reach) {
        threat += ctx.dmgFrac(ei, ui);
        if (threat >= 1) { threat = 1; break; }
      }
    }
    weightedThreat += val * threat;
  }
  if (valueSum <= 0) return 1;
  return clamp01(1 - weightedThreat / valueSum);
}

export function term(ctx) {
  return {
    snow: teamScore(ctx, 'snow', 'ash'),
    ash: teamScore(ctx, 'ash', 'snow')
  };
}
