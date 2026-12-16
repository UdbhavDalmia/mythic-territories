/**
 * Ice Wisp (snowIceWisp) Stats & Metadata
 */
export const ICE_WISP_STATS = {
  key: "snowIceWisp",
  name: "Ice Wisp",
  power: 0,
  stats: { hp: 2, def: 1, strength: 1, range: 1, agility: 2, control: 0.4 },
  passiveAbility: "AColdFarewell"
};

export const ICE_WISP_IMAGE = "units/wisp.webp";
export const ICE_WISP_VALUE = 50;
export const ICE_WISP_ROLE = "Minion";
export const ICE_WISP_PASSIVE_DESCRIPTION =
  'A Cold Farewell — On death, blasts nearby enemies (Radius 1.5) for 2 damage and leaves a 4-turn storm (allies heal 1 HP/turn & gain +1 Strength; enemies lose 0.4 Agility and drop to 0 Control).';
