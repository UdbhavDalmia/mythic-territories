// SECTION: IMPORTS
import {
  ASHBLADE_STATS,
  ASHBLADE_IMAGE,
  ASHBLADE_VALUE,
  ASHBLADE_PASSIVE_DESCRIPTION
} from "./constants.js";

import {
  CLOSING_STRIKE_VALUES,
  FADE_INTO_ASH_VALUES
} from "./ability.js";

// SECTION: TARGET CHECK
export function isTargetLowHp(target) {
  if (!target || typeof target.currentHp !== "number") return false;
  const maxHp = target.maxHp || 1;
  return target.currentHp > 0 && target.currentHp * 2 <= maxHp;
}

// SECTION: UNIT EXPORT
export const AshbladeUnit = {
  key: "ashAshblade",
  team: "ash",
  name: "Ashblade",
  image: ASHBLADE_IMAGE,
  value: ASHBLADE_VALUE,
  stats: ASHBLADE_STATS,
  passiveDescription: ASHBLADE_PASSIVE_DESCRIPTION,
  abilities: {},
  abilityValues: {
    ClosingStrike: CLOSING_STRIKE_VALUES,
    FadeIntoAsh: FADE_INTO_ASH_VALUES
  },
  handlers: {
    getDynamicStats: (_piece, _gs, opponent) => {
      if (isTargetLowHp(opponent)) {
        return { strengthBonus: CLOSING_STRIKE_VALUES.strengthBonus };
      }
      return null;
    }
  }
};

export * from "./constants.js";
export * from "./ability.js";
