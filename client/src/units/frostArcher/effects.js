import * as C from '@shared/constants.js';

/**
 * Spawns a Frost Arrow projectile from Soul Freeze to the target tile.
 */
export function spawnFrostArrowAttackEffect(sourceRow, sourceCol, targetRow, targetCol, gameState, onImpact = null) {
  if (!gameState) return;
  gameState.frostArrowAnimations = gameState.frostArrowAnimations || [];

  const startX = (sourceCol + 0.5) * C.CELL_SIZE;
  const startY = (sourceRow + 0.5) * C.CELL_SIZE;
  const endX = (targetCol + 0.5) * C.CELL_SIZE;
  const endY = (targetRow + 0.5) * C.CELL_SIZE;
  const angle = Math.atan2(endY - startY, endX - startX);

  gameState.frostArrowAnimations.push({
    startX,
    startY,
    endX,
    endY,
    angle,
    progress: 0,
    speed: 0.055,
    onImpact,
    impacted: false
  });
}

export function drawFrostArrowAnimations(ctx, gameState, dt = 16.67) {
  if (!gameState?.frostArrowAnimations?.length) return;
  const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));

  for (let i = gameState.frostArrowAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.frostArrowAnimations[i];
    anim.progress = Math.min(1, anim.progress + anim.speed * dtScale);

    const x = anim.startX + (anim.endX - anim.startX) * anim.progress;
    const y = anim.startY + (anim.endY - anim.startY) * anim.progress;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(anim.angle);

    // Frost trail
    const grad = ctx.createLinearGradient(-28, 0, 10, 0);
    grad.addColorStop(0, 'rgba(125, 211, 252, 0)');
    grad.addColorStop(1, 'rgba(186, 230, 253, 0.85)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-28, 0);
    ctx.lineTo(0, 0);
    ctx.stroke();

    // Arrow shaft
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(10, 0);
    ctx.stroke();

    // Crystalline arrowhead
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(5, -4.5);
    ctx.lineTo(7, 0);
    ctx.lineTo(5, 4.5);
    ctx.closePath();
    ctx.fill();

    // Fletching
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-11, 0);
    ctx.lineTo(-16, -3.5);
    ctx.moveTo(-11, 0);
    ctx.lineTo(-16, 3.5);
    ctx.stroke();

    ctx.restore();

    if (anim.progress >= 1) {
      if (!anim.impacted && anim.onImpact) {
        anim.impacted = true;
        anim.onImpact();
      }
      gameState.frostArrowAnimations.splice(i, 1);
    }
  }
}

/**
 * Spawns a Frost Shower arrow-rain AoE VFX for Soul Freeze's active ability.
 */
export function spawnFrostShowerEffect(targetRow, targetCol, gameState, radius = 1.5) {
  if (!gameState) return;
  gameState.frostShowerAnimations = gameState.frostShowerAnimations || [];
  gameState.frostShowerAnimations.push({
    x: (targetCol + 0.5) * C.CELL_SIZE,
    y: (targetRow + 0.5) * C.CELL_SIZE,
    radius: C.CELL_SIZE * (radius || 1.5),
    progress: 0,
    speed: 0.016
  });
}

export function drawFrostShowerAnimations(ctx, gameState, dt = 16.67) {
  if (!gameState?.frostShowerAnimations?.length) return;
  const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));
  for (let i = gameState.frostShowerAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.frostShowerAnimations[i];
    anim.progress = Math.min(1, anim.progress + anim.speed * dtScale);
    const alpha = 1 - anim.progress;

    ctx.save();
    ctx.translate(anim.x, anim.y);
    ctx.fillStyle = `rgba(56, 189, 248, ${alpha * 0.2})`;
    ctx.beginPath();
    ctx.arc(0, 0, anim.radius, 0, Math.PI * 2);
    ctx.fill();

    // Wait until 0.22 progress before arrows start falling, then drop 20 staggered arrows vertically onto the ground
    const arrows = [
      { ox: -anim.radius * 0.55, oy: 18, delay: 0.22 },
      { ox: anim.radius * 0.35, oy: 36, delay: 0.24 },
      { ox: -anim.radius * 0.15, oy: 10, delay: 0.27 },
      { ox: anim.radius * 0.60, oy: 22, delay: 0.30 },
      { ox: -anim.radius * 0.40, oy: 42, delay: 0.32 },
      { ox: anim.radius * 0.10, oy: 30, delay: 0.35 },
      { ox: -anim.radius * 0.65, oy: 32, delay: 0.38 },
      { ox: anim.radius * 0.45, oy: 12, delay: 0.40 },
      { ox: 0, oy: 44, delay: 0.43 },
      { ox: -anim.radius * 0.25, oy: 24, delay: 0.46 },
      { ox: anim.radius * 0.25, oy: 16, delay: 0.48 },
      { ox: -anim.radius * 0.50, oy: 38, delay: 0.51 },
      { ox: anim.radius * 0.52, oy: 36, delay: 0.54 },
      { ox: -anim.radius * 0.08, oy: 34, delay: 0.56 },
      { ox: -anim.radius * 0.32, oy: 16, delay: 0.59 },
      { ox: anim.radius * 0.18, oy: 40, delay: 0.62 },
      { ox: -anim.radius * 0.45, oy: 26, delay: 0.64 },
      { ox: anim.radius * 0.40, oy: 28, delay: 0.67 },
      { ox: -anim.radius * 0.12, oy: 40, delay: 0.70 },
      { ox: anim.radius * 0.05, oy: 20, delay: 0.72 }
    ];
    const fallAngle = Math.PI * 0.48; // nearly vertical downward angle
    for (const a of arrows) {
      const localT = Math.max(0, Math.min(1, (anim.progress - a.delay) / 0.20));
      if (localT <= 0 || localT >= 1) continue;
      const dist = anim.radius * 1.4 * (1 - localT);
      const ax = a.ox - Math.cos(fallAngle) * dist;
      const ay = a.oy - Math.sin(fallAngle) * dist;

      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(fallAngle);

      const grad = ctx.createLinearGradient(-22, 0, 8, 0);
      grad.addColorStop(0, 'rgba(125, 211, 252, 0)');
      grad.addColorStop(1, 'rgba(186, 230, 253, 0.85)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-22, 0);
      ctx.lineTo(0, 0);
      ctx.stroke();

      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(8, 0);
      ctx.stroke();

      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(13, 0);
      ctx.lineTo(4, -4);
      ctx.lineTo(6, 0);
      ctx.lineTo(4, 4);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-9, 0);
      ctx.lineTo(-14, -3);
      ctx.moveTo(-9, 0);
      ctx.lineTo(-14, 3);
      ctx.stroke();

      ctx.restore();
    }
    ctx.restore();

    if (anim.progress >= 1) {
      gameState.frostShowerAnimations.splice(i, 1);
    }
  }
}
