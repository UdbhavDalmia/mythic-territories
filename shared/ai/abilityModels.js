/**
 * shared/ai/abilityModels.js
 *
 * Pure, deterministic scoring models for abilities, derived directly from each
 * ability's real constants and implementation in shared/abilities.js and
 * shared/units/*\/ability.js.
 *
 * Each entry has:
 *   shape: 'single' | 'circle' | 'line' | 'cone' | 'self' | 'wall'
 *   radius: number (0 for non-area shapes)
 *   damageMult: number (multiplier against dmg[attacker][defender] when using
 *               attacker combat damage; 0 when using flatDamage or no damage)
 *   hitsAllies: boolean
 *   effectValue: number (non-damage value: debuffs, shields, walls, summons,
 *                tethers, grounds, buffs)
 *
 * Optional exact-formula fields (also read from real ability constants):
 *   flatDamage: number (ability's own flat damage amount)
 *   usesDef: boolean (subtracts target effective defense from flatDamage)
 *   veteranRadius: number (optional radius when caster is veteran)
 *   veteranFlatDamage: number (optional flatDamage when caster is veteran)
 *   allyDamage: number (flat damage dealt to allies when hitsAllies is true)
 *   allyProtection: boolean (true for blessings/shields that value injured allies)
 *   tetherValue: boolean (adds tether value)
 *   wallValue: number (value for creating a wall)
 *   groundValue: number (value for creating hazard/unstable ground)
 *   debuffPerTarget: number (value per enemy debuffed)
 *   heatScaled: boolean (FurnaceBeam: rawDamage = 2 + 0.5 * heat, scaled by 6/(def+6))
 *   usesCasterStr: boolean (Shatterstrike: deals effective strength + vet bonus)
 *   isCompositeWall: boolean (GlacialWall composite arc)
 */

import { ABILITY_VALUES } from '../abilities.js';

const {
  ReignOfFire: REIGN_OF_FIRE_VALUES,
  FrostfallBlessing: FROSTFALL_BLESSING_VALUES,
  GlacialFracture: GLACIAL_FRACTURE_VALUES,
  GroundStomp: GROUND_STOMP_VALUES,
  ChainOfDeath: CHAIN_OF_DEATH_VALUES,
  FrostShower: FROST_SHOWER_VALUES,
  Shatterstrike: SHATTERSTRIKE_VALUES,
  AvalancheCharge: AVALANCHE_CHARGE_VALUES,
  FireStorm: FIRE_STORM_VALUES,
  FurnaceBeam: FURNACE_BEAM_VALUES,
  MoltenTether: MOLTEN_TETHER_VALUES,
  CinderSwarm: CINDER_SWARM_VALUES,
  ObsidianPillar: OBSIDIAN_PILLAR_VALUES
} = ABILITY_VALUES;

export const FALLBACK_ABILITY_MODEL = Object.freeze({
  shape: 'single',
  radius: 0,
  damageMult: 0,
  hitsAllies: false,
  effectValue: 0.05
});

