/**
 * Glacier Monk (snowGlacierMonk) Stats & Metadata
 */
export const GLACIER_MONK_STATS = {
  key: "snowGlacierMonk",
  name: "Glacier Monk",
  power: 2,
  stats: { hp: 7, def: 1.5, strength: 2.5, range: 1.5, agility: 1.3, control: 0.9 },
  ability: { name: "Counter-Stance", key: "CounterStance" },
  veteranAbility: {
    key: "EnlightenedFocus",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

export const GLACIER_MONK_IMAGE = "units/sprites/glacierMonk/idle.webp";
export const GLACIER_MONK_VALUE = 250;
export const GLACIER_MONK_ROLE = "Mystic";
export const GLACIER_MONK_PASSIVE_DESCRIPTION =
  "Inner Chill — Gains +0.5 Defence if Glacier Monk did not move on its previous turn.";
