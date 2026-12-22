import * as C from '@shared/constants.js';

/**
 * Spawns a glowing solar-fire orb projectile from Scorch Priest to target tile.
 */
export function spawnFireOrbAttackEffect(sourceRow, sourceCol, targetRow, targetCol, gameState, onImpact = null) {
  if (!gameState) return;
  gameState.fireOrbAnimations = gameState.fireOrbAnimations || [];
  gameState.fireOrbAnimations.push({
    startX: (sourceCol + 0.5) * C.CELL_SIZE,
    startY: (sourceRow + 0.5) * C.CELL_SIZE,
    endX: (targetCol + 0.5) * C.CELL_SIZE,
    endY: (targetRow + 0.5) * C.CELL_SIZE,
    progress: 0,
    speed: 0.06,
    onImpact,
    impacted: false
  });
}

export function drawFireOrbAnimations(ctx, gameState, dt = 16.67) {
  if (!gameState?.fireOrbAnimations?.length) return;
  const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));
  for (let i = gameState.fireOrbAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.fireOrbAnimations[i];
    anim.progress = Math.min(1, anim.progress + anim.speed * dtScale);
    const t = anim.progress;
    const x = anim.startX + (anim.endX - anim.startX) * t;
    const y = anim.startY + (anim.endY - anim.startY) * t;

    ctx.save();
    ctx.translate(x, y);

    // Trailing ember tail
    const tailX = (anim.startX - anim.endX) * 0.14;
    const tailY = (anim.startY - anim.endY) * 0.14;
    const trailGrad = ctx.createLinearGradient(0, 0, tailX, tailY);
    trailGrad.addColorStop(0, 'rgba(251, 146, 60, 0.85)');
    trailGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.strokeStyle = trailGrad;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(tailX, tailY);
    ctx.stroke();

    // Solar-fire orb core
    const grad = ctx.createRadialGradient(0, 0, 1, 0, 0, 10);
    grad.addColorStop(0, '#fef9c3');
    grad.addColorStop(0.5, '#fb923c');
    grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = grad;
    ctx.shadowColor = '#f97316';
    ctx.shadowBlur = gameState.lowDetail ? 4 : 12;
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    if (t >= 1) {
      if (!anim.impacted && anim.onImpact) {
        anim.impacted = true;
        anim.onImpact();
      }
      gameState.fireOrbAnimations.splice(i, 1);
    }
  }
}

/**
 * Spawns an AoE Fire Storm vortex + rising ember sparks on the target zone.
 */
export function spawnFireStormEffect(targetRow, targetCol, gameState, radius = 1.5) {
  if (!gameState) return;
  gameState.fireStormAnimations = gameState.fireStormAnimations || [];
  const cx = (targetCol + 0.5) * C.CELL_SIZE;
  const cy = (targetRow + 0.5) * C.CELL_SIZE;
  const rPx = radius * C.CELL_SIZE;

  const embers = Array.from({ length: 18 }, (_, i) => {
    const angle = (Math.PI * 2 * i) / 18 + Math.random() * 0.3;
    const dist = Math.random() * rPx * 0.9;
    return {
      x: cx + Math.cos(angle) * dist,
      y: cy + Math.sin(angle) * dist,
      vy: -1.0 - Math.random() * 1.4,
      size: 2 + Math.random() * 2.5
    };
  });

  gameState.fireStormAnimations.push({
    cx,
    cy,
    radiusPx: rPx,
    progress: 0,
    speed: 0.028,
    embers
  });
}

export function drawFireStormAnimations(ctx, gameState, dt = 16.67) {
  if (!gameState?.fireStormAnimations?.length) return;
  const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));
  for (let i = gameState.fireStormAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.fireStormAnimations[i];
    anim.progress = Math.min(1, anim.progress + anim.speed * dtScale);
    const t = anim.progress;
    const alpha = Math.sin(t * Math.PI);

    ctx.save();
    const grad = ctx.createRadialGradient(anim.cx, anim.cy, 4, anim.cx, anim.cy, anim.radiusPx);
    grad.addColorStop(0, `rgba(254, 240, 138, ${0.45 * alpha})`);
    grad.addColorStop(0.55, `rgba(249, 115, 22, ${0.32 * alpha})`);
    grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(anim.cx, anim.cy, anim.radiusPx, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(251, 146, 60, ${0.75 * alpha})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(anim.cx, anim.cy, anim.radiusPx * (0.4 + 0.6 * t), 0, Math.PI * 2);
    ctx.stroke();

    for (const ember of anim.embers) {
      ember.y += ember.vy * dtScale;
      ctx.fillStyle = `rgba(253, 224, 71, ${0.85 * alpha})`;
      ctx.beginPath();
      ctx.arc(ember.x, ember.y, ember.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    if (t >= 1) {
      gameState.fireStormAnimations.splice(i, 1);
    }
  }
}
