// SECTION: CINDER SWARM VALUES
export const CINDER_SWARM_VALUES = {
  cooldown: 3,
  range: 2.5,
  damage: 1.5,
  veteranDamage: 2.0,
  healPerHit: 0.5,
  veteranHealPerHit: 0.8
};

// SECTION: COILED STRIKE VALUES
export const COILED_STRIKE_VALUES = {
  chargesRequired: 2,
  rangeBonus: 1.0
};

// SECTION: CINDER SWARM ABILITY
export const CinderSwarmAbility = {
  name: "Cinder Swarm",
  cooldown: CINDER_SWARM_VALUES.cooldown,
  requiresTargeting: true,
  range: CINDER_SWARM_VALUES.range,
  targetType: "special",
  canBeBlocked: true,
  specialTargeting: (p, t) => {
    if (!p || !t) return false;
    const dr = Math.abs(t.r - p.row);
    const dc = Math.abs(t.c - p.col);
    return (dr > 0 || dc > 0)
      && (dr === 0 || dc === 0 || dr === dc)
      && Math.hypot(dr, dc) <= CINDER_SWARM_VALUES.range + 0.1;
  },
  effect: (p, t, gs, helpers = {}) => {
    const dr = Math.sign(t.r - p.row);
    const dc = Math.sign(t.c - p.col);
    if (dr === 0 && dc === 0) return null;

    const isVet = Boolean(p.isVeteran || p.isVeteranCreepyHarvest);
    const dmg = isVet ? CINDER_SWARM_VALUES.veteranDamage : CINDER_SWARM_VALUES.damage;
    const healPerHit = isVet ? CINDER_SWARM_VALUES.veteranHealPerHit : CINDER_SWARM_VALUES.healPerHit;
    const rows = gs?.boardRows || 10;
    const cols = gs?.boardCols || 10;
    const maxR = CINDER_SWARM_VALUES.range + 0.1;

    let hits = 0;
    let r = p.row + dr;
    let c = p.col + dc;
    while (r >= 0 && r < rows && c >= 0 && c < cols && Math.hypot(r - p.row, c - p.col) <= maxR) {
      const pieces = gs?.pieces;
      const piecesLen = pieces ? pieces.length : 0;
      for (let i = 0; i < piecesLen; i++) {
        const u = pieces[i];
        if (!u || u.team === p.team) continue;
        const ur = Math.round(u.row);
        const uc = Math.round(u.col);
        if (ur === r && uc === c && (u.currentHp === undefined || u.currentHp > 0)) {
          hits += 1;
          const wildfireBonus = (p.team === "ash" && gs?.factionPassives?.ash?.ascension?.wildfire) ? 0.5 : 0;
          const totalDmg = dmg + wildfireBonus;
          if (helpers.applyDamage) {
            helpers.applyDamage(u, totalDmg, { attacker: p });
          } else {
            const hpBefore = u.currentHp ?? u.maxHp ?? 5;
            u.currentHp = Math.max(0, Math.round((hpBefore - totalDmg) * 10) / 10);
          }
          break;
        }
      }
      r += dr;
      c += dc;
    }

    if (hits > 0) {
      const maxHp = p.maxHp ?? 6.5;
      const totalHeal = hits * healPerHit;
      p.currentHp = Math.min(maxHp, Math.round(((p.currentHp ?? maxHp) + totalHeal) * 10) / 10);
    }

    return { hits, dmg };
  }
};
