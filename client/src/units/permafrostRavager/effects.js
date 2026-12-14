import * as C from '@shared/constants.js';

/**
 * Spawns a Bull-style heavy straight-line charge VFX with destination impact weight
 * for Permafrost Ravager's Avalanche Charge.
 */
export function spawnAvalancheChargeEffect(sourceRow, sourceCol, targetRow, targetCol, gameState, knocks = []) {
  if (!gameState) return;
  gameState.avalancheChargeAnimations = gameState.avalancheChargeAnimations || [];
  const startX = (sourceCol + 0.5) * C.CELL_SIZE;
  const startY = (sourceRow + 0.5) * C.CELL_SIZE;
  const endX = (targetCol + 0.5) * C.CELL_SIZE;
  const endY = (targetRow + 0.5) * C.CELL_SIZE;
  const angle = Math.atan2(endY - startY, endX - startX);
  const charger = (gameState.pieces || []).find(
    (p) => p && p.key === 'snowPermafrostRavager' && Math.hypot(p.row - targetRow, p.col - targetCol) < 0.7
  );

  gameState.avalancheChargeAnimations.push({
    startX,
    startY,
    endX,
    endY,
    angle,
    charger,
    knocks,
    progress: 0,
    speed: 0.028
  });
}

export function drawAvalancheChargeAnimations(ctx, gameState) {
  if (!gameState?.avalancheChargeAnimations?.length) return;
  for (let i = gameState.avalancheChargeAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.avalancheChargeAnimations[i];
    anim.progress = Math.min(1, anim.progress + anim.speed);
    const t = anim.progress;
    const chargeT = Math.min(1, t / 0.65);
    // Heavy accelerating charge curve (feels weighty, slams at destination)
    const easeT = chargeT < 0.5
      ? 2 * chargeT * chargeT
      : 1 - Math.pow(-2 * chargeT + 2, 2) / 2;
    const alpha = 1 - Math.max(0, (t - 0.55) / 0.45);

    const cx = anim.startX + (anim.endX - anim.startX) * easeT;
    const cy = anim.startY + (anim.endY - anim.startY) * easeT;

    // Smoothly slide the Ravager token with heavy scale/tilt at 60fps
    if (anim.charger) {
      const el = document.querySelector(`[data-piece-id="${anim.charger.id}"]`);
      if (el) {
        if (chargeT < 1) {
          const cellPx = el.offsetWidth || C.CELL_SIZE;
          const dxPx = ((anim.startX - anim.endX) / C.CELL_SIZE) * cellPx * (1 - easeT);
          const dyPx = ((anim.startY - anim.endY) / C.CELL_SIZE) * cellPx * (1 - easeT);
          const scale = 1 + Math.sin(chargeT * Math.PI) * 0.14;
          el.style.transform = `translate(${dxPx}px, ${dyPx}px) scale(${scale})`;
        } else {
          el.style.transform = '';
        }
      }
    }

    // Heavy impact shake when reaching destination (t in [0.65, 0.92])
    if (ctx.canvas?.style) {
      if (t >= 0.65 && t < 0.92) {
        const impT = (t - 0.65) / 0.27;
        const amp = (1 - impT) * 6;
        ctx.canvas.style.transform = `translate(${(Math.random() - 0.5) * amp}px, ${(Math.random() - 0.5) * amp}px)`;
      } else if (t >= 0.92) {
        ctx.canvas.style.transform = '';
      }
    }

    ctx.save();
    ctx.globalAlpha = alpha;

    // Bulldozer frost-wake trail
    const grad = ctx.createLinearGradient(anim.startX, anim.startY, cx, cy);
    grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
    grad.addColorStop(1, 'rgba(186, 230, 253, 0.75)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = C.CELL_SIZE * 0.65;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(anim.startX, anim.startY);
    ctx.lineTo(cx, cy);
    ctx.stroke();

    // Forward snow-plow chevron at the charge front
    if (chargeT < 1) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(anim.angle);
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-12, -18);
      ctx.lineTo(10, 0);
      ctx.lineTo(-12, 18);
      ctx.stroke();
      ctx.restore();
    }

    // Heavy destination impact shockwave ring
    if (t >= 0.65) {
      const impT = (t - 0.65) / 0.35;
      const impAlpha = 1 - impT;
      ctx.strokeStyle = `rgba(186, 230, 253, ${impAlpha * 0.9})`;
      ctx.lineWidth = 6 * (1 - impT * 0.5);
      ctx.beginPath();
      ctx.arc(anim.endX, anim.endY, C.CELL_SIZE * (0.3 + impT * 0.95), 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();

    if (anim.progress >= 1) {
      gameState.avalancheChargeAnimations.splice(i, 1);
    }
  }
}
