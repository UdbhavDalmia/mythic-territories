/**
 * Soul Linker (snowSoulLinker) Stats & Metadata
 */
export const SOUL_LINKER_STATS = {
  key: "snowSoulLinker",
  name: "Soul Linker",
  power: 3,
  stats: { hp: 9, def: 2, strength: 3, range: 1.4, agility: 1.8, control: 0.9 },
  ability: { name: "Fate Link", key: "FateLink" },
  veteranAbility: {
    key: "SoulAnchor",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

export const SOUL_LINKER_IMAGE = "units/soulLinker.webp";
export const SOUL_LINKER_VALUE = 700;
export const SOUL_LINKER_ROLE = "Siphoner";
export const SOUL_LINKER_PASSIVE_DESCRIPTION =
  'Cold Snap — If the bound enemy dies, the Soul Linker heals 2 HP; excess healing is converted into a 1-damage absorb shield.';
