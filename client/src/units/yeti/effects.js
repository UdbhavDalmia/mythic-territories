import * as C from '@shared/constants.js';

const STOMP_MASS_PROFILES = {
  // Heavy / hulking units: low aerial lift, fast drop
  snowGlacialBrute: { liftPx: 9, durationRatio: 0.48, tiltDeg: 2 },
  snowYeti: { liftPx: 10, durationRatio: 0.50, tiltDeg: 2 },
  ashFurnaceGolem: { liftPx: 14, durationRatio: 0.56, tiltDeg: 4 },
  ashAshblade: { liftPx: 24, durationRatio: 0.72, tiltDeg: 7 },
  ashObsidianBinder: { liftPx: 22, durationRatio: 0.70, tiltDeg: 6 },
  ashSlagMortar: { liftPx: 18, durationRatio: 0.65, tiltDeg: 5 },
  ashAshMimic: { liftPx: 25, durationRatio: 0.74, tiltDeg: 7 },
  ashBloodWing: { liftPx: 24, durationRatio: 0.72, tiltDeg: 7 },
  snowFrostLord: { liftPx: 12, durationRatio: 0.54, tiltDeg: 3 },
  ashAshTyrant: { liftPx: 12, durationRatio: 0.54, tiltDeg: 3 },
  // Medium-heavy units
  ashMagmaShaper: { liftPx: 15, durationRatio: 0.60, tiltDeg: 4 },
  snowIceWeaver: { liftPx: 15, durationRatio: 0.60, tiltDeg: 4 },
  snowSoulLinker: { liftPx: 17, durationRatio: 0.64, tiltDeg: 4 },
  snowGlacierMonk: { liftPx: 18, durationRatio: 0.65, tiltDeg: 5 },
  ashScorchPriest: { liftPx: 20, durationRatio: 0.68, tiltDeg: 5 },
  ashObsidianBinder: { liftPx: 22, durationRatio: 0.70, tiltDeg: 6 },
  // Light / agile / ethereal units: high aerial launch, longer hang-time
  ashAshReaper: { liftPx: 26, durationRatio: 0.74, tiltDeg: 7 },
  ashAshblade: { liftPx: 26, durationRatio: 0.74, tiltDeg: 7 },
  ashAshMimic: { liftPx: 26, durationRatio: 0.74, tiltDeg: 7 },
  ashBloodWing: { liftPx: 22, durationRatio: 0.70, tiltDeg: 6 },
  ashSlagMortar: { liftPx: 25, durationRatio: 0.72, tiltDeg: 7 },
  snowIcebladeDuelist: { liftPx: 25, durationRatio: 0.72, tiltDeg: 6 },
  snowPermafrostRavager: { liftPx: 23, durationRatio: 0.70, tiltDeg: 5 },
  snowFrostArcher: { liftPx: 24, durationRatio: 0.72, tiltDeg: 6 },
  snowIceWisp: { liftPx: 32, durationRatio: 0.80, tiltDeg: 10 }
};

function getGroundStompLiftProfile(piece, dist) {
  const base = STOMP_MASS_PROFILES[piece?.key] || (() => {
    const hp = piece?.maxHp || C.PIECE_TYPES[piece?.key]?.stats?.hp || 8;
    if (hp >= 11) return { liftPx: 11, durationRatio: 0.52, tiltDeg: 3 };
    if (hp <= 6) return { liftPx: 25, durationRatio: 0.72, tiltDeg: 7 };
    return { liftPx: 18, durationRatio: 0.65, tiltDeg: 5 };
  })();
  const distFactor = Math.max(0.75, 1 - Math.min(dist, 1.6) * 0.14);
  return {
    liftPx: Math.round(base.liftPx * distFactor),
    durationRatio: base.durationRatio,
    tiltDeg: base.tiltDeg * (Math.random() < 0.5 ? -1 : 1)
  };
}

/**
 * Spawns a ground-stomp shockwave, ground disturbance, particle burst,
 * and lifts nearby pieces into the air based on unit mass before dropping them back down.
 */
