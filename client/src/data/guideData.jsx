import BookOpen from 'lucide-react/dist/esm/icons/book-open.js';
import Clock3 from 'lucide-react/dist/esm/icons/clock-3.js';
import Footprints from 'lucide-react/dist/esm/icons/footprints.js';
import Landmark from 'lucide-react/dist/esm/icons/landmark.js';
import Map from 'lucide-react/dist/esm/icons/map.js';
import Shield from 'lucide-react/dist/esm/icons/shield.js';
import Sparkles from 'lucide-react/dist/esm/icons/sparkles.js';
import Swords from 'lucide-react/dist/esm/icons/swords.js';
import Target from 'lucide-react/dist/esm/icons/target.js';
import Users from 'lucide-react/dist/esm/icons/users.js';
import X from 'lucide-react/dist/esm/icons/x.js';

// ─── Accurate unit profiles matching constants.js ───────────────────────────
export const UNIT_PROFILES = {
  snow: [
    {
      name: "Frost Lord",
      title: "King of absolute order and cold geometry",
      role: "Frost Leader",
      portrait: "/units/frost-lord.webp",
      stats: { HP: 12, DEF: 3, STR: 5, RNG: 1.5, AGI: 1.8 },
      abilities: [
        {
          name: "Frostfall Blessing",
          type: "Active",
          desc: "AOE (Range 2.5, Rad 2) — deals 2 damage to enemies and heals allies for 1 HP for 5 turns."
        },
        {
          name: "Help From Above",
          type: "Passive",
          desc: "Lethal damage is negated; becomes invulnerable for 3 turns and grants nearby allies (Rad 1.5) +1 Strength."
        }
      ]
    },
    {
      name: "Soul Linker",
      title: "Weaver of fate between ally and enemy",
      role: "Siphoner",
      portrait: "/units/soul-linker.webp",
      stats: { HP: 8, DEF: 2, STR: 3, RNG: 2, AGI: 1.8 },
      abilities: [
        {
          name: "Fate Link",
          type: "Active",
          desc: "Binds an ally and enemy (Range 3) for 4 turns; any damage taken by the ally is mirrored exactly to the enemy."
        },
        {
          name: "Cold Snap",
          type: "Passive",
          desc: "If the bound enemy dies, the Soul Linker heals 2 HP; excess healing converts into a 1-damage absorb shield."
        }
      ]
    },
    {
      name: "Glacial Mage",
      title: "Conduit of glacial fractures and frost storms",
      role: "Mage",
      portrait: "/units/cryomancer.webp",
      stats: { HP: 7, DEF: 2, STR: 2, RNG: 2.5, AGI: 1.4 },
      abilities: [
        {
          name: "Glacial Fracture",
          type: "Active",
          desc: "AOE (Range 2.5, Rad 2) — deals 2 damage, creates Frost territory, and summons 1 Ice Wisp furthest from caught enemies (Max 2 Wisps)."
        },
        {
          name: "Frost Duo",
          type: "Passive",
          desc: "Gains +0.2 Control and +0.2 Agility per active Ice Wisp; gains an additional +1 Strength if both Wisps are active."
        }
      ]
    },
    {
      name: "Ice Weaver",
      title: "Architect of living crystalline barriers",
      role: "Shaper",
      portrait: "/units/ice-weaver.webp",
      stats: { HP: 7, DEF: 1, STR: 2, RNG: 2, AGI: 2.4 },
      abilities: [
        {
          name: "Glacial Wall",
          type: "Active",
          desc: "Select 3 points (each within 1.5 tiles of the previous) to create an impassable ice wall arc. Lasts 6 turns."
        },
        {
          name: "Glacial Fortress",
          type: "Veteran",
          desc: "Upgrades Glacial Wall with enhanced fortress durability."
        }
      ]
    },
    {
      name: "Hoarfrost Mystic",
      title: "Warden of treacherous permafrost",
      role: "Mystic",
      portrait: "/units/hoarfrost-mystic.webp",
      stats: { HP: 7, DEF: 1, STR: 2, RNG: 2, AGI: 2 },
      abilities: [
        {
          name: "Frigid Path",
          type: "Active",
          desc: "Creates a 1x3 line of Icy Ground. First enemy to enter is Dazed."
        },
        {
          name: "Glacial Beacon",
          type: "Veteran",
          desc: "Target empty square within 3; next enemy there is Dazed 1 turn."
        }
      ]
    },
    {
      name: "Soul Freeze",
      title: "Harbinger of numbing winter auras",
      role: "Priest",
      portrait: "/units/soul-freeze.webp",
      stats: { HP: 8, DEF: 2, STR: 3, RNG: 3, AGI: 2 },
      abilities: [
        {
          name: "Chilling Aura",
          type: "Active",
          desc: "Activates an aura that reduces the power of adjacent enemies by 1. Lasts 3 turns."
        },
        {
          name: "Frostbite Curse",
          type: "Veteran",
          desc: "Strips an active boost from a unit within 2 squares and applies a 1-power debuff."
        }
      ]
    },
    {
      name: "Glacial Brute",
      title: "Unstoppable force of glacial mass",
      role: "Warrior",
      portrait: "/units/glacial-brute.webp",
      stats: { HP: 10, DEF: 3, STR: 3, RNG: 1, AGI: 3 },
      abilities: [
        {
          name: "Frost Armor",
          type: "Active",
          desc: "Gain +1 Defense/Power (defending only) for 3 turns."
        },
        {
          name: "Frost Stomp",
          type: "Veteran",
          desc: "Daze any adjacent enemy unit for 1 turn."
        }
      ]
    },
    {
      name: "Rampaging Yeti",
      title: "Avalanche-born colossus of the peaks",
      role: "Brawler",
      portrait: "/units/yeti.webp",
      stats: { HP: 10, DEF: 3, STR: 3, RNG: 1, AGI: 3 },
      abilities: [
        {
          name: "Pummel",
          type: "Active",
          desc: "Pushes an adjacent enemy back 1-2 squares and Dazes them."
        },
        {
          name: "Hardened Ice",
          type: "Veteran",
          desc: "Grants an adjacent ally Steadfast for 2 full rounds."
        }
      ]
    },
    {
      name: "Arctic Trapper",
      title: "Patient stalker of frozen ambushes",
      role: "Skirmisher",
      portrait: "/units/arctic-trapper.webp",
      stats: { HP: 6, DEF: 1, STR: 2, RNG: 1, AGI: 4 },
      abilities: [
        {
          name: "Set Snare",
          type: "Active",
          desc: "Create a trap on an empty square within 2 tiles. The first enemy to enter is Stuck."
        },
        {
          name: "Distracting Roar",
          type: "Veteran",
          desc: "Reduce effective power of an adjacent enemy by 1 for 1 round."
        }
      ]
    },
    {
      name: "Frostbite Stalker",
      title: "Lethal predator of the snowy plains",
      role: "Striker",
      portrait: "/units/snow-wolf.webp",
      stats: { HP: 6, DEF: 1, STR: 2, RNG: 1, AGI: 4 },
      abilities: [
        {
          name: "Hamstring",
          type: "Active",
          desc: "An adjacent enemy cannot move diagonally for 1 round."
        },
        {
          name: "Icy Shift",
          type: "Veteran",
          desc: "Swap positions with any unit within 2 squares; both are Dazed for 1 turn."
        }
      ]
    },
    {
      name: "Ice Wisp",
      title: "Ethereal spirit of frost and sacrifice",
      role: "Summon",
      portrait: "/units/wisp.webp",
      stats: { HP: 2, DEF: 1, STR: 1, RNG: 1, AGI: 2 },
      abilities: [
        {
          name: "A Cold Farewell",
          type: "Passive",
          desc: "On death, explodes (Rad 1.5) for 4 turns; allies heal 1 HP/turn and get +1 Strength; enemies lose 0.4 Agility and have Control reduced to 0."
        }
      ]
    }
  ],
  ash: [
    {
      name: "Ash Tyrant",
      title: "Lord of molten steel and volcanic fury",
      role: "Ash Leader",
      portrait: "/units/ash-tyrant.webp",
      stats: { HP: 12, DEF: 3, STR: 5, RNG: 1.5, AGI: 1.8 },
      abilities: [
        {
          name: "Reign of Fire",
          type: "Active",
          desc: "Directional cone (Range 2.5) — deals 2 damage to enemies; deals 1 damage to allies but grants them +2 Strength for 3 turns."
        },
        {
          name: "Death Meteor",
          type: "Passive",
          desc: "Lethal damage is negated; survives at 1 HP and triggers an explosion (Rad 2) dealing 4 damage to enemies and 2 damage to allies."
        }
      ]
    },
    {
      name: "Ash Reaper",
      title: "Thief of life and stolen strength",
      role: "Siphoner",
      portrait: "/units/ash-reaper.webp",
      stats: { HP: 8, DEF: 2, STR: 3, RNG: 2, AGI: 1.8 },
      abilities: [
        {
          name: "The Reaper's Toll",
          type: "Active",
          desc: "Steals 1 Defence and 0.4 Agility from an enemy (Range 3) for 4 turns, transferring the stats to self."
        },
        {
          name: "Ashes To Ashes",
          type: "Passive",
          desc: "When The Reaper's Toll expires, the stolen stats return and the enemy has a 30% chance to take 1 unavoidable damage."
        }
      ]
    },
    {
      name: "Magma Shaper",
      title: "Architect of igneous structures and impact",
      role: "Mystic",
      portrait: "/units/magma-shaper.webp",
      stats: { HP: 7, DEF: 1, STR: 2, RNG: 2, AGI: 2 },
      abilities: [
        {
          name: "Obsidian Pillar",
          type: "Active",
          desc: "Spawns an Obsidian Pillar: deals damage and pushback to enemies, works as cover, and forms an Obsidian Shield when targeting allies."
        }
      ]
    },
    {
      name: "Rift Forger",
      title: "Saboteur of molten fissures and unstable earth",
      role: "Shaper",
      portrait: "/units/rift-forger.webp",
      stats: { HP: 7, DEF: 1, STR: 2, RNG: 2, AGI: 2.4 },
      abilities: [
        {
          name: "Unstable Ground",
          type: "Active",
          desc: "Make an empty square within 4 squares hazardous."
        },
        {
          name: "Volatile Forge",
          type: "Veteran",
          desc: "Unstable Ground places an additional adjacent hazard tile."
        }
      ]
    },
    {
      name: "Scorch Priest",
      title: "Zealot branding foes with lingering cinders",
      role: "Priest",
      portrait: "/units/scorch-priest.webp",
      stats: { HP: 7, DEF: 1, STR: 2, RNG: 2, AGI: 2 },
      abilities: [
        {
          name: "Mark of Cinder",
          type: "Active",
          desc: "Mark an enemy within 2 squares, reducing its power by 1. Lasts 3 turns."
        },
        {
          name: "Soulfire Burst",
          type: "Veteran",
          desc: "Detonates a nearby Unstable Ground, dealing 1 damage to adjacent units."
        }
      ]
    },
    {
      name: "Magma Prowler",
      title: "Hunter of the volcanic wastelands",
      role: "Warrior",
      portrait: "/units/magma-prowler.webp",
      stats: { HP: 8, DEF: 2, STR: 3, RNG: 1, AGI: 3 },
      abilities: [
        {
          name: "Frenzied Dash",
          type: "Active",
          desc: "Move 2 squares in a straight line to an empty square. Cannot capture."
        }
      ]
    },
    {
      name: "Blazebound Beast",
      title: "Relentless hound of the cinder packs",
      role: "Brawler",
      portrait: "/units/hell-hound.webp",
      stats: { HP: 10, DEF: 3, STR: 3, RNG: 1, AGI: 3 },
      abilities: [
        {
          name: "Hunter's Rage",
          type: "Active",
          desc: "Gain +1 Power (attacking only) for 2 rounds."
        },
        {
          name: "Blaze Lunge",
          type: "Veteran",
          desc: "Move up to 2 squares in a straight line to an empty square adjacent to an enemy."
        }
      ]
    },
    {
      name: "Magma Spitter",
      title: "Ranged devastator of volcanic slugs",
      role: "Mage",
      portrait: "/units/magma-spitter.webp",
      stats: { HP: 6, DEF: 0, STR: 5, RNG: 4, AGI: 2 },
      abilities: [
        {
          name: "Lava Glob",
          type: "Active",
          desc: "Deals 1 permanent damage to an enemy with base power 1 or 2, within 4 squares."
        },
        {
          name: "Volatile Cinder",
          type: "Veteran",
          desc: "Deals 1 permanent damage to an enemy within 3 squares Marked by Cinder."
        }
      ]
    },
    {
      name: "Cinder Scout",
      title: "Agile vanguard shielding allies in emberlight",
      role: "Striker",
      portrait: "/units/cinder-scout.webp",
      stats: { HP: 6, DEF: 1, STR: 2, RNG: 1, AGI: 4 },
      abilities: [
        {
          name: "Kindle Armor",
          type: "Active",
          desc: "Grants an adjacent ally +1 Power (defending only) for 2 rounds."
        },
        {
          name: "Cinder Surge",
          type: "Veteran",
          desc: "Removes all debuffs from an adjacent friendly unit."
        }
      ]
    },
    {
      name: "Ash Strider",
      title: "Swift assassin of the brimstone wastes",
      role: "Skirmisher",
      portrait: "/units/blaze-runner.webp",
      stats: { HP: 6, DEF: 1, STR: 2, RNG: 1, AGI: 4 },
      abilities: [
        {
          name: "Scorched Retreat",
          type: "Active",
          desc: "Move 1 square backward and create an Unstable Ground hazard on the square you left."
        },
        {
          name: "Tactical Swap",
          type: "Veteran",
          desc: "Swap positions with a friendly unit within 2 squares; both are Dazed for 1 turn."
        }
      ]
    }
  ]
};

