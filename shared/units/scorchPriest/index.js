// SECTION: IMPORTS
import {
  SCORCH_PRIEST_STATS,
  SCORCH_PRIEST_IMAGE,
  SCORCH_PRIEST_VALUE,
  SCORCH_PRIEST_PASSIVE_DESCRIPTION
} from "./constants.js";

import { FireStormAbility, FIRE_STORM_VALUES } from "./ability.js";

// SECTION: UNIT EXPORT
export const ScorchPriestUnit = {
  key: "ashScorchPriest",
  team: "ash",
  name: "Scorch Priest",
  image: SCORCH_PRIEST_IMAGE,
  value: SCORCH_PRIEST_VALUE,
  stats: SCORCH_PRIEST_STATS,
  passiveDescription: SCORCH_PRIEST_PASSIVE_DESCRIPTION,
  abilities: {
    FireStorm: FireStormAbility
  },
  abilityValues: {
    FireStorm: FIRE_STORM_VALUES
  },
  handlers: {}
};

export * from "./constants.js";
export * from "./ability.js";
