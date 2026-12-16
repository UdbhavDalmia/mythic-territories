/**
 * Ice Weaver Unit Manifest
 */
import { ICE_WEAVER_CONFIG, ICE_WEAVER_PASSIVE_DESCRIPTION } from "./constants.js";
import { GLACIAL_WALL_VALUES, GLACIAL_WALL_DESCRIPTIONS, executeGlacialWallPlacement, isValidWallPoint } from "./ability.js";

export const IceWeaverUnit = {
  key: ICE_WEAVER_CONFIG.key,
  name: ICE_WEAVER_CONFIG.name,
  team: ICE_WEAVER_CONFIG.team,
  role: ICE_WEAVER_CONFIG.role,
  image: ICE_WEAVER_CONFIG.image,
  value: ICE_WEAVER_CONFIG.value,
  stats: ICE_WEAVER_CONFIG.stats,
  passiveDescription: ICE_WEAVER_PASSIVE_DESCRIPTION,
  abilities: {
    GlacialWall: {
      name: "Glacial Wall",
      key: "GlacialWall",
      cooldown: GLACIAL_WALL_VALUES.GlacialWall.cooldown,
      range: GLACIAL_WALL_VALUES.GlacialWall.range,
      requiresTargeting: true,
      targetType: "special",
      description: GLACIAL_WALL_DESCRIPTIONS.GlacialWall
    }
  },
  abilityValues: GLACIAL_WALL_VALUES,
  descriptions: GLACIAL_WALL_DESCRIPTIONS,
  handlers: {
    executeGlacialWallPlacement,
    isValidWallPoint
  }
};
