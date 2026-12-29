import { boardFor } from '@shared/modes/battleConfig.js';
import * as C from '@shared/constants.js';

/**
 * Shrine Effects Module
 * Centralizes all ambient, atmospheric, and interactive visual effects
 * for the Sacred Shrine, its 4 sacrificial blood basins, and the central runic altar.
 */

// Exact normalized grid coordinates (0..10) of the 4 sacrificial blood basins in the battlemap
// SECTION: SHRINE BASINS
export const SHRINE_BASINS = [
  { id: 'tl', col: 4.08, row: 4.03, radius: 0.26 }, // Top-Left Basin
  { id: 'tr', col: 5.99, row: 3.99, radius: 0.26 }, // Top-Right Basin
  { id: 'bl', col: 3.90, row: 5.87, radius: 0.26 }, // Bottom-Left Basin
  { id: 'br', col: 6.10, row: 5.89, radius: 0.26 }, // Bottom-Right Basin
];

// Persistent state for active micro-bubbles across the 4 basins
let basinBubbles = [];
let lastBubbleSpawnTime = 0;

// Persistent state for shrine walk blood splashes
let shrineSplashDrops = [];
const prevPiecePositions = new Map();

/**
 * Resets module-scoped shrine ambient pools on game initialization or reset.
 */
export function clearShrineEffects() {
  basinBubbles = [];
  lastBubbleSpawnTime = 0;
  shrineSplashDrops = [];
  prevPiecePositions.clear();
}

function isUnderPiece(x, y, gameState, CS) {
  const pieces = gameState?.pieces;
  if (!Array.isArray(pieces)) return false;
  const hitR = CS * 0.48;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!p || (typeof p.currentHp === 'number' && p.currentHp <= 0)) continue;
    const px = (p.col + 0.5) * CS;
    const py = (p.row + 0.5) * CS;
    if (Math.hypot(x - px, y - py) < hitR) return true;
  }
  return false;
}

/**
 * Spawns a new viscous micro-bubble in one of the 4 sacrificial basins.
 */
function spawnBasinBubble(now, CS, shift) {
  // Pick random basin with priority on basins with fewer active bubbles
  const basinCounts = [0, 0, 0, 0];
  basinBubbles.forEach(b => {
    if (b.basinIndex >= 0 && b.basinIndex < 4) basinCounts[b.basinIndex]++;
  });

  // Find basins with fewer than 2 active bubbles
  const eligibleBasins = [0, 1, 2, 3].filter(idx => basinCounts[idx] < 2);
  if (eligibleBasins.length === 0) return;

  const basinIdx = eligibleBasins[Math.floor(Math.random() * eligibleBasins.length)];
  const basin = SHRINE_BASINS[basinIdx];

  // Distribute within inner 70% of basin radius to prevent bubbles spawning on stone rims
  const maxPoolDist = basin.radius * CS * 0.70;
  const ang = Math.random() * Math.PI * 2;
  const dist = Math.sqrt(Math.random()) * maxPoolDist;

  const bx = (basin.col + shift) * CS + Math.cos(ang) * dist;
  const by = (basin.row + shift) * CS + Math.sin(ang) * dist;

  const maxRadius = Math.random() * 1.8 + 1.4; // 1.4px to 3.2px
  const maxLife = Math.floor(Math.random() * 45 + 55); // ~1.0s to 1.6s at 60fps

  basinBubbles.push({
    basinIndex: basinIdx,
    x: bx,
    y: by,
    maxRadius,
    life: 0,
    maxLife,
    wobbleSpeed: Math.random() * 0.12 + 0.08,
    wobbleSeed: Math.random() * Math.PI * 2,
    glintOffset: {
      x: -maxRadius * 0.32,
      y: -maxRadius * 0.35,
    },
  });
}

/**
 * Step 1: Renders viscous sacrificial micro-bubbles and liquid surface shimmer
 * in the 4 corner basins of the central shrine.
 *
 * @param {CanvasRenderingContext2D} ctx - Target canvas context
 * @param {Object} gameState - Current game state
 * @param {number} CS - Cell size in pixels (default 70)
 */
