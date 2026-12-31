// SECTION: STATS & METADATA
export const ASH_REAPER_STATS = {
  key: "ashAshReaper",
  name: "Ash Reaper",
  stats: { hp: 9.5, def: 2, strength: 3.5, range: 1.4, agility: 1.8, control: 0.8 },
  ability: { name: "The Reaper's Toll", key: "TheReapersToll" },
  veteranAbility: {
    key: "RelentlessHarvest",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

// SECTION: ASSET & VALUE CONSTANTS
export const ASH_REAPER_IMAGE = "units/ashReaper.webp";
export const ASH_REAPER_VALUE = 700;
export const ASH_REAPER_PASSIVE_DESCRIPTION =
  "Ashes To Ashes — When The Reaper's Toll expires, the stolen stats return and the enemy has a 30% chance (40% if Veteran) to take 1 unavoidable damage.";
