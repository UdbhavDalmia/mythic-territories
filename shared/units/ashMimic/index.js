// SECTION: IMPORTS
import {
  ASH_MIMIC_STATS,
  ASH_CLONE_STATS,
  ASH_MIMIC_IMAGE,
  ASH_MIMIC_VALUE,
  ASH_MIMIC_ROLE,
  ASH_MIMIC_PASSIVE_DESCRIPTION
} from "./constants.js";

import { ShadowProjectionAbility, SHADOW_PROJECTION_VALUES } from "./ability.js";

// SECTION: UNIT EXPORT
export const AshMimicUnit = {
  key: "ashAshMimic",
  team: "ash",
  name: "Ash Mimic",
  image: ASH_MIMIC_IMAGE,
  value: ASH_MIMIC_VALUE,
  role: ASH_MIMIC_ROLE,
  stats: ASH_MIMIC_STATS,
  cloneStats: ASH_CLONE_STATS,
  passiveDescription: ASH_MIMIC_PASSIVE_DESCRIPTION,
  abilities: {
    ShadowProjection: ShadowProjectionAbility
  },
  abilityValues: {
    ShadowProjection: SHADOW_PROJECTION_VALUES
  },
  handlers: {}
};

export * from "./constants.js";
export * from "./ability.js";
