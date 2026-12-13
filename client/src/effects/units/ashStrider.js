import * as C from '@shared/constants.js';

export function spawnScorchedRetreatEffect(piece, oldRow, oldCol, newRow, newCol, gameState) {
  gameState.retreatAnimations = gameState.retreatAnimations || [];
  piece.isRetreating = true;
  const startX = oldCol * C.CELL_SIZE + C.CELL_SIZE / 2; const startY = oldRow * C.CELL_SIZE + C.CELL_SIZE / 2;
  const endX = newCol * C.CELL_SIZE + C.CELL_SIZE / 2; const endY = newRow * C.CELL_SIZE + C.CELL_SIZE / 2;
  gameState.retreatAnimations.push({ piece, x: startX, y: startY, targetX: endX, targetY: endY, progress: 0, ghosts: [], particles: [] });
}

export function drawScorchedRetreatAnimations(ctx, gameState, imagesOrDt) {
  if (!gameState?.retreatAnimations?.length) return;
  const dt = typeof imagesOrDt === 'number' ? imagesOrDt : 16.67;
  const images = typeof imagesOrDt === 'object' && imagesOrDt !== null ? imagesOrDt : null;
  const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));

  for (let i = gameState.retreatAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.retreatAnimations[i];
    anim.progress += 0.05 * dtScale;

    const jumpHeight = 40;
    const currentX = anim.x + (anim.targetX - anim.x) * anim.progress;
    const arcY = Math.sin(anim.progress * Math.PI) * jumpHeight;
    const currentY = anim.y + (anim.targetY - anim.y) * anim.progress - arcY;

    if (anim.progress < 1 && anim.ghosts.length < 4 && anim.progress * 10 % 2 < 0.1) {
      anim.ghosts.push({ x: currentX, y: currentY, alpha: 0.6 });
    }

    for (let gIdx = anim.ghosts.length - 1; gIdx >= 0; gIdx--) {
      const g = anim.ghosts[gIdx];
      g.alpha -= 0.02 * dtScale;
      if (g.alpha > 0) {
        ctx.save();
        ctx.globalAlpha = g.alpha * 0.6; // Simpler, faster alpha instead of heavy filter

        const img = images?.[anim.piece?.key];
        if (img) ctx.drawImage(img, g.x - C.CELL_SIZE / 2, g.y - C.CELL_SIZE / 2, C.CELL_SIZE, C.CELL_SIZE);
        ctx.restore();
      } else {
        anim.ghosts.splice(gIdx, 1);
      }
    }

    if (anim.progress < 1) {
      for (let j = 0; j < 3; j++) {
        const angle = (anim.progress * 10) + (j * Math.PI * 0.6);
        anim.particles.push({ x: currentX + Math.cos(angle) * 15, y: currentY + Math.sin(angle) * 15, vx: (Math.random() - 0.5) * 2, vy: Math.random() * 2, alpha: 1, size: Math.random() * 3 + 1 });
      }
    }

    ctx.save();
    for (let pIdx = anim.particles.length - 1; pIdx >= 0; pIdx--) {
      const p = anim.particles[pIdx];
      p.x += p.vx * dtScale;
      p.y += p.vy * dtScale;
      p.alpha -= 0.03 * dtScale;
      if (p.alpha > 0) {
        ctx.fillStyle = `rgba(255, 120, 0, ${p.alpha})`;
        ctx.shadowColor = 'orange';
        ctx.shadowBlur = gameState.lowDetail ? 0 : 5; // Disable shadows on low-detail
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        anim.particles.splice(pIdx, 1);
      }
    }
    ctx.shadowBlur = 0;
    ctx.restore();

    if (anim.progress >= 1) {
      if (anim.piece) anim.piece.isRetreating = false;
      if (anim.ghosts.length === 0 && anim.particles.length === 0) {
        gameState.retreatAnimations.splice(i, 1);
      }
    }
  }
}

