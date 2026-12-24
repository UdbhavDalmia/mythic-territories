// SECTION: IMPORTS
import {
  SLAG_MORTAR_STATS,
  SLAG_MORTAR_IMAGE,
  SLAG_MORTAR_VALUE,
  SLAG_MORTAR_ROLE,
  SLAG_MORTAR_PASSIVE_DESCRIPTION
} from "./constants.js";

import { HIGH_ARC_SHELL_VALUES } from "./ability.js";

// SECTION: UNIT EXPORT
export const SlagMortarUnit = {
  key: "ashSlagMortar",
  team: "ash",
  name: "Slag Mortar",
  image: SLAG_MORTAR_IMAGE,
  value: SLAG_MORTAR_VALUE,
  role: SLAG_MORTAR_ROLE,
  stats: SLAG_MORTAR_STATS,
  passiveDescription: SLAG_MORTAR_PASSIVE_DESCRIPTION,
  abilities: {},
  abilityValues: {
    HighArcShell: HIGH_ARC_SHELL_VALUES
  },
  handlers: {}
};

export * from "./constants.js";
export * from "./ability.js";
