// SECTION: STATS & METADATA
export const PERMAFROST_RAVAGER_STATS = {
  key: "snowPermafrostRavager",
  name: "Permafrost Ravager",
  stats: { hp: 8.5, def: 2, strength: 3, range: 1.5, agility: 1.4, control: 0.8 },
  ability: { name: "Avalanche Charge", key: "AvalancheCharge" },
  veteranAbility: {
    key: "BloodlustFrenzy",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

// SECTION: ASSET & VALUE CONSTANTS
export const PERMAFROST_RAVAGER_IMAGE = "units/permafrostRavager.webp";
export const PERMAFROST_RAVAGER_VALUE = 250;
export const PERMAFROST_RAVAGER_PASSIVE_DESCRIPTION =
  "Shatterfang — Basic attacks shred 1 Defence from the target for 2 turns (stacks up to -2 Defence).";
