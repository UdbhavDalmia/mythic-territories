// SECTION: IMPORTS
import {
  BLOOD_WING_STATS,
  BLOOD_WING_IMAGE,
  BLOOD_WING_VALUE,
  BLOOD_WING_ROLE,
  BLOOD_WING_PASSIVE_DESCRIPTION
} from "./constants.js";

import {
  CinderSwarmAbility,
  CINDER_SWARM_VALUES,
  COILED_STRIKE_VALUES
} from "./ability.js";

// SECTION: UNIT EXPORT
export const BloodWingUnit = {
  key: "ashBloodWing",
  team: "ash",
  name: "Blood Wing",
  image: BLOOD_WING_IMAGE,
  value: BLOOD_WING_VALUE,
  role: BLOOD_WING_ROLE,
  stats: BLOOD_WING_STATS,
  passiveDescription: BLOOD_WING_PASSIVE_DESCRIPTION,
  abilities: {
    CinderSwarm: CinderSwarmAbility
  },
  abilityValues: {
    CinderSwarm: CINDER_SWARM_VALUES,
    CoiledStrike: COILED_STRIKE_VALUES
  },
  handlers: {
    getDynamicStats: (piece) => {
      if ((piece?.coiledCharges || 0) >= COILED_STRIKE_VALUES.chargesRequired) {
        return { rangeBonus: COILED_STRIKE_VALUES.rangeBonus };
      }
      return null;
    }
  }
};

export * from "./constants.js";
export * from "./ability.js";
