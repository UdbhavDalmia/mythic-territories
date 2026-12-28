// SECTION: CINDER SWARM VALUES
export const CINDER_SWARM_VALUES = {
  cooldown: 6,
  range: 3.5,
  halfWidth: 0.85,
  damage: 2.0,
  veteranDamage: 2.5,
  healPerHit: 1.0,
  veteranHealPerHit: 1.5
};

// SECTION: COILED STRIKE VALUES
export const COILED_STRIKE_VALUES = {
  chargesRequired: 2,
  rangeBonus: 1.0
};

function pointToSegDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// SECTION: CINDER SWARM ABILITY
export const CinderSwarmAbility = {
  name: "Cinder Swarm",
  cooldown: CINDER_SWARM_VALUES.cooldown,
  requiresTargeting: true,
  range: CINDER_SWARM_VALUES.range,
  targetType: "special",
  canBeBlocked: false,
  specialTargeting: (p, t) => {
    if (!p || !t) return false;
    const dr = t.r - p.row;
    const dc = t.c - p.col;
    const d = Math.hypot(dr, dc);
    return d >= 0.5 && d <= CINDER_SWARM_VALUES.range + 0.1;
  },
  effect: (p, t, gs, helpers = {}) => {
    const rawDr = t.r - p.row;
    const rawDc = t.c - p.col;
    const segLen = Math.hypot(rawDr, rawDc);
    if (segLen < 1e-6) return null;

    // Mortis-super wide piercing wave in the chosen direction up to `range`
    const dirR = rawDr / segLen;
    const dirC = rawDc / segLen;
    const endR = p.row + dirR * CINDER_SWARM_VALUES.range;
    const endC = p.col + dirC * CINDER_SWARM_VALUES.range;
    const halfWidth = CINDER_SWARM_VALUES.halfWidth;

    const isVet = Boolean(p.isVeteran || p.isVeteranCreepyHarvest);
    const dmg = isVet ? CINDER_SWARM_VALUES.veteranDamage : CINDER_SWARM_VALUES.damage;
    const healPerHit = isVet ? CINDER_SWARM_VALUES.veteranHealPerHit : CINDER_SWARM_VALUES.healPerHit;
    const wildfireBonus = (p.team === "ash" && gs?.factionPassives?.ash?.ascension?.wildfire) ? 0.5 : 0;
    const totalDmg = dmg + wildfireBonus;

    let hits = 0;
    const pieces = gs?.pieces;
    const piecesLen = pieces ? pieces.length : 0;
    for (let i = 0; i < piecesLen; i++) {
      const u = pieces[i];
      if (!u || u.team === p.team) continue;
      if (typeof u.currentHp === "number" && u.currentHp <= 0) continue;
      if (pointToSegDist(u.row, u.col, p.row, p.col, endR, endC) <= halfWidth) {
        hits += 1;
        if (helpers.applyDamage) {
          helpers.applyDamage(u, totalDmg, { attacker: p });
        } else {
          const hpBefore = u.currentHp ?? u.maxHp ?? 5;
          u.currentHp = Math.max(0, Math.round((hpBefore - totalDmg) * 10) / 10);
        }
      }
    }

    if (hits > 0) {
      const maxHp = p.maxHp ?? 8.5;
      const totalHeal = hits * healPerHit;
      p.currentHp = Math.min(maxHp, Math.round(((p.currentHp ?? maxHp) + totalHeal) * 10) / 10);
    }

    return { hits, dmg };
  }
};
