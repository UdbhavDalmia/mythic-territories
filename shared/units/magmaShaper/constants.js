// SECTION: STATS & METADATA
export const MAGMA_SHAPER_STATS = {
  key: "ashMagmaShaper",
  name: "Magma Shaper",
  stats: { hp: 7.5, def: 1, strength: 2.5, range: 3, agility: 1.9, control: 0.7 },
  ability: { name: "Obsidian Pillar", key: "ObsidianPillar" },
  veteranAbility: {
    key: "VolcanicBastion",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

// SECTION: ASSET & VALUE CONSTANTS
export const MAGMA_SHAPER_IMAGE = "units/magmaShaper.webp";
export const MAGMA_SHAPER_VALUE = 250;
export const MAGMA_SHAPER_PASSIVE_DESCRIPTION =
  'Obsidian Bastion — Grants nearby allies +1 Defence and creates an Obsidian Pillar that deflects projectiles.';
