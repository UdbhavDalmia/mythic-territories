/**
 * Ash Reaper (ashAshReaper) Stats & Metadata
 */
export const ASH_REAPER_STATS = {
  key: "ashAshReaper",
  name: "Ash Reaper",
  power: 3,
  stats: { hp: 8, def: 2, strength: 3.5, range: 1.4, agility: 1.8, control: 0.8 },
  ability: { name: "The Reaper's Toll", key: "TheReapersToll" },
  veteranAbility: {
    key: "RelentlessHarvest",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

export const ASH_REAPER_IMAGE = "units/ashReaper.webp";
export const ASH_REAPER_VALUE = 700;
export const ASH_REAPER_ROLE = "Siphoner";
export const ASH_REAPER_PASSIVE_DESCRIPTION =
  "Ashes To Ashes — When The Reaper's Toll expires, the stolen stats return and the enemy has a 30% chance to take 1 unavoidable damage.";
