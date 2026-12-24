// SECTION: IMPORTS
import {
  OBSIDIAN_BINDER_STATS,
  OBSIDIAN_BINDER_IMAGE,
  OBSIDIAN_BINDER_VALUE,
  OBSIDIAN_BINDER_ROLE,
  OBSIDIAN_BINDER_PASSIVE_DESCRIPTION
} from "./constants.js";

import { MoltenTetherAbility, MOLTEN_TETHER_VALUES } from "./ability.js";

// SECTION: UNIT EXPORT
export const ObsidianBinderUnit = {
  key: "ashObsidianBinder",
  team: "ash",
  name: "Obsidian Binder",
  image: OBSIDIAN_BINDER_IMAGE,
  value: OBSIDIAN_BINDER_VALUE,
  role: OBSIDIAN_BINDER_ROLE,
  stats: OBSIDIAN_BINDER_STATS,
  passiveDescription: OBSIDIAN_BINDER_PASSIVE_DESCRIPTION,
  abilities: {
    MoltenTether: MoltenTetherAbility
  },
  abilityValues: {
    MoltenTether: MOLTEN_TETHER_VALUES
  },
  handlers: {}
};

export * from "./constants.js";
export * from "./ability.js";
