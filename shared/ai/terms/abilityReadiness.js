export const name = 'abilityReadiness';

const clamp01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

const DEFENSIVE_UNITS = new Set([
  'snowGlacierMonk',
  'snowFrostLord',
  'snowIceWeaver',
  'ashObsidianBinder',
  'ashMagmaShaper',
  'ashAshTyrant'
]);

function teamScore(ctx, team) {
  const idxs = ctx.byTeam[team];
  const leaderIdx = ctx.leaders[team];
  const leader = leaderIdx >= 0 ? ctx.units[leaderIdx] : null;
  const leaderInjured = Boolean(leader && leader.maxHp > 0 && (leader.hp / leader.maxHp) < 0.7);
  let totalActive = 0;
  let readyActive = 0;
  let furnaceBonus = 0;
  let defensiveReadyBonus = 0;
  for (let k = 0; k < idxs.length; k++) {
    const u = ctx.units[idxs[k]];
    if (u.hasActive) {
      totalActive++;
      if (u.activeReady) {
        readyActive++;
        if (leaderInjured && DEFENSIVE_UNITS.has(u.key)) {
          defensiveReadyBonus = 0.08;
        }
      }
    }
    if (u.key === 'ashFurnaceGolem') {
      const hb = 0.1 * Math.min((u.heat || 0) / 3, 1);
      if (hb > furnaceBonus) furnaceBonus = hb;
    }
  }
  const base = totalActive > 0 ? readyActive / totalActive : 0;
  return clamp01(base * 0.9 + furnaceBonus + defensiveReadyBonus);
}

export function term(ctx) {
  return {
    snow: teamScore(ctx, 'snow'),
    ash: teamScore(ctx, 'ash')
  };
}