// ─── Shrine Ascension roles, both choices ──────────────────────────────────
export const ASCENSION_ROLES = [
  {
    role: "Shaper",
    snow: "Ice Weaver",
    ash: "Rift Forger",
    A: { name: "Master of Creation", desc: "Frost: Leader gains Mini-Glacial Wall. Ash: Leader gains Mini-Unstable Ground." },
    B: { name: "Territorial Claim", desc: "Faction Passive: Capture +2 adjacent squares on kill." }
  },
  {
    role: "Brawler",
    snow: "Rampaging Yeti",
    ash: "Blazebound Beast",
    A: { name: "Unstoppable Force", desc: "Frost: Rampaging Yeti gains Steadfast. Ash: Blazebound Beast gains Steadfast (Immune to Daze, Stuck, Push/Pull)." },
    B: { name: "Vengeance", desc: "Faction Passive: Enemy is Marked for 2 turns on vanquish." }
  },
  {
    role: "Warrior",
    snow: "Glacial Brute",
    ash: "Magma Prowler",
    A: { name: "Rampage", desc: "Frost: Glacial Brute Frost Armor reflects 1 permanent damage. Ash: Magma Prowler Frenzied Dash jumps over allies." },
    B: { name: "Home-Field Advantage", desc: "Faction Passive: Units defending on starting squares gain +1 Power." }
  },
  {
    role: "Skirmisher",
    snow: "Arctic Trapper",
    ash: "Ash Strider",
    A: { name: "Lethal Precision", desc: "Frost: Arctic Trapper gains +1 Power. Ash: Ash Strider Base Power becomes 2." },
    B: { name: "Hit and Run", desc: "Faction Passive: New capture grants Entrenched (wins combat tie)." }
  },
  {
    role: "Striker",
    snow: "Frostbite Stalker",
    ash: "Cinder Scout",
    A: { name: "Acrobatic Tactics", desc: "Frost: Frostbite Stalker is Acrobat. Ash: Cinder Scout is Acrobat (jumps over allies)." },
    B: { name: "Targeted Weakness", desc: "Faction Passive: Attacking a debuffed enemy grants +1 Power (attacking only)." }
  },
  {
    role: "Mystic",
    snow: "Hoarfrost Mystic",
    ash: "Magma Shaper",
    A: { name: "Elemental Harmony", desc: "Frost: Chilling Aura also Hamstrings. Ash: Mark of Cinder deals 1 permanent damage on application." },
    B: { name: "Arcane Attunement", desc: "Faction Passive: Siphoners may draw energy on friendly territory." }
  },
  {
    role: "Siphoner",
    snow: "Soul Linker",
    ash: "Ash Reaper",
    A: { name: "Arcane Attunement", desc: "Frost: Soul Linker empowers allied defenses. Ash: Ash Reaper empowers offensive pressure." },
    B: { name: "Vengeance", desc: "Faction Passive: Enemy is Marked for 2 turns on vanquish." }
  },
  {
    role: "Mage",
    snow: "Glacial Mage",
    ash: "Magma Spitter",
    A: { name: "Primal Power", desc: "Frost: Summoned Ice Wisps start with 1 Power. Ash: Lava Glob targets up to Power 3." },
    B: { name: "Magical Supremacy", desc: "Faction Passive: Lose combat tie: Banished, −1 Power, Dazed." }
  },
  {
    role: "Priest",
    snow: "Soul Freeze",
    ash: "Scorch Priest",
    A: { name: "Leader's Ward", desc: "Frost: Frost Lord gains Priest's Ward. Ash: Ash Tyrant gains Priest's Ward (blocks first enemy ability)." },
    B: { name: "Martyrdom", desc: "Faction Passive: Vanquished unit Dazes the attacker for 2 turns." }
  }
];

