/**
 * Frost Archer (snowFrostArcher) Stats & Metadata
 */
export const FROST_ARCHER_STATS = {
  key: "snowFrostArcher",
  name: "Frost Archer",
  power: 2,
  stats: { hp: 7, def: 1, strength: 2.5, range: 3.2, agility: 2, control: 0.9 },
  ability: { name: "Frost Shower", key: "FrostShower" },
  veteranAbility: {
    key: "EyeOfTheBlizzard",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

export const FROST_ARCHER_IMAGE = "units/frostArcher.webp";
export const FROST_ARCHER_VALUE = 450;
export const FROST_ARCHER_ROLE = "Priest";
export const FROST_ARCHER_PASSIVE_DESCRIPTION =
  "Freezing Gale — Basic attacks chill targets (-0.2 Agility for 2 turns, non-stacking). Enemies ending their turn adjacent (Range ≤ 1.5) lose 0.3 Agility for 2 turns.";
