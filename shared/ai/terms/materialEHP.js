import { clamp01 } from '../helpers.js';

export const name = 'materialEHP';

function teamScore(ctx, team) {
  const maxEhp = ctx.teamMaxEhp?.[team] || 0;
  if (maxEhp <= 0) return 0;
  const idxs = ctx.byTeam[team];
  let sum = 0;
  for (let k = 0; k < idxs.length; k++) {
    sum += ctx.units[idxs[k]].ehp;
  }
  return clamp01(sum / maxEhp);
}

export function term(ctx) {
  return {
    snow: teamScore(ctx, 'snow'),
    ash: teamScore(ctx, 'ash')
  };
}
