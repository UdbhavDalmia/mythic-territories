// SECTION: CORE EFFECT RE-EXPORTS
import * as Core from '../effects/core.js';

export const drawAttackTexts = Core.drawAttackTexts;
export const drawGroundEffectParticles = Core.drawGroundEffectParticles;
export const drawParticles = Core.drawParticles;
export const drawProjectiles = Core.drawProjectiles;
export const drawShockwaves = Core.drawShockwaves;
export const initParticles = Core.initParticles;
export const spawnBattleParticles = Core.spawnBattleParticles;
export const drawShrineEffects = Core.drawShrineEffects;
export const drawShrineOverloadEffects = Core.drawShrineOverloadEffects;
export const updateShrineParticles = Core.updateShrineParticles;
export const triggerShatterCapture = Core.triggerShatterCapture;
export const drawStatusIcons = Core.drawStatusIcons;
export const updateEffects = Core.updateEffects;
export const renderEffects = Core.renderEffects;
export const drawGlacialWallBlock = Core.drawGlacialWallBlock;
export const drawBurningGroundBlock = Core.drawBurningGroundBlock;
export const drawSnareTrapBlock = Core.drawSnareTrapBlock;
export const drawMagmaShardsBlock = Core.drawMagmaShardsBlock;
export const spawnCastAnimation = Core.spawnCastAnimation;
export const clearCraterCache = Core.clearCraterCache;

// SECTION: LAZY LOADER
let unitEffectsModule = null;
let unitEffectsPromise = null;

export async function loadUnitEffects() {
  if (unitEffectsModule) return unitEffectsModule;
  if (!unitEffectsPromise) {
    unitEffectsPromise = import('./unitEffectsImpl.js')
      .then(m => { unitEffectsModule = m; return m; })
      .catch(() => { unitEffectsPromise = null; return null; });
  }
  return unitEffectsPromise;
}

// SECTION: LAZY ANIMATION PROXIES (never throw unhandled exceptions)
const makeSpawnProxy = (fnName) => (...args) => {
  if (unitEffectsModule && unitEffectsModule[fnName]) return unitEffectsModule[fnName](...args);
  loadUnitEffects().then(m => { if (m && m[fnName]) m[fnName](...args); }).catch(() => null);
};

const makeDrawProxy = (fnName) => (first, second, third) => {
  let c, gs, dt;
  if (typeof second === 'object' && second !== null) { c = first; gs = second; dt = third; }
  else { c = Core.getCtx(); gs = first; dt = second; }
  if (unitEffectsModule && unitEffectsModule[fnName]) return unitEffectsModule[fnName](c, gs, dt);
  loadUnitEffects().then(m => { if (m && m[fnName]) m[fnName](c, gs, dt); }).catch(() => null);
};

