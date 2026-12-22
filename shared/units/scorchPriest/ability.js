/**
 * Scorch Priest Abilities
 * - Active: Fire Storm (AoE fiery eruption + -1 DEF scorch + Unstable Ground center)
 */

import { applyAbilityDamage, getEffectiveDefenseSafe } from "../../combatHelpers.js";

export const FIRE_STORM_VALUES = {
  cooldown: 6,
  range: 3.2,
  radius: 1.5,
  veteranRadius: 2.0,
  baseDamage: 4,
  defShredAmount: 1,
  defShredDuration: 2,
  hazardDuration: 2
};

/**
 * Active Ability: Fire Storm
 * Calls down a magical vortex of sacred fire on the target zone, dealing 4 base damage
 * (reduced by enemy Defence) to all enemies in the area, applying -1 Defence for 2 turns,
 * and igniting the center tile as Unstable Ground for 2 turns.
 */
export const FireStormAbility = {
  name: "Fire Storm",
  cooldown: FIRE_STORM_VALUES.cooldown,
  requiresTargeting: true,
  range: FIRE_STORM_VALUES.range,
  targetType: "any",
  canBeBlocked: true,
  effect: (p, t, gs) => {
    const radius =
      p.isVeteran || p.isVeteranHeartOfTheInferno
        ? FIRE_STORM_VALUES.veteranRadius
        : FIRE_STORM_VALUES.radius;

    const wildfireBonus = gs?.factionPassives?.ash?.ascension?.wildfire ? 0.5 : 0;

    const enemies = (gs.pieces || []).filter(
      (u) =>
        u &&
        u.team !== p.team &&
        (u.currentHp === undefined || u.currentHp > 0) &&
        Math.hypot(u.row - t.r, u.col - t.c) <= radius + 0.05
    );

    gs.debuffs = gs.debuffs || [];

    for (const enemy of enemies) {
      const def = getEffectiveDefenseSafe(enemy, gs);
      const dmg = Math.max(0, FIRE_STORM_VALUES.baseDamage - def) + wildfireBonus;
      applyAbilityDamage(enemy, dmg, gs);

      if (enemy.currentHp === undefined || enemy.currentHp > 0) {
        const existing = gs.debuffs.find(
          (d) => d && d.pieceId === enemy.id && d.name === "FireStormScorch"
        );
        if (existing) {
          existing.duration = Math.max(existing.duration || 0, FIRE_STORM_VALUES.defShredDuration);
        } else {
          gs.debuffs.push({
            pieceId: enemy.id,
            name: "FireStormScorch",
            amount: FIRE_STORM_VALUES.defShredAmount,
            duration: FIRE_STORM_VALUES.defShredDuration,
            casterTeam: p.team
          });
        }
      }
    }

    // Ignite the center tile as Unstable Ground if empty/valid
    const gridR = Math.round(t.r);
    const gridC = Math.round(t.c);
    if (gridR >= 0 && gridR < 10 && gridC >= 0 && gridC < 10) {
      gs.unstableGrounds = gs.unstableGrounds || [];
      const existingHazard = gs.unstableGrounds.find((ug) => ug.r === gridR && ug.c === gridC);
      if (existingHazard) {
        existingHazard.duration = Math.max(existingHazard.duration || 0, FIRE_STORM_VALUES.hazardDuration);
      } else {
        gs.unstableGrounds.push({
          r: gridR,
          c: gridC,
          duration: FIRE_STORM_VALUES.hazardDuration,
          team: p.team
        });
      }
    }
  }
};
