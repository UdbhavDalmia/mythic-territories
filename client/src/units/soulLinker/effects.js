import * as C from '@shared/constants.js';

export function spawnFateLinkCast(src, dst, gameState) {
  if (!gameState.fateLinkAnimations) gameState.fateLinkAnimations = [];
  if (!src || !dst) return;

  const sx = src.col * C.CELL_SIZE + C.CELL_SIZE / 2;
  const sy = src.row * C.CELL_SIZE + C.CELL_SIZE / 2;
  const dx = dst.col * C.CELL_SIZE + C.CELL_SIZE / 2;
  const dy = dst.row * C.CELL_SIZE + C.CELL_SIZE / 2;

  gameState.fateLinkAnimations.push({ sx, sy, dx, dy, ticks: 0, maxTicks: 40 });
}

export function drawFateLinkAnimations(ctx, gameState) {
  // 1. Lighter persistent soul-link effect while links remain active on the board
  if (Array.isArray(gameState?.fateLinks) && Array.isArray(gameState?.pieces)) {
    const now = performance.now() * 0.003;
    for (const link of gameState.fateLinks) {
      if (link.duration !== undefined && link.duration <= 0) continue;
      const src = gameState.pieces.find(p => p.id === link.sourceId && (typeof p.currentHp !== 'number' || p.currentHp > 0));
      const dst = gameState.pieces.find(p => p.id === link.targetId && (typeof p.currentHp !== 'number' || p.currentHp > 0));
      if (!src || !dst) continue;

      const sx = (src.col + 0.5) * C.CELL_SIZE;
      const sy = (src.row + 0.5) * C.CELL_SIZE;
      const dx = dst.col * C.CELL_SIZE + C.CELL_SIZE / 2 - sx;
      const dy = dst.row * C.CELL_SIZE + C.CELL_SIZE / 2 - sy;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;

      ctx.save();
      // Subtle ambient aura
      ctx.strokeStyle = 'rgba(167, 139, 250, 0.22)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + dx, sy + dy);
      ctx.stroke();

      // Delicate twin energy threads
      const steps = 18;
      for (const phase of [0, Math.PI]) {
        ctx.strokeStyle = phase === 0
          ? 'rgba(196, 181, 253, 0.50)'
          : 'rgba(103, 232, 249, 0.42)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const amp = Math.sin(t * Math.PI) * 4 * Math.sin(t * Math.PI * 3 - now * 1.8 + phase);
          const px = sx + dx * t + nx * amp;
          const py = sy + dy * t + ny * amp;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      // Faint endpoint halos
      ctx.strokeStyle = 'rgba(196, 181, 253, 0.38)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(sx, sy, 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx + dx, sy + dy, 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 2. Intense initial cast burst animation
  if (!gameState.fateLinkAnimations) return;
  for (let i = gameState.fateLinkAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.fateLinkAnimations[i];
    anim.ticks++;

    const progress = Math.min(anim.ticks / 14, 1);
    const alpha = Math.max(0, (anim.maxTicks - anim.ticks) / 22);
    if (alpha <= 0) {
      gameState.fateLinkAnimations.splice(i, 1);
      continue;
    }

    const ex = anim.sx + (anim.dx - anim.sx) * progress;
    const ey = anim.sy + (anim.dy - anim.sy) * progress;
    const dx = ex - anim.sx;
    const dy = ey - anim.sy;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    ctx.save();
    // 1. Soft arcane soul-beam aura
    ctx.strokeStyle = `rgba(167, 139, 250, ${0.45 * alpha})`;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(139, 92, 246, 0.85)';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(anim.sx, anim.sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    // 2. Twin braided sine-wave energy strands
    const steps = 20;
    for (const phase of [0, Math.PI]) {
      ctx.strokeStyle = phase === 0
        ? `rgba(196, 181, 253, ${0.9 * alpha})`
        : `rgba(103, 232, 249, ${0.85 * alpha})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const amp = Math.sin(t * Math.PI) * 6 * Math.sin(t * Math.PI * 3 - anim.ticks * 0.28 + phase);
        const px = anim.sx + dx * t + nx * amp;
        const py = anim.sy + dy * t + ny * amp;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // 3. Pulsing arcane rings at both endpoints
    const ringR = 14 + Math.sin(anim.ticks * 0.25) * 3;
    ctx.strokeStyle = `rgba(196, 181, 253, ${0.8 * alpha})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(anim.sx, anim.sy, ringR, 0, Math.PI * 2);
    ctx.stroke();
    if (progress > 0.85) {
      ctx.beginPath();
      ctx.arc(ex, ey, ringR, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}
// === HELP FROM ABOVE VISUALS ===


