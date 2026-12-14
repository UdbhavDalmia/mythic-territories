import {
  FROST_ARCHER_STATS,
  FROST_ARCHER_IMAGE,
  FROST_ARCHER_VALUE,
  FROST_ARCHER_ROLE,
  FROST_ARCHER_PASSIVE_DESCRIPTION
} from "./constants.js";

import { FrostShowerAbility, FROST_SHOWER_VALUES } from "./ability.js";

export const FrostArcherUnit = {
  key: "snowFrostArcher",
  team: "snow",
  name: "Frost Archer",
  image: FROST_ARCHER_IMAGE,
  value: FROST_ARCHER_VALUE,
  role: FROST_ARCHER_ROLE,
  stats: FROST_ARCHER_STATS,
  passiveDescription: FROST_ARCHER_PASSIVE_DESCRIPTION,
  abilities: {
    FrostShower: FrostShowerAbility
  },
  abilityValues: {
    FrostShower: FROST_SHOWER_VALUES
  },
  handlers: {}
};

export * from "./constants.js";
export * from "./ability.js";
