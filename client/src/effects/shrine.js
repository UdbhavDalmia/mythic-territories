// SECTION: IMPORTS
import { boardFor, shrineTiles } from '@shared/modes/battleConfig.js';
import * as C from '@shared/constants.js';
import { MAX_BATTLE_PARTICLES } from './particles.js';
import { clampDtScale } from './units/helpers.js';

/**
 * Merged Shrine Effects Module
 * Centralizes shrine particle orbits, overload arcs, basin micro-bubbles, and walk splashes.
 */

// Exact normalized grid coordinates (0..10) of the 4 sacrificial blood basins in the battlemap
// SECTION: SHRINE BASINS
export const SHRINE_BASINS = [
  { id: 'tl', col: 4.08, row: 4.03, radius: 0.26 },
  { id: 'tr', col: 5.99, row: 3.99, radius: 0.26 },
  { id: 'bl', col: 3.90, row: 5.87, radius: 0.26 },
  { id: 'br', col: 6.10, row: 5.89, radius: 0.26 },
];

const MAX_SHRINE_ARCS = 24;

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

// SECTION: SHRINE PARTICLE UPDATE
export function updateShrineParticles(chargeLevel, gameState) {
  gameState.shrineParticles = [];
  const numParticles = chargeLevel * 75;
  const radius = C.CELL_SIZE * 1.0 + chargeLevel * 0.15 * C.CELL_SIZE;
  for (let i = 0; i < numParticles; i++) {
    const angle = (i / (numParticles * 0.7)) * Math.PI * 2;
    gameState.shrineParticles.push({
      angle,
      radius: radius + (Math.random() - 0.5) * 20,
      size: Math.random() * 3 + 1.5,
      speed: (0.005 + Math.random() * 0.005) * (1 + chargeLevel * 0.5)
    });
  }
}

// SECTION: SHRINE OVERLOAD EFFECTS
export function triggerShrineOverloadEffects(gameState, isNova = false) {
  updateShrineParticles(3, gameState);
  if (!isNova) return;

  gameState.battleParticles = gameState.battleParticles || [];
  const cx = (boardFor(gameState).center + 0.5) * C.CELL_SIZE;
  const cy = cx;
  const spawnCount = MAX_BATTLE_PARTICLES;
  for (let i = 0; i < spawnCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 5 + Math.random() * 10;
    gameState.battleParticles.push({
      x: cx,
      y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      alpha: 1,
      radius: Math.random() * 4 + 2,
      color: '220,20,60'
    });
  }
  if (gameState.battleParticles.length > MAX_BATTLE_PARTICLES) {
    gameState.battleParticles.splice(0, gameState.battleParticles.length - MAX_BATTLE_PARTICLES);
  }
}

