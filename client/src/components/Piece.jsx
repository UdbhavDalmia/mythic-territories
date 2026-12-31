import React, { useCallback, useEffect, useRef, useState } from 'react';
import { loadGsap } from '../services/gsap.js';
import { getMotionPreference } from '../services/motionPreference.js';
import {
  getSpriteFramePosition,
  getSpriteFrameStyle,
  getSpriteSheetConfig,
  getSpriteSheetDurationMs,
  hasNearbyEnemy,
  playSpriteSheet,
  preloadSpriteSheet,
  subscribeAmbientIdle,
} from '../services/spriteSheets.js';
import { IMAGES, PIECE_TYPES } from '@shared/constants.js';
import { getEffectiveStrength } from '@shared/utils.js';
import { ArrowDown, ArrowUp, Award, GitMerge, Lock, Shield, Swords, ZapOff } from "lucide-react";
import ThreatBadge, { getThreatTier } from './ThreatBadge.jsx';

/* GSAP Caching */
let cachedGsap = null;
const getGsap = () => {
  if (cachedGsap) return Promise.resolve(cachedGsap);
  return loadGsap().then(g => {
    cachedGsap = g;
    return g;
  });
};

function ShieldOrb({ variant }) {
  const isMeteor = variant === 'meteor';
  const shellStyle = isMeteor
    ? {
        background: 'radial-gradient(circle at 35% 30%, rgba(255, 255, 255, 0.45) 0%, rgba(254, 240, 138, 0.22) 22%, rgba(245, 158, 11, 0.08) 52%, rgba(217, 119, 6, 0.25) 78%, rgba(250, 204, 21, 0.85) 96%, rgba(255, 255, 240, 0.95) 100%)',
        boxShadow: 'inset -6px -8px 15px rgba(180, 83, 9, 0.65), inset 5px 6px 12px rgba(255, 255, 255, 0.75), inset 0 0 20px rgba(250, 204, 21, 0.35), 0 0 16px rgba(250, 204, 21, 0.75), 0 0 32px rgba(234, 179, 8, 0.3)',
        border: '1.5px solid rgba(255, 250, 190, 0.9)'
      }
    : {
        background: 'radial-gradient(circle at 35% 30%, rgba(255, 255, 255, 0.5) 0%, rgba(186, 230, 253, 0.25) 22%, rgba(56, 189, 248, 0.08) 52%, rgba(14, 116, 144, 0.25) 78%, rgba(56, 189, 248, 0.85) 96%, rgba(240, 249, 255, 0.95) 100%)',
        boxShadow: 'inset -6px -8px 15px rgba(12, 74, 110, 0.65), inset 5px 6px 12px rgba(255, 255, 255, 0.8), inset 0 0 20px rgba(56, 189, 248, 0.35), 0 0 16px rgba(56, 189, 248, 0.75), 0 0 32px rgba(14, 165, 233, 0.3)',
        border: '1.5px solid rgba(224, 242, 254, 0.9)'
      };
  const glintBg = isMeteor
    ? 'radial-gradient(ellipse at center, rgba(255, 255, 255, 0.95) 0%, rgba(255, 255, 255, 0.4) 50%, rgba(255, 255, 255, 0) 100%)'
    : 'radial-gradient(ellipse at center, rgba(255, 255, 255, 0.98) 0%, rgba(224, 242, 254, 0.45) 50%, rgba(255, 255, 255, 0) 100%)';
  const rimBg = isMeteor
    ? 'radial-gradient(ellipse at center, rgba(254, 240, 138, 0.7) 0%, rgba(245, 158, 11, 0.25) 55%, transparent 100%)'
    : 'radial-gradient(ellipse at center, rgba(186, 230, 253, 0.7) 0%, rgba(14, 165, 233, 0.25) 55%, transparent 100%)';

  return (
    <div
      className="absolute inset-[-12px] rounded-full pointer-events-none z-30 overflow-visible"
      style={{ animation: 'shieldSpawnIn 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards' }}
    >
      <div className="absolute inset-0 rounded-full" style={shellStyle} />
      <div
        className="absolute rounded-full"
        style={{
          width: '44%',
          height: '24%',
          top: '12%',
          left: '14%',
          transform: 'rotate(-38deg)',
          background: glintBg,
          filter: 'blur(0.5px)'
        }}
      />
      <div
        className="absolute rounded-full"
        style={{
          width: '48%',
          height: '20%',
          bottom: '10%',
          right: '12%',
          transform: 'rotate(-28deg)',
          background: rimBg,
          filter: 'blur(1.2px)'
        }}
      />
    </div>
  );
}

