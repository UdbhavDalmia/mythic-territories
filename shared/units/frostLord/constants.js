// SECTION: STATS & METADATA
export const FROST_LORD_STATS = {
  key: "snowFrostLord",
  name: "Frost Lord",
  stats: {
    hp: 12.5,
    def: 3,
    strength: 4.5,
    range: 1.5,
    agility: 1.8,
    control: 1.4
  },
  ability: {
    name: "Frostfall Blessing",
    key: "FrostfallBlessing"
  },
  veteranAbility: null
};

// SECTION: ASSET & VALUE CONSTANTS
export const FROST_LORD_IMAGE = "units/frostLord.webp";
export const FROST_LORD_VALUE = 1000;

export const FROST_LORD_PASSIVE_DESCRIPTION =
  "Help From Above — Once every 10 turns, survives lethal damage at 1 HP: becomes invulnerable for 3 turns (personal STR becomes 3) and grants nearby allies (Range 1.5) +1 Strength.";
