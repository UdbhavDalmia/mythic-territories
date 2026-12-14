import {
  GLACIER_MONK_STATS,
  GLACIER_MONK_IMAGE,
  GLACIER_MONK_VALUE,
  GLACIER_MONK_ROLE,
  GLACIER_MONK_PASSIVE_DESCRIPTION
} from "./constants.js";

import { CounterStanceAbility, COUNTER_STANCE_VALUES } from "./ability.js";

export const GlacierMonkUnit = {
  key: "snowGlacierMonk",
  team: "snow",
  name: "Glacier Monk",
  image: GLACIER_MONK_IMAGE,
  value: GLACIER_MONK_VALUE,
  role: GLACIER_MONK_ROLE,
  stats: GLACIER_MONK_STATS,
  passiveDescription: GLACIER_MONK_PASSIVE_DESCRIPTION,
  abilities: {
    CounterStance: CounterStanceAbility
  },
  abilityValues: {
    CounterStance: COUNTER_STANCE_VALUES
  },
  handlers: {}
};

export * from "./constants.js";
export * from "./ability.js";
