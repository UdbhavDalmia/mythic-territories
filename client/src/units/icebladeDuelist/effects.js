import * as C from '@shared/constants.js';

/**
 * Spawns Iceblade Duelist's Shatterstrike twin-blade X-slash and Strength-siphon trail VFX.
 */
export function spawnShatterstrikeEffect(targetRow, targetCol, gameState, sourceRow = null, sourceCol = null) {
  if (!gameState) return;
  gameState.shatterstrikeAnimations = gameState.shatterstrikeAnimations || [];
  const endX = (targetCol + 0.5) * C.CELL_SIZE;
  const endY = (targetRow + 0.5) * C.CELL_SIZE;
  const startX = sourceCol != null ? (sourceCol + 0.5) * C.CELL_SIZE : endX;
  const startY = sourceRow != null ? (sourceRow + 0.5) * C.CELL_SIZE : endY;

  const shards = Array.from({ length: 10 }, (_, idx) => {
    const angle = (idx / 10) * Math.PI * 2 + (idx % 2) * 0.25;
    return {
      angle,
      dist: C.CELL_SIZE * (0.28 + (idx % 3) * 0.14),
      size: 2.5 + (idx % 3)
    };
  });

  gameState.shatterstrikeAnimations.push({
    startX,
    startY,
    endX,
    endY,
    progress: 0,
    speed: 0.032,
    shards
  });
}

export function drawShatterstrikeAnimations(ctx, gameState, dt = 16.67) {
  if (!gameState?.shatterstrikeAnimations?.length) return;
  const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));

  for (let i = gameState.shatterstrikeAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.shatterstrikeAnimations[i];
    anim.progress = Math.min(1, anim.progress + anim.speed * dtScale);
    const t = anim.progress;
    const slashAlpha = t < 0.6 ? 1 : Math.max(0, (1 - t) / 0.4);
    const radius = C.CELL_SIZE * 0.52;

    ctx.save();
    ctx.translate(anim.endX, anim.endY);

    //Twin cryo-steel X-slash crescents
    const slash1T = Math.min(1, t / 0.35);
    const slash2T = Math.max(0, Math.min(1, (t - 0.12) / 0.35));

    for (const [ang, st] of [[-Math.PI / 4, slash1T], [Math.PI / 4, slash2T]]) {
      if (st <= 0) continue;
      ctx.save();
      ctx.rotate(ang);
      ctx.globalAlpha = slashAlpha * (0.4 + 0.6 * st);
      const halfSpan = radius * st;
      const grad = ctx.createLinearGradient(-halfSpan, 0, halfSpan, 0);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      grad.addColorStop(0.5, '#f0f9ff');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0.9)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 4.2 * (1 - t * 0.35);
      ctx.lineCap = 'round';
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(-halfSpan, -3);
      ctx.quadraticCurveTo(0, 4, halfSpan, -3);
      ctx.stroke();
      ctx.restore();
    }

    // Razor frost impact shards
    for (const sh of anim.shards || []) {
      const dist = sh.dist * Math.min(1, t * 1.45);
      ctx.save();
      ctx.globalAlpha = slashAlpha * 0.9;
      ctx.translate(Math.cos(sh.angle) * dist, Math.sin(sh.angle) * dist);
      ctx.rotate(sh.angle);
      ctx.fillStyle = '#bae6fd';
      ctx.beginPath();
      ctx.moveTo(sh.size * 1.8, 0);
      ctx.lineTo(-sh.size, -sh.size * 0.5);
      ctx.lineTo(-sh.size, sh.size * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Crimson-gold Strength siphon arc traveling from target back to Duelist
    const distBetween = Math.hypot(anim.startX - anim.endX, anim.startY - anim.endY);
    if (distBetween > 4 && t > 0.2) {
      const siphonT = Math.min(1, (t - 0.2) / 0.8);
      const sx = anim.endX + (anim.startX - anim.endX) * siphonT;
      const sy = anim.endY + (anim.startY - anim.endY) * siphonT - Math.sin(siphonT * Math.PI) * 14;
      ctx.save();
      ctx.globalAlpha = Math.sin(siphonT * Math.PI) * 0.95;
      ctx.fillStyle = '#38bdf8';
      ctx.shadowColor = '#e0f2fe';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (anim.progress >= 1) {
      gameState.shatterstrikeAnimations.splice(i, 1);
    }
  }
}
