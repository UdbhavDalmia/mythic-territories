// SECTION: STATS & METADATA
export const ICE_WEAVER_CONFIG = {
  key: "snowIceWeaver",
  name: "Ice Weaver",
  team: "snow",
  image: "units/iceWeaver.webp",
  value: 250,
  stats: {
    name: "Ice Weaver",
    stats: { hp: 7.5, def: 1, strength: 2, range: 3, agility: 1.9, control: 0.7 },
    ability: { name: "Glacial Wall", key: "GlacialWall" },
    veteranAbility: {
      key: "GlacialWall",
      isPermanentUpgrade: true,
      isPassive: true
    }
  }
};

// SECTION: PASSIVE DESCRIPTION
export const ICE_WEAVER_PASSIVE_DESCRIPTION =
  "Glacial Resonance — Friendly units within 1.5 tiles of your active Glacial Wall gain +0.5 Defence.";
