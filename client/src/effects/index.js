// SECTION: IMPORTS & CORE RE-EXPORTS
import * as Core from './core.js';
import { clearShrineEffects } from './shrineEffects.js';

export * from './core.js';

// SECTION: UNIT EFFECTS LAZY LOADER
let unitEffectsModule = null;
let unitEffectsPromise = null;

export async function loadUnitEffects() {
  if (unitEffectsModule) return unitEffectsModule;
  if (!unitEffectsPromise) {
    unitEffectsPromise = import('./unitEffects.js')
      .then(async (m) => {
        unitEffectsModule = m;
        if (typeof m.loadUnitEffects === 'function') {
          await m.loadUnitEffects().catch(() => null);
        }
        return m;
      })
      .catch(() => {
        unitEffectsPromise = null;
        return null;
      });
  }
  return unitEffectsPromise;
}

// Preload all unit ability VFX eagerly in the browser so first cast never drops visuals
if (typeof window !== 'undefined') {
  loadUnitEffects().catch(() => null);
}

// SECTION: ANIMATED UNITS PRELOAD
const ANIMATED_UNITS_REGEX = /Lord|Tyrant|Glacial|Wisp|Yeti|Weaver|Shaper|Reaper|Archer|Duelist|Ravager|Monk|Brute|SoulLinker|ScorchPriest|FurnaceGolem|ObsidianBinder|SlagMortar|Ashblade|AshMimic|BloodWing/;

// Preload unit effects if active units on board have custom abilities
export function checkAndPreloadUnitEffects(gs) {
  if (unitEffectsModule || !gs?.pieces) return;
  const hasAnimatedUnits = gs.pieces.some(p => ANIMATED_UNITS_REGEX.test(p?.key || ''));
  if (hasAnimatedUnits) {
    loadUnitEffects().catch(() => null);
  }
}

// SECTION: INIT PARTICLES WRAPPER
export const initParticles = gs => {
  Core.initParticles(gs);
  clearShrineEffects();
  checkAndPreloadUnitEffects(gs);
};

// SECTION: PROXY CREATORS
const makeSpawnProxy = (fnName) => (...args) => {
  if (unitEffectsModule && unitEffectsModule[fnName]) {
    return unitEffectsModule[fnName](...args);
  }
  loadUnitEffects()
    .then(m => {
      if (m && m[fnName]) m[fnName](...args);
    })
    .catch(() => null);
};

const makeDrawProxy = (fnName) => (first, second, third) => {
  let c, gs, dt;
  if (typeof second === 'object' && second !== null) {
    c = first;
    gs = second;
    dt = third;
  } else {
    c = Core.getCtx();
    gs = first;
    dt = second;
  }
  if (unitEffectsModule && unitEffectsModule[fnName]) {
    return unitEffectsModule[fnName](c, gs, dt);
  }
  loadUnitEffects().catch(() => null);
};