export const QUICK_STEPS = [
  {
    number: '01',
    title: 'Defeat the Leader',
    description: 'Kill the enemy Leader (Frost Lord or Ash Tyrant) to win the game.',
    icon: Target,
    accent: 'text-ember-gold border-ember-gold/25 bg-ember-gold/10'
  },
  {
    number: '02',
    title: 'Take Turns',
    description: 'Players take turns. Each turn, pick one unit to move, attack, or use a skill.',
    icon: Users,
    accent: 'text-ice-light border-ice-light/25 bg-ice-light/10'
  },
  {
    number: '03',
    title: 'Move and Claim',
    description: 'Move up to your unit’s Agility. Walking onto an empty tile claims it for your team.',
    icon: Footprints,
    accent: 'text-ice-light border-ice-light/25 bg-ice-light/10'
  },
  {
    number: '04',
    title: 'Attack and Damage',
    description: 'Walk into an enemy to attack. Damage is Strength minus Defense (minimum 1). When HP hits 0, the unit dies.',
    icon: Swords,
    accent: 'text-magma-core border-magma-core/25 bg-magma-core/10'
  },
  {
    number: '05',
    title: 'Sacred Shrine & Ascension',
    description: 'Slay enemies on the center Shrine to build sacrificial charges, overload the altar, and sacrifice for permanent Ascension upgrades.',
    icon: Landmark,
    accent: 'text-ember-gold border-ember-gold/25 bg-ember-gold/10'
  }
];

