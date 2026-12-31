import { insideBoard, isQuick } from '../../modes/battleConfig.js';
import { applyAbilityDamage } from '../../combatHelpers.js';
import { pointToSegDist } from '../../unitHelpers.js';

export function swarmDamage(base, target, gs) {
  const leader = target.key === 'snowFrostLord' || target.key === 'ashAshTyrant';
  return base - (isQuick(gs) ? 0.5 : 0) - (leader ? 0.5 : 0);
}

// SECTION: CINDER SWARM VALUES
export const CINDER_SWARM_VALUES = {
  cooldown: 5,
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

// SECTION: CINDER SWARM ABILITY
export const CinderSwarmAbility = {
  name: "Cinder Swarm",
  cooldown: CINDER_SWARM_VALUES.cooldown,
  requiresTargeting: true,
  range: CINDER_SWARM_VALUES.range,
  targetType: "special",
  canBeBlocked: false,
  specialTargeting: (p, t, gs) => {
    if (!p || !t) return false;
    if (gs && !insideBoard(gs, t.r, t.c)) return false;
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

    let hits = 0;
    const pieces = gs?.pieces;
    const piecesLen = pieces ? pieces.length : 0;
    for (let i = 0; i < piecesLen; i++) {
      const u = pieces[i];
      if (!u || u.team === p.team) continue;
      if (typeof u.currentHp === "number" && u.currentHp <= 0) continue;
      if (pointToSegDist(u.row, u.col, p.row, p.col, endR, endC) <= halfWidth) {
        hits += 1;
        const totalDmg = Math.max(0, swarmDamage(dmg, u, gs) + wildfireBonus);
        if (helpers.applyDamage) {
          helpers.applyDamage(u, totalDmg);
        } else {
          applyAbilityDamage(u, totalDmg, gs);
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
