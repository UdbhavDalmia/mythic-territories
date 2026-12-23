// SECTION: STATS & METADATA
export const GLACIAL_BRUTE_STATS = {
  key: "snowGlacialBrute",
  name: "Glacial Brute",
  stats: { hp: 9.5, def: 2, strength: 3.5, range: 1.5, agility: 1.5, control: 0.7 },
  ability: { name: "Chain of Death", key: "ChainOfDeath" },
  veteranAbility: {
    key: "ExecutionersChill",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

// SECTION: ASSET & VALUE CONSTANTS
export const GLACIAL_BRUTE_IMAGE = "units/glacialBrute.webp";
export const GLACIAL_BRUTE_VALUE = 300;
export const GLACIAL_BRUTE_PASSIVE_DESCRIPTION =
  "Predator's Instinct — Deals +1 bonus damage to enemies below 50% HP or Rooted.";
