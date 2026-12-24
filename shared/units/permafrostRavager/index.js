// SECTION: IMPORTS
import {
  PERMAFROST_RAVAGER_STATS,
  PERMAFROST_RAVAGER_IMAGE,
  PERMAFROST_RAVAGER_VALUE,
  PERMAFROST_RAVAGER_PASSIVE_DESCRIPTION
} from "./constants.js";

import { AvalancheChargeAbility, AVALANCHE_CHARGE_VALUES } from "./ability.js";

// SECTION: UNIT EXPORT
export const PermafrostRavagerUnit = {
  key: "snowPermafrostRavager",
  team: "snow",
  name: "Permafrost Ravager",
  image: PERMAFROST_RAVAGER_IMAGE,
  value: PERMAFROST_RAVAGER_VALUE,
  stats: PERMAFROST_RAVAGER_STATS,
  passiveDescription: PERMAFROST_RAVAGER_PASSIVE_DESCRIPTION,
  abilities: {
    AvalancheCharge: AvalancheChargeAbility
  },
  abilityValues: {
    AvalancheCharge: AVALANCHE_CHARGE_VALUES
  },
  handlers: {}
};

export * from "./constants.js";
export * from "./ability.js";
