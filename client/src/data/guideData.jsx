import { BookOpen } from "lucide-react";
import { Clock3 } from "lucide-react";
import { Crosshair } from "lucide-react";
import { Footprints } from "lucide-react";
import { Landmark } from "lucide-react";
import { Map } from "lucide-react";
import { Shield } from "lucide-react";
import { Sparkles } from "lucide-react";
import { Swords } from "lucide-react";
import { Target } from "lucide-react";
import { Users } from "lucide-react";
import { X } from "lucide-react";

// ─── Accurate unit profiles matching constants.js ───────────────────────────
export const UNIT_PROFILES = {
  snow: [
    {
      name: "Frost Lord",
      title: "King of absolute order and cold geometry",
      role: "Frost Leader",
      portrait: "/units/frostLord.webp",
      stats: { HP: 13, DEF: 3, STR: 4.5, RNG: 1.5, AGI: 1.8 },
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
      portrait: "/units/soulLinker.webp",
      stats: { HP: 9, DEF: 2, STR: 3, RNG: 1.4, AGI: 1.8 },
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
        },
        {
          name: "Soul Anchor",
          type: "Veteran",
          desc: "Fate Link lasts +1 turn (5 turns) and Cold Snap heals +1 extra Health (3 HP)."
        }
      ]
    },
    {
      name: "Yeti",
      title: "Bastion of permafrost and crushing resolve",
      role: "Brawler",
      portrait: "/units/yeti.webp",
      stats: { HP: 11, DEF: 3, STR: 3.5, RNG: 1.5, AGI: 1.3 },
      abilities: [
        {
          name: "Glacial Cleave",
          type: "Active",
          desc: "Sweeps target and adjacent enemies (Rad 1.5), dealing 2 damage and applying Frostbite (-0.5 Strength, -0.3 Agility for 2 turns)."
        },
        {
          name: "Thick Hide",
          type: "Passive",
          desc: "Takes 1 less damage from ranged attacks (Range > 1.5) and is immune to push/displacement."
        },
        {
          name: "Permafrost Plating",
          type: "Veteran",
          desc: "Permanently gains +1 Defense."
        }
      ]
    },
    {
      name: "Glacial Brute",
      title: "Relentless hunter of the frozen vanguard",
      role: "Warrior",
      portrait: "/units/glacialBrute.webp",
      stats: { HP: 10, DEF: 2, STR: 3.5, RNG: 1.5, AGI: 1.5 },
      abilities: [
        {
          name: "Chain of Death",
          type: "Active",
          desc: "Hurls a chained ice hook (Range 3.5), pulling the enemy 1 tile toward Glacial Brute, dealing 1.5 damage, and Dazing them for 1 turn."
        },
        {
          name: "Predator's Instinct",
          type: "Passive",
          desc: "Deals +1 bonus damage to enemies below 50% HP or Dazed."
        },
        {
          name: "Executioner's Chill",
          type: "Veteran",
          desc: "Chain of Death deals +0.5 bonus damage (2 total) and Predator's Instinct bonus increases to +1.5."
        }
      ]
    },
    {
      name: "Glacial Mage",
      title: "Conduit of glacial fractures and frost storms",
      role: "Mage",
      portrait: "/units/glacialMage.webp",
      stats: { HP: 7, DEF: 2, STR: 2.5, RNG: 3.5, AGI: 1.4 },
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
        },
        {
          name: "Wisp Enhancement",
          type: "Veteran",
          desc: "Summoned Ice Wisps gain +1 Health and +1 Defense."
        }
      ]
    },
    {
      name: "Frost Archer",
      title: "Archmage of the biting crosswind",
      role: "Priest",
      portrait: "/units/frostArcher.webp",
      stats: { HP: 7, DEF: 1, STR: 2.5, RNG: 3.2, AGI: 2 },
      abilities: [
        {
          name: "Frost Shower",
          type: "Active",
          desc: "Unleashes a wind-driven arrow rain (Range 3.2, Rad 1.5), dealing 4 base damage (reduced by Defence) and creating Frost territory."
        },
        {
          name: "Freezing Gale",
          type: "Passive",
          desc: "Basic attacks apply Chill (-0.2 Agility for 2 turns, does not stack). Enemies ending their turn adjacent (Range <= 1.5) lose 0.3 Agility."
        },
        {
          name: "Eye of the Blizzard",
          type: "Veteran",
          desc: "Expands Frost Shower radius from 1.5 to 2 tiles."
        }
      ]
    },
    {
      name: "Ice Weaver",
      title: "Architect of living crystalline barriers",
      role: "Shaper",
      portrait: "/units/iceWeaver.webp",
      stats: { HP: 8, DEF: 1, STR: 2, RNG: 3, AGI: 1.9 },
      abilities: [
        {
          name: "Glacial Wall",
          type: "Active",
          desc: "Select 3 points (each within 1.5 tiles of the previous) to create an impassable ice wall arc. Lasts 6 turns."
        },
        {
          name: "Glacial Fortress",
          type: "Veteran",
          desc: "Grants Ice Weaver +1 Defense while a Glacial Wall is active on the board."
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
      portrait: "/units/ashTyrant.webp",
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
      portrait: "/units/ashReaper.webp",
      stats: { HP: 8, DEF: 2, STR: 3.5, RNG: 1.4, AGI: 1.8 },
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
        },
        {
          name: "Relentless Harvest",
          type: "Veteran",
          desc: "The Reaper's Toll steals +0.2 extra Agility (0.6 total) and Ashes To Ashes shatter chance rises to 40%."
        }
      ]
    },
    {
      name: "Magma Shaper",
      title: "Architect of igneous structures and impact",
      role: "Mystic",
      portrait: "/units/magmaShaper.webp",
      stats: { HP: 7, DEF: 1, STR: 2.5, RNG: 3, AGI: 1.9 },
      abilities: [
        {
          name: "Obsidian Pillar",
          type: "Active",
          desc: "Spawns an Obsidian Pillar: deals damage and pushback to enemies, works as cover, and forms an Obsidian Shield when targeting allies."
        },
        {
          name: "Obsidian Bastion",
          type: "Passive",
          desc: "Grants nearby allies +1 Defense and creates an Obsidian Pillar that deflects projectiles."
        },
        {
          name: "Volcanic Bastion",
          type: "Veteran",
          desc: "Obsidian Pillar shields gain +1 Shield Health (3 HP instead of 2 HP)."
        }
      ]
    }
  ]
};

