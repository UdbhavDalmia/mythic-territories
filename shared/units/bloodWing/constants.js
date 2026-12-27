// SECTION: STATS & METADATA
export const BLOOD_WING_STATS = {
  key: "ashBloodWing",
  name: "Blood Wing",
  stats: { hp: 8.5, def: 1.5, strength: 2.5, range: 1.5, agility: 2.6, control: 0.4 },
  ability: { name: "Cinder Swarm", key: "CinderSwarm" },
  veteranAbility: {
    key: "CreepyHarvest",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

// SECTION: ASSET & VALUE CONSTANTS
export const BLOOD_WING_IMAGE = "units/bloodWing.webp";
export const BLOOD_WING_VALUE = 150;
export const BLOOD_WING_ROLE = "Brawler";
export const BLOOD_WING_PASSIVE_DESCRIPTION =
  "Coiled Strike — Every 2nd consecutive non-attacking turn charges Coiled Strike, extending melee attack range from 1.5 to 2.5 tiles until Blood Wing attacks.";
