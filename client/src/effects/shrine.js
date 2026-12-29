import { boardFor, shrineTiles } from '@shared/modes/battleConfig.js';
// SECTION: IMPORTS
import * as C from '@shared/constants.js';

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

  for (let i = 0; i < 300; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 5 + Math.random() * 10;
    gameState.battleParticles.push({
      x: (boardFor(gameState).center + 0.5) * C.CELL_SIZE,
      y: (boardFor(gameState).center + 0.5) * C.CELL_SIZE,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      alpha: 1,
      radius: Math.random() * 4 + 2,
      color: '220,20,60'
    });
  }
}

// SECTION: DRAW SHRINE EFFECTS
export function drawShrineEffects(ctx, gameState, dt = 16.67) {
  const centerX = (boardFor(gameState).center + 0.5) * C.CELL_SIZE;
  const centerY = (boardFor(gameState).center + 0.5) * C.CELL_SIZE;
  gameState.shrineParticles = gameState.shrineParticles || [];
  if (gameState.shrineParticles.length === 0) return;

  const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));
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

  const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));
  const shrineCoords = shrineTiles(gameState, C.SHAPES.shrineArea);
  const shrineCenterX = (boardFor(gameState).center + 0.5) * C.CELL_SIZE;
  const shrineCenterY = (boardFor(gameState).center + 0.5) * C.CELL_SIZE;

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

  if (Math.random() > 0.85) {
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
