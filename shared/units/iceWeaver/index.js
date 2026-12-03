/**
 * Ice Weaver Unit Manifest
 */
import { ICE_WEAVER_CONFIG } from "./constants.js";
import { GLACIAL_WALL_VALUES, GLACIAL_WALL_DESCRIPTIONS } from "./ability.js";

export const IceWeaverUnit = {
  key: ICE_WEAVER_CONFIG.key,
  name: ICE_WEAVER_CONFIG.name,
  team: ICE_WEAVER_CONFIG.team,
  role: ICE_WEAVER_CONFIG.role,
  image: ICE_WEAVER_CONFIG.image,
  value: ICE_WEAVER_CONFIG.value,
  stats: ICE_WEAVER_CONFIG.stats,
  abilityValues: GLACIAL_WALL_VALUES,
  descriptions: GLACIAL_WALL_DESCRIPTIONS
};