// SECTION: UNIT EFFECT EXPORTS
export const spawnSummonWispEffect = makeSpawnProxy('spawnSummonWispEffect');
export const drawSummonWispAnimations = makeDrawProxy('drawSummonWispAnimations');
export const spawnAColdFarewellEffect = makeSpawnProxy('spawnAColdFarewellEffect');
export const drawAColdFarewellAnimations = makeDrawProxy('drawAColdFarewellAnimations');
export const spawnGlacialWallEffect = makeSpawnProxy('spawnGlacialWallEffect');
export const drawGlacialWallAnimations = makeDrawProxy('drawGlacialWallAnimations');
export const spawnWallShatterEffect = makeSpawnProxy('spawnWallShatterEffect');
export const spawnIceShardsAttackEffect = makeSpawnProxy('spawnIceShardsAttackEffect');
export const drawIceShardsAnimations = makeDrawProxy('drawIceShardsAnimations');
export const spawnFrostArrowAttackEffect = makeSpawnProxy('spawnFrostArrowAttackEffect');
export const drawFrostArrowAnimations = makeDrawProxy('drawFrostArrowAnimations');
export const spawnFrostShowerEffect = makeSpawnProxy('spawnFrostShowerEffect');
export const drawFrostShowerAnimations = makeDrawProxy('drawFrostShowerAnimations');
export const spawnGroundStompEffect = makeSpawnProxy('spawnGroundStompEffect');
export const drawGroundStompAnimations = makeDrawProxy('drawGroundStompAnimations');
export const spawnChainOfDeathEffect = makeSpawnProxy('spawnChainOfDeathEffect');
export const drawChainOfDeathAnimations = makeDrawProxy('drawChainOfDeathAnimations');
export const spawnGlacialFractureEffect = makeSpawnProxy('spawnGlacialFractureEffect');
export const drawGlacialFractureAnimations = makeDrawProxy('drawGlacialFractureAnimations');
export const spawnGlacialBoltAttackEffect = makeSpawnProxy('spawnGlacialBoltAttackEffect');
export const drawGlacialBoltAnimations = makeDrawProxy('drawGlacialBoltAnimations');
export const spawnShatterstrikeEffect = makeSpawnProxy('spawnShatterstrikeEffect');
export const drawShatterstrikeAnimations = makeDrawProxy('drawShatterstrikeAnimations');
export const spawnAvalancheChargeEffect = makeSpawnProxy('spawnAvalancheChargeEffect');
export const drawAvalancheChargeAnimations = makeDrawProxy('drawAvalancheChargeAnimations');
export const spawnChiOrbAttackEffect = makeSpawnProxy('spawnChiOrbAttackEffect');
export const drawChiOrbAnimations = makeDrawProxy('drawChiOrbAnimations');
export const spawnCounterStanceEffect = makeSpawnProxy('spawnCounterStanceEffect');
export const spawnCounterReflectEffect = makeSpawnProxy('spawnCounterReflectEffect');
export const drawCounterStanceAnimations = makeDrawProxy('drawCounterStanceAnimations');
export const spawnFireOrbAttackEffect = makeSpawnProxy('spawnFireOrbAttackEffect');
export const drawFireOrbAnimations = makeDrawProxy('drawFireOrbAnimations');
export const spawnFireStormEffect = makeSpawnProxy('spawnFireStormEffect');
export const drawFireStormAnimations = makeDrawProxy('drawFireStormAnimations');
export const spawnMagmaBoltAttackEffect = makeSpawnProxy('spawnMagmaBoltAttackEffect');
export const drawMagmaBoltAnimations = makeDrawProxy('drawMagmaBoltAnimations');
export const spawnFrostfallBlessingEffect = makeSpawnProxy('spawnFrostfallBlessingEffect');
export const drawFrostfallBlessingAnimations = makeDrawProxy('drawFrostfallBlessingAnimations');
export const spawnGuardianSaveEffect = makeSpawnProxy('spawnGuardianSaveEffect');
export const drawGuardianSaveAnimations = makeDrawProxy('drawGuardianSaveAnimations');
export const spawnFateLinkCast = makeSpawnProxy('spawnFateLinkCast');
export const drawFateLinkAnimations = makeDrawProxy('drawFateLinkAnimations');
export const spawnTheReapersTollEffect = makeSpawnProxy('spawnTheReapersTollEffect');
export const drawTheReapersTollAnimations = makeDrawProxy('drawTheReapersTollAnimations');
export const spawnObsidianPillarCastEffect = makeSpawnProxy('spawnObsidianPillarCastEffect');
export const drawObsidianPillarAnimations = makeDrawProxy('drawObsidianPillarAnimations');
export const spawnReignOfFireEffect = makeSpawnProxy('spawnReignOfFireEffect');
export const drawReignOfFireAnimations = makeDrawProxy('drawReignOfFireAnimations');
export const spawnDeathMeteorEffect = makeSpawnProxy('spawnDeathMeteorEffect');
export const drawDeathMeteorAnimations = makeDrawProxy('drawDeathMeteorAnimations');
export const spawnDeathMeteorCast = makeSpawnProxy('spawnDeathMeteorCast');
export const drawDeathMeteorShield = (ctxParam, piece, gs) => { if (unitEffectsModule?.drawDeathMeteorShield) return unitEffectsModule.drawDeathMeteorShield(ctxParam, piece, gs); loadUnitEffects().catch(() => null); };
export const drawFrostLordShield = (ctxParam, piece, gs) => { if (unitEffectsModule?.drawFrostLordShield) return unitEffectsModule.drawFrostLordShield(ctxParam, piece, gs); loadUnitEffects().catch(() => null); };
export const spawnShieldBreakEffect = makeSpawnProxy('spawnShieldBreakEffect');
export const drawShieldBreakAnimations = makeDrawProxy('drawShieldBreakAnimations');

// SECTION: PRELOAD CHECK
export function checkAndPreloadUnitEffects(gs) {
  if (unitEffectsModule || !gs?.pieces) return;
  const pieces = gs.pieces || [];
  const piecesLen = pieces.length;
  const keys = ['Lord','Tyrant','Glacial','Wisp','Yeti','Weaver','Shaper','Reaper','Archer','Duelist','Ravager','Monk','Brute','SoulLinker','ScorchPriest','FurnaceGolem','ObsidianBinder','SlagMortar','Ashblade','AshMimic','BloodWing'];
  for (let i = 0; i < piecesLen; i++) {
    const p = pieces[i]; const key = p?.key || ''; let match = false; for (let j = 0; j < keys.length; j++) { if (key.includes(keys[j])) { match = true; break; } }
    if (match) { loadUnitEffects().catch(() => null); return; }
  }
}
