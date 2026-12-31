import { SUMMON_KEYS } from '../helpers.js';

export const name = 'formation';

function teamScore(ctx, team) {
  const idxs = ctx.byTeam[team];
  const n = idxs.length;
  if (n === 0) return 0;
  let active = 0;
  let eligible = 0;
  for (let k = 0; k < n; k++) {
    const u = ctx.units[idxs[k]];
    if (u.isLeader || SUMMON_KEYS.has(u.key) || u.key === 'snowSoulLinker' || u.key === 'snowGlacialMage' || u.key === 'ashAshReaper' || u.key === 'ashObsidianBinder') {
      continue;
    }
    eligible++;
    if (u.synergyActive) active++;
  }
  return eligible > 0 ? active / eligible : 0;
}

export function term(ctx) {
  return {
    snow: teamScore(ctx, 'snow'),
    ash: teamScore(ctx, 'ash')
  };
}
