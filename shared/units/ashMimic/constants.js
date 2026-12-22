/**
 * Ash Mimic (ashAshMimic) & Ash Clone (ashAshClone) Stats & Metadata
 */
export const ASH_MIMIC_STATS = {
  key: "ashAshMimic",
  name: "Ash Mimic",
  stats: { hp: 6, def: 1, strength: 2, range: 1.5, agility: 2.4, control: 0.3 },
  ability: { name: "Shadow Projection", key: "ShadowProjection" },
  veteranAbility: {
    key: "DoubleVision",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

export const ASH_CLONE_STATS = {
  key: "ashAshClone",
  name: "Ash Clone",
  stats: { hp: 3, def: 1, strength: 0, range: 0, agility: 1.5, control: 0 },
  ability: null,
  veteranAbility: null
};

export const ASH_MIMIC_IMAGE = "units/cinderScout.webp";
export const ASH_MIMIC_VALUE = 150;
export const ASH_MIMIC_ROLE = "Shaper";
export const ASH_MIMIC_PASSIVE_DESCRIPTION =
  "Backfire — Any enemy that destroys Ash Mimic's Clone is Rooted for 1 turn and takes 1.0 unavoidable burn damage (1.5 if Veteran).";
