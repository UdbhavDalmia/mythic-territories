import {
  FURNACE_GOLEM_STATS,
  FURNACE_GOLEM_IMAGE,
  FURNACE_GOLEM_VALUE,
  FURNACE_GOLEM_PASSIVE_DESCRIPTION
} from "./constants.js";

import {
  FurnaceBeamAbility,
  FURNACE_BEAM_VALUES,
  CORE_RUPTURE_VALUES,
  HEAT_VALUES
} from "./ability.js";

export const FurnaceGolemUnit = {
  key: "ashFurnaceGolem",
  team: "ash",
  name: "Furnace Golem",
  image: FURNACE_GOLEM_IMAGE,
  value: FURNACE_GOLEM_VALUE,
  stats: FURNACE_GOLEM_STATS,
  passiveDescription: FURNACE_GOLEM_PASSIVE_DESCRIPTION,
  abilities: {
    FurnaceBeam: FurnaceBeamAbility
  },
  abilityValues: {
    FurnaceBeam: FURNACE_BEAM_VALUES,
    CoreRupture: CORE_RUPTURE_VALUES,
    Heat: HEAT_VALUES
  },
  handlers: {
    getDynamicStats: (piece) => {
      const heat = piece?.heat || 0;
      if (heat <= 0) return null;
      return {
        strengthBonus: Math.round(heat * HEAT_VALUES.strengthPerHeat * 10) / 10
      };
    },
    onDeath: (piece, _attacker, gs, context = {}) => {
      const heat = piece?.heat || 0;
      if (heat < CORE_RUPTURE_VALUES.minHeat || !gs?.pieces) return;
      const dmg = heat >= CORE_RUPTURE_VALUES.highHeatThreshold
        ? CORE_RUPTURE_VALUES.highHeatDamage
        : CORE_RUPTURE_VALUES.baseDamage;

      gs.pieces.forEach((enemy) => {
        if (
          enemy &&
          enemy.team !== piece.team &&
          (enemy.currentHp === undefined || enemy.currentHp > 0) &&
          Math.hypot(enemy.row - piece.row, enemy.col - piece.col) <= CORE_RUPTURE_VALUES.radius + 0.1
        ) {
          if (context.applyDamage) {
            context.applyDamage(enemy, dmg, { attacker: piece, bypassShields: false });
          } else {
            const hpBefore = enemy.currentHp ?? enemy.maxHp ?? 5;
            enemy.currentHp = Math.max(0, Math.round((hpBefore - dmg) * 10) / 10);
          }
        }
      });
    }
  }
};

export * from "./constants.js";
export * from "./ability.js";
