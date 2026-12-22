import { getEffectiveDefenseSafe } from "../../combatHelpers.js";

/**
 * Furnace Golem Abilities & Heat Constants
 * - Active: Furnace Beam (Infinite-range straight line across board; deals (2 + 0.5*Heat) * 6/(Def+6), min 0.5; spends all Heat)
 * - Death Passive: Core Rupture (At >=2 Heat on death, explodes for 1.5 or 2.0 unavoidable AoE damage within 1.5 tiles)
 */

export const FURNACE_BEAM_VALUES = {
  cooldown: 4,
  range: 99,
  baseDamage: 2,
  heatScale: 0.5,
  minDamage: 0.5,
  veteranHealPerHeat: 0.5
};

export const CORE_RUPTURE_VALUES = {
  radius: 1.5,
  minHeat: 2,
  baseDamage: 1.5,
  highHeatThreshold: 3,
  highHeatDamage: 2.0
};

export const HEAT_VALUES = {
  maxBaseHeat: 3,
  maxVeteranHeat: 4,
  proximityRadius: 3.1,
  strengthPerHeat: 0.5
};

/**
 * Returns all board squares along the 8 cardinal/diagonal rays from the caster.
 */
export function getFurnaceBeamTargets(piece, gs) {
  if (!piece || (piece.heat || 0) < 1) return [];
  const rows = gs?.boardRows || 10;
  const cols = gs?.boardCols || 10;
  const targets = [];
  const dirs = [
    [-1, 0], [1, 0], [0, -1], [0, 1],
    [-1, -1], [-1, 1], [1, -1], [1, 1]
  ];
  for (const [dr, dc] of dirs) {
    let r = piece.row + dr;
    let c = piece.col + dc;
    while (r >= 0 && r < rows && c >= 0 && c < cols) {
      targets.push({ r, c });
      r += dr;
      c += dc;
    }
  }
  return targets;
}

/**
 * Active Ability: Furnace Beam
 * Fires a searing straight-line beam across the entire board in the chosen direction.
 * Deals (2 + 0.5 * Heat) minus target's Defence (minimum 0.5) to all enemies in the line,
 * then resets Heat to 0. Veteran heals 0.5 HP per Heat spent.
 */
export const FurnaceBeamAbility = {
  name: "Furnace Beam",
  cooldown: FURNACE_BEAM_VALUES.cooldown,
  requiresTargeting: true,
  range: FURNACE_BEAM_VALUES.range,
  targetType: "special",
  canBeBlocked: true,
  canUse: (p) => (p?.heat || 0) >= 1,
  specialTargeting: (p, t) => {
    if (!p || !t || (p.heat || 0) < 1) return false;
    const dr = Math.abs(t.r - p.row);
    const dc = Math.abs(t.c - p.col);
    return (dr > 0 || dc > 0) && (dr === 0 || dc === 0 || dr === dc);
  },
  getValidTargets: (p, gs) => getFurnaceBeamTargets(p, gs),
  effect: (p, target, gs, helpers = {}) => {
    const heat = p?.heat || 0;
    if (heat < 1 || !target) return;

    const dr = Math.sign(target.r - p.row);
    const dc = Math.sign(target.c - p.col);
    if (dr === 0 && dc === 0) return;

    const rows = gs?.boardRows || 10;
    const cols = gs?.boardCols || 10;
    const rawDamage = FURNACE_BEAM_VALUES.baseDamage + FURNACE_BEAM_VALUES.heatScale * heat;

    const hitTargets = [];
    let r = p.row + dr;
    let c = p.col + dc;
    while (r >= 0 && r < rows && c >= 0 && c < cols) {
      const enemy = (gs?.pieces || []).find(
        (u) =>
          u &&
          u.team !== p.team &&
          Math.round(u.row) === r &&
          Math.round(u.col) === c &&
          (u.currentHp === undefined || u.currentHp > 0)
      );
      if (enemy) {
        const def = Math.max(0, getEffectiveDefenseSafe(enemy, gs));
        const dmg = Math.max(
          FURNACE_BEAM_VALUES.minDamage,
          Math.round(rawDamage * (6 / (def + 6)) * 10) / 10
        );
        if (helpers.applyDamage) {
          helpers.applyDamage(enemy, dmg, { attacker: p });
        } else {
          const hpBefore = enemy.currentHp ?? enemy.maxHp ?? 5;
          enemy.currentHp = Math.max(0, Math.round((hpBefore - dmg) * 10) / 10);
        }
        hitTargets.push({ r, c, pieceId: enemy.id, damage: dmg });
      }
      r += dr;
      c += dc;
    }

    const isVet = Boolean(p.isVeteran || p.isVeteranPressurizedCore);
    if (isVet) {
      const maxHp = p.maxHp ?? 9;
      const heal = FURNACE_BEAM_VALUES.veteranHealPerHeat * heat;
      p.currentHp = Math.min(maxHp, Math.round(((p.currentHp ?? maxHp) + heal) * 10) / 10);
    }

    p.heat = 0;
    return { dr, dc, rawDamage, hitTargets, heatSpent: heat };
  }
};
