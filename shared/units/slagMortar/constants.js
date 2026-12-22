/**
 * Slag Mortar (ashSlagMortar) Stats & Metadata
 * Passive-only Tier-2 (Vanguard) Arcing Siege Artillery.
 */
export const SLAG_MORTAR_STATS = {
  key: "ashSlagMortar",
  name: "Slag Mortar",
  stats: { hp: 7, def: 1, strength: 2.0, range: 3.5, agility: 1.2, control: 0.5 },
  ability: null,
  veteranAbility: {
    key: "HeavyPayload",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

export const SLAG_MORTAR_IMAGE = "units/magmaSpitter.webp";
export const SLAG_MORTAR_VALUE = 300;
export const SLAG_MORTAR_ROLE = "Brawler";
export const SLAG_MORTAR_PASSIVE_DESCRIPTION =
  "High-Arc Shell — Attacks arc over walls/pillars but cannot target enemies within 1.5 tiles (1.2 Veteran). After impact, deals 0.8 AoE splash damage (1.2 Veteran) to all enemies within 1.5 tiles of the target, including the primary target if it survived.";
