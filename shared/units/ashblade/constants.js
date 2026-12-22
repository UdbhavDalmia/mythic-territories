/**
 * Ashblade (ashAshblade) Stats & Metadata
 * Passive-only Tier 1 Engage/Disengage Striker.
 */
export const ASHBLADE_STATS = {
  key: "ashAshblade",
  name: "Ashblade",
  stats: { hp: 6.5, def: 1, strength: 2, range: 1.5, agility: 2.5, control: 0.3 },
  ability: null,
  veteranAbility: {
    key: "ExecutionersMomentum",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

export const ASHBLADE_IMAGE = "units/ashblade.webp";
export const ASHBLADE_VALUE = 150;
export const ASHBLADE_PASSIVE_DESCRIPTION =
  "Closing Strike & Fade Into Ash — Gains +1.0 Strength against enemies at ≤50% HP. Scoring a kill grants a free 1.5-tile disengage step (2.5 tiles and +1.5 HP heal if Veteran).";
