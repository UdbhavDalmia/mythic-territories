/**
 * Soul Freeze (snowSoulFreeze) Stats & Metadata
 */
export const SOUL_FREEZE_STATS = {
  key: "snowSoulFreeze",
  name: "Soul Freeze",
  power: 2,
  stats: { hp: 7, def: 1, strength: 2.5, range: 3.2, agility: 2, control: 0.9 },
  ability: { name: "Frost Shower", key: "FrostShower" },
  veteranAbility: {
    key: "EyeOfTheBlizzard",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

export const SOUL_FREEZE_IMAGE = "units/soulFreeze.webp";
export const SOUL_FREEZE_VALUE = 450;
export const SOUL_FREEZE_ROLE = "Priest";
export const SOUL_FREEZE_PASSIVE_DESCRIPTION =
  "Freezing Gale — Basic attacks apply Chill (-0.2 Agility for 2 turns, does not stack). Enemies ending their turn adjacent (Range ≤ 1.5) lose 0.3 Agility.";
