/**
 * Yeti Abilities
 * - Active: Glacial Cleave (Melee AoE + Frostbite debuff)
 */

import { applyAbilityDamage, applyDebuffToPiece } from "../../combatHelpers.js";

export const GROUND_STOMP_VALUES = {
  cooldown: 5,
  range: 1.5,
  radius: 1.5,
  damage: 2,
  strDebuff: 0.5,
  agiDebuff: 0.3,
  duration: 2
};

function getPieceAt(r, c, pieces = []) {
  return pieces.find((p) => Math.hypot(p.row - r, p.col - c) < 0.7) || null;
}

/**
 * Active Ability: Glacial Cleave
 * Sweeps target + adjacent enemies within 1.5 of target, dealing 2 damage
 * and applying Frostbite (-0.5 Strength, -0.3 Agility for 2 turns).
 */
export const GroundStompAbility = {
  name: "Ground Stomp",
  cooldown: GROUND_STOMP_VALUES.cooldown,
  requiresTargeting: true,
  range: GROUND_STOMP_VALUES.range,
  targetType: "enemy",
  canBeBlocked: true,
  effect: (p, t, gs) => {
    const primary = getPieceAt(t.r, t.c, gs.pieces);
    if (!primary) return;

    const targets = (gs.pieces || []).filter(
      (u) =>
        u &&
        u.team !== p.team &&
        (u.currentHp === undefined || u.currentHp > 0) &&
        Math.hypot(u.row - t.r, u.col - t.c) <= GROUND_STOMP_VALUES.radius + 0.05
    );

    for (const enemy of targets) {
      applyAbilityDamage(enemy, GROUND_STOMP_VALUES.damage, gs);

      applyDebuffToPiece(
        enemy,
        p.team,
        {
          type: "frostbite",
          strDebuff: GROUND_STOMP_VALUES.strDebuff,
          agiDebuff: GROUND_STOMP_VALUES.agiDebuff,
          duration: GROUND_STOMP_VALUES.duration
        },
        gs
      );
    }
  }
};
