/**
 * Ice Weaver (snowIceWeaver) Stats & Metadata
 */
export const ICE_WEAVER_CONFIG = {
  key: "snowIceWeaver",
  name: "Ice Weaver",
  team: "snow",
  role: "Shaper",
  image: "units/ice-weaver.webp",
  value: 250,
  stats: {
    name: "Ice Weaver",
    power: 2,
    stats: { hp: 7, def: 1, strength: 2, range: 2, agility: 2.4, control: 0.6 },
    ability: { name: "Glacial Wall", key: "GlacialWall" },
    veteranAbility: {
      key: "GlacialFortress",
      isPermanentUpgrade: true,
      isPassive: true
    }
  }
};
