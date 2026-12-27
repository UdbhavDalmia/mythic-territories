export const name = 'shrineAscension';

const clamp01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

function teamScore(ctx, team) {
  const chosen = Boolean(ctx.ascensionChosen[team]);
  let v = chosen ? 0.5 : 0;
  const shrine = ctx.shrine;
  if (!shrine || chosen) return clamp01(v);

  if (shrine.overloaded && shrine.trappedTeam === team && shrine.trappedCanSacrifice) {
    v += 0.2;
  }

  const idxs = ctx.byTeam[team];
  let bestDist = Infinity;
  for (let k = 0; k < idxs.length; k++) {
    const u = ctx.units[idxs[k]];
    if (u.isLeader || u.key === 'snowIceWisp' || u.key === 'ashAshClone') continue;
    const d = Math.hypot(u.row - shrine.row, u.col - shrine.col);
    if (d < bestDist) bestDist = d;
  }
  if (bestDist < Infinity) {
    v += 0.3 * (1 - Math.min(1, bestDist / 10));
  }
  return clamp01(v);
}

export function term(ctx) {
  return {
    snow: teamScore(ctx, 'snow'),
    ash: teamScore(ctx, 'ash')
  };
}
