/**
 * Yeti (snowYeti) Stats & Metadata
 */
export const YETI_STATS = {
  key: "snowYeti",
  name: "Yeti",
  power: 3,
  stats: { hp: 11, def: 3, strength: 3.5, range: 1.5, agility: 1.3, control: 0.6 },
  ability: { name: "Ground Stomp", key: "GroundStomp" },
  veteranAbility: {
    key: "PermafrostPlating",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

export const YETI_IMAGE = "units/yeti.webp";
export const YETI_VALUE = 300;
export const YETI_ROLE = "Brawler";
export const YETI_PASSIVE_DESCRIPTION =
  "Thick Hide — Takes 1 less damage from ranged attacks (Range > 1.5) and is immune to push/displacement.";
