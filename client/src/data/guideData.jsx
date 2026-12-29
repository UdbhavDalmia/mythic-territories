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
      title: "Frost leader · Team heal, shield & revive",
      portrait: "/units/frostLord.webp",
      stats: { HP: 12.5, DEF: 3, STR: 4.5, RNG: 1.5, AGI: 1.8 },
      abilities: [
        {
          name: "Frostfall Blessing",
          type: "Active",
          desc: "Blesses an area (Range 2.5, Radius 1.8, Cooldown 13) for 3 pulses. Each pulse deals 1.5 damage to enemies; on Snow's turn, it heals up to 3 injured non-Leader allies for 0.5 HP. The cast shields up to 3 injured allies (1-HP Frost Shield, 2 turns)."
        },
        {
          name: "Help From Above",
          type: "Passive",
          desc: "Once every 15 turns, survives lethal damage at 1 HP: becomes invulnerable for 2 turns (personal STR becomes 3) and grants nearby allies (Range 1.5) +1 Strength."
        }
      ]
    },
    {
      name: "Soul Linker",
      title: "Support · Links ally damage onto an enemy",
      portrait: "/units/soulLinker.webp",
      stats: { HP: 9, DEF: 2, STR: 3, RNG: 1.4, AGI: 1.8 },
      abilities: [
        {
          name: "Fate Link",
          type: "Active",
          desc: "Links an ally and an enemy (both within Range 3) for 4 turns: any damage the ally takes is also dealt directly to the enemy."
        },
        {
          name: "Cold Snap",
          type: "Passive",
          desc: "When the linked enemy dies, Soul Linker heals 1 HP (excess healing becomes a 1-HP Frost Shield)."
        },
        {
          name: "Soul Anchor",
          type: "Veteran",
          desc: "Fate Link lasts +1 turn (5 turns) and Cold Snap heals +0.5 extra Health (1.5 HP)."
        }
      ]
    },
    {
      name: "Yeti",
      title: "Frontline tank · AoE slow & anti-ranged",
      portrait: "/units/yeti.webp",
      stats: { HP: 10, DEF: 2.5, STR: 3, RNG: 1.5, AGI: 1.3 },
      abilities: [
        {
          name: "Ground Stomp",
          type: "Active",
          desc: "Stomps target enemy (Rad 1.5), dealing 2 damage to nearby enemies and applying Frostbite (-0.5 Strength, -0.3 Agility for 2 turns)."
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
      title: "Bruiser · Hook pull & executes low-HP foes",
      portrait: "/units/glacialBrute.webp",
      stats: { HP: 9, DEF: 2, STR: 3, RNG: 1.5, AGI: 1.5 },
      abilities: [
        {
          name: "Chain of Death",
          type: "Active",
          desc: "Hurls a chained ice hook (Range 3.5), pulling the enemy adjacent to Glacial Brute, dealing 1 damage, and Rooting them for 1 turn."
        },
        {
          name: "Predator's Instinct",
          type: "Passive",
          desc: "Deals +1 bonus damage to enemies below 50% HP or Rooted."
        },
        {
          name: "Executioner's Chill",
          type: "Veteran",
          desc: "Chain of Death deals +0.5 bonus damage (1.5 total) and Predator's Instinct bonus increases to +1.5."
        }
      ]
    },
    {
      name: "Glacial Mage",
      title: "Ranged mage · AoE blast & Wisp summoner",
      portrait: "/units/glacialMage.webp",
      stats: { HP: 7, DEF: 1.5, STR: 2.5, RNG: 3.5, AGI: 1.4 },
      abilities: [
        {
          name: "Glacial Fracture",
          type: "Active",
          desc: "Blasts an area (Range 2.5, Radius 2) for 2 damage, leaves a 1-turn frost zone that deals 1 damage to enemies, and summons 1 Ice Wisp away from hit enemies if it hits an enemy (max 2 Wisps)."
        },
        {
          name: "Frost Duo",
          type: "Passive",
          desc: "Gains +0.2 Control and +0.2 Agility per active Ice Wisp; gains an additional +0.5 Strength if both Wisps are active."
        },
        {
          name: "Wisp Enhancement",
          type: "Veteran",
          desc: "Summoned Ice Wisps gain +1 Health, +1 Defense, and 1 Strength (allowing attacks)."
        }
      ]
    },
    {
      name: "Frost Archer",
      title: "Ranged attacker · AoE arrows & slow",
      portrait: "/units/frostArcher.webp",
      stats: { HP: 7, DEF: 1, STR: 2.5, RNG: 3.2, AGI: 2 },
      abilities: [
        {
          name: "Frost Shower",
          type: "Active",
          desc: "Rains ice arrows (Range 3.2, Radius 1.5), dealing 4 base damage minus target Defence and claiming the center tile for Frost."
        },
        {
          name: "Freezing Gale",
          type: "Passive",
          desc: "Basic attacks chill targets (-0.2 Agility for 2 turns, non-stacking). Enemies ending their turn adjacent (Range <= 1.5) lose 0.3 Agility for 2 turns."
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
      title: "Controller · Builds ice walls & boosts Defence",
      portrait: "/units/iceWeaver.webp",
      stats: { HP: 7.5, DEF: 1, STR: 2, RNG: 3, AGI: 1.9 },
      abilities: [
        {
          name: "Glacial Wall",
          type: "Active",
          desc: "Select 3 connected points (each within 1.5 tiles of the caster or previous point) to raise an impassable 6-turn ice wall arc."
        },
        {
          name: "Glacial Resonance",
          type: "Passive",
          desc: "Friendly units within 1.5 tiles of your active Glacial Wall gain +0.5 Defence."
        },
        {
          name: "Glacial Fortress",
          type: "Veteran",
          desc: "Grants Ice Weaver +1 Defense while any Glacial Wall is active and extends cast walls to 8 turns."
        }
      ]
    },
    {
      name: "Iceblade Duelist",
      title: "Fast melee · Ignores Defence & hit-and-run",
      portrait: "/units/icebladeDuelist.webp",
      stats: { HP: 7, DEF: 1, STR: 2.5, RNG: 1.5, AGI: 2.3 },
      abilities: [
        {
          name: "Shatterstrike",
          type: "Active",
          desc: "Strikes an adjacent enemy, ignoring 100% of enemy Defence and stealing 0.5 Strength for 2 turns."
        },
        {
          name: "Hit and Run",
          type: "Passive",
          desc: "After attacking an enemy, immediately step 1 orthogonal tile (or diagonally too when Veteran) into an empty square, or stay put."
        },
        {
          name: "Winter's Edge",
          type: "Veteran",
          desc: "Shatterstrike deals +1 bonus damage and Hit and Run can step diagonally as well as orthogonally."
        }
      ]
    },
    {
      name: "Permafrost Ravager",
      title: "Wall breaker · Line charge & Defence shred",
      portrait: "/units/permafrostRavager.webp",
      stats: { HP: 8, DEF: 2, STR: 3, RNG: 1.5, AGI: 1.4 },
      abilities: [
        {
          name: "Avalanche Charge",
          type: "Active",
          desc: "Charges in a straight line (up to Range 4), smashing Glacial Walls and Obsidian Pillars, dealing 2 damage, and knocking enemies aside 1 tile."
        },
        {
          name: "Shatterfang",
          type: "Passive",
          desc: "Basic attacks shred 1 Defence from the target for 2 turns (stacks up to -2 Defence)."
        },
        {
          name: "Bloodlust Frenzy",
          type: "Veteran",
          desc: "Avalanche Charge deals 2.5 damage and grants +0.3 Agility per enemy hit for 2 turns; basic attacks deal +0.5 bonus damage against Defence-shredded targets."
        }
      ]
    },
    {
      name: "Glacier Monk",
      title: "Stance fighter · Reflects hits & Roots foes",
      portrait: "/units/sprites/glacierMonk/idle.webp",
      stats: { HP: 6.5, DEF: 1.5, STR: 2, RNG: 1.5, AGI: 1.3 },
      abilities: [
        {
          name: "Counter-Stance",
          type: "Active",
          desc: "Toggle stance (Cooldown 5): levitates in place (cannot move or attack melee; attacks become ranged at 2.5 range), gaining +1 Defence and push immunity (Steadfast). Attackers take 1.0 unavoidable damage and are Rooted for 1 turn. Broken Focus: enemies within melee range suppress stance DEF/reflect. Cast again to exit."
        },
        {
          name: "Inner Chill",
          type: "Passive",
          desc: "Gains +0.5 Defence if Glacier Monk did not move on its previous turn."
        },
        {
          name: "Enlightened Focus",
          type: "Veteran",
          desc: "Counter-Stance reflects 1.5 unavoidable damage and heals Glacier Monk for 0.5 HP when activated."
        }
      ]
    },
    {
      name: "Ice Wisp",
      title: "Summoned unit · Explodes into a buff storm on death",
      portrait: "/units/wisp.webp",
      stats: { HP: 2, DEF: 1, STR: 0, RNG: 1, AGI: 2 },
      abilities: [
        {
          name: "A Cold Farewell",
          type: "Passive",
          desc: "On death, blasts nearby enemies (Radius 1.5) for 2 damage and leaves a 3-turn storm (allies heal 0.5 HP/turn & gain +1 Strength; enemies lose 0.4 Agility and drop to 0 Control)."
        }
      ]
    }
  ],
  ash: [
    {
      name: "Ash Tyrant",
      title: "Ash leader · Cone buff/damage & death blast",
      portrait: "/units/ashTyrant.webp",
      stats: { HP: 12, DEF: 3, STR: 5, RNG: 1.5, AGI: 1.8 },
      abilities: [
        {
          name: "Reign of Fire",
          type: "Active",
          desc: "Directional cone (Range 2.5) deals 3 damage to enemies and grants allies in the cone +2 Strength for 4 turns."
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
      title: "Skirmisher · Steals Defence & Agility",
      portrait: "/units/ashReaper.webp",
      stats: { HP: 9.5, DEF: 2, STR: 3.5, RNG: 1.4, AGI: 1.8 },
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
      title: "Support · Creates cover pillars & ally shields",
      portrait: "/units/magmaShaper.webp",
      stats: { HP: 7.5, DEF: 1, STR: 2.5, RNG: 3, AGI: 1.9 },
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
    },
    {
      name: "Scorch Priest",
      title: "Ranged attacker · AoE burn & Defence shred",
      portrait: "/units/scorchPriest.webp",
      stats: { HP: 7, DEF: 1, STR: 2.5, RNG: 3.2, AGI: 2 },
      abilities: [
        {
          name: "Fire Storm",
          type: "Active",
          desc: "Calls down sacred fire (Range 3.2, Radius 1.5), dealing 4 base damage minus Defence, scorching -1 Defence for 2 turns, and creating Unstable Ground on the center tile."
        },
        {
          name: "Heat Wave",
          type: "Passive",
          desc: "Basic attacks scorch targets (-0.3 Defence for 2 turns, non-stacking). Enemies ending their turn adjacent (Range ≤ 1.5) take 0.5 unavoidable burn damage."
        },
        {
          name: "Heart of the Inferno",
          type: "Veteran",
          desc: "Fire Storm radius increases from 1.5 to 2.0 tiles, and Heat Wave aura burn increases from 0.5 to 1.0 damage."
        }
      ]
    },
    {
      name: "Furnace Golem",
      title: "Heavy tank · Builds Heat for line beam",
      portrait: "/units/furnaceGolem.webp",
      stats: { HP: 10.5, DEF: 2.5, STR: 2, RNG: 1.5, AGI: 1.5 },
      abilities: [
        {
          name: "Furnace Beam",
          type: "Active",
          desc: "Fires an infinite-range straight-line beam across the board (Cooldown 4, requires ≥1 Heat), dealing (2 + 0.5 × Heat) damage reduced by target Defence (6 / (DEF + 6), min 0.5) to all enemies in the line and consuming all Heat."
        },
        {
          name: "Furnace Core & Core Rupture",
          type: "Passive",
          desc: "Gains +1 Heat (max 3; 4 if Veteran) at end of non-attacking turns when an enemy is within 3 tiles. Gains +0.5 Strength per Heat; normal attacks spend 1 Heat. Explodes on death at ≥2 Heat for 1.5 (2.0 at 3+) unavoidable AoE damage."
        },
        {
          name: "Pressurized Core",
          type: "Veteran",
          desc: "Max Heat increases from 3 to 4 (up to +2.0 Strength), and Furnace Beam heals 0.5 HP per Heat spent."
        }
      ]
    },
    {
      name: "Obsidian Binder",
      title: "Controller · Tethers enemies & echoes damage",
      portrait: "/units/obsidianBinder.webp",
      stats: { HP: 8.5, DEF: 2, STR: 2.5, RNG: 2.5, AGI: 1.5 },
      abilities: [
        {
          name: "Molten Tether",
          type: "Active",
          desc: "Links an enemy within 3 tiles to another enemy within 2.5 tiles (or self), yanking the second 1 tile closer. For 2 turns (3 Veteran), linked units cannot move >2 tiles apart, lose 0.5 Agility (-0.8 Veteran), and echo 50% (65% Veteran) damage. On death, Chain Snap deals 2.0 unavoidable damage and Roots the survivor for 1 turn."
        },
        {
          name: "Soulforged Links",
          type: "Veteran",
          desc: "Molten Tether lasts 3 turns, echoes 65% damage, and slows by -0.8 Agility."
        }
      ]
    },
    {
      name: "Slag Mortar",
      title: "Long-range siege · Arcs over walls with splash",
      portrait: "/units/slagMortar.webp",
      stats: { HP: 7.5, DEF: 1.5, STR: 3, RNG: 3.5, AGI: 1.2 },
      abilities: [
        {
          name: "High-Arc Shell",
          type: "Passive",
          desc: "Attacks arc over walls and pillars but cannot target enemies within 1.5 tiles (1.2 Veteran). After impact, deals 0.8 AoE splash damage (1.2 Veteran) to other enemies within 1.5 tiles of the target."
        },
        {
          name: "Heavy Payload",
          type: "Veteran",
          desc: "Splash damage increases from 0.8 to 1.2 and minimum blind-spot range shrinks from 1.5 to 1.2 tiles."
        }
      ]
    },
    {
      name: "Ashblade",
      title: "Fast melee · Finishes weak foes & steps back",
      portrait: "/units/ashblade.webp",
      stats: { HP: 7, DEF: 1, STR: 2.5, RNG: 1.5, AGI: 2.5 },
      abilities: [
        {
          name: "Closing Strike & Fade Into Ash",
          type: "Passive",
          desc: "Gains +1.0 Strength against enemies at ≤50% HP. Scoring a kill grants a free 1.5-tile disengage step (2.5 tiles and +1.5 HP heal if Veteran)."
        },
        {
          name: "Executioner's Momentum",
          type: "Veteran",
          desc: "Scoring a kill heals 1.5 HP and increases Fade Into Ash disengage range from 1.5 to 2.5 tiles."
        }
      ]
    },
    {
      name: "Ash Mimic",
      title: "Trickster · Spawns decoy clones that explode",
      portrait: "/units/ashMimic.webp",
      stats: { HP: 7, DEF: 1.5, STR: 2.5, RNG: 1.5, AGI: 2.4 },
      abilities: [
        {
          name: "Shadow Projection",
          type: "Active",
          desc: "Spawns an Ash Clone (3 HP, 1 Def, 3 turns; 4 HP, 1.5 Def, 4 turns Veteran) on an adjacent empty tile. The Clone marches 1 tile toward the nearest enemy each turn."
        },
        {
          name: "Backfire",
          type: "Passive",
          desc: "Any enemy that destroys Ash Mimic's Clone is Rooted for 1 turn and takes 1.0 unavoidable burn damage (1.5 if Veteran)."
        },
        {
          name: "Double Vision",
          type: "Veteran",
          desc: "Ash Clone has 4 HP, 1.5 Def, lasts 4 turns, and Backfire deals 1.5 damage."
        }
      ]
    },
    {
      name: "Blood Wing",
      title: "Mobile fighter · Piercing wave heal & lunge",
      portrait: "/units/bloodWing.webp",
      stats: { HP: 8.5, DEF: 1.5, STR: 2.5, RNG: 1.5, AGI: 2.6 },
      abilities: [
        {
          name: "Cinder Swarm",
          type: "Active",
          desc: "Fires a wide piercing wave of night-embers (Range 3.5, Cooldown 5), dealing 2.0 damage (2.5 Veteran) to every enemy hit and healing 1.0 HP (1.5 Veteran) per enemy hit."
        },
        {
          name: "Coiled Strike",
          type: "Passive",
          desc: "Every 2nd consecutive non-attacking turn charges Coiled Strike, extending melee attack range from 1.5 to 2.5 tiles until Blood Wing attacks."
        },
        {
          name: "Creepy Harvest",
          type: "Veteran",
          desc: "Cinder Swarm deals 2.5 damage and heals 1.5 HP per enemy hit."
        }
      ]
    }
  ]
};

// ─── Shrine Ascension units, both choices (Non-Leaders only, alphabetical) ─
export const ASCENSION_ROLES = [
  {
    unit: "Ash Reaper",
    faction: "ash",
    snow: null,
    ash: "Ash Reaper",
    A: {
      name: "Executioner's Edge",
      desc: "Slag Mortar, Blood Wing, Ash Mimic and Ash units with base Strength 1 or 2 ignore enemy Defense when attacking enemies at 50% or less of their maximum Health."
    },
    B: {
      name: "Soul Tax",
      desc: "Faction Passive: Enemies newly debuffed by Ash immediately take 0.5 unavoidable damage (ignores refreshes; bypasses Defence and Shields)."
    }
  },
  {
    unit: "Glacial Brute",
    faction: "snow",
    snow: "Glacial Brute",
    ash: null,
    A: {
      name: "Frostforged Armor",
      desc: "The two lowest-Defence surviving Snow allies gain +1 Defence permanently."
    },
    B: {
      name: "Shattered Guard",
      desc: "Faction Passive: Attacks by Snow units against Rooted enemies deal +1 bonus damage."
    }
  },
  {
    unit: "Glacial Mage",
    faction: "snow",
    snow: "Glacial Mage",
    ash: null,
    A: {
      name: "Wisp Shepherd",
      desc: "Frost Lord gains the ability to summon Ice Wisps, and all Ice Wisps gain +1 Health and +0.5 explosion radius on A Cold Farewell."
    },
    B: {
      name: "Glacial Spread",
      desc: "Faction Passive: All Snow units permanently gain +0.1 Agility and +0.1 Territory Control."
    }
  },
  {
    unit: "Ice Weaver",
    faction: "snow",
    snow: "Ice Weaver",
    ash: null,
    A: {
      name: "Crystalline Armor",
      desc: "The highest-Defence Snow ally (excluding Frost Lord and Wisps) gains a 2-HP absorb shield that regenerates after 3 turns out of combat."
    },
    B: {
      name: "Permafrost Anchor",
      desc: "Faction Passive: All Snow units gain a 25% chance to resist Ash team debuffs."
    }
  },
  {
    unit: "Magma Shaper",
    faction: "ash",
    snow: null,
    ash: "Magma Shaper",
    A: {
      name: "Obsidian Bulwark",
      desc: "The nearest surviving Ash ally (excluding Ash Tyrant) gains a 1-damage absorb shield that regenerates after 2 turns out of combat and drops Magma Shards on break."
    },
    B: {
      name: "Volcanic Slam",
      desc: "Faction Passive: Whenever an Ash unit moves at least 2 tiles and attacks, it has a 50% chance to Root the target for 1 turn."
    }
  },
  {
    unit: "Scorch Priest",
    faction: "ash",
    snow: null,
    ash: "Scorch Priest",
    A: {
      name: "Ember Blessing",
      desc: "Ash Tyrant and all ranged Ash allies (Range ≥ 2.5) permanently gain +0.5 Strength."
    },
    B: {
      name: "Wildfire",
      desc: "Faction Passive: All Ash damaging abilities deal +0.5 bonus damage."
    }
  },
  {
    unit: "Frost Archer",
    faction: "snow",
    snow: "Frost Archer",
    ash: null,
    A: {
      name: "Tailwind of Winter",
      desc: "All ranged Snow allies (Range >= 2.5, excluding Frost Lord) permanently gain +0.5 Agility and +0.5 Range."
    },
    B: {
      name: "Biting Crosswind",
      desc: "Faction Passive: All Snow ranged attacks (Range >= 2.5) apply -0.2 Agility for 2 turns on hit."
    }
  },
  {
    unit: "Soul Linker",
    faction: "snow",
    snow: "Soul Linker",
    ash: null,
    A: {
      name: "Siphon Surge",
      desc: "Lowest-Health Snow ally (excluding Frost Lord) within Range 3 of the Frost Lord gains a 1-HP Frost Shield immediately, refreshing whenever an enemy dies within Range 3 of the Frost Lord."
    },
    B: {
      name: "Cold Harvest",
      desc: "Faction Passive: Whenever an enemy unit dies, 1 random non-Leader, non-Wisp Snow teammate gains a 1.5-HP absorb shield."
    }
  },
  {
    unit: "Yeti",
    faction: "snow",
    snow: "Yeti",
    ash: null,
    A: {
      name: "Avalanche Vanguard",
      desc: "Frost Lord and all melee Snow allies (Range <= 1.5) permanently gain +0.5 Strength."
    },
    B: {
      name: "Brittle Impact",
      desc: "Faction Passive: Whenever any Snow unit attacks an enemy with 2 or more Defence, the attack ignores 1 Defence."
    }
  },
  {
    unit: "Iceblade Duelist",
    faction: "snow",
    snow: "Iceblade Duelist",
    ash: null,
    A: {
      name: "Duelist's Reflex",
      desc: "The highest-Agility surviving Snow ally permanently gains +0.4 Agility and ignores 1 Defence on all attacks."
    },
    B: {
      name: "Crippling Edge",
      desc: "Faction Passive: Enemies hit by Snow melee attacks (Range <= 1.5) lose 0.3 Strength for 1 turn (non-stacking)."
    }
  },
  {
    unit: "Furnace Golem",
    faction: "ash",
    snow: null,
    ash: "Furnace Golem",
    A: {
      name: "Afterburn",
      desc: "Ash Tyrant and Melee Ash allies gain +0.5 Strength on their next attack after taking damage."
    },
    B: {
      name: "Volatile Ash",
      desc: "Faction Passive: Whenever an Ash unit is killed by a melee attack, it deals 1.0 unavoidable damage to the attacker."
    }
  },
  {
    unit: "Ashblade",
    faction: "ash",
    snow: null,
    ash: "Ashblade",
    A: {
      name: "Ruthless Pursuit",
      desc: "All Tier-1 Ash allies gain +0.5 Strength when attacking enemies at ≤50% HP."
    },
    B: {
      name: "Cinder Reflex",
      desc: "Faction Passive: Whenever an Ash unit scores a kill, it gains +1.0 Defence until the end of the opponent's next turn."
    }
  },
  {
    unit: "Obsidian Binder",
    faction: "ash",
    snow: null,
    ash: "Obsidian Binder",
    A: {
      name: "Shared Agony",
      desc: "Whenever an Ash ability damages a debuffed enemy, deal 0.5 splash damage to 1 adjacent enemy."
    },
    B: {
      name: "Iron Shackles",
      desc: "Faction Passive: Enemies Rooted or Tethered by Ash take +0.5 bonus damage from all Ash attacks."
    }
  },
  {
    unit: "Slag Mortar",
    faction: "ash",
    snow: null,
    ash: "Slag Mortar",
    A: {
      name: "Shrapnel Shells",
      desc: "All ranged Ash units (Range ≥ 2.5) deal 0.5 splash damage to 1 adjacent enemy on hit."
    },
    B: {
      name: "Siegebreaker",
      desc: "Faction Passive: Ash attacks and abilities deal +1.0 bonus damage against Glacial Walls and shielded enemies."
    }
  },
  {
    unit: "Ash Mimic",
    faction: "ash",
    snow: null,
    ash: "Ash Mimic",
    A: {
      name: "Phantom Vanguard",
      desc: "All Tier-1 Ash units permanently gain +0.3 Agility."
    },
    B: {
      name: "Smokescreen",
      desc: "Faction Passive: Ash units take 0.5 less damage from ranged attacks (Range ≥ 2.5)."
    }
  },
  {
    unit: "Blood Wing",
    faction: "ash",
    snow: null,
    ash: "Blood Wing",
    A: {
      name: "Night Lunge",
      desc: "Ash Tyrant and Tier-1 Ash allies permanently gain +0.1 Agility."
    },
    B: {
      name: "Siphoning Embers",
      desc: "Faction Passive: Ash units heal 1 HP whenever they score a kill."
    }
  },
  {
    unit: "Permafrost Ravager",
    faction: "snow",
    snow: "Permafrost Ravager",
    ash: null,
    A: {
      name: "Frozen Fangs",
      desc: "The two lowest-Strength surviving Snow melee allies (Range <= 1.5, excluding Frost Lord) permanently gain +0.5 Strength."
    },
    B: {
      name: "Armor Shred",
      desc: "Faction Passive: Enemies hit by Snow melee attacks (Range <= 1.5) lose 0.5 Defence for 1 turn (non-stacking)."
    }
  },
  {
    unit: "Glacier Monk",
    faction: "snow",
    snow: "Glacier Monk",
    ash: null,
    A: {
      name: "Monastic Ward",
      desc: "Frost Lord and all ranged Snow allies (Range >= 2.5) permanently gain +0.5 Defence."
    },
    B: {
      name: "Chi Resonance",
      desc: "Faction Passive: Whenever any Snow unit takes damage from an enemy attack, there is a 20% chance to reflect 1 damage back to the attacker."
    }
  }
];

export const QUICK_STEPS = [
  {
    number: '01',
    title: 'Pick a Battle Format',
    description: 'Quick (8×8, 6 units per side) is the fastest way to learn and plays without shrine overload traps. Classic (9×9, 8 units per side) adds the full shrine, trap, and territory game.',
    icon: Map,
    accent: 'text-ice-light border-ice-light/25 bg-ice-light/10'
  },
  {
    number: '02',
    title: 'Defeat the Enemy Leader',
    description: 'Knock out the opposing Leader (Frost Lord or Ash Tyrant) to win the match. If both Leaders fall at the same time, it is a draw.',
    icon: Target,
    accent: 'text-ember-gold border-ember-gold/25 bg-ember-gold/10'
  },
  {
    number: '03',
    title: 'One Unit Per Turn',
    description: 'Players alternate turns. On your turn, select one unit and either move it, attack an enemy, or use its active ability.',
    icon: Users,
    accent: 'text-ice-light border-ice-light/25 bg-ice-light/10'
  },
  {
    number: '04',
    title: 'Move and Claim Tiles',
    description: 'A unit can move up to its Agility in tiles. Stepping onto an empty tile claims it for your team.',
    icon: Footprints,
    accent: 'text-ice-light border-ice-light/25 bg-ice-light/10'
  },
  {
    number: '05',
    title: 'Preview Before You Attack',
    description: 'Select an attacker, then hover or tap an enemy in range to preview projected damage, shield absorption, and remaining HP before you commit.',
    icon: Swords,
    accent: 'text-magma-core border-magma-core/25 bg-magma-core/10'
  },
  {
    number: '06',
    title: 'Center Shrine & Ascension (Classic)',
    description: 'Defeating enemies on the center Shrine charges it until it overloads. You can then choose to Release a trapped unit safely, or Sacrifice it for a permanent team upgrade.',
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
    title: 'Battle Formats (Quick vs. Classic)',
    description: 'Quick uses an 8×8 board with 6 units per side and skips shrine overload traps for faster games. Classic uses a 9×9 board with 8 units per side, a 5-tile center shrine cross, and a 25-tile territory threshold for faction passives. Older 10×10 saves keep their original rules.',
    icon: Map,
    accent: 'text-ember-gold border-ember-gold/25 bg-ember-gold/10'
  },
  {
    title: 'Turn Sequence & Cancelling',
    description: 'You move one unit per turn: move, attack, or cast an ability. If you select a unit or start targeting an ability by mistake, press Escape or Cancel to step back without spending your turn.',
    icon: Users,
    accent: 'text-ice-light border-ice-light/25 bg-ice-light/10'
  },
  {
    title: 'Movement',
    description: 'A unit’s Agility sets how far it can move. Rooted and Stuck units cannot move. Walls and pillars block walking paths unless a unit’s ability says otherwise.',
    icon: Footprints,
    accent: 'text-ice-light border-ice-light/25 bg-ice-light/10'
  },
  {
    title: 'Territory',
    description: 'Walking onto empty tiles claims them for your team. Holding enough tiles unlocks your faction’s territory passive in Classic and legacy matches.',
    icon: Map,
    accent: 'text-ember-gold border-ember-gold/25 bg-ember-gold/10'
  },
  {
    title: 'Combat & Damage',
    description: 'Damage is based on your Strength versus the target’s Defense. Three simple modifiers can adjust a hit: melee momentum (+15%), ranged attacks fired at point-blank (-15%), and glancing hits against fast targets (-15%). Units defeated at 0 HP are removed.',
    icon: Swords,
    accent: 'text-magma-core border-magma-core/25 bg-magma-core/10'
  },
  {
    title: 'Melee vs. Ranged',
    description: 'Melee units move next to an enemy to hit it. Ranged units attack from a distance without stepping onto the target tile, and most need a clear line of sight past walls and pillars.',
    icon: Crosshair,
    accent: 'text-ice-light border-ice-light/25 bg-ice-light/10'
  },
  {
    title: 'Formation Synergy (2.5 Tiles)',
    description: 'Allies within 2.5 tiles support each other (Ice Wisps excluded). Top-tier Apex units gain no grouping bonus. Vanguards gain +1 STR, +1 DEF, and +0.1 Control near an Apex or 2 other Vanguards. Light units gain +0.2 Control paired with another Light, +1 DEF and +0.2 Control with a Light + Vanguard, or +1 STR, +1 DEF, and +0.3 Control when all three tiers stand together.',
    icon: Sparkles,
    accent: 'text-ember-gold border-ember-gold/25 bg-ember-gold/10'
  }
];

export const TERRAIN_RULES = [
  { name: 'Unstable Ground', color: 'text-red-400', description: 'Deals 1 damage to enemies that step onto it. Lasts 2 turns.' },
  { name: 'Glacial Wall', color: 'text-slate-300', description: 'Ice barrier that blocks movement and line of sight for 6 turns (8 with Ice Weaver’s Veteran upgrade).' },
  { name: 'Obsidian Pillar', color: 'text-orange-400', description: 'Rock cover that blocks movement and standard ranged attacks. Can be smashed by wall-breaking abilities.' }
];

export const STATUS_RULES = [
  { name: 'Rooted', color: 'text-yellow-400', description: 'Cannot move. Can still attack from range and use non-moving abilities.' },
  { name: 'Stuck', color: 'text-red-400', description: 'Held in place by a trap or effect. Cannot move until cleared.' },
  { name: 'Dazed', color: 'text-yellow-200', description: 'Cannot move, attack, or use abilities until it wears off.' },
  { name: 'Steadfast', color: 'text-blue-300', description: 'Immune to pushes, displacement, and being knocked around.' },
  { name: 'Frostbite', color: 'text-sky-300', description: 'Lowers Strength (-0.5) and Agility (-0.3) for 2 turns.' },
  { name: 'Chilled', color: 'text-cyan-300', description: 'Lowers Agility (from Freezing Gale or Biting Crosswind).' }
];

export const BADGE_LEGEND = [
  { name: 'Stuck', icon: 'lock', cls: 'bg-sky-950/90 border-sky-400/90 text-sky-200', description: 'Cannot move until cleared.' },
  { name: 'Rooted', icon: 'zapOff', cls: 'bg-amber-950/90 border-amber-400/90 text-amber-200', description: 'Cannot move; can range-attack and cast.' },
  { name: 'Dazed', icon: 'zapOff', cls: 'bg-yellow-950/90 border-yellow-400/90 text-yellow-200', description: 'Unconscious for 1+ turns; cannot move, attack, or cast abilities.' },
  { name: 'Shield', icon: 'shield', label: '★', cls: 'bg-sky-950/95 border-sky-400/90 text-sky-200', description: 'Blocks damage; number is shield health.' },
  { name: 'Counter-Stance', icon: 'swords', cls: 'bg-cyan-950/95 border-cyan-300/90 text-cyan-200', description: 'Counters incoming attacks while active.' },
  { name: 'Soul Linked', icon: 'tether', cls: 'bg-indigo-950/90 border-indigo-300/90 text-indigo-200', description: 'Links an ally and an enemy; damage taken by the ally also hits the enemy.' },
  { name: 'Buffed', icon: 'up', cls: 'bg-emerald-950/90 border-emerald-400/90 text-emerald-200', description: 'Active stat boost or positive effect.' },
  { name: 'Weakened / Debuffed', icon: 'down', cls: 'bg-rose-950/90 border-rose-400/90 text-rose-200', description: 'Reduced stats or negative effect.' },
  { name: 'Veteran', icon: 'award', cls: 'bg-yellow-950/90 border-yellow-400/90 text-yellow-200', description: 'Upgraded unit with enhanced passive.' }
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
    description: 'Combat damage to target HP is determined by your Strength against the target’s Defense. Momentum, point-blank, glancing, territory, passives, and debuffs dynamically shift combat values.',
    keywords: 'dynamic power strength defense hp damage combat debuffs boosts',
    target: 'rule-effective-strength'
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
  {
    tab: 'RULES',
    section: 'Badges',
    title: 'Threat Badges & Status Icons',
    description: '0-7 live Threat/Tier emblems and top-right origin-colored Shield & Status SVG badges.',
    keywords: 'threat tier badge 0 7 status icons shield obsidian ward aegis rooted stuck counter stance veteran buffed debuffed',
    target: 'rule-badges-legend'
  },
  ...ASCENSION_ROLES.map((path) => ({
    tab: 'ASCENSION',
    section: 'Ascension',
    title: `${path.unit} paths`,
    description: `${path.A.name} or ${path.B.name}`,
    keywords: `${path.unit} ${path.snow} ${path.ash} ${path.A.name} ${path.A.desc} ${path.B.name} ${path.B.desc}`,
    target: `ascension-${toRulebookId(path.unit)}`
  })),
  ...Object.entries(UNIT_PROFILES).flatMap(([faction, units]) => units.map((unit) => ({
    tab: 'UNITS',
    section: faction === 'snow' ? 'Frost Catalog' : 'Ash Catalog',
    faction,
    title: unit.name,
    description: unit.title,
    keywords: [
      unit.name,
      unit.title,
      ...Object.entries(unit.stats).flatMap(([stat, value]) => [stat, value]),
      ...unit.abilities.flatMap((ability) => [ability.name, ability.type, ability.desc])
    ].join(' '),
    target: `unit-${faction}-${toRulebookId(unit.name)}`
  })))
];

