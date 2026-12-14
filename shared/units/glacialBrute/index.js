import {
  GLACIAL_BRUTE_STATS,
  GLACIAL_BRUTE_IMAGE,
  GLACIAL_BRUTE_VALUE,
  GLACIAL_BRUTE_ROLE,
  GLACIAL_BRUTE_PASSIVE_DESCRIPTION
} from "./constants.js";

import { ChainOfDeathAbility, CHAIN_OF_DEATH_VALUES } from "./ability.js";

export const GlacialBruteUnit = {
  key: "snowGlacialBrute",
  team: "snow",
  name: "Glacial Brute",
  image: GLACIAL_BRUTE_IMAGE,
  value: GLACIAL_BRUTE_VALUE,
  role: GLACIAL_BRUTE_ROLE,
  stats: GLACIAL_BRUTE_STATS,
  passiveDescription: GLACIAL_BRUTE_PASSIVE_DESCRIPTION,
  abilities: {
    ChainOfDeath: ChainOfDeathAbility
  },
  abilityValues: {
    ChainOfDeath: CHAIN_OF_DEATH_VALUES
  },
  handlers: {}
};

export * from "./constants.js";
export * from "./ability.js";
