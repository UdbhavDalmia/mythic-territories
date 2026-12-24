// SECTION: STATS & METADATA
export const SCORCH_PRIEST_STATS = {
  key: "ashScorchPriest",
  name: "Scorch Priest",
  stats: { hp: 7, def: 1, strength: 2.5, range: 3.2, agility: 2, control: 0.9 },
  ability: { name: "Fire Storm", key: "FireStorm" },
  veteranAbility: {
    key: "HeartOfTheInferno",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

// SECTION: ASSET & VALUE CONSTANTS
export const SCORCH_PRIEST_IMAGE = "units/scorchPriest.webp";
export const SCORCH_PRIEST_VALUE = 450;
export const SCORCH_PRIEST_PASSIVE_DESCRIPTION =
  "Heat Wave — Basic attacks scorch targets (-0.3 Defence for 2 turns, non-stacking). Enemies ending their turn adjacent (Range ≤ 1.5) take 0.5 unavoidable burn damage (1.0 Veteran).";