function Piece({
  piece,
  gameState,
  isSelected,
  isAsh,
  onClick,
  onLungeComplete,
  onMouseEnter,
  onMouseLeave,
  onMouseMove
}) {
  const pieceRef = useRef(null);
  const onClickRef = useRef(onClick);
  useEffect(() => {
    onClickRef.current = onClick;
  });
  const innerRef = useRef(null);
  const getPieceInitialHp = (p) => typeof p.currentHp === 'number' ? p.currentHp : (p.maxHp || PIECE_TYPES[p.key]?.stats?.hp || 5);
  const prevCoords = useRef({ row: piece.row, col: piece.col });
  const prevHp = useRef(getPieceInitialHp(piece));
  const handledMeteorOriginRef = useRef(null);
  const appliedKnockbackCoordRef = useRef(null);
  const damageIdRef = useRef(0);
  const animatedDamageElsRef = useRef(new WeakSet());

  const [damageTexts, setDamageTexts] = useState([]);
  const damageTimersRef = useRef(new Set());
  const [spriteAnim, setSpriteAnim] = useState(null);
  const spriteLayerRef = useRef(null);
  const spriteCancelRef = useRef(null);
  const spriteDelayTimerRef = useRef(null);
  const meleeDelayTimerRef = useRef(null);
  const lastMoveRef = useRef({ movedAt: 0, durationMs: 0 });
  const prevDyingActiveRef = useRef(false);

  const preloadActions = useCallback((actions) => {
    for (const action of actions) {
      const cfg = getSpriteSheetConfig(piece.key, action);
      if (cfg?.src) preloadSpriteSheet(cfg.src);
    }
  }, [piece.key]);

  /* Initial Preload & Cleanup */
  useEffect(() => {
    preloadActions(['idle', 'move', 'meleeAttack']);
  }, [preloadActions]);

  useEffect(() => {
    const damageTimers = damageTimersRef.current;
    return () => {
      damageTimers.forEach(t => clearTimeout(t));
      damageTimers.clear();
      if (spriteDelayTimerRef.current) clearTimeout(spriteDelayTimerRef.current);
      if (meleeDelayTimerRef.current) clearTimeout(meleeDelayTimerRef.current);
      if (spriteCancelRef.current) spriteCancelRef.current();
    };
  }, []);

  /* Shield State Tracking */
  const isShieldActive = !!(piece.hasDeathMeteorInvincibility || piece.hasHelpFromAboveActive);
  const prevShieldActive = useRef(isShieldActive);
  const [shieldBreaking, setShieldBreaking] = useState(false);
  const [shieldBreakFaction, setShieldBreakFaction] = useState(null);

  useEffect(() => {
    const wasActive = prevShieldActive.current;
    prevShieldActive.current = isShieldActive;
    if (wasActive && !isShieldActive) {
      setShieldBreaking(true);
      setShieldBreakFaction(piece.team === 'snow' ? 'snow' : 'ash');
      const timer = setTimeout(() => {
        setShieldBreaking(false);
      }, 650);
      return () => clearTimeout(timer);
    }
  }, [isShieldActive, piece.team]);

/* Faction Themes */
  const isSnow = piece.team === 'snow';

  /* Summon Animation */
  const prevIsSummoning = useRef(!!piece.isSummoning);
  useEffect(() => {
    if (piece.isDyingPreview || piece.isSummoning) return;
    if (innerRef.current) {
      getGsap().then(gsap => {
        if (innerRef.current) {
          gsap.fromTo(innerRef.current,
            { scale: 0, opacity: 0 },
            { scale: 1, opacity: 1, duration: 0.3, ease: "back.out(1.5)" }
          );
        }
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Counter Stance & Enemy Detection */
  const isCounterStance = !!piece.isCounterStance;
  const prevCounterStanceRef = useRef(isCounterStance);
  const alertSheetCfg = getSpriteSheetConfig(piece.key, 'alert');
  const isEnemyNearby = alertSheetCfg
    ? hasNearbyEnemy(piece, gameState, alertSheetCfg.radius)
    : false;
  const prevEnemyNearbyRef = useRef(isEnemyNearby);
  const prevRangedTriggerRef = useRef(piece.rangedAttackTrigger);

  /* Staged Lazy Preloading */
  useEffect(() => {
    if (isSelected || isEnemyNearby) {
      preloadActions(['alert', 'toAlert', 'counterStance', 'toCounterStance']);
    }
  }, [isSelected, isEnemyNearby, preloadActions]);

  useEffect(() => {
    if (isCounterStance) {
      preloadActions(['counterStanceAlert', 'rangedAttack', 'projectile']);
    }
  }, [isCounterStance, preloadActions]);

/* Action Sheet Player */
  const startActionSheet = (config, { durationMs, stepCount, reverse = false, flipX = false, onComplete } = {}) => {
    if (!config) return;
    if (spriteCancelRef.current) spriteCancelRef.current();
    let mounted = false;
    spriteCancelRef.current = playSpriteSheet({
      config,
      durationMs,
      stepCount,
      reverse,
      onFrame: (frameIndex) => {
        if (!mounted) {
          mounted = true;
          setSpriteAnim({ config, frameIndex, flipX });
        } else if (spriteLayerRef.current) {
          spriteLayerRef.current.style.backgroundPosition = getSpriteFramePosition(config, frameIndex);
        }
      },
      onComplete: () => {
        spriteCancelRef.current = null;
        setSpriteAnim(null);
        if (onComplete) onComplete();
      },
    });
  };

  useEffect(() => {
    const trigger = piece.rangedAttackTrigger;
    if (!trigger || trigger === prevRangedTriggerRef.current) return;
    prevRangedTriggerRef.current = trigger;
    if (getMotionPreference() === 'reduced') return;
    const rangedCfg = getSpriteSheetConfig(piece.key, 'rangedAttack');
    startActionSheet(rangedCfg, { durationMs: getSpriteSheetDurationMs(rangedCfg) });
  }, [piece.rangedAttackTrigger, piece.key]);

  useEffect(() => {
    if (isEnemyNearby || piece.isDyingPreview) {
      preloadActions(['death']);
    }
  }, [isEnemyNearby, piece.isDyingPreview, preloadActions]);

  useEffect(() => {
    if (!piece.isDyingActive || prevDyingActiveRef.current) return;
    prevDyingActiveRef.current = true;
    if (getMotionPreference() === 'reduced') return;
    const deathCfg = getSpriteSheetConfig(piece.key, 'death');
    if (!deathCfg) return;
    startActionSheet(deathCfg, { durationMs: getSpriteSheetDurationMs(deathCfg) });
  }, [piece.isDyingActive, piece.key]);

  const idleLoopCfg = getSpriteSheetConfig(piece.key, 'idleLoop');
  const shouldPlayAmbientIdle = Boolean(
    idleLoopCfg &&
    !spriteAnim &&
    !isCounterStance &&
    !isEnemyNearby &&
    !piece.isDyingPreview &&
    !piece.isDyingActive &&
    getMotionPreference() !== 'reduced'
  );

  useEffect(() => {
    if (!shouldPlayAmbientIdle || !idleLoopCfg) return;
    return subscribeAmbientIdle({
      config: idleLoopCfg,
      unitId: piece.id,
      onFrame: (frameIndex) => {
        if (spriteLayerRef.current) {
          spriteLayerRef.current.style.backgroundPosition = getSpriteFramePosition(idleLoopCfg, frameIndex);
        }
      },
    });
  }, [shouldPlayAmbientIdle, idleLoopCfg, piece.id]);

  useEffect(() => {
    const wasCounter = prevCounterStanceRef.current;
    prevCounterStanceRef.current = isCounterStance;
    if (wasCounter === isCounterStance) return;
    if (getMotionPreference() === 'reduced') return;
    const toCounterCfg = getSpriteSheetConfig(piece.key, 'toCounterStance');
    startActionSheet(toCounterCfg, {
      durationMs: getSpriteSheetDurationMs(toCounterCfg),
      reverse: !isCounterStance,
    });
  }, [isCounterStance, piece.key]);

  useEffect(() => {
    const wasNearby = prevEnemyNearbyRef.current;
    prevEnemyNearbyRef.current = isEnemyNearby;
    if (wasNearby === isEnemyNearby) return;
    if (isCounterStance) return;
    if (getMotionPreference() === 'reduced') return;
    // Do not interrupt an active walk cycle
    if (spriteCancelRef.current) return;
    const toAlertCfg = getSpriteSheetConfig(piece.key, 'toAlert');
    startActionSheet(toAlertCfg, {
      durationMs: getSpriteSheetDurationMs(toAlertCfg),
      reverse: !isEnemyNearby,
    });
  }, [isEnemyNearby, isCounterStance, piece.key]);

  useEffect(() => {
    if (prevIsSummoning.current && !piece.isSummoning && innerRef.current) {
      getGsap().then(gsap => {
        if (innerRef.current) {
          gsap.fromTo(innerRef.current,
            { scale: 0.35, opacity: 0 },
            { scale: 1, opacity: 1, duration: 0.45, ease: "back.out(1.6)" }
          );
        }
      });
    }
    prevIsSummoning.current = !!piece.isSummoning;
  }, [piece.isSummoning]);

/* Movement Animation */
  useEffect(() => {
    if (pieceRef.current && (gameState?.turnCount ?? 0) <= 1) {
      pieceRef.current.style.transform = '';
    }
    const isLocalTeamAsh = isAsh !== undefined ? isAsh : gameState?.playerTeam === 'ash';

    // Target percentage calculations
    let targetLeft = piece.col * 10;
    let targetTop = piece.row * 10;

    // Flip board orientation if playing as Ash
    if (isLocalTeamAsh) {
      targetLeft = (9 - piece.col) * 10;
      targetTop = (9 - piece.row) * 10;
    }

    // Check if position actually changed
    const moved = prevCoords.current.row !== piece.row || prevCoords.current.col !== piece.col;

    const meteorKey = (piece.deathMeteorOrigin && piece.hasDeathMeteorInvincibility)
      ? `${piece.deathMeteorOrigin.row},${piece.deathMeteorOrigin.col}`
      : null;

    if (!meteorKey) {
      handledMeteorOriginRef.current = null;
    }

    if (meteorKey && handledMeteorOriginRef.current !== meteorKey) {
      handledMeteorOriginRef.current = meteorKey;
      const origR = piece.deathMeteorOrigin.row;
      const origC = piece.deathMeteorOrigin.col;
      let originLeft = origC * 10;
      let originTop = origR * 10;
      if (isLocalTeamAsh) {
        originLeft = (9 - origC) * 10;
        originTop = (9 - origR) * 10;
      }
      getGsap().then(gsap => {
        if (!pieceRef.current) return;
        // Hold at original position while meteor plummets from space
        gsap.set(pieceRef.current, {
          left: `${originLeft}%`,
          top: `${originTop}%`
        });
        // Delay moving Tyrant until the meteor impacts (~0.75s)
        gsap.to(pieceRef.current, {
          left: `${targetLeft}%`,
          top: `${targetTop}%`,
          delay: 0.75,
          duration: 0.35,
          ease: "power2.out"
        });
      });
      prevCoords.current = { row: piece.row, col: piece.col };
    } else if (moved) {
      const rawDx = piece.col - prevCoords.current.col;
      const rawDy = piece.row - prevCoords.current.row;
      const visualDx = isLocalTeamAsh ? -rawDx : rawDx;
      const visualDy = isLocalTeamAsh ? -rawDy : rawDy;
      const isBackwardMove = visualDx < 0 || (visualDx === 0 && visualDy > 0);
      const stepCount = Math.max(1, Math.round(Math.hypot(rawDx, rawDy)));
      const coordKey = `${piece.row},${piece.col}`;
      const moveDelay = piece.knockbackDelay && appliedKnockbackCoordRef.current !== coordKey
        ? piece.knockbackDelay
        : 0;
      if (moveDelay > 0) appliedKnockbackCoordRef.current = coordKey;
      const moveSheet = getMotionPreference() !== 'reduced'
        ? getSpriteSheetConfig(piece.key, 'move')
        : null;
      const moveDuration = moveSheet
        ? Math.min(2.3, 1.02 + (stepCount - 1) * 0.48)
        : 0.38;
      lastMoveRef.current = {
        movedAt: typeof performance !== 'undefined' ? performance.now() : Date.now(),
        durationMs: (moveDelay + moveDuration) * 1000
      };

      if (moveSheet) {
        if (spriteDelayTimerRef.current) clearTimeout(spriteDelayTimerRef.current);
        if (spriteCancelRef.current) spriteCancelRef.current();
        const shouldFlip = Boolean(moveSheet.allowFlip && visualDx < 0);
        const startSprite = () => {
          startActionSheet(moveSheet, {
            durationMs: moveDuration * 1000,
            reverse: !shouldFlip && isBackwardMove,
            flipX: shouldFlip,
          });
        };
        if (moveDelay > 0) {
          spriteDelayTimerRef.current = setTimeout(startSprite, moveDelay * 1000);
        } else {
          startSprite();
        }
      }

      getGsap().then(gsap => {
        if (!pieceRef.current) return;
        gsap.to(pieceRef.current, {
          left: `${targetLeft}%`,
          top: `${targetTop}%`,
          delay: moveDelay,
          duration: moveDuration,
          ease: moveSheet ? "none" : "power3.out"
        });
        if (innerRef.current && !piece.meleeLungeTarget && !moveSheet) {
          gsap.timeline()
            .to(innerRef.current, { scale: 1.07, duration: 0.16, ease: "power1.out" })
            .to(innerRef.current, { scale: 1.0, duration: 0.22, ease: "power2.out" });
        }
      });
      prevCoords.current = { row: piece.row, col: piece.col };
    } else {
      // Position instantly
      if (cachedGsap && pieceRef.current) {
        cachedGsap.set(pieceRef.current, {
          left: `${targetLeft}%`,
          top: `${targetTop}%`
        });
      } else if (pieceRef.current) {
        pieceRef.current.style.left = `${targetLeft}%`;
        pieceRef.current.style.top = `${targetTop}%`;
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [piece.row, piece.col, isAsh, gameState?.playerTeam]);

  /* Damage Detection */
  useEffect(() => {
    const currentHp = typeof piece.currentHp === 'number' ? piece.currentHp : (piece.maxHp || PIECE_TYPES[piece.key]?.stats?.hp || 5);
    if (currentHp < prevHp.current) {
      const diff = Number((prevHp.current - currentHp).toFixed(1));
      damageIdRef.current += 1;
      const id = damageIdRef.current;

      setDamageTexts(prev => [...prev, { id, val: `-${diff}` }]);

      // Hit jolt animation on innerRef without displacing cell position
      if (innerRef.current) {
        getGsap().then(gsap => {
          if (!innerRef.current) return;
          gsap.timeline()
            .to(innerRef.current, { x: -3, duration: 0.04, ease: "power1.inOut" })
            .to(innerRef.current, { x: 3, duration: 0.04, ease: "power1.inOut" })
            .to(innerRef.current, { x: -1, duration: 0.04, ease: "power1.inOut" })
            .to(innerRef.current, { x: 0, duration: 0.04, ease: "power1.out" });
        });
      }

      const dmgTimer = setTimeout(() => {
        damageTimersRef.current.delete(dmgTimer);
        setDamageTexts(prev => prev.filter(t => t.id !== id));
      }, 950);
      damageTimersRef.current.add(dmgTimer);
    }
    prevHp.current = currentHp;
  }, [piece.currentHp, piece.maxHp, piece.key]);

  /* Lunge Attack */
  useEffect(() => {
    if (piece.isPhasing || piece.isAnimating) {
      const meleeSheet = piece.meleeLungeTarget && getMotionPreference() !== 'reduced'
        ? getSpriteSheetConfig(piece.key, 'meleeAttack')
        : null;
      if (meleeSheet) {
        if (meleeDelayTimerRef.current) clearTimeout(meleeDelayTimerRef.current);
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const remainingMoveMs = Math.max(0, (lastMoveRef.current.movedAt + lastMoveRef.current.durationMs) - now);
        const triggerMelee = () => {
          startActionSheet(meleeSheet, {
            durationMs: getSpriteSheetDurationMs(meleeSheet),
            onComplete: () => {
              if (onLungeComplete) onLungeComplete(piece.id);
            },
          });
        };
        if (remainingMoveMs > 16) {
          meleeDelayTimerRef.current = setTimeout(triggerMelee, remainingMoveMs);
        } else {
          triggerMelee();
        }
        return () => {
          if (meleeDelayTimerRef.current) {
            clearTimeout(meleeDelayTimerRef.current);
            meleeDelayTimerRef.current = null;
          }
        };
      }
      if (innerRef.current) {
        const lungeTarget = piece.meleeLungeTarget;
        const isLocalTeamAsh = isAsh !== undefined ? isAsh : gameState?.playerTeam === 'ash';
        getGsap().then(gsap => {
          if (!innerRef.current) return;
          const timeline = gsap.timeline();
          if (lungeTarget && typeof lungeTarget.row === 'number' && typeof lungeTarget.col === 'number') {
            const srcR = typeof lungeTarget.sourceR === 'number' ? lungeTarget.sourceR : piece.row;
            const srcC = typeof lungeTarget.sourceC === 'number' ? lungeTarget.sourceC : piece.col;
            const rawDx = lungeTarget.col - srcC;
            const rawDy = lungeTarget.row - srcR;
            const dx = isLocalTeamAsh ? -rawDx : rawDx;
            const dy = isLocalTeamAsh ? -rawDy : rawDy;
            const cellDist = Math.hypot(dx, dy);
            const didMoveToTarget = Math.hypot(piece.row - srcR, piece.col - srcC) > 0.2;
            const len = cellDist;
            const ux = len > 0.01 ? dx / len : 0;
            const uy = len > 0.01 ? dy / len : -1;
            const cellPx = pieceRef.current?.offsetWidth || 64;
            const lungeDist = didMoveToTarget ? cellPx * 0.25 : Math.max(0.55, cellDist - 0.35) * cellPx;
            const recoilDist = cellPx * 0.18;

            timeline
              .to(innerRef.current, {
                x: ux * lungeDist,
                y: uy * lungeDist,
                scale: 1.12,
                duration: 0.13,
                ease: "power2.in"
              })
              .to(innerRef.current, {
                x: -ux * recoilDist,
                y: -uy * recoilDist,
                scale: 0.96,
                duration: 0.13,
                ease: "power1.out"
              })
              .to(innerRef.current, {
                x: 0,
                y: 0,
                scale: 1.0,
                duration: 0.14,
                ease: "power2.out",
                onComplete: () => {
                  if (onLungeComplete) onLungeComplete(piece.id);
                }
              });
          } else {
            timeline.to(innerRef.current, {
              scale: 1.15,
              duration: 0.12,
              ease: "power1.in"
            }).to(innerRef.current, {
              scale: 1.0,
              duration: 0.2,
              ease: "power2.out",
              onComplete: () => {
                if (onLungeComplete) onLungeComplete(piece.id);
              }
            });
          }
        });
      }
    }
    return () => {
      if (meleeDelayTimerRef.current) {
        clearTimeout(meleeDelayTimerRef.current);
        meleeDelayTimerRef.current = null;
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [piece.isPhasing, piece.isAnimating]);

  /* Floating Damage Text */
  const handleDamageTextMount = useCallback((el) => {
    if (!el || animatedDamageElsRef.current.has(el)) return;
    animatedDamageElsRef.current.add(el);
    getGsap().then(gsap => {
      if (!el.isConnected) return;
      gsap.fromTo(el,
        { y: 8, opacity: 1, scale: 0.75 },
        { y: -48, opacity: 0, scale: 1.25, duration: 0.9, ease: "power2.out" }
      );
    });
  }, []);

  const getImgSource = () => {
    if (piece.isCounterStance) {
      const counterAlertSheet = getSpriteSheetConfig(piece.key, 'counterStanceAlert');
      if (counterAlertSheet?.src && isEnemyNearby) {
        return counterAlertSheet.src;
      }
      const counterSheet = getSpriteSheetConfig(piece.key, 'counterStance');
      if (counterSheet?.src) {
        return counterSheet.src;
      }
    }
    const alertSheet = getSpriteSheetConfig(piece.key, 'alert');
    if (alertSheet?.src && isEnemyNearby) {
      return alertSheet.src;
    }
    const src = IMAGES[piece.key] || '/units/wisp.webp';
    return src.startsWith('/') ? src : `/${src}`;
  };

/* Shield & Status Badges */
  const activeShield = (gameState?.shields || []).find(s => s.pieceId === piece.id);

  const threatTier = (piece.team === 'snow' || piece.team === 'ash')
    ? getThreatTier(piece, gameState)
    : null;

  const baseStr = PIECE_TYPES[piece.key]?.stats?.strength ?? 2;
  const effStr = getEffectiveStrength(piece, gameState) ?? baseStr;
  const isStuck = (piece.stuck || 0) > 0 || piece.isStuck;
  const isRooted = (piece.rootedFor ?? 0) > 0 || (piece.isRooted && piece.rootedFor === undefined);
  const isDazed = (piece.dazedFor ?? 0) > 0 || (piece.isDazed && piece.dazedFor === undefined);

  const statusBadges = [];
  if (isDazed) {
    statusBadges.push({
      key: 'dazed',
      title: (piece.dazedFor ?? 0) > 0
        ? `Dazed (${piece.dazedFor} turn${piece.dazedFor === 1 ? '' : 's'})`
        : 'Dazed',
      cls: 'bg-yellow-950/90 border-yellow-400/90 text-yellow-200',
      Icon: ZapOff
    });
  }
  if (isStuck) {
    statusBadges.push({
      key: 'stuck',
      title: 'Stuck',
      cls: 'bg-sky-950/90 border-sky-400/90 text-sky-200',
      Icon: Lock
    });
  }
  if (isRooted) {
    statusBadges.push({
      key: 'rooted',
      title: 'Rooted',
      cls: 'bg-amber-950/90 border-amber-400/90 text-amber-200',
      Icon: ZapOff
    });
  }
  if (piece.isCounterStance) {
    statusBadges.push({
      key: 'counter',
      title: 'Counter-Stance Active',
      cls: 'bg-cyan-950/95 border-cyan-300/90 text-cyan-200',
      Icon: Swords
    });
  }
  if (
    activeShield ||
    piece.hasPriestsWard ||
    piece.hasPermanentAegis ||
    piece.hasHelpFromAboveActive ||
    piece.hasDeathMeteorInvincibility
  ) {
    const shieldHp = activeShield?.hp !== undefined ? activeShield.hp : null;
    const shieldName = activeShield?.name || '';
    let shieldTitle = 'Shielded';
    let shieldCls = piece.team === 'snow'
      ? 'bg-sky-950/95 border-sky-400/90 text-sky-200'
      : 'bg-orange-950/95 border-orange-400/90 text-orange-200';

    if (shieldName === 'ObsidianPillarShield') {
      shieldTitle = `Obsidian Shield: ${shieldHp ?? 2} HP`;
      shieldCls = 'bg-purple-950/95 border-purple-400/90 text-purple-200';
    } else if (piece.hasHelpFromAboveActive || shieldName === 'FrostShield' || shieldName.includes('Frost')) {
      shieldTitle = shieldName === 'FrostShield' ? 'Soul Anchor Frost Shield' : 'Frostfall / Glacial Shield';
      shieldCls = 'bg-sky-950/95 border-sky-400/90 text-sky-200';
    } else if (piece.hasDeathMeteorInvincibility) {
      shieldTitle = 'Meteor Invincibility Shield';
      shieldCls = 'bg-amber-950/95 border-amber-400/90 text-amber-200';
    } else if (piece.hasPriestsWard) {
      shieldTitle = "Priest's Ward (Blocks 1 Ability)";
      shieldCls = 'bg-rose-950/95 border-rose-400/90 text-rose-200';
    } else if (piece.hasPermanentAegis) {
      shieldTitle = 'Sacred Aegis (Permanent)';
      shieldCls = 'bg-yellow-950/95 border-yellow-400/90 text-yellow-200';
    }

    const resolvedHp = shieldHp !== null
      ? String(shieldHp)
      : (piece.hasHelpFromAboveActive || piece.hasDeathMeteorInvincibility || piece.hasPermanentAegis)
        ? '★'
        : '1';

    statusBadges.push({
      key: 'shield',
      title: shieldTitle,
      cls: shieldCls,
      Icon: Shield,
      label: resolvedHp
    });
  }
  const hasFateLink = (gameState?.fateLinks || []).some(
    (l) => l && (l.piece1Id === piece.id || l.piece2Id === piece.id || l.sourceId === piece.id || l.targetId === piece.id)
  );
  const hasMoltenTether = (gameState?.moltenTethers || []).some(
    (t) => t && (t.unitAId === piece.id || t.unitBId === piece.id) && (t.duration === undefined || t.duration > 0)
  );
  if (hasFateLink || hasMoltenTether || (piece.tethers?.length || 0) > 0) {
    statusBadges.push({
      key: 'tether',
      title: hasMoltenTether ? 'Molten Tether' : 'Soul Linked',
      cls: 'bg-indigo-950/90 border-indigo-300/90 text-indigo-200',
      Icon: GitMerge
    });
  }
  const hasActiveDebuff = (gameState?.debuffs || []).some((d) => d && d.pieceId === piece.id) || (piece.debuffs?.length || 0) > 0;
  if (effStr > baseStr + 0.1 || piece.shrineBoost || piece.anchorBoost || piece.isEntrenched || piece.isSteadfast) {
    statusBadges.push({
      key: 'buff',
      title: 'Buffed',
      cls: 'bg-emerald-950/90 border-emerald-400/90 text-emerald-200',
      Icon: ArrowUp
    });
  }
  if (effStr < baseStr - 0.1 || hasActiveDebuff) {
    statusBadges.push({
      key: 'debuff',
      title: 'Weakened / Debuffed',
      cls: 'bg-rose-950/90 border-rose-400/90 text-rose-200',
      Icon: ArrowDown
    });
  }
  if (piece.isVeteran) {
    statusBadges.push({
      key: 'veteran',
      title: 'Veteran',
      cls: 'bg-yellow-950/90 border-yellow-400/90 text-yellow-200',
      Icon: Award
    });
  }

  const maxHp = piece.maxHp || PIECE_TYPES[piece.key]?.stats?.hp || 5;
  const idleClass = isSelected ? '' : (isSnow ? 'piece-snow-idle' : 'piece-ash-idle');

  return (
    <div
      ref={pieceRef}
      data-piece-id={piece.id}
      aria-hidden="true"
      style={{
        opacity: piece.isSummoning ? 0 : 1,
        transform: piece.isCounterStance
          ? 'translateY(-7px)'
          : (piece.renderOffsetX || piece.renderOffsetY)
            ? `translate(${piece.renderOffsetX || 0}px, ${piece.renderOffsetY || 0}px)`
            : undefined,
        filter: piece.isCounterStance ? 'drop-shadow(0 10px 8px rgba(56, 189, 248, 0.75))' : undefined
      }}
      className={`absolute w-[10%] h-[10%] ${piece.isAnimating ? 'z-40' : 'z-20'} flex items-center justify-center ${piece.isSummoning ? 'pointer-events-none' : 'cursor-pointer'} select-none transition-opacity duration-200`}
      onClick={(e) => {
        e.stopPropagation();
        if (onClickRef.current) onClickRef.current(piece);
        else if (onClick) onClick(piece);
      }}
      onMouseEnter={(e) => onMouseEnter && onMouseEnter(piece, e)}
      onMouseMove={(e) => onMouseMove && onMouseMove(piece, e)}
      onMouseLeave={() => onMouseLeave && onMouseLeave()}
    >
      {/* Modern Faction Selection Reticle & Pedestal */}
      {isSelected && (
        <div className={`selection-container pointer-events-none ${isSnow ? 'selection-snow' : 'selection-ash'}`}>
          <div className="selection-glow" />
          <div className="selection-ring" />
          <div className="selection-brackets" />
        </div>
      )}

      {piece.hasDeathMeteorInvincibility && <ShieldOrb variant="meteor" />}

      {piece.hasHelpFromAboveActive && <ShieldOrb variant="divine" />}

      {/* Shattering Shield Break Animation */}
      {shieldBreaking && (
        <div
          className="absolute inset-[-10px] rounded-full pointer-events-none z-30 overflow-visible"
          style={{
            animation: 'shieldShatterOut 0.65s cubic-bezier(0.25, 0.46, 0.45, 0.94) forwards',
            background: shieldBreakFaction === 'snow'
              ? 'radial-gradient(circle at center, rgba(186, 230, 253, 0.3) 0%, rgba(56, 189, 248, 0.5) 80%, rgba(255, 255, 255, 0.85) 100%)'
              : 'radial-gradient(circle at center, rgba(254, 240, 138, 0.3) 0%, rgba(250, 204, 21, 0.5) 80%, rgba(255, 255, 255, 0.85) 100%)',
            border: `2px solid ${shieldBreakFaction === 'snow' ? '#38bdf8' : '#facc15'}`,
            boxShadow: `0 0 30px ${shieldBreakFaction === 'snow' ? 'rgba(56, 189, 248, 0.9)' : 'rgba(250, 204, 21, 0.9)'}`
          }}
        />
      )}

      {/* Floating Damage Text List */}
      {damageTexts.map(t => (
        <span
          key={t.id}
          ref={handleDamageTextMount}
          className="absolute z-40 text-red-500 font-display-lg font-black text-lg sm:text-2xl drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] pointer-events-none"
        >
          {t.val}
        </span>
      ))}

      {/* Inner Visual Container for clean rendering and transformations */}
      <div
        ref={innerRef}
        className={`relative w-full h-full flex items-center justify-center transition-all duration-500 ease-out ${piece.isSummoning ? 'opacity-0 scale-50' : 'opacity-100 scale-100'
          } ${idleClass}`}
      >
        {/* Unit Face Portrait Image (hidden instantly while multi-frame sprite sheet is active) */}
        <img
          src={getImgSource()}
          alt={piece.name}
          decoding="async"
          draggable="false"
          className={`w-full h-full object-contain pointer-events-none transition-transform duration-150 ${(spriteAnim || shouldPlayAmbientIdle) ? 'invisible' : ''
            } ${isSelected
              ? (isSnow ? 'scale-105 drop-shadow-[0_0_12px_rgba(56,189,248,0.85)]' : 'scale-105 drop-shadow-[0_0_12px_rgba(249,115,22,0.85)]')
              : 'hover:scale-105 hover:drop-shadow-[0_0_10px_rgba(255,255,255,0.4)]'
            }`}
        />

        {/* Active Multi-Frame Sprite Sheet Layer (action transitions or shared ambient idle) */}
        {(spriteAnim || shouldPlayAmbientIdle) && (
          <div
            ref={spriteLayerRef}
            aria-hidden="true"
            style={
              spriteAnim
                ? getSpriteFrameStyle(spriteAnim.config, spriteAnim.frameIndex, spriteAnim.flipX)
                : getSpriteFrameStyle(idleLoopCfg, 0, false)
            }
            className={`absolute inset-0 w-full h-full pointer-events-none ${isSelected
                ? (isSnow ? 'scale-105 drop-shadow-[0_0_12px_rgba(56,189,248,0.85)]' : 'scale-105 drop-shadow-[0_0_12px_rgba(249,115,22,0.85)]')
                : ''
              }`}
          />
        )}

        {/* Shield Overlay Glow Ring */}
        {activeShield && (
          <div className={`absolute inset-0 rounded-full border-2 animate-pulse pointer-events-none ${activeShield.name === 'ObsidianPillarShield'
              ? 'border-purple-500 shadow-[0_0_15px_rgba(168,85,247,0.95)]'
              : 'border-yellow-200 shadow-[0_0_12px_rgba(253,224,71,0.8)]'
            }`} />
        )}

        {/* Threat / Tier SVG Badge + Compact SVG Status Badges (All in One Top-Right Line) */}
        <div className="absolute -top-0.5 -right-0.5 z-30 flex flex-row items-center gap-0.5 pointer-events-none">
          {statusBadges.length > 0 && (
            <div className="flex flex-row items-center gap-0.5">
              {statusBadges.slice(0, 3).map(({ key, title, cls, Icon, label }) => (
                <div
                  key={key}
                  title={title}
                  className={`h-2.5 min-w-2.5 sm:h-3.5 sm:min-w-3.5 md:h-4 md:min-w-4 px-0.5 rounded-full border flex items-center justify-center gap-0.5 shadow-[0_1px_4px_rgba(0,0,0,0.85)] ${cls}`}
                >
                  <Icon className="w-1.5 h-1.5 sm:w-2 sm:h-2 md:w-2.5 md:h-2.5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
                  {label && <span className="text-[6px] sm:text-[7px] md:text-[8px] font-black leading-none pr-0.5">{label}</span>}
                </div>
              ))}
            </div>
          )}
          {threatTier !== null && (
            <ThreatBadge
              tier={threatTier}
              team={piece.team}
              className="w-3.5 h-3.5 sm:w-5 sm:h-5 md:w-6 md:h-6 shrink-0 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]"
            />
          )}
        </div>

        {/* Furnace Golem Heat Bar */}
        {piece.key === 'ashFurnaceGolem' && (() => {
          const maxHeat = (piece.isVeteran || piece.isVeteranPressurizedCore) ? 4 : 3;
          const curHeat = Math.max(0, Math.min(maxHeat, piece.heat || 0));
          return (
            <div
              className="absolute bottom-[10px] left-[18%] right-[18%] h-[4px] flex gap-[2px] z-30 pointer-events-none"
              aria-label={`Heat ${curHeat} of ${maxHeat}`}
            >
              {Array.from({ length: maxHeat }, (_, idx) => {
                const filled = idx < curHeat;
                return (
                  <div
                    key={idx}
                    className="flex-1 h-full rounded-[1px] border border-black/70 transition-all duration-200"
                    style={{
                      background: filled
                        ? 'linear-gradient(90deg, #f97316, #fbbf24)'
                        : 'rgba(0, 0, 0, 0.72)',
                      boxShadow: filled ? '0 0 6px rgba(251, 146, 60, 0.85)' : 'none',
                    }}
                  />
                );
              })}
            </div>
          );
        })()}

        {/* HP Bar */}
        <div className="absolute bottom-1 left-[15%] right-[15%] h-[5px] bg-black/80 rounded-xs overflow-hidden z-30 border border-white/10 shadow-inner">
          <div
            className="h-full transition-all duration-300 ease-out"
            style={{
              width: `${Math.max(0, Math.min(100, ((piece.currentHp || 0) / maxHp) * 100))}%`,
              background: ((piece.currentHp || 0) / maxHp) > 0.6
                ? 'linear-gradient(90deg, #22c55e, #4ade80)'
                : ((piece.currentHp || 0) / maxHp) > 0.3
                  ? 'linear-gradient(90deg, #eab308, #facc15)'
                  : 'linear-gradient(90deg, #ef4444, #f87171)'
            }}
          />
        </div>

        {piece.isTrapped && (
          <div className="absolute inset-0 rounded-full border-2 border-purple-400 shadow-[0_0_16px_rgba(192,132,252,0.9)] animate-pulse pointer-events-none z-30" title="Trapped on Sacred Shrine" />
        )}
      </div>
    </div>
  );
}

export default React.memo(Piece, (prev, next) => {
  if (prev.isSelected !== next.isSelected) return false;
  if (prev.isAsh !== next.isAsh) return false;
  if (prev.gameState?.currentTurn !== next.gameState?.currentTurn) return false;
  if (prev.gameState?.currentState !== next.gameState?.currentState) return false;
  if (prev.gameState?.selectedPiece?.id !== next.gameState?.selectedPiece?.id) return false;
  if (prev.piece !== next.piece) {
    const p1 = prev.piece;
    const p2 = next.piece;
    if (
      p1.row !== p2.row ||
      p1.col !== p2.col ||
      p1.currentHp !== p2.currentHp ||
      p1.maxHp !== p2.maxHp ||
      p1.strength !== p2.strength ||
      p1.hasHelpFromAboveActive !== p2.hasHelpFromAboveActive ||
      p1.hasDeathMeteorInvincibility !== p2.hasDeathMeteorInvincibility ||
      p1.isStuck !== p2.isStuck ||
      p1.stuck !== p2.stuck ||
      p1.isRooted !== p2.isRooted ||
      p1.rootedFor !== p2.rootedFor ||
      p1.isDazed !== p2.isDazed ||
      p1.dazedFor !== p2.dazedFor ||
      p1.isTrapped !== p2.isTrapped ||
      p1.isCounterStance !== p2.isCounterStance ||
      p1.heat !== p2.heat ||
      p1.isVeteran !== p2.isVeteran ||
      p1.isEntrenched !== p2.isEntrenched ||
      p1.isSteadfast !== p2.isSteadfast ||
      p1.hasPriestsWard !== p2.hasPriestsWard ||
      p1.hasPermanentAegis !== p2.hasPermanentAegis ||
      p1.isAnimating !== p2.isAnimating ||
      p1.isDyingActive !== p2.isDyingActive ||
      p1.isSummoning !== p2.isSummoning ||
      p1.meleeLungeTarget !== p2.meleeLungeTarget ||
      p1.rangedAttackTrigger !== p2.rangedAttackTrigger ||
      p1.isPhasing !== p2.isPhasing ||
      p1.shrineBoost !== p2.shrineBoost ||
      p1.anchorBoost !== p2.anchorBoost ||
      p1.coiledCharges !== p2.coiledCharges ||
      p1.innerChillActive !== p2.innerChillActive ||
      p1.overloadBoost?.duration !== p2.overloadBoost?.duration ||
      p1.overloadBoost?.amount !== p2.overloadBoost?.amount ||
      p1.renderOffsetX !== p2.renderOffsetX ||
      p1.renderOffsetY !== p2.renderOffsetY ||
      p1.deathMeteorOrigin?.row !== p2.deathMeteorOrigin?.row ||
      p1.deathMeteorOrigin?.col !== p2.deathMeteorOrigin?.col ||
      p1.tethers?.length !== p2.tethers?.length ||
      p1.debuffs?.length !== p2.debuffs?.length ||
      p1.damageDealt !== p2.damageDealt
    ) {
      return false;
    }
  }

  /* Memo: Debuffs, FateLinks, and MoltenTethers affecting this piece */
  const id = next.piece.id;
  const prevDebuffs = (prev.gameState?.debuffs || []).filter(d => d && d.pieceId === id);
  const nextDebuffs = (next.gameState?.debuffs || []).filter(d => d && d.pieceId === id);
  if (prevDebuffs.length !== nextDebuffs.length) return false;
  for (let i = 0; i < prevDebuffs.length; i++) {
    if (
      prevDebuffs[i].name !== nextDebuffs[i].name ||
      prevDebuffs[i].duration !== nextDebuffs[i].duration ||
      prevDebuffs[i].amount !== nextDebuffs[i].amount
    ) {
      return false;
    }
  }

  const matchesFateLink = (l) => l && (l.piece1Id === id || l.piece2Id === id || l.sourceId === id || l.targetId === id);
  const prevLinks = (prev.gameState?.fateLinks || []).filter(matchesFateLink);
  const nextLinks = (next.gameState?.fateLinks || []).filter(matchesFateLink);
  if (prevLinks.length !== nextLinks.length) return false;
  for (let i = 0; i < prevLinks.length; i++) {
    if (
      prevLinks[i].duration !== nextLinks[i].duration ||
      prevLinks[i].piece1Id !== nextLinks[i].piece1Id ||
      prevLinks[i].piece2Id !== nextLinks[i].piece2Id ||
      prevLinks[i].sourceId !== nextLinks[i].sourceId ||
      prevLinks[i].targetId !== nextLinks[i].targetId
    ) {
      return false;
    }
  }

  const matchesTether = (t) => t && (t.unitAId === id || t.unitBId === id);
  const prevTethers = (prev.gameState?.moltenTethers || []).filter(matchesTether);
  const nextTethers = (next.gameState?.moltenTethers || []).filter(matchesTether);
  if (prevTethers.length !== nextTethers.length) return false;
  for (let i = 0; i < prevTethers.length; i++) {
    if (
      prevTethers[i].duration !== nextTethers[i].duration ||
      prevTethers[i].unitAId !== nextTethers[i].unitAId ||
      prevTethers[i].unitBId !== nextTethers[i].unitBId
    ) {
      return false;
    }
  }

/* Memo: Status Shields */
  const prevShields = (prev.gameState?.shields || []).filter(s => s.pieceId === prev.piece.id);
  const nextShields = (next.gameState?.shields || []).filter(s => s.pieceId === next.piece.id);
  if (prevShields.length !== nextShields.length) return false;
  for (let i = 0; i < prevShields.length; i++) {
    if (
      prevShields[i]?.duration !== nextShields[i]?.duration ||
      prevShields[i]?.name !== nextShields[i]?.name ||
      prevShields[i]?.hp !== nextShields[i]?.hp
    ) {
      return false;
    }
  }

  /* Memo: Threat Tier */
  if (getThreatTier(prev.piece, prev.gameState) !== getThreatTier(next.piece, next.gameState)) {
    return false;
  }

  /* Memo: Nearby Enemy Alert */
  const nextAlert = getSpriteSheetConfig(next.piece?.key, 'alert');
  if (
    nextAlert &&
    hasNearbyEnemy(prev.piece, prev.gameState, nextAlert.radius) !==
    hasNearbyEnemy(next.piece, next.gameState, nextAlert.radius)
  ) {
    return false;
  }

  return true;
});
