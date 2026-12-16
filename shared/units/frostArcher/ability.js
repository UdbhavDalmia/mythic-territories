/**
 * Frost Archer Abilities
 * - Active: Frost Shower (AoE arrow rain + Frost territory)
 */

import { applyAbilityDamage, getEffectiveDefenseSafe } from "../../combatHelpers.js";

export const FROST_SHOWER_VALUES = {
  cooldown: 6,
  range: 3.2,
  radius: 1.5,
  veteranRadius: 2.0,
  baseDamage: 4
};

/**
 * Active Ability: Frost Shower
 * Unleashes a wind-driven arrow rain on the target zone, dealing 4 base damage
 * (reduced by enemy Defence) to all enemies in the area and claiming Frost territory on the center tile.
 */
export const FrostShowerAbility = {
  name: "Frost Shower",
  cooldown: FROST_SHOWER_VALUES.cooldown,
  requiresTargeting: true,
  range: FROST_SHOWER_VALUES.range,
  targetType: "any",
  canBeBlocked: true,
  effect: (p, t, gs) => {
    const radius =
      p.isVeteran || p.isVeteranEyeOfTheBlizzard
        ? FROST_SHOWER_VALUES.veteranRadius
        : FROST_SHOWER_VALUES.radius;

    const enemies = (gs.pieces || []).filter(
      (u) =>
        u &&
        u.team !== p.team &&
        (u.currentHp === undefined || u.currentHp > 0) &&
        Math.hypot(u.row - t.r, u.col - t.c) <= radius + 0.05
    );

    for (const enemy of enemies) {
      const def = getEffectiveDefenseSafe(enemy, gs);
      const dmg = Math.max(0, FROST_SHOWER_VALUES.baseDamage - def);
      applyAbilityDamage(enemy, dmg, gs);
    }

    // Leave Frost territory on the center tile
    const gridR = Math.round(t.r);
    const gridC = Math.round(t.c);
    const pos = `${gridR},${gridC}`;
    if (gs.snowTerritory && gs.ashTerritory) {
      (p.team === "snow" ? gs.snowTerritory : gs.ashTerritory).add(pos);
      (p.team === "snow" ? gs.ashTerritory : gs.snowTerritory).delete(pos);
    }
    if (gs.territoryCaptureTurn) {
      gs.territoryCaptureTurn[pos] = gs.turnCount;
    }
    if (gs.territory && Array.isArray(gs.territory[t.r])) {
      gs.territory[t.r][t.c] = p.team;
    }
  }
};