export function drawBasinMicroBubbles(ctx, gameState, CS = C.CANVAS_SIZE / 10, dt = 16.67) {
  if (!ctx) return;

  const now = performance.now();
  const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));

  const shift = boardFor(gameState).center - 4.5;
  // 1. Maintain pool of micro-bubbles (staggered organic spawning)
  if (now - lastBubbleSpawnTime > 280 && basinBubbles.length < 8) {
    if (Math.random() < 0.75) {
      spawnBasinBubble(now, CS, shift);
      lastBubbleSpawnTime = now;
    }
  }

  ctx.save();

  // 2. Subtle Liquid Surface Sheen over all 4 Basins
  // Gives the blood pools a deep, viscous liquid quality reflecting ambient light
  SHRINE_BASINS.forEach((basin, bIdx) => {
    const cx = (basin.col + shift) * CS;
    const cy = (basin.row + shift) * CS;
    const rPx = basin.radius * CS;
    if (isUnderPiece(cx, cy, gameState, CS)) return;

    // Gentle slow liquid breathing (sine oscillation)
    const breath = Math.sin(now * 0.0018 + bIdx * 1.57) * 0.06;

    // Deep viscous blood gradient
    const liquidGrad = ctx.createRadialGradient(cx, cy, rPx * 0.1, cx, cy, rPx);
    liquidGrad.addColorStop(0, `rgba(180, 20, 35, ${0.14 + breath})`);
    liquidGrad.addColorStop(0.65, `rgba(100, 10, 20, ${0.10 + breath * 0.5})`);
    liquidGrad.addColorStop(1, 'rgba(40, 5, 10, 0)');

    ctx.fillStyle = liquidGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
    ctx.fill();

    // Occasional subtle specular shimmer streak on liquid surface
    const sheenTime = (now * 0.0008 + bIdx * 0.7) % 3.0;
    if (sheenTime < 0.8) {
      const sheenAlpha = Math.sin((sheenTime / 0.8) * Math.PI) * 0.18;
      ctx.fillStyle = `rgba(255, 200, 200, ${sheenAlpha})`;
      ctx.beginPath();
      if (typeof ctx.ellipse === 'function') {
        ctx.ellipse(cx - rPx * 0.25, cy - rPx * 0.22, rPx * 0.35, rPx * 0.18, -Math.PI / 6, 0, Math.PI * 2);
      } else {
        ctx.arc(cx - rPx * 0.25, cy - rPx * 0.22, rPx * 0.22, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  });

  // 3. Render and animate individual micro-bubbles
  for (let i = basinBubbles.length - 1; i >= 0; i--) {
    const b = basinBubbles[i];
    b.life += dtScale;

    const progress = b.life / b.maxLife;

    if (progress >= 1.0) {
      basinBubbles.splice(i, 1);
      continue;
    }

    if (isUnderPiece(b.x, b.y, gameState, CS)) continue;

    if (progress < 0.85) {
      // Phase A: Swelling & Surface Wobble
      // Bubble smoothly swells out of the dark liquid
      const swellT = Math.min(1.0, progress / 0.35);
      // Smooth ease-out swell
      const currentRadius = b.maxRadius * (1 - Math.pow(1 - swellT, 2));

      // Subtle surface wobble
      const wobble = 1 + Math.sin(now * b.wobbleSpeed + b.wobbleSeed) * 0.08;
      const r = currentRadius * wobble;

      const alpha = Math.min(1.0, progress * 4.0);

      // Dark blood bubble body
      const bubbleGrad = ctx.createRadialGradient(
        b.x + b.glintOffset.x * 0.5,
        b.y + b.glintOffset.y * 0.5,
        r * 0.1,
        b.x,
        b.y,
        r
      );
      bubbleGrad.addColorStop(0, `rgba(160, 20, 30, ${alpha * 0.95})`);
      bubbleGrad.addColorStop(0.65, `rgba(110, 10, 20, ${alpha * 0.85})`);
      bubbleGrad.addColorStop(1, `rgba(60, 5, 12, ${alpha * 0.90})`);

      ctx.fillStyle = bubbleGrad;
      ctx.beginPath();
      ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
      ctx.fill();

      // Sharp translucent vermilion rim highlight
      ctx.strokeStyle = `rgba(244, 63, 94, ${alpha * 0.80})`;
      ctx.lineWidth = 0.75;
      ctx.stroke();

      // Distinct specular light glint (wet liquid reflection)
      if (currentRadius > 1.0) {
        ctx.fillStyle = `rgba(255, 240, 240, ${alpha * 0.92})`;
        ctx.beginPath();
        ctx.arc(b.x + b.glintOffset.x, b.y + b.glintOffset.y, currentRadius * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Phase B: Burst / Pop Animation (progress 0.85 -> 1.0)
      // Bubble surface film bursts with a quick expanding radial ring that dissolves
      const popT = (progress - 0.85) / 0.15; // 0 to 1
      const popRadius = b.maxRadius * (1.0 + popT * 0.85);
      const popAlpha = Math.max(0, (1 - popT) * 0.85);

      ctx.strokeStyle = `rgba(255, 80, 100, ${popAlpha})`;
      ctx.lineWidth = Math.max(0.3, 0.9 * (1 - popT));
      ctx.beginPath();
      ctx.arc(b.x, b.y, popRadius, 0, Math.PI * 2);
      ctx.stroke();

      // Tiny micro-droplet speck kicking out on pop
      if (popT < 0.6) {
        ctx.fillStyle = `rgba(255, 120, 140, ${popAlpha * 0.9})`;
        const dropDist = popRadius * 1.25;
        const dropAng = b.wobbleSeed;
        ctx.beginPath();
        ctx.arc(b.x + Math.cos(dropAng) * dropDist, b.y + Math.sin(dropAng) * dropDist, 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}

export function drawShrineWalkSplashes(ctx, gameState, CS = C.CANVAS_SIZE / 10, dt = 16.67) {
  if (!ctx) return;
  const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));
  const pieces = gameState?.pieces || [];
  const alivePieceIds = new Set();

  // Detect units walking into or across the shrine / blood basins
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!p || (typeof p.currentHp === 'number' && p.currentHp <= 0)) continue;
    alivePieceIds.add(p.id);
    const prev = prevPiecePositions.get(p.id);
    if (prev) {
      const moved = Math.hypot(p.row - prev.row, p.col - prev.col);
      if (moved > 0.04) {
        const pCol = p.col + 0.5;
        const pRow = p.row + 0.5;
        const shift = boardFor(gameState).center - 4.5;
        const inShrine = Math.abs(pRow - shift - 5) <= 1.5 && Math.abs(pCol - shift - 5) <= 1.5;
        const nearBasin = SHRINE_BASINS.some(b => Math.hypot(pCol - b.col - shift, pRow - b.row - shift) < 0.85);
        if (inShrine || nearBasin) {
          const sx = pCol * CS;
          const sy = pRow * CS;
          const count = nearBasin ? 12 : 7;
          if (shrineSplashDrops.length > 180) {
            shrineSplashDrops.splice(0, shrineSplashDrops.length - 150);
          }
          for (let d = 0; d < count; d++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 1.2 + Math.random() * 2.6;
            shrineSplashDrops.push({
              x: sx + (Math.random() - 0.5) * 10,
              y: sy + (Math.random() - 0.5) * 10,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              radius: 1.5 + Math.random() * 2.4,
              alpha: 0.9,
              life: 0,
              maxLife: 24 + Math.floor(Math.random() * 14)
            });
          }
        }
      }
    }
    prevPiecePositions.set(p.id, { row: p.row, col: p.col });
  }

  for (const cachedId of prevPiecePositions.keys()) {
    if (!alivePieceIds.has(cachedId)) {
      prevPiecePositions.delete(cachedId);
    }
  }

  if (shrineSplashDrops.length === 0) return;

  const dropDamping = Math.pow(0.89, dtScale);
  ctx.save();
  for (let i = shrineSplashDrops.length - 1; i >= 0; i--) {
    const d = shrineSplashDrops[i];
    d.life += dtScale;
    if (d.life >= d.maxLife) {
      shrineSplashDrops.splice(i, 1);
      continue;
    }
    d.x += d.vx * dtScale;
    d.y += d.vy * dtScale;
    d.vx *= dropDamping;
    d.vy *= dropDamping;
    const t = d.life / d.maxLife;
    const alpha = d.alpha * (1 - t);
    ctx.fillStyle = `rgba(185, 20, 38, ${alpha})`;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.radius * (1 - t * 0.4), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Master draw function for all shrine effects.
 * Called every animation frame in the board rendering loop.
 */
export function drawAllShrineEffects(ctx, gameState, CS = C.CANVAS_SIZE / 10, dt = 16.67) {
  if (!ctx) return;

  // 1. Sacrificial Basin Micro-Bubbles (hidden under pieces)
  drawBasinMicroBubbles(ctx, gameState, CS, dt);

  // 2. Walk Blood Splashes when units step through the shrine or basins
  drawShrineWalkSplashes(ctx, gameState, CS, dt);
}

export default {
  SHRINE_BASINS,
  clearShrineEffects,
  drawBasinMicroBubbles,
  drawAllShrineEffects,
};
