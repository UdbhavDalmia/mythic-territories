/**
 * Iceblade Duelist (snowIcebladeDuelist) Stats & Metadata
 */
export const ICEBLADE_DUELIST_STATS = {
  key: "snowIcebladeDuelist",
  name: "Iceblade Duelist",
  power: 2,
  stats: { hp: 7, def: 1, strength: 2.5, range: 1.5, agility: 2.3, control: 0.5 },
  ability: { name: "Shatterstrike", key: "Shatterstrike" },
  veteranAbility: {
    key: "WintersEdge",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

export const ICEBLADE_DUELIST_IMAGE = "units/icebladeDuelist.webp";
export const ICEBLADE_DUELIST_VALUE = 200;
export const ICEBLADE_DUELIST_ROLE = "Skirmisher";
export const ICEBLADE_DUELIST_PASSIVE_DESCRIPTION =
  "Hit and Run — After attacking an enemy, immediately step 1 orthogonal tile (or diagonally too when Veteran) into an empty square, or stay put.";
