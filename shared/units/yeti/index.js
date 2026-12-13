import {
  YETI_STATS,
  YETI_IMAGE,
  YETI_VALUE,
  YETI_ROLE,
  YETI_PASSIVE_DESCRIPTION
} from "./constants.js";

import {
  GroundStompAbility,
  GROUND_STOMP_VALUES
} from "./ability.js";

export const YetiUnit = {
  key: "snowYeti",
  team: "snow",
  name: "Yeti",
  image: YETI_IMAGE,
  value: YETI_VALUE,
  role: YETI_ROLE,
  stats: YETI_STATS,
  passiveDescription: YETI_PASSIVE_DESCRIPTION,
  abilities: {
    GroundStomp: GroundStompAbility
  },
  abilityValues: {
    GroundStomp: GROUND_STOMP_VALUES
  },
  handlers: {}
};

export * from "./constants.js";
export * from "./ability.js";
