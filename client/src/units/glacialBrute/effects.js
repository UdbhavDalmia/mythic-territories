// SECTION: IMPORTS
import * as C from '@shared/constants.js';
import { clampDtScale } from '../../effects/units/helpers.js';

// SECTION: SPAWN CHAIN OF DEATH
export function spawnChainOfDeathEffect(sourceRow, sourceCol, targetRow, targetCol, gameState, targetId = null) {
  if (!gameState) return;
  gameState.chainOfDeathAnimations = gameState.chainOfDeathAnimations || [];
  const startX = (sourceCol + 0.5) * C.CELL_SIZE;
  const startY = (sourceRow + 0.5) * C.CELL_SIZE;
  const endX = (targetCol + 0.5) * C.CELL_SIZE;
  const endY = (targetRow + 0.5) * C.CELL_SIZE;
  const caster = (gameState.pieces || []).find(
    (p) => p && Math.hypot(p.row - sourceRow, p.col - sourceCol) < 0.7
  );
  let pulledEnemy = null;
  if (targetId !== null && targetId !== undefined) {
    pulledEnemy = (gameState.pieces || []).find((p) => p && p.id === targetId) || null;
  } else if (caster) {
    const pieces = gameState.pieces || [];
    const piecesLen = pieces.length;
    for (let i = 0; i < piecesLen; i++) {
      const p = pieces[i];
      if (!p || p.team === caster.team) continue;
      const dx = p.row - sourceRow;
      const dy = p.col - sourceCol;
      if (Math.hypot(dx, dy) <= 1.6) { pulledEnemy = p; break; }
    }
  }

  gameState.chainOfDeathAnimations.push({
    startX, startY, endX, endY, pulledEnemy, progress: 0, speed: 0.026
  });
}

// SECTION: DRAW CHAIN OF DEATH ANIMATIONS
export function drawChainOfDeathAnimations(ctx, gameState, dt = 16.67) {
  if (!gameState?.chainOfDeathAnimations?.length) return;
  const dtScale = clampDtScale(dt);
  for (let i = gameState.chainOfDeathAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.chainOfDeathAnimations[i];
    anim.progress = Math.min(1, anim.progress + anim.speed * dtScale);
    const t = anim.progress;
    const alpha = t > 0.85 ? Math.max(0, (1 - t) / 0.15) : 1;
    const hookT = t < 0.4 ? t / 0.4 : 1 - (t - 0.4) / 0.6;
    const hx = anim.startX + (anim.endX - anim.startX) * hookT;
    const hy = anim.startY + (anim.endY - anim.startY) * hookT;

    if (anim.pulledEnemy) {
      const ex = (anim.pulledEnemy.col + 0.5) * C.CELL_SIZE;
      const ey = (anim.pulledEnemy.row + 0.5) * C.CELL_SIZE;
      const offsetScale = t < 0.4 ? 1 : Math.max(0, 1 - (t - 0.4) / 0.6);
      const el = typeof document !== 'undefined' ? document.querySelector(`[data-piece-id="${anim.pulledEnemy.id}"]`) : null;
      if (el) {
        el.style.transform = t >= 1
          ? ''
          : `translate(${(anim.endX - ex) * offsetScale}px, ${(anim.endY - ey) * offsetScale}px)`;
      }
    }

    const dx = hx - anim.startX;
    const dy = hy - anim.startY;
    const dist = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    ctx.save();
    ctx.globalAlpha = alpha;
    const linkSpacing = 12;
    const count = Math.max(1, Math.floor(dist / linkSpacing));
    for (let k = 0; k < count; k++) {
      const lx = anim.startX + (dx * (k + 0.5)) / count;
      const ly = anim.startY + (dy * (k + 0.5)) / count;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(angle);
      ctx.strokeStyle = k % 2 === 0 ? '#cbd5e1' : '#94a3b8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-5, -2.5, 10, 5, 2.5);
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(angle);
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-4, -6);
    ctx.lineTo(-1, 0);
    ctx.lineTo(-4, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.restore();
    if (anim.progress >= 1) {
      if (anim.pulledEnemy && typeof document !== 'undefined') {
        const el = document.querySelector(`[data-piece-id="${anim.pulledEnemy.id}"]`);
        if (el) el.style.transform = '';
      }
      gameState.chainOfDeathAnimations.splice(i, 1);
    }
  }
}
