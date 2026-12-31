// SECTION: IMPORTS
import * as C from '@shared/constants.js';
import * as Effects from '@/effects';
import { soundEngine } from '@sounds';
import { spawnCastAnimation } from './spriteAnimator.js';
import { getSpriteSheetConfig, getSpriteSheetDurationMs } from './spriteSheets.js';
import { getMotionPreference } from './motionPreference.js';

// SECTION: TIMER TRACKING
const activeVisualEventTimers = new Set();

function scheduleVisualEventTimer(fn, delayMs) {
  const id = setTimeout(() => {
    activeVisualEventTimers.delete(id);
    fn();
  }, delayMs);
  activeVisualEventTimers.add(id);
  return id;
}

export function clearVisualEventTimers() {
  for (const id of activeVisualEventTimers) {
    clearTimeout(id);
  }
  activeVisualEventTimers.clear();
}

// SECTION: VISUAL EVENT DISPATCHER
export function playVisualParticleAnimation(anim, gs, { setGameState } = {}) {
  if (!anim || !gs) return;
  const pieces = Array.isArray(gs.pieces) ? gs.pieces : [];
  const findPiece = (pred) => pieces.find(pred);

  switch (anim.name) {
    case 'VentEffect':
      Effects.spawnVentEffect(anim.r, anim.c, anim.team, gs);
      break;
    case 'GuardianSave': {
      const savedPiece = findPiece(p => p.id === anim.pieceId);
      Effects.spawnGuardianSaveEffect(savedPiece, gs);
      soundEngine.playSfx('HelpFromAbove');
      break;
    }
    case 'SummonWisp': {
      const wisp = findPiece(p => p.id === anim.wispId);
      Effects.spawnSummonWispEffect(anim.r, anim.c, wisp, gs);
      soundEngine.playSfx('WispSummon');
      break;
    }
    case 'GlacialWallAnchor':
      soundEngine.playSfx('GlacialWallAnchor');
      break;
    case 'GlacialWall':
      Effects.spawnGlacialWallEffect(anim.r, anim.c, gs);
      {
        const now = Date.now();
        if (!gs._lastGlacialWallSfx || now - gs._lastGlacialWallSfx > 250) {
          gs._lastGlacialWallSfx = now;
          soundEngine.playSfx('GlacialWall');
        }
        const casterGW = findPiece(p => p.id === anim.pieceId);
        if (casterGW) spawnCastAnimation(casterGW, 'GlacialWall', gs);
      }
      break;
    case 'IceShardsAttack':
    case 'FrostArrowAttack':
    case 'ChiOrbAttack':
    case 'FireOrbAttack':
    case 'GlacialBoltAttack':
    case 'MagmaBoltAttack': {
      let onImpact = null;
      if (anim.isFatal && anim.capturedPiece) {
        gs.dyingPieces = gs.dyingPieces || [];
        if (!gs.dyingPieces.some(dp => dp.id === anim.capturedPiece.id)) {
          gs.dyingPieces.push({ ...anim.capturedPiece, isDyingPreview: true });
        }
        const deadPiece = anim.capturedPiece;
        const deadId = deadPiece.id;
        const shatterColor = deadPiece.team === 'ash' ? '#ff4400' : '#00ccff';
        const deathCfg = getMotionPreference() !== 'reduced'
          ? getSpriteSheetConfig(deadPiece.key, 'death')
          : null;
        const deathDurationMs = getSpriteSheetDurationMs(deathCfg);
        onImpact = () => {
          if (Effects.triggerShatterCapture) {
            Effects.triggerShatterCapture(
              (anim.targetC + 0.5) * C.CELL_SIZE,
              (anim.targetR + 0.5) * C.CELL_SIZE,
              shatterColor
            );
          }
          if (setGameState) {
            setGameState(prev => {
              if (!prev?.dyingPieces?.length) return prev;
              return {
                ...prev,
                dyingPieces: deathCfg
                  ? prev.dyingPieces.map(dp => (dp.id === deadId ? { ...dp, isDyingActive: true } : dp))
                  : prev.dyingPieces.filter(dp => dp.id !== deadId)
              };
            });
            if (deathCfg) {
              scheduleVisualEventTimer(() => {
                setGameState(prev => {
                  if (!prev?.dyingPieces?.length) return prev;
                  return {
                    ...prev,
                    dyingPieces: prev.dyingPieces.filter(dp => dp.id !== deadId)
                  };
                });
              }, deathDurationMs);
            }
          }
        };
      }
      const casterRanged = findPiece(p => p.id === anim.pieceId);
      if (anim.name === 'IceShardsAttack') {
        Effects.spawnIceShardsAttackEffect(anim.sourceR, anim.sourceC, anim.targetR, anim.targetC, gs, onImpact);
      } else if (anim.name === 'FrostArrowAttack') {
        Effects.spawnFrostArrowAttackEffect(anim.sourceR, anim.sourceC, anim.targetR, anim.targetC, gs, onImpact);
      } else if (anim.name === 'ChiOrbAttack') {
        Effects.spawnChiOrbAttackEffect(anim.sourceR, anim.sourceC, anim.targetR, anim.targetC, gs, onImpact, casterRanged ? 310 : 0);
      } else if (anim.name === 'FireOrbAttack') {
        Effects.spawnFireOrbAttackEffect(anim.sourceR, anim.sourceC, anim.targetR, anim.targetC, gs, onImpact);
      } else if (anim.name === 'GlacialBoltAttack') {
        Effects.spawnGlacialBoltAttackEffect(anim.sourceR, anim.sourceC, anim.targetR, anim.targetC, gs, onImpact);
      } else {
        Effects.spawnMagmaBoltAttackEffect(anim.sourceR, anim.sourceC, anim.targetR, anim.targetC, gs, onImpact);
      }
      if (casterRanged) {
        if (anim.name === 'ChiOrbAttack') {
          casterRanged.rangedAttackTrigger = `${anim.pieceId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        }
        spawnCastAnimation(casterRanged, anim.name, gs);
      }
      break;
    }
    case 'GroundStomp':
      soundEngine.playSfx('groundStomp');
      if (Effects.spawnGroundStompEffect) {
        Effects.spawnGroundStompEffect(anim.targetR, anim.targetC, gs);
      }
      break;
    case 'ThickHide':
      soundEngine.playSfx('thickHide');
      break;
    case 'ChainOfDeath':
      soundEngine.playSfx('chainOfDeath');
      if (Effects.spawnChainOfDeathEffect) {
        Effects.spawnChainOfDeathEffect(anim.sourceR, anim.sourceC, anim.targetR, anim.targetC, gs, anim.targetId);
      }
      break;
    case 'FrostShower':
      soundEngine.playSfx('frostShower', 0.9, { pitchJitter: 0.04, pan: -0.15 });
      scheduleVisualEventTimer(() => soundEngine.playSfx('frostShower', 0.85, { playbackRate: 1.06, pitchJitter: 0.05, pan: 0.15 }), 260);
      scheduleVisualEventTimer(() => soundEngine.playSfx('frostShower', 0.75, { playbackRate: 0.96, pitchJitter: 0.05, pan: 0 }), 540);
      if (Effects.spawnFrostShowerEffect) {
        Effects.spawnFrostShowerEffect(anim.targetR, anim.targetC, gs, anim.radius || 1.5);
      }
      break;
    case 'FireStorm':
      soundEngine.playSfx('ReignOfFire');
      if (Effects.spawnFireStormEffect) {
        Effects.spawnFireStormEffect(anim.targetR, anim.targetC, gs, anim.radius || 1.5);
      }
      break;
    case 'AvalancheCharge':
      soundEngine.playSfx('avalancheCharge');
      if (Effects.spawnAvalancheChargeEffect) {
        Effects.spawnAvalancheChargeEffect(anim.sourceR, anim.sourceC, anim.targetR, anim.targetC, gs, anim.knocks || []);
      }
      break;
    case 'Shatterstrike': {
      soundEngine.playSfx('shatterstrike');
      if (Effects.spawnShatterstrikeEffect) {
        Effects.spawnShatterstrikeEffect(anim.targetR, anim.targetC, gs, anim.sourceR, anim.sourceC);
      }
      const casterSS = findPiece(p => p.id === anim.pieceId);
      if (casterSS) spawnCastAnimation(casterSS, 'Shatterstrike', gs);
      break;
    }
    case 'CounterStance': {
      soundEngine.playSfx('counterStance');
      const monkCS = findPiece(p => p.id === anim.pieceId);
      const r = anim.r ?? monkCS?.row;
      const c = anim.c ?? monkCS?.col;
      if (Effects.spawnCounterStanceEffect && r !== null && r !== undefined && c !== null && c !== undefined) {
        Effects.spawnCounterStanceEffect(r, c, gs, anim.active !== false);
      }
      break;
    }
    case 'CounterReflect':
      soundEngine.playSfx('counterStance', 0.85, { playbackRate: 1.18 });
      if (Effects.spawnCounterReflectEffect) {
        Effects.spawnCounterReflectEffect(anim.sourceR, anim.sourceC, anim.targetR, anim.targetC, gs, anim.damage);
      }
      break;
    case 'MeleeAttack': {
      if (anim.isFatal && anim.capturedPiece) {
        gs.dyingPieces = gs.dyingPieces || [];
        if (!gs.dyingPieces.some(dp => dp.id === anim.capturedPiece.id)) {
          gs.dyingPieces.push({ ...anim.capturedPiece, isDyingPreview: true });
        }
      }
      const meleeAttacker = findPiece(p => p.id === anim.pieceId);
      if (meleeAttacker) {
        const victimHasDeathSheet = Boolean(
          anim.isFatal &&
          anim.capturedPiece &&
          getMotionPreference() !== 'reduced' &&
          getSpriteSheetConfig(anim.capturedPiece.key, 'death')
        );
        if (
          victimHasDeathSheet &&
          meleeAttacker.row === anim.targetR &&
          meleeAttacker.col === anim.targetC &&
          (anim.sourceR !== anim.targetR || anim.sourceC !== anim.targetC)
        ) {
          meleeAttacker.deferredCaptureTarget = { row: anim.targetR, col: anim.targetC };
          meleeAttacker.row = anim.sourceR;
          meleeAttacker.col = anim.sourceC;
        }
        meleeAttacker.isAnimating = true;
        meleeAttacker.meleeLungeTarget = {
          row: anim.targetR,
          col: anim.targetC,
          sourceR: anim.sourceR,
          sourceC: anim.sourceC,
          capturedPiece: anim.isFatal ? anim.capturedPiece : null
        };
      }
      const meleeTarget = findPiece(p => Math.round(p.row) === Math.round(anim.targetR) && Math.round(p.col) === Math.round(anim.targetC))
        || (anim.isFatal ? anim.capturedPiece : null);
      if (meleeAttacker && meleeTarget) {
        Effects.spawnBattleParticles(meleeAttacker, meleeTarget, gs);
      }
      break;
    }
    case 'WallShatter':
      Effects.spawnWallShatterEffect(anim.r, anim.c, gs, anim.wallType === 'obsidianPillar', anim.points);
      if (anim.wallType === 'obsidianPillar') {
        soundEngine.playSfx('ObsidianShatter');
      } else {
        soundEngine.playSfx('GlacialWallFracture');
      }
      break;
    case 'FrostfallBlessing': {
      Effects.spawnFrostfallBlessingEffect(anim.targetR, anim.targetC, gs);
      soundEngine.playSfx('FrostfallBlessing');
      const casterFB = findPiece(p => p.id === anim.pieceId);
      if (casterFB) spawnCastAnimation(casterFB, 'FrostfallBlessing', gs);
      break;
    }
    case 'FateLink':
    case 'FateLinkCast': {
      const casterFL = anim.casterId ? findPiece(p => p.id === anim.casterId) : null;
      const src = findPiece(p => p.id === anim.sourceId);
      const dst = findPiece(p => p.id === anim.targetId);
      Effects.spawnFateLinkCast(src, dst, gs, casterFL);
      soundEngine.playSfx('FateLinkCast');
      if (casterFL || src) spawnCastAnimation(casterFL || src, 'FateLinkCast', gs);
      break;
    }
    case 'FateLinkMirror':
      soundEngine.playSfx('FateLinkMirror');
      break;
    case 'ColdSnap':
      soundEngine.playSfx('ColdSnap');
      break;
    case 'GlacialFracture': {
      Effects.spawnGlacialFractureEffect(anim.targetR, anim.targetC, gs);
      soundEngine.playSfx('GlacialFracture');
      const casterGF = findPiece(p => p.id === anim.pieceId);
      if (casterGF) spawnCastAnimation(casterGF, 'GlacialFracture', gs);
      if (anim.wispId) {
        const spawnedWisp = findPiece(p => p.id === anim.wispId);
        if (spawnedWisp) {
          soundEngine.playSfx('WispSummon');
          const wispId = spawnedWisp.id;
          Effects.spawnSummonWispEffect(spawnedWisp.row, spawnedWisp.col, spawnedWisp, gs, () => {
            if (setGameState) {
              setGameState(prev => {
                if (!prev?.pieces) return prev;
                const w = prev.pieces.find(p => p.id === wispId);
                if (!w) return prev;
                return {
                  ...prev,
                  pieces: prev.pieces.map(p => (p.id === wispId ? { ...p, isSummoning: false } : p))
                };
              });
            }
          });
        }
      }
      break;
    }
    case 'AColdFarewell': {
      Effects.spawnAColdFarewellEffect(anim.r, anim.c, gs);
      soundEngine.playSfx('AColdFarewell');
      const casterAC = findPiece(p => p.id === anim.pieceId);
      if (casterAC) spawnCastAnimation(casterAC, 'AColdFarewell', gs);
      break;
    }
    case 'ReignOfFire': {
      const tyrant = findPiece(p => p.id === anim.pieceId);
      if (tyrant) Effects.spawnReignOfFireEffect(tyrant, anim.targetR, anim.targetC, gs);
      if (tyrant) spawnCastAnimation(tyrant, 'ReignOfFire', gs);
      soundEngine.playSfx('ReignOfFire');
      break;
    }
    case 'DeathMeteor': {
      const ashTyrant = findPiece(p => p.id === anim.pieceId) || findPiece(p => p.key === 'ashAshTyrant');
      if (ashTyrant) Effects.spawnDeathMeteorEffect(ashTyrant, gs, anim.originR, anim.originC, anim.targetR, anim.targetC);
      if (ashTyrant) spawnCastAnimation(ashTyrant, 'DeathMeteor', gs);
      soundEngine.playSfx('DeathMeteor');
      break;
    }
    case 'ShieldBreak':
      if (Effects.spawnShieldBreakEffect) Effects.spawnShieldBreakEffect(anim.r, anim.c, anim.faction, gs);
      break;
    case 'ObsidianPillarCast': {
      if (Effects.spawnObsidianPillarCastEffect) Effects.spawnObsidianPillarCastEffect(anim, gs);
      if (anim.subType === 'shield') {
        soundEngine.playSfx('ObsidianShield');
      } else if (anim.subType === 'knockback' || anim.subType === 'slam') {
        soundEngine.playSfx('ObsidianAttack');
      } else {
        soundEngine.playSfx('ObsidianPillarCast');
      }
      const casterOP = findPiece(p => p.id === anim.pieceId);
      if (casterOP) spawnCastAnimation(casterOP, 'ObsidianPillar', gs);
      break;
    }
    case 'ObsidianShatter':
      soundEngine.playSfx('ObsidianShatter');
      break;
    case 'TheReapersToll': {
      const reaper = findPiece(p => p.id === anim.pieceId);
      if (Effects.spawnTheReapersTollEffect) Effects.spawnTheReapersTollEffect(reaper, anim.targetR, anim.targetC, gs);
      soundEngine.playSfx('TheReapersToll');
      if (reaper) spawnCastAnimation(reaper, 'TheReapersToll', gs);
      break;
    }
    case 'AshesToAshesNormal':
      soundEngine.playSfx('AshesToAshesNormal');
      break;
    case 'AshesToAshesDamage':
      soundEngine.playSfx('AshesToAshesDamage');
      break;
  }
}
