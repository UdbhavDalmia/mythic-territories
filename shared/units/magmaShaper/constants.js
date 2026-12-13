/**
 * Magma Shaper (ashMagmaShaper) Stats & Metadata
 */
export const MAGMA_SHAPER_STATS = {
  key: "ashMagmaShaper",
  name: "Magma Shaper",
  power: 2,
  stats: { hp: 7, def: 1, strength: 2.5, range: 3, agility: 1.9, control: 0.6 },
  ability: { name: "Obsidian Pillar", key: "ObsidianPillar" },
  veteranAbility: {
    key: "VolcanicBastion",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

export const MAGMA_SHAPER_IMAGE = "units/magmaShaper.webp";
export const MAGMA_SHAPER_VALUE = 250;
export const MAGMA_SHAPER_ROLE = "Mystic";
export const MAGMA_SHAPER_PASSIVE_DESCRIPTION =
  'Obsidian Bastion — Grants nearby allies +1 Defence and creates an Obsidian Pillar that deflects projectiles.';
