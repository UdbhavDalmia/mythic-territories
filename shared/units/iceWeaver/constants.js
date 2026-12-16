/**
 * Ice Weaver (snowIceWeaver) Stats & Metadata
 */
export const ICE_WEAVER_CONFIG = {
  key: "snowIceWeaver",
  name: "Ice Weaver",
  team: "snow",
  role: "Shaper",
  image: "units/iceWeaver.webp",
  value: 250,
  stats: {
    name: "Ice Weaver",
    power: 2,
    stats: { hp: 8, def: 1, strength: 2, range: 3, agility: 1.9, control: 0.7 },
    ability: { name: "Glacial Wall", key: "GlacialWall" },
    veteranAbility: {
      key: "GlacialFortress",
      isPermanentUpgrade: true,
      isPassive: true
    }
  }
};

export const ICE_WEAVER_PASSIVE_DESCRIPTION =
  "Glacial Resonance — Friendly units within 1.5 tiles of your active Glacial Wall gain +0.5 Defence.";
