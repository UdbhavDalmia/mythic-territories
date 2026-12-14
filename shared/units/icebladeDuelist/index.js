import {
  ICEBLADE_DUELIST_STATS,
  ICEBLADE_DUELIST_IMAGE,
  ICEBLADE_DUELIST_VALUE,
  ICEBLADE_DUELIST_ROLE,
  ICEBLADE_DUELIST_PASSIVE_DESCRIPTION
} from "./constants.js";

import { ShatterstrikeAbility, SHATTERSTRIKE_VALUES } from "./ability.js";

export const IcebladeDuelistUnit = {
  key: "snowIcebladeDuelist",
  team: "snow",
  name: "Iceblade Duelist",
  image: ICEBLADE_DUELIST_IMAGE,
  value: ICEBLADE_DUELIST_VALUE,
  role: ICEBLADE_DUELIST_ROLE,
  stats: ICEBLADE_DUELIST_STATS,
  passiveDescription: ICEBLADE_DUELIST_PASSIVE_DESCRIPTION,
  abilities: {
    Shatterstrike: ShatterstrikeAbility
  },
  abilityValues: {
    Shatterstrike: SHATTERSTRIKE_VALUES
  },
  handlers: {}
};

export * from "./constants.js";
export * from "./ability.js";