export function spawnGroundStompEffect(targetRow, targetCol, gameState) {
  if (!gameState) return;
  gameState.groundStompAnimations = gameState.groundStompAnimations || [];
  const cracks = Array.from({ length: 10 }, (_, idx) => {
    const angle = (idx / 10) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
    return {
      angle,
      len: C.CELL_SIZE * (0.9 + Math.random() * 0.65)
    };
  });
  const particles = Array.from({ length: 16 }, () => {
    const angle = Math.random() * Math.PI * 2;
    return {
      angle,
      dist: C.CELL_SIZE * (0.4 + Math.random() * 1.15),
      size: 2.5 + Math.random() * 3.5,
      peakY: 12 + Math.random() * 18
    };
  });
  const stoneChips = Array.from({ length: 32 }, () => {
    const angle = Math.random() * Math.PI * 2;
    const dist = C.CELL_SIZE * (0.15 + Math.random() * 0.9);
    const palette = ['#334155', '#475569', '#1e293b', '#64748b'];
    return {
      ox: Math.cos(angle) * dist,
      oy: Math.sin(angle) * dist,
      w: 5 + Math.random() * 3.5,
      h: 5 + Math.random() * 3.5,
      peakY: 12 + Math.random() * 14,
      color: palette[Math.floor(Math.random() * palette.length)]
    };
  });
  const liftedPieces = (gameState.pieces || [])
    .filter((p) => p && Math.hypot(p.row - targetRow, p.col - targetCol) <= 1.6)
    .map((p) => {
      const dist = Math.hypot(p.row - targetRow, p.col - targetCol);
      return {
        id: p.id,
        isCounterStance: Boolean(p.isCounterStance),
        ...getGroundStompLiftProfile(p, dist)
      };
    });

  gameState.groundStompAnimations.push({
    x: (targetCol + 0.5) * C.CELL_SIZE,
    y: (targetRow + 0.5) * C.CELL_SIZE,
    radius: C.CELL_SIZE * 1.5,
    progress: 0,
    speed: 0.0055,
    cracks,
    particles,
    stoneChips,
    liftedPieces
  });
}

export function drawGroundStompAnimations(ctx, gameState, dt = 16.67) {
  if (!gameState?.groundStompAnimations?.length) return;
  const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));
  for (let i = gameState.groundStompAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.groundStompAnimations[i];
    anim.progress = Math.min(1, anim.progress + anim.speed * dtScale);
    const t = anim.progress;
    const alpha = 1 - t;

    // Smoothly lift nearby pieces into the air based on their visual mass and drop them back down
    for (const p of anim.liftedPieces || []) {
      const el = typeof document !== 'undefined' ? document.querySelector(`[data-piece-id="${p.id}"]`) : null;
      if (!el) continue;
      const livePiece = (gameState.pieces || []).find((gp) => gp && gp.id === p.id);
      const keepFloat = Boolean(livePiece?.isCounterStance || p.isCounterStance);
      const liftT = Math.min(1, t / (p.durationRatio || 0.65));
      if (liftT >= 1) {
        el.style.transform = keepFloat ? 'translateY(-7px)' : '';
      } else {
        const arc = Math.sin(liftT * Math.PI);
        const liftY = (keepFloat ? -7 : 0) - arc * (p.liftPx || 18);
        const scale = 1 + arc * 0.08;
        const tilt = arc * (p.tiltDeg || 0);
        el.style.transform = `translateY(${liftY.toFixed(1)}px) scale(${scale.toFixed(3)}) rotate(${tilt.toFixed(1)}deg)`;
      }
    }

    // Board/camera ground shake during early impact
    if (ctx.canvas?.style) {
      if (t < 0.45) {
        const amp = (1 - t / 0.45) * 5;
        ctx.canvas.style.transform = `translate(${(Math.random() - 0.5) * amp}px, ${(Math.random() - 0.5) * amp}px)`;
      } else {
        ctx.canvas.style.transform = '';
      }
    }

    ctx.save();
    ctx.translate(anim.x, anim.y);

    // Radial ground-fracture fissures
    ctx.strokeStyle = `rgba(68, 64, 60, ${alpha * 0.85})`;
    ctx.lineWidth = 3;
    for (const c of anim.cracks || []) {
      const len = c.len * Math.min(1, t * 1.4);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(c.angle) * len, Math.sin(c.angle) * len);
      ctx.stroke();
    }

    // Square stone particles rising from the floor, arcing quickly to the ground, and lingering on the floor
    for (const sc of anim.stoneChips || []) {
      const travelT = Math.min(1, t / 0.35);
      const easeOut = 1 - Math.pow(1 - travelT, 2);
      const startX = sc.ox * 0.25;
      const startY = sc.oy * 0.25 + 8;
      const sx = startX + (sc.ox - startX) * easeOut;
      const baseY = startY + (sc.oy - startY) * easeOut;
      const arcY = t < 0.35 ? Math.sin(travelT * Math.PI) * sc.peakY : 0;
      const sy = baseY - arcY;
      const chipAlpha = t < 0.35 ? 0.95 : Math.max(0, 1 - (t - 0.35) / 0.65);

      ctx.save();
      ctx.globalAlpha = chipAlpha;
      ctx.fillStyle = sc.color;
      ctx.fillRect(sx - sc.w / 2, sy - sc.w / 2, sc.w, sc.w);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(sx - sc.w / 2, sy - sc.w / 2, sc.w * 0.45, sc.w * 0.45);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fillRect(sx, sy, sc.w * 0.5, sc.w * 0.5);
      ctx.restore();
    }

    ctx.restore();

    if (anim.progress >= 1) {
      gameState.groundStompAnimations.splice(i, 1);
    }
  }
}
