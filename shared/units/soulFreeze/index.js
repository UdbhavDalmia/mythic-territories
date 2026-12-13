import {
  SOUL_FREEZE_STATS,
  SOUL_FREEZE_IMAGE,
  SOUL_FREEZE_VALUE,
  SOUL_FREEZE_ROLE,
  SOUL_FREEZE_PASSIVE_DESCRIPTION
} from "./constants.js";

import { FrostShowerAbility, FROST_SHOWER_VALUES } from "./ability.js";

export const SoulFreezeUnit = {
  key: "snowSoulFreeze",
  team: "snow",
  name: "Soul Freeze",
  image: SOUL_FREEZE_IMAGE,
  value: SOUL_FREEZE_VALUE,
  role: SOUL_FREEZE_ROLE,
  stats: SOUL_FREEZE_STATS,
  passiveDescription: SOUL_FREEZE_PASSIVE_DESCRIPTION,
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