// SECTION: DRAW SHRINE EFFECTS
export function drawShrineEffects(ctx, gameState, dt = 16.67) {
  const centerX = (boardFor(gameState).center + 0.5) * C.CELL_SIZE;
  const centerY = centerX;
  gameState.shrineParticles = gameState.shrineParticles || [];
  if (gameState.shrineParticles.length === 0) return;

  const dtScale = clampDtScale(dt);
  ctx.fillStyle = 'rgba(220, 20, 60, 0.85)';
  const now = performance.now();

  if (!gameState.infusionTarget) {
    const isOverloaded = gameState.shrineIsOverloaded;
    const pieces = gameState.pieces || [];
    const piecesLen = pieces.length;
    const hitR = C.CELL_SIZE * 0.48;

    for (let i = gameState.shrineParticles.length - 1; i >= 0; i--) {
      const p = gameState.shrineParticles[i];
      const currentX = centerX + Math.cos(p.angle) * p.radius;
      const currentY = centerY + Math.sin(p.angle) * p.radius;

      if (isOverloaded) {
        p.angle += p.speed * 4 * dtScale;
        p.radius += Math.sin(now * 0.008 + p.angle * 5) * 1.0 * dtScale;
      } else {
        p.angle += p.speed * dtScale;
      }

      let underPiece = false;
      for (let j = 0; j < piecesLen; j++) {
        const pc = pieces[j];
        if (!pc || (typeof pc.currentHp === 'number' && pc.currentHp <= 0)) continue;
        const dx = (pc.col + 0.5) * C.CELL_SIZE - currentX;
        const dy = (pc.row + 0.5) * C.CELL_SIZE - currentY;
        if (dx * dx + dy * dy < hitR * hitR) { underPiece = true; break; }
      }
      if (underPiece) continue;

      ctx.beginPath();
      ctx.arc(currentX, currentY, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    const target = gameState.infusionTarget;
    const targetX = target.col * C.CELL_SIZE + C.CELL_SIZE / 2;
    const targetY = target.row * C.CELL_SIZE + C.CELL_SIZE / 2;

    for (let i = gameState.shrineParticles.length - 1; i >= 0; i--) {
      const p = gameState.shrineParticles[i];
      const currentX = centerX + Math.cos(p.angle) * p.radius;
      const currentY = centerY + Math.sin(p.angle) * p.radius;
      const tdx = targetX - currentX;
      const tdy = targetY - currentY;
      if (tdx * tdx + tdy * tdy < 100) {
        gameState.shrineParticles.splice(i, 1);
        continue;
      }
      p.angle += p.speed * 8 * dtScale;
      p.radius -= 5 * dtScale;
      if (p.radius <= 0) {
        gameState.shrineParticles.splice(i, 1);
        continue;
      }
      ctx.beginPath();
      ctx.arc(currentX, currentY, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// SECTION: DRAW SHRINE OVERLOAD EFFECTS
export function drawShrineOverloadEffects(ctx, gameState, dt = 16.67) {
  if (!gameState?.shrineIsOverloaded) return;

  const shrineCoords = shrineTiles(gameState, C.SHAPES.shrineArea);
  if (!Array.isArray(shrineCoords) || shrineCoords.length < 4) return;

  const dtScale = clampDtScale(dt);
  const shrineCenterX = (boardFor(gameState).center + 0.5) * C.CELL_SIZE;
  const shrineCenterY = shrineCenterX;

  const now = performance.now();
  const flicker = 0.5 + Math.sin(now * 0.01) * 0.2;
  ctx.strokeStyle = `rgba(255, 0, 0, ${flicker})`;
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(shrineCoords[0][1] * C.CELL_SIZE + 10, shrineCoords[0][0] * C.CELL_SIZE + 15);
  ctx.lineTo(shrineCoords[3][1] * C.CELL_SIZE + C.CELL_SIZE - 15, shrineCoords[3][0] * C.CELL_SIZE + C.CELL_SIZE - 20);
  ctx.moveTo(shrineCoords[1][1] * C.CELL_SIZE + C.CELL_SIZE - 10, shrineCoords[1][0] * C.CELL_SIZE + 10);
  ctx.lineTo(shrineCoords[2][1] * C.CELL_SIZE + 20, shrineCoords[2][0] * C.CELL_SIZE + C.CELL_SIZE - 10);
  ctx.stroke();

  const arcSpawnChance = 1 - Math.pow(0.85, dtScale);
  if (Math.random() < arcSpawnChance) {
    const startIdx = Math.floor(Math.random() * 4);
    let endIdx = Math.floor(Math.random() * 4);
    while (endIdx === startIdx) endIdx = Math.floor(Math.random() * 4);

    const [startR, startC] = shrineCoords[startIdx];
    const [endR, endC] = shrineCoords[endIdx];

    gameState.shrineArcs = gameState.shrineArcs || [];
    gameState.shrineArcs.push({
      startX: startC * C.CELL_SIZE + C.CELL_SIZE / 2 + (Math.random() - 0.5) * 5,
      startY: startR * C.CELL_SIZE + C.CELL_SIZE / 2 + (Math.random() - 0.5) * 5,
      endX: endC * C.CELL_SIZE + C.CELL_SIZE / 2 + (Math.random() - 0.5) * 5,
      endY: endR * C.CELL_SIZE + C.CELL_SIZE / 2 + (Math.random() - 0.5) * 5,
      life: 0.25
    });
    if (gameState.shrineArcs.length > MAX_SHRINE_ARCS) {
      gameState.shrineArcs.splice(0, gameState.shrineArcs.length - MAX_SHRINE_ARCS);
    }
  }

  ctx.strokeStyle = 'rgba(255, 50, 100, 0.8)';
  ctx.lineWidth = 1.0;
  ctx.shadowColor = 'red';
  ctx.shadowBlur = 5;

  const arcs = gameState.shrineArcs || [];
  for (let i = arcs.length - 1; i >= 0; i--) {
    const arc = arcs[i];
    arc.life -= 0.016 * dtScale;
    if (arc.life <= 0) { arcs.splice(i, 1); continue; }
    ctx.globalAlpha = arc.life / 0.25;
    ctx.beginPath();
    ctx.moveTo(arc.startX, arc.startY);
    ctx.quadraticCurveTo(
      shrineCenterX + (Math.random() - 0.5) * 15,
      shrineCenterY + (Math.random() - 0.5) * 15,
      arc.endX,
      arc.endY
    );
    ctx.stroke();
  }

  ctx.globalAlpha = 1.0;
  ctx.shadowBlur = 0;
}

// SECTION: BASIN MICRO-BUBBLES & WALK SPLASHES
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

function spawnBasinBubble(CS, shift) {
  const basinCounts = [0, 0, 0, 0];
  basinBubbles.forEach(b => {
    if (b.basinIndex >= 0 && b.basinIndex < 4) basinCounts[b.basinIndex]++;
  });

  const eligibleBasins = [0, 1, 2, 3].filter(idx => basinCounts[idx] < 2);
  if (eligibleBasins.length === 0) return;

  const basinIdx = eligibleBasins[Math.floor(Math.random() * eligibleBasins.length)];
  const basin = SHRINE_BASINS[basinIdx];

  const maxPoolDist = basin.radius * CS * 0.70;
  const ang = Math.random() * Math.PI * 2;
  const dist = Math.sqrt(Math.random()) * maxPoolDist;

  const bx = (basin.col + shift) * CS + Math.cos(ang) * dist;
  const by = (basin.row + shift) * CS + Math.sin(ang) * dist;

  const maxRadius = Math.random() * 1.8 + 1.4;
  const maxLife = Math.floor(Math.random() * 45 + 55);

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

export function drawBasinMicroBubbles(ctx, gameState, CS = C.CANVAS_SIZE / 10, dt = 16.67) {
  if (!ctx) return;

  const now = performance.now();
  const dtScale = clampDtScale(dt);
  const shift = boardFor(gameState).center - 4.5;

  if (now - lastBubbleSpawnTime > 280 && basinBubbles.length < 8) {
    if (Math.random() < 0.75) {
      spawnBasinBubble(CS, shift);
      lastBubbleSpawnTime = now;
    }
  }

  ctx.save();

  SHRINE_BASINS.forEach((basin, bIdx) => {
    const cx = (basin.col + shift) * CS;
    const cy = (basin.row + shift) * CS;
    const rPx = basin.radius * CS;
    if (isUnderPiece(cx, cy, gameState, CS)) return;

    const breath = Math.sin(now * 0.0018 + bIdx * 1.57) * 0.06;
    const liquidGrad = ctx.createRadialGradient(cx, cy, rPx * 0.1, cx, cy, rPx);
    liquidGrad.addColorStop(0, `rgba(180, 20, 35, ${0.14 + breath})`);
    liquidGrad.addColorStop(0.65, `rgba(100, 10, 20, ${0.10 + breath * 0.5})`);
    liquidGrad.addColorStop(1, 'rgba(40, 5, 10, 0)');

    ctx.fillStyle = liquidGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
    ctx.fill();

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
      const swellT = Math.min(1.0, progress / 0.35);
      const currentRadius = b.maxRadius * (1 - Math.pow(1 - swellT, 2));
      const wobble = 1 + Math.sin(now * b.wobbleSpeed + b.wobbleSeed) * 0.08;
      const r = currentRadius * wobble;
      const alpha = Math.min(1.0, progress * 4.0);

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

      ctx.strokeStyle = `rgba(244, 63, 94, ${alpha * 0.80})`;
      ctx.lineWidth = 0.75;
      ctx.stroke();

      if (currentRadius > 1.0) {
        ctx.fillStyle = `rgba(255, 240, 240, ${alpha * 0.92})`;
        ctx.beginPath();
        ctx.arc(b.x + b.glintOffset.x, b.y + b.glintOffset.y, currentRadius * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const popT = (progress - 0.85) / 0.15;
      const popRadius = b.maxRadius * (1.0 + popT * 0.85);
      const popAlpha = Math.max(0, (1 - popT) * 0.85);

      ctx.strokeStyle = `rgba(255, 80, 100, ${popAlpha})`;
      ctx.lineWidth = Math.max(0.3, 0.9 * (1 - popT));
      ctx.beginPath();
      ctx.arc(b.x, b.y, popRadius, 0, Math.PI * 2);
      ctx.stroke();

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
  const dtScale = clampDtScale(dt);
  const pieces = gameState?.pieces || [];
  const alivePieceIds = new Set();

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

export function drawAllShrineEffects(ctx, gameState, CS = C.CANVAS_SIZE / 10, dt = 16.67) {
  if (!ctx) return;
  drawBasinMicroBubbles(ctx, gameState, CS, dt);
  drawShrineWalkSplashes(ctx, gameState, CS, dt);
}

export default {
  SHRINE_BASINS,
  clearShrineEffects,
  updateShrineParticles,
  triggerShrineOverloadEffects,
  drawShrineEffects,
  drawShrineOverloadEffects,
  drawBasinMicroBubbles,
  drawShrineWalkSplashes,
  drawAllShrineEffects,
};