// SECTION: PROXY EXPORTS
export const spawnSummonWispEffect = makeSpawnProxy('spawnSummonWispEffect');
export const drawSummonWispAnimations = makeDrawProxy('drawSummonWispAnimations');
export const spawnGlacialWallEffect = makeSpawnProxy('spawnGlacialWallEffect');
export const drawGlacialWallAnimations = makeDrawProxy('drawGlacialWallAnimations');
export const spawnIceShardsAttackEffect = makeSpawnProxy('spawnIceShardsAttackEffect');
export const drawIceShardsAnimations = makeDrawProxy('drawIceShardsAnimations');
export const spawnFrostArrowAttackEffect = makeSpawnProxy('spawnFrostArrowAttackEffect');
export const drawFrostArrowAnimations = makeDrawProxy('drawFrostArrowAnimations');
export const spawnGroundStompEffect = makeSpawnProxy('spawnGroundStompEffect');
export const drawGroundStompAnimations = makeDrawProxy('drawGroundStompAnimations');
export const spawnChainOfDeathEffect = makeSpawnProxy('spawnChainOfDeathEffect');
export const drawChainOfDeathAnimations = makeDrawProxy('drawChainOfDeathAnimations');
export const spawnFrostShowerEffect = makeSpawnProxy('spawnFrostShowerEffect');
export const drawFrostShowerAnimations = makeDrawProxy('drawFrostShowerAnimations');
export const spawnFireOrbAttackEffect = makeSpawnProxy('spawnFireOrbAttackEffect');
export const drawFireOrbAnimations = makeDrawProxy('drawFireOrbAnimations');
export const spawnFireStormEffect = makeSpawnProxy('spawnFireStormEffect');
export const drawFireStormAnimations = makeDrawProxy('drawFireStormAnimations');
export const spawnAvalancheChargeEffect = makeSpawnProxy('spawnAvalancheChargeEffect');
export const drawAvalancheChargeAnimations = makeDrawProxy('drawAvalancheChargeAnimations');
export const spawnChiOrbAttackEffect = makeSpawnProxy('spawnChiOrbAttackEffect');
export const drawChiOrbAnimations = makeDrawProxy('drawChiOrbAnimations');
export const spawnShatterstrikeEffect = makeSpawnProxy('spawnShatterstrikeEffect');
export const drawShatterstrikeAnimations = makeDrawProxy('drawShatterstrikeAnimations');
export const spawnCounterStanceEffect = makeSpawnProxy('spawnCounterStanceEffect');
export const spawnCounterReflectEffect = makeSpawnProxy('spawnCounterReflectEffect');
export const drawCounterStanceAnimations = makeDrawProxy('drawCounterStanceAnimations');
export const spawnGlacialBoltAttackEffect = makeSpawnProxy('spawnGlacialBoltAttackEffect');
export const drawGlacialBoltAnimations = makeDrawProxy('drawGlacialBoltAnimations');
export const spawnMagmaBoltAttackEffect = makeSpawnProxy('spawnMagmaBoltAttackEffect');
export const drawMagmaBoltAnimations = makeDrawProxy('drawMagmaBoltAnimations');
export const spawnWallShatterEffect = makeSpawnProxy('spawnWallShatterEffect');

export const spawnFrostfallBlessingEffect = makeSpawnProxy('spawnFrostfallBlessingEffect');
export const drawFrostfallBlessingAnimations = makeDrawProxy('drawFrostfallBlessingAnimations');

export const spawnVentEffect = makeSpawnProxy('spawnVentEffect');
export const drawVentAnimations = makeDrawProxy('drawVentAnimations');

export const spawnGlacialFractureEffect = makeSpawnProxy('spawnGlacialFractureEffect');
export const drawGlacialFractureAnimations = makeDrawProxy('drawGlacialFractureAnimations');
export const spawnAColdFarewellEffect = makeSpawnProxy('spawnAColdFarewellEffect');
export const drawAColdFarewellAnimations = makeDrawProxy('drawAColdFarewellAnimations');

export const spawnGuardianSaveEffect = makeSpawnProxy('spawnGuardianSaveEffect');
export const drawGuardianSaveAnimations = makeDrawProxy('drawGuardianSaveAnimations');

export const spawnObsidianPillarCastEffect = makeSpawnProxy('spawnObsidianPillarCastEffect');
export const drawObsidianPillarAnimations = makeDrawProxy('drawObsidianPillarAnimations');
export const spawnReignOfFireEffect = makeSpawnProxy('spawnReignOfFireEffect');
export const drawReignOfFireAnimations = makeDrawProxy('drawReignOfFireAnimations');
export const spawnDeathMeteorEffect = makeSpawnProxy('spawnDeathMeteorEffect');
export const drawDeathMeteorAnimations = makeDrawProxy('drawDeathMeteorAnimations');
export const drawDeathMeteorShield = (ctxParam, piece, gs) => {
  if (unitEffectsModule?.drawDeathMeteorShield) return unitEffectsModule.drawDeathMeteorShield(ctxParam, piece, gs);
  loadUnitEffects().catch(() => null);
};
export const drawFrostLordShield = (ctxParam, piece, gs) => {
  if (unitEffectsModule?.drawFrostLordShield) return unitEffectsModule.drawFrostLordShield(ctxParam, piece, gs);
  loadUnitEffects().catch(() => null);
};
export const spawnShieldBreakEffect = makeSpawnProxy('spawnShieldBreakEffect');
export const drawShieldBreakAnimations = makeDrawProxy('drawShieldBreakAnimations');
export const spawnFateLinkCast = makeSpawnProxy('spawnFateLinkCast');
export const drawFateLinkAnimations = makeDrawProxy('drawFateLinkAnimations');
export const spawnTheReapersTollEffect = makeSpawnProxy('spawnTheReapersTollEffect');
export const drawTheReapersTollAnimations = makeDrawProxy('drawTheReapersTollAnimations');
