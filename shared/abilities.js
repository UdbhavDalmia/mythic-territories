/**
 * Master Ability Registry
 * Contains targeting logic and state-mutation execution effects for all active abilities.
 */
import {
  getPieceAt,
  inBounds
} from './constants.js';

import {
  FrostfallBlessingAbility,
  FROSTFALL_BLESSING_VALUES,
  HELP_FROM_ABOVE_VALUES
} from './units/frostLord/index.js';
import {
  ReignOfFireAbility,
  REIGN_OF_FIRE_VALUES
} from './units/ashTyrant/index.js';
import {
  GlacialFractureAbility,
  GLACIAL_FRACTURE_VALUES,
  WISP_ENHANCEMENT_VALUES
} from './units/glacialMage/index.js';
import {
  FateLinkAbility,
  FATE_LINK_VALUES
} from './units/soulLinker/index.js';
import {
  ObsidianPillarAbility,
  OBSIDIAN_PILLAR_VALUES
} from './units/magmaShaper/index.js';
import {
  TheReapersTollAbility,
  THE_REAPERS_TOLL_VALUES
} from './units/ashReaper/index.js';
import {
  A_COLD_FAREWELL_VALUES,
  SUMMON_ICE_WISP_VALUES,
  SummonIceWispAbility
} from './units/iceWisp/index.js';
import {
  GroundStompAbility,
  GROUND_STOMP_VALUES
} from './units/yeti/index.js';
import {
  ChainOfDeathAbility,
  CHAIN_OF_DEATH_VALUES
} from './units/glacialBrute/index.js';
import {
  FrostShowerAbility,
  FROST_SHOWER_VALUES
} from './units/frostArcher/index.js';
import {
  ShatterstrikeAbility,
  SHATTERSTRIKE_VALUES
} from './units/icebladeDuelist/index.js';
import {
  AvalancheChargeAbility,
  AVALANCHE_CHARGE_VALUES
} from './units/permafrostRavager/index.js';
import {
  CounterStanceAbility,
  COUNTER_STANCE_VALUES
} from './units/glacierMonk/index.js';
import {
  FireStormAbility,
  FIRE_STORM_VALUES
} from './units/scorchPriest/index.js';
import {
  FurnaceBeamAbility,
  FURNACE_BEAM_VALUES
} from './units/furnaceGolem/index.js';
import {
  MoltenTetherAbility,
  MOLTEN_TETHER_VALUES
} from './units/obsidianBinder/index.js';
import {
  ShadowProjectionAbility,
  SHADOW_PROJECTION_VALUES
} from './units/ashMimic/index.js';
import {
  CinderSwarmAbility,
  CINDER_SWARM_VALUES
} from './units/bloodWing/index.js';

export const ABILITY_VALUES = {
  GlacialWall: { cooldown: 6, duration: 6 },
  HoarfrostArmaments: { duration: 4, powerBoost: 1 },
  InnerFurnace: { duration: 4, powerBoost: 1 },
  ObsidianPillar: OBSIDIAN_PILLAR_VALUES,
  Shrine: { powerBoost: 1, overloadCharges: 2 },
  GlacialFracture: GLACIAL_FRACTURE_VALUES,
  AColdFarewell: A_COLD_FAREWELL_VALUES,
  SummonIceWisp: SUMMON_ICE_WISP_VALUES,
  UnstableGround: { cooldown: 4, range: 4, duration: 3, damage: 1 },
  WispEnhancement: WISP_ENHANCEMENT_VALUES,
  GlacialFortress: { cooldown: 8, duration: 3 },
  HelpFromAbove: HELP_FROM_ABOVE_VALUES,
  FateLink: FATE_LINK_VALUES,
  TheReapersToll: THE_REAPERS_TOLL_VALUES,
  ReignOfFire: REIGN_OF_FIRE_VALUES,
  FrostfallBlessing: FROSTFALL_BLESSING_VALUES,
  GroundStomp: GROUND_STOMP_VALUES,
  ChainOfDeath: CHAIN_OF_DEATH_VALUES,
  FrostShower: FROST_SHOWER_VALUES,
  Shatterstrike: SHATTERSTRIKE_VALUES,
  AvalancheCharge: AVALANCHE_CHARGE_VALUES,
  CounterStance: COUNTER_STANCE_VALUES,
  FireStorm: FIRE_STORM_VALUES,
  FurnaceBeam: FURNACE_BEAM_VALUES,
  MoltenTether: MOLTEN_TETHER_VALUES,
  ShadowProjection: SHADOW_PROJECTION_VALUES,
  CinderSwarm: CINDER_SWARM_VALUES
};

const glacialWallTargeting = (p, t, gs) => {
  if (!inBounds(t.r, t.c)) return false;
  return (
    Math.max(Math.abs(p.row - t.r), Math.abs(p.col - t.c)) === 1 &&
    !getPieceAt(t.r, t.c, gs.pieces) &&
    !(gs.voidSquares || []).some((v) => v.row === t.r && v.col === t.c) &&
    !(gs.glacialWalls || []).some((w) => w.row === t.r && w.col === t.c)
  );
};

const unstableGroundEffect = (p, t, gs) => {
  gs.unstableGrounds.push({
    row: t.r,
    col: t.c,
    duration: ABILITY_VALUES.UnstableGround.duration,
    creator: p,
    creatorTeam: p.team
  });
};

/* ==========================================================================
   SECTION 5: ABILITY REGISTRY
   The master list of all active abilities. Contains targeting logic and
   the state-mutation effects applied when an ability is triggered.
   ========================================================================== */
export const ABILITIES = {
  GlacialWall: {
    name: "Glacial Wall",
    cooldown: ABILITY_VALUES.GlacialWall.cooldown,
    range: 1.5,
    requiresTargeting: true,
    targetType: "special",
    specialTargeting: glacialWallTargeting,
    effect: (p, t, gs) => {
      if (t)
        gs.glacialWalls.push({
          row: t.r,
          col: t.c,
          duration: ABILITY_VALUES.GlacialWall.duration
        });
    }
  },
  ObsidianPillar: ObsidianPillarAbility,
  GlacialFracture: GlacialFractureAbility,
  SummonIceWisp: SummonIceWispAbility,
  UnstableGround: {
    name: "Unstable Ground",
    cooldown: ABILITY_VALUES.UnstableGround.cooldown,
    range: ABILITY_VALUES.UnstableGround.range,
    targetType: "empty",
    canBeBlocked: false,
    requiresTargeting: true,
    effect: unstableGroundEffect
  },
  FateLink: FateLinkAbility,
  TheReapersToll: TheReapersTollAbility,
  ReignOfFire: ReignOfFireAbility,
  FrostfallBlessing: FrostfallBlessingAbility,
  GroundStomp: GroundStompAbility,
  ChainOfDeath: ChainOfDeathAbility,
  FrostShower: FrostShowerAbility,
  Shatterstrike: ShatterstrikeAbility,
  AvalancheCharge: AvalancheChargeAbility,
  CounterStance: CounterStanceAbility,
  FireStorm: FireStormAbility,
  FurnaceBeam: FurnaceBeamAbility,
  MoltenTether: MoltenTetherAbility,
  ShadowProjection: ShadowProjectionAbility,
  CinderSwarm: CinderSwarmAbility
};
