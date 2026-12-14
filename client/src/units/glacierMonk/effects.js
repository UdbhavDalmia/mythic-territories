import * as C from '@shared/constants.js';

/**
 * Spawns a spinning Cryo-Chi Orb projectile from Glacier Monk to the target tile.
 */
export function spawnChiOrbAttackEffect(sourceRow, sourceCol, targetRow, targetCol, gameState, onImpact = null) {
  if (!gameState) return;
  gameState.chiOrbAnimations = gameState.chiOrbAnimations || [];
  const startX = (sourceCol + 0.5) * C.CELL_SIZE;
  const startY = (sourceRow + 0.5) * C.CELL_SIZE;
  const endX = (targetCol + 0.5) * C.CELL_SIZE;
  const endY = (targetRow + 0.5) * C.CELL_SIZE;

  gameState.chiOrbAnimations.push({
    startX,
    startY,
    endX,
    endY,
    progress: 0,
    speed: 0.055,
    onImpact,
    impacted: false
  });
}

export function drawChiOrbAnimations(ctx, gameState) {
  if (!gameState?.chiOrbAnimations?.length) return;
  for (let i = gameState.chiOrbAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.chiOrbAnimations[i];
    anim.progress = Math.min(1, anim.progress + anim.speed);
    const t = anim.progress;
    const x = anim.startX + (anim.endX - anim.startX) * t;
    const y = anim.startY + (anim.endY - anim.startY) * t;

    ctx.save();
    ctx.translate(x, y);

    // Outer spinning chi ring
    ctx.rotate(t * Math.PI * 6);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 1.4);
    ctx.stroke();

    // Inner glowing chi core
    const grad = ctx.createRadialGradient(0, 0, 1, 0, 0, 8);
    grad.addColorStop(0, '#f0f9ff');
    grad.addColorStop(0.6, '#7dd3fc');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    if (t >= 1) {
      if (!anim.impacted && anim.onImpact) {
        anim.impacted = true;
        anim.onImpact();
      }
      gameState.chiOrbAnimations.splice(i, 1);
    }
  }
}