// ─── Shrine Ascension units, both choices (Non-Leaders only, alphabetical) ─
export const ASCENSION_ROLES = [
  {
    role: "Ash Reaper",
    faction: "ash",
    snow: null,
    ash: "Ash Reaper",
    A: {
      name: "Executioner's Edge",
      desc: "All Ash units with base Strength 1 or 2 ignore enemy Defense when attacking enemies at 50% or less of their maximum Health."
    },
    B: {
      name: "Soul Tax",
      desc: "Faction Passive: Enemies debuffed by Ash immediately take 1 unavoidable damage in all cases."
    }
  },
  {
    role: "Glacial Brute",
    faction: "snow",
    snow: "Glacial Brute",
    ash: null,
    A: {
      name: "Frostforged Armor",
      desc: "The two lowest-Defence surviving Snow allies gain +1 Defence permanently."
    },
    B: {
      name: "Shattered Guard",
      desc: "Faction Passive: Attacks by Snow units against Dazed enemies deal +1 bonus damage."
    }
  },
  {
    role: "Glacial Mage",
    faction: "snow",
    snow: "Glacial Mage",
    ash: null,
    A: {
      name: "Wisp Shepherd",
      desc: "Frost Lord gains the ability to summon Ice Wisps, and all Ice Wisps gain +1 Health and a wider Cold Farewell explosion radius."
    },
    B: {
      name: "Glacial Spread",
      desc: "Faction Passive: All Snow units permanently gain +0.2 Movement (Agility) and +0.3 Territory Control."
    }
  },
  {
    role: "Ice Weaver",
    faction: "snow",
    snow: "Ice Weaver",
    ash: null,
    A: {
      name: "Crystalline Armor",
      desc: "The highest-priority Snow ally after the Frost Lord gains a 2-damage absorb shield that regenerates after 3 turns out of combat."
    },
    B: {
      name: "Permafrost Anchor",
      desc: "Faction Passive: All Snow units gain a 10% chance to resist Ash team debuffs."
    }
  },
  {
    role: "Magma Shaper",
    faction: "ash",
    snow: null,
    ash: "Magma Shaper",
    A: {
      name: "Obsidian Bulwark",
      desc: "The nearest surviving Ash ally (excluding Ash Tyrant) gains a 1-damage absorb shield that regenerates after 2 turns out of combat and drops Magma Shards on break."
    },
    B: {
      name: "Volcanic Slam",
      desc: "Faction Passive: Whenever an Ash unit moves at least 2 tiles and attacks, it has a 50% chance to Daze the target for 1 turn."
    }
  },
  {
    role: "Frost Archer",
    faction: "snow",
    snow: "Frost Archer",
    ash: null,
    A: {
      name: "Tailwind of Winter",
      desc: "All ranged Snow allies (Range >= 2.5, excluding Frost Lord) permanently gain +0.3 Agility and +0.5 Range."
    },
    B: {
      name: "Biting Crosswind",
      desc: "Faction Passive: All Snow ranged attacks (Range >= 2.5) apply -0.2 Agility for 2 turns on hit."
    }
  },
  {
    role: "Soul Linker",
    faction: "snow",
    snow: "Soul Linker",
    ash: null,
    A: {
      name: "Siphon Surge",
      desc: "Lowest-Health Snow ally (excluding Frost Lord) within Range 3 of the Frost Lord gains a Frost Shield immediately, refreshing whenever an enemy dies within Range 3 of the Frost Lord."
    },
    B: {
      name: "Cold Harvest",
      desc: "Faction Passive: Whenever an enemy unit dies, 1 random non-Leader, non-Wisp Snow teammate gains a 3-Health absorb shield."
    }
  },
  {
    role: "Yeti",
    faction: "snow",
    snow: "Yeti",
    ash: null,
    A: {
      name: "Avalanche Vanguard",
      desc: "Frost Lord and all melee Snow allies (Range <= 1.5) permanently gain +1 HP and +0.5 Strength."
    },
    B: {
      name: "Brittle Impact",
      desc: "Faction Passive: Whenever any Snow unit attacks an enemy with 2 or more Defence, the attack ignores 1 Defence."
    }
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
    description: 'Attack an enemy within range to deal Strength × 6 / (Defense + 6) damage, with modifiers for melee momentum (+15%), point-blank ranged (-15%), and glancing agility (-15%).',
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
    description: 'Attack enemies within range to deal percentage-mitigated damage: Strength × 6 / (Defense + 6), modified by melee momentum (+15%), point-blank penalty (-15%), and glancing agility (-15%). At 0 HP, the unit is removed.',
    icon: Swords,
    accent: 'text-magma-core border-magma-core/25 bg-magma-core/10'
  },
  {
    title: 'Melee vs. Ranged',
    description: 'Melee units lunge into an adjacent enemy tile to strike. Ranged units (Range > 1) attack from afar without moving onto the target tile, though they still require clear line of sight.',
    icon: Crosshair,
    accent: 'text-ice-light border-ice-light/25 bg-ice-light/10'
  },
  {
    title: '3-Tier Formation Synergy',
    description: 'Units within 2.5 tiles form tactical synergies (Ice Wisps excluded): Top 3 Apex units gain no grouping buffs; Middle 4 Vanguards gain +1 Strength, +1 Defense, and +0.1 Control near an Apex or 2 other Vanguards; Bottom 3 Light units gain +0.2 Control together, +1 Defense and +0.2 Control with another Light + Vanguard, or +1 Strength, +1 Defense, and +0.3 Control in Combined Arms (Apex + Vanguard + another Light).',
    icon: Sparkles,
    accent: 'text-ember-gold border-ember-gold/25 bg-ember-gold/10'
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
  { name: 'Steadfast', color: 'text-blue-300', description: 'Immune to being frozen, trapped, or pushed around.' },
  { name: 'Frostbite', color: 'text-sky-300', description: 'Reduces Strength (-0.5) and Agility (-0.3) for 2 turns.' },
  { name: 'Chilled', color: 'text-cyan-300', description: 'Reduces Agility via Freezing Gale or Biting Crosswind.' }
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
    description: 'Strength × 6 / (Defense + 6) determines combat damage to target HP. Momentum, point-blank, glancing, territory, passives, and debuffs dynamically shift combat values.',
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