export const RULEBOOK_TABS = [
  { id: 'QUICK', label: 'Quick Read', icon: Clock3 },
  { id: 'RULES', label: 'Common Rules', icon: BookOpen },
  { id: 'ASCENSION', label: 'Ascension', icon: Sparkles },
  { id: 'UNITS', label: 'Unit Catalog', icon: Shield }
];

export const COMMON_RULES = [
  {
    title: 'Turn Sequence',
    description: 'Take turns one after another. On your turn, pick one unit to move, attack, or use an ability.',
    icon: Users,
    accent: 'text-ice-light border-ice-light/25 bg-ice-light/10'
  },
  {
    title: 'Movement',
    description: 'Agility is your move distance. Hamstrung units cannot move diagonally. Stuck units cannot move at all.',
    icon: Footprints,
    accent: 'text-ice-light border-ice-light/25 bg-ice-light/10'
  },
  {
    title: 'Territory',
    description: 'Stepping on empty tiles claims them for your team, coloring the board and giving you map control.',
    icon: Map,
    accent: 'text-ember-gold border-ember-gold/25 bg-ember-gold/10'
  },
  {
    title: 'Combat',
    description: 'Step into an enemy tile to attack. Damage equals attacker Strength minus defender Defense. At 0 HP, the unit is removed.',
    icon: Swords,
    accent: 'text-magma-core border-magma-core/25 bg-magma-core/10'
  }
];

