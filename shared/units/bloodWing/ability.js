/**
 * Ash Reaver Abilities
 * - Active: Cinder Swarm (Range 2.5 line, Cooldown 3)
 *   Sends a wave of night-embers in a straight/diagonal line (up to 2.5 tiles),
 *   dealing 1.5 damage (2.0 Veteran) to enemies hit and healing 0.5 HP (0.8 Veteran) per enemy hit.
 */

export const CINDER_SWARM_VALUES = {
  cooldown: 3,
  range: 2.5,
  damage: 1.5,
  veteranDamage: 2.0,
  healPerHit: 0.5,
  veteranHealPerHit: 0.8
};

export const COILED_STRIKE_VALUES = {
  chargesRequired: 2,
  rangeBonus: 1.0
};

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
    return (dr > 0 || dc > 0) && (dr === 0 || dc === 0 || dr === dc) && Math.hypot(dr, dc) <= CINDER_SWARM_VALUES.range + 0.1;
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

    let hits = 0;
    let r = p.row + dr;
    let c = p.col + dc;
    while (r >= 0 && r < rows && c >= 0 && c < cols && Math.hypot(r - p.row, c - p.col) <= CINDER_SWARM_VALUES.range + 0.1) {
      const enemy = (gs?.pieces || []).find(
        (u) => u && u.team !== p.team && Math.round(u.row) === r && Math.round(u.col) === c && (u.currentHp === undefined || u.currentHp > 0)
      );
      if (enemy) {
        hits += 1;
        if (helpers.applyDamage) {
          helpers.applyDamage(enemy, dmg, { attacker: p });
        } else {
          const hpBefore = enemy.currentHp ?? enemy.maxHp ?? 5;
          enemy.currentHp = Math.max(0, Math.round((hpBefore - dmg) * 10) / 10);
        }
      }
      r += dr;
      c += dc;
    }

    if (hits > 0) {
      const maxHp = p.maxHp ?? 6;
      const totalHeal = hits * healPerHit;
      p.currentHp = Math.min(maxHp, Math.round(((p.currentHp ?? maxHp) + totalHeal) * 10) / 10);
    }

    return { hits, dmg };
  }
};
