/**
 * Frost Lord (snowFrostLord) Stats & Metadata
 */
export const FROST_LORD_STATS = {
  key: "snowFrostLord",
  name: "Frost Lord",
  power: 5,
  stats: { 
    hp: 13, 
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

export const FROST_LORD_IMAGE = "units/frostLord.webp";
export const FROST_LORD_VALUE = 1000;
export const FROST_LORD_ROLE = "Tyrant"; // Leader piece in TEAM_PIECES.snow

export const FROST_LORD_PASSIVE_DESCRIPTION = 
  "Help From Above — Once every 10 turns, survives lethal damage at 1 HP: becomes invulnerable for 3 turns (personal STR becomes 3) and grants nearby allies (Range 1.5) +1 Strength.";
