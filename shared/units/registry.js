// SECTION: IMPORTS
import { FrostLordUnit } from './frostLord/index.js';
import { AshTyrantUnit } from './ashTyrant/index.js';
import { GlacialMageUnit } from './glacialMage/index.js';
import { SoulLinkerUnit } from './soulLinker/index.js';
import { MagmaShaperUnit } from './magmaShaper/index.js';
import { AshReaperUnit } from './ashReaper/index.js';
import { IceWispUnit } from './iceWisp/index.js';
import { IceWeaverUnit } from './iceWeaver/index.js';
import { YetiUnit } from './yeti/index.js';
import { GlacialBruteUnit } from './glacialBrute/index.js';
import { FrostArcherUnit } from './frostArcher/index.js';
import { IcebladeDuelistUnit } from './icebladeDuelist/index.js';
import { PermafrostRavagerUnit } from './permafrostRavager/index.js';
import { GlacierMonkUnit } from './glacierMonk/index.js';
import { ScorchPriestUnit } from './scorchPriest/index.js';
import { FurnaceGolemUnit } from './furnaceGolem/index.js';
import { AshbladeUnit } from './ashblade/index.js';
import { ObsidianBinderUnit } from './obsidianBinder/index.js';
import { SlagMortarUnit } from './slagMortar/index.js';
import { AshMimicUnit } from './ashMimic/index.js';
import { BloodWingUnit } from './bloodWing/index.js';

// SECTION: UNIT REGISTRY
export const UNIT_REGISTRY = {
  snowFrostLord: FrostLordUnit,
  ashAshTyrant: AshTyrantUnit,
  snowGlacialMage: GlacialMageUnit,
  snowSoulLinker: SoulLinkerUnit,
  ashMagmaShaper: MagmaShaperUnit,
  ashAshReaper: AshReaperUnit,
  snowIceWisp: IceWispUnit,
  snowIceWeaver: IceWeaverUnit,
  snowYeti: YetiUnit,
  snowGlacialBrute: GlacialBruteUnit,
  snowFrostArcher: FrostArcherUnit,
  snowIcebladeDuelist: IcebladeDuelistUnit,
  snowPermafrostRavager: PermafrostRavagerUnit,
  snowGlacierMonk: GlacierMonkUnit,
  ashScorchPriest: ScorchPriestUnit,
  ashFurnaceGolem: FurnaceGolemUnit,
  ashAshblade: AshbladeUnit,
  ashObsidianBinder: ObsidianBinderUnit,
  ashSlagMortar: SlagMortarUnit,
  ashAshMimic: AshMimicUnit,
  ashBloodWing: BloodWingUnit
};

// Faction pools include the leader. Summons never occupy a starting slot.
const pool = team => Object.freeze(Object.keys(UNIT_REGISTRY).filter(
  key => key.startsWith(team) && key !== 'snowIceWisp' && key !== 'ashAshClone'
));
export const BASE_ROSTERS = Object.freeze({ snow: pool('snow'), ash: pool('ash') });

// SECTION: UNIT LOOKUP
export function getUnit(key) {
  return UNIT_REGISTRY[key] || null;
}

// SECTION: INVULNERABILITY CHECK
export function isUnitInvulnerable(piece, gs) {
  if (!piece) return false;
  const unit = UNIT_REGISTRY[piece.key];
  if (unit?.handlers?.isInvulnerable) {
    return unit.handlers.isInvulnerable(piece, gs);
  }
  return false;
}

// SECTION: LETHAL BLOW INTERCEPTION
export function handleUnitLethalBlow(piece, gs, context = {}) {
  if (!piece) return false;
  const unit = UNIT_REGISTRY[piece.key];
  if (unit?.handlers?.onLethalBlow) {
    return unit.handlers.onLethalBlow(piece, gs, context);
  }
  return false;
}

// SECTION: DEATH HANDLER
export function handleUnitDeath(piece, attacker, gs, context = {}) {
  if (!piece) return;
  const unit = UNIT_REGISTRY[piece.key];
  if (unit?.handlers?.onDeath) {
    unit.handlers.onDeath(piece, attacker, gs, context);
  }
}

// SECTION: DYNAMIC STATS
export function getUnitDynamicStats(piece, gs, opponent = null) {
  if (!piece) return null;
  const unit = UNIT_REGISTRY[piece.key];
  if (unit?.handlers?.getDynamicStats) {
    return unit.handlers.getDynamicStats(piece, gs, opponent);
  }
  return null;
}
