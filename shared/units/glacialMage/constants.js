// SECTION: STATS & METADATA
export const GLACIAL_MAGE_STATS = {
  key: "snowGlacialMage",
  name: "Glacial Mage",
  stats: { hp: 7, def: 1.5, strength: 2.5, range: 3.5, agility: 1.4, control: 0.9 },
  ability: { name: "Glacial Fracture", key: "GlacialFracture" },
  veteranAbility: {
    key: "WispEnhancement",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

// SECTION: ASSET & VALUE CONSTANTS
export const GLACIAL_MAGE_IMAGE = "units/glacialMage.webp";
export const GLACIAL_MAGE_VALUE = 500;
export const GLACIAL_MAGE_PASSIVE_DESCRIPTION =
  'Frost Duo — Gains +0.2 Control and +0.2 Agility per active Ice Wisp; gains an additional +0.5 Strength if both Wisps are active.';
