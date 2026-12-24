export const name = 'formation';

function teamScore(ctx, team) {
  const idxs = ctx.byTeam[team];
  const n = idxs.length;
  if (n === 0) return 0;
  let active = 0;
  for (let k = 0; k < n; k++) {
    if (ctx.units[idxs[k]].synergyActive) active++;
  }
  return active / n;
}

export function term(ctx) {
  return {
    snow: teamScore(ctx, 'snow'),
    ash: teamScore(ctx, 'ash')
  };
}
