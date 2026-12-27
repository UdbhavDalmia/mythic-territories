// SECTION: STATS & METADATA
export const FURNACE_GOLEM_STATS = {
  key: "ashFurnaceGolem",
  name: "Furnace Golem",
  stats: { hp: 10.5, def: 2.5, strength: 2, range: 1.5, agility: 1.5, control: 0.9 },
  ability: { name: "Furnace Beam", key: "FurnaceBeam" },
  veteranAbility: {
    key: "PressurizedCore",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

// SECTION: ASSET & VALUE CONSTANTS
export const FURNACE_GOLEM_IMAGE = "units/furnaceGolem.webp";
export const FURNACE_GOLEM_VALUE = 300;
export const FURNACE_GOLEM_PASSIVE_DESCRIPTION =
  "Furnace Core & Core Rupture — Gains +1 Heat (max 3; 4 if Veteran) at end of non-attacking turns when an enemy is within 3 tiles. Gains +0.5 Strength per Heat; normal attacks spend 1 Heat. Explodes on death at ≥2 Heat for 1.5 (2.0 at 3+) unavoidable AoE damage.";