export const ABILITY_MODELS = Object.freeze({
  // Leader AoE ultimates
  ReignOfFire: {
    shape: 'cone',
    range: REIGN_OF_FIRE_VALUES.range, // 2.5
    radius: REIGN_OF_FIRE_VALUES.radius, // 2
    damageMult: 0,
    flatDamage: REIGN_OF_FIRE_VALUES.damage,
    hitsAllies: true,
    allyDamage: REIGN_OF_FIRE_VALUES.allyDamage, // 0
    allyStrengthBoost: REIGN_OF_FIRE_VALUES.strengthBoost, // +2 STR for 4 turns
    effectValue: 0.2
  },
  FrostfallBlessing: {
    shape: 'circle',
    radius: FROSTFALL_BLESSING_VALUES.radius, // 1.8
    damageMult: 0,
    flatDamage: FROSTFALL_BLESSING_VALUES.damage, // 1.5
    hitsAllies: false,
    allyProtection: true,
    effectValue: 0.5
  },

  // Area damage / zone abilities
  GlacialFracture: {
    shape: 'circle',
    radius: GLACIAL_FRACTURE_VALUES.radius, // 2
    damageMult: 0,
    flatDamage: GLACIAL_FRACTURE_VALUES.damage, // 2
    hitsAllies: false,
    summonWisp: true,
    wispCap: GLACIAL_FRACTURE_VALUES.wispCap, // 2
    wispEhp: 2 * (1 + 6) / 6, // 2.3333... (hp 2, def 1)
    effectValue: 0.2,
    groundValue: 0.2
  },
  GroundStomp: {
    shape: 'circle',
    radius: GROUND_STOMP_VALUES.radius, // 1.5
    damageMult: 0,
    flatDamage: GROUND_STOMP_VALUES.damage, // 2
    hitsAllies: false,
    effectValue: 0,
    debuffPerTarget: 0.15 // frostbite str/agi debuff
  },
  FrostShower: {
    shape: 'circle',
    radius: FROST_SHOWER_VALUES.radius, // 1.5
    veteranRadius: FROST_SHOWER_VALUES.veteranRadius, // 2.0
    damageMult: 0,
    flatDamage: FROST_SHOWER_VALUES.baseDamage, // 4
    usesDef: true,
    hitsAllies: false,
    effectValue: 0.05 // territory capture
  },
  FireStorm: {
    shape: 'circle',
    radius: FIRE_STORM_VALUES.radius, // 1.5
    veteranRadius: FIRE_STORM_VALUES.veteranRadius, // 2.0
    damageMult: 0,
    flatDamage: FIRE_STORM_VALUES.baseDamage, // 4
    usesDef: true,
    hitsAllies: false,
    effectValue: 0,
    groundValue: 0.12,
    debuffPerTarget: 0.15 // FireStormScorch def shred
  },

  // Line abilities
  AvalancheCharge: {
    shape: 'line',
    radius: 0.85, // pointToSegmentDist <= 0.85
    damageMult: 0,
    flatDamage: AVALANCHE_CHARGE_VALUES.damage, // 2
    veteranFlatDamage: AVALANCHE_CHARGE_VALUES.damage + AVALANCHE_CHARGE_VALUES.veteranBonusDamage, // 2.5
    hitsAllies: false,
    effectValue: 0.1 // breaks walls + knockback
  },
  FurnaceBeam: {
    shape: 'line',
    radius: 0.5,
    damageMult: 0,
    heatScaled: true,
    baseDamage: FURNACE_BEAM_VALUES.baseDamage, // 2
    heatScale: FURNACE_BEAM_VALUES.heatScale, // 0.5
    minDamage: FURNACE_BEAM_VALUES.minDamage, // 0.5
    hitsAllies: false,
    effectValue: 0
  },
  CinderSwarm: {
    shape: 'line',
    radius: CINDER_SWARM_VALUES.halfWidth, // 0.85 wide piercing wave
    gridStepLine: false,
    range: CINDER_SWARM_VALUES.range, // 3.5
    damageMult: 0,
    flatDamage: CINDER_SWARM_VALUES.damage, // 2.0
    veteranFlatDamage: CINDER_SWARM_VALUES.veteranDamage, // 2.5
    healPerHit: CINDER_SWARM_VALUES.healPerHit, // 1.0
    veteranHealPerHit: CINDER_SWARM_VALUES.veteranHealPerHit, // 1.5
    hitsAllies: false,
    effectValue: 0
  },

  // Single-target damage / debuff abilities
  ChainOfDeath: {
    shape: 'single',
    radius: 0,
    damageMult: 0,
    flatDamage: CHAIN_OF_DEATH_VALUES.damage, // 1
    veteranFlatDamage: CHAIN_OF_DEATH_VALUES.damage + 0.5,
    hitsAllies: false,
    effectValue: 0,
    debuffPerTarget: 0.15 // root + pull
  },
  Shatterstrike: {
    shape: 'single',
    radius: 0,
    damageMult: 1,
    usesCasterStr: true,
    veteranBonusDamage: SHATTERSTRIKE_VALUES.veteranBonusDamage, // 1
    hitsAllies: false,
    effectValue: 0,
    debuffPerTarget: 0.15 // str steal
  },
  MoltenTether: {
    shape: 'single',
    radius: MOLTEN_TETHER_VALUES.linkRadius, // 2.55 for secondary link
    damageMult: 0,
    collisionDamage: MOLTEN_TETHER_VALUES.collisionDamage, // 1.5 on pull-collide
    veteranCollisionDamage: MOLTEN_TETHER_VALUES.veteranCollisionDamage, // 2.0 Vet
    hitsAllies: false,
    tetherValue: true,
    effectValue: 0.2, // creates tether + agi debuff + Daze on collide
    debuffPerTarget: 0.15
  },
  TheReapersToll: {
    shape: 'single',
    radius: 0,
    damageMult: 0,
    hitsAllies: false,
    effectValue: 0.15, // stat steal debuff
    debuffPerTarget: 0.15
  },
  FateLink: {
    shape: 'single',
    radius: 0,
    damageMult: 0,
    hitsAllies: false,
    effectValue: 0.2 // links target1 & target2 damage mirroring
  },

  // Hybrid / utility / wall / summon / self abilities
  ObsidianPillar: {
    shieldHp: OBSIDIAN_PILLAR_VALUES.shieldHp,
    shieldTurns: OBSIDIAN_PILLAR_VALUES.shieldDuration - 1,
    shape: 'single',
    radius: 0,
    damageMult: 0,
    flatDamage: OBSIDIAN_PILLAR_VALUES.damage, // 1 on enemy target
    hitsAllies: false,
    allyProtection: true, // shield on ally target
    wallValue: 0.05, // small wall value on empty target so it doesn't spam backline tiles
    effectValue: 0
  },
  GlacialWall: {
    shape: 'wall',
    radius: 1.5,
    damageMult: 0,
    hitsAllies: false,
    isCompositeWall: true,
    wallValue: 0.25,
    effectValue: 0.25
  },
  UnstableGround: {
    shape: 'wall',
    radius: 0,
    damageMult: 0,
    hitsAllies: false,
    groundValue: 0.2,
    effectValue: 0.2
  },
  SummonIceWisp: {
    shape: 'self',
    radius: 0,
    damageMult: 0,
    hitsAllies: false,
    summonWisp: true,
    wispCap: 2,
    wispEhp: 2 * (1 + 6) / 6, // 2.3333...
    effectValue: 0
  },
  ShadowProjection: {
    shape: 'self',
    radius: 0,
    damageMult: 0,
    hitsAllies: false,
    effectValue: 1.5 // Temporary 0-STR Ash Clone (below W.kill = 2.0)
  },
  CounterStance: {
    shape: 'self',
    radius: 0,
    damageMult: 0,
    hitsAllies: false,
    effectValue: 1.0 // +1 def boost EHP value
  }
});

// Log each unknown ability key at most once per process/worker.
const _loggedUnknown = new Set();

const quickShower = Object.freeze({ ...ABILITY_MODELS.FrostShower, flatDamage: FROST_SHOWER_VALUES.quickDamage });

export function getAbilityModel(abilityKey, gs) {
  if (abilityKey === 'FrostShower' && gs?.battleFormat === 'quick') return quickShower;
  if (abilityKey && Object.prototype.hasOwnProperty.call(ABILITY_MODELS, abilityKey)) {
    return ABILITY_MODELS[abilityKey];
  }
  if (abilityKey && !_loggedUnknown.has(abilityKey)) {
    _loggedUnknown.add(abilityKey);
    console.warn(`[abilityModels] No model for ability key: ${abilityKey} (using fallback prior)`);
  }
  return FALLBACK_ABILITY_MODEL;
}