export const TERRAIN_RULES = [
  { name: 'Unstable Ground', color: 'text-red-400', description: 'Enemies take 1 damage when stepping here. Lasts 3 turns.' },
  { name: 'Icy Ground', color: 'text-blue-300', description: 'Freezes the first enemy who steps here; they lose their next turn.' },
  { name: 'Glacial Wall', color: 'text-slate-300', description: 'Ice wall that blocks movement and vision for 6 turns.' },
  { name: 'Obsidian Pillar', color: 'text-orange-400', description: 'Solid rock that blocks attacks and gives nearby allies shields.' }
];

export const STATUS_RULES = [
  { name: 'Dazed', color: 'text-yellow-400', description: 'Cannot move, attack, or use skills this turn.' },
  { name: 'Stuck', color: 'text-red-400', description: 'Trapped in place. Cannot move until this wears off.' },
  { name: 'Hamstrung', color: 'text-orange-400', description: 'Injured legs. Cannot move diagonally for 1 round.' },
  { name: 'Steadfast', color: 'text-blue-300', description: 'Immune to being frozen, trapped, or pushed around.' }
];

export const toRulebookId = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const RULEBOOK_SEARCH_INDEX = [
  ...QUICK_STEPS.map((step) => ({
    tab: 'QUICK',
    section: 'Quick Read',
    title: step.title,
    description: step.description,
    keywords: `${step.title} ${step.description}`,
    target: `quick-${toRulebookId(step.title)}`
  })),
  ...COMMON_RULES.map((rule) => ({
    tab: 'RULES',
    section: 'Common Rules',
    title: rule.title,
    description: rule.description,
    keywords: `${rule.title} ${rule.description}`,
    target: `rule-${toRulebookId(rule.title)}`
  })),
  {
    tab: 'RULES',
    section: 'Common Rules',
    title: 'Dynamic Combat & Power',
    description: 'Strength minus Defense calculates damage dealt to target HP. Boosts, terrain, passives, and debuffs dynamically shift combat values.',
    keywords: 'dynamic power strength defense hp damage combat debuffs boosts',
    target: 'rule-effective-power'
  },
  {
    tab: 'RULES',
    section: 'Common Rules',
    title: 'Sacred Shrine',
    description: 'Shrine captures grant Power and charges that lead to Overload, Trapping, Release, or Ascension.',
    keywords: 'sacred shrine capture power charge overload trapped release sacrifice ascension',
    target: 'rule-sacred-shrine'
  },
  ...TERRAIN_RULES.map((terrain) => ({
    tab: 'RULES',
    section: 'Terrain',
    title: terrain.name,
    description: terrain.description,
    keywords: `${terrain.name} ${terrain.description}`,
    target: `terrain-${toRulebookId(terrain.name)}`
  })),
  ...STATUS_RULES.map((status) => ({
    tab: 'RULES',
    section: 'Status',
    title: status.name,
    description: status.description,
    keywords: `${status.name} ${status.description}`,
    target: `status-${toRulebookId(status.name)}`
  })),
  ...ASCENSION_ROLES.map((path) => ({
    tab: 'ASCENSION',
    section: 'Ascension',
    title: `${path.role} paths`,
    description: `${path.A.name} or ${path.B.name}`,
    keywords: `${path.role} ${path.snow} ${path.ash} ${path.A.name} ${path.A.desc} ${path.B.name} ${path.B.desc}`,
    target: `ascension-${toRulebookId(path.role)}`
  })),
  ...Object.entries(UNIT_PROFILES).flatMap(([faction, units]) => units.map((unit) => ({
    tab: 'UNITS',
    section: faction === 'snow' ? 'Frost Catalog' : 'Ash Catalog',
    faction,
    title: unit.name,
    description: `${unit.role} — ${unit.title}`,
    keywords: [
      unit.name,
      unit.role,
      unit.title,
      ...Object.entries(unit.stats).flatMap(([stat, value]) => [stat, value]),
      ...unit.abilities.flatMap((ability) => [ability.name, ability.type, ability.desc])
    ].join(' '),
    target: `unit-${faction}-${toRulebookId(unit.name)}`
  })))
];

