/**
 * Blood Wing (ashAshReaver) Stats & Metadata
 * Tier-1 (Light) Creature of the Night & Ash — Mortis-style Coiled Strike + Cinder Swarm.
 */
export const BLOOD_WING_STATS = {
  key: "ashBloodWing",
  name: "Blood Wing",
  stats: { hp: 6, def: 1, strength: 2, range: 1.5, agility: 2.6, control: 0.3 },
  ability: { name: "Cinder Swarm", key: "CinderSwarm" },
  veteranAbility: {
    key: "CreepyHarvest",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

export const BLOOD_WING_IMAGE = "units/bloodWing.webp";
export const BLOOD_WING_VALUE = 150;
export const BLOOD_WING_ROLE = "Brawler";
export const BLOOD_WING_PASSIVE_DESCRIPTION =
  "Coiled Strike — Every 2nd consecutive non-attacking turn charges Coiled Strike, extending melee attack range from 1.5 to 2.5 tiles until Blood Wing attacks.";
