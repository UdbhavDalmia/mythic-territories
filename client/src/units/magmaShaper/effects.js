// SECTION: IMPORTS
import * as C from '@shared/constants.js';

// SECTION: SPAWN OBSIDIAN PILLAR CAST
export function spawnObsidianPillarCastEffect(anim, gameState) {
  gameState.obsidianPillarAnimations = gameState.obsidianPillarAnimations || [];
  const targetR = anim.targetR !== undefined ? anim.targetR : anim.pillarR;
  const targetC = anim.targetC !== undefined ? anim.targetC : anim.pillarC;
  const targetX = targetC * C.CELL_SIZE + C.CELL_SIZE / 2;
  const targetY = targetR * C.CELL_SIZE + C.CELL_SIZE / 2;
  const casterX = anim.casterC !== undefined ? anim.casterC * C.CELL_SIZE + C.CELL_SIZE / 2 : targetX;
  const casterY = anim.casterR !== undefined ? anim.casterR * C.CELL_SIZE + C.CELL_SIZE / 2 : targetY;
  const subType = anim.subType || 'wall';
  const shards = [];
  const numShards = subType === 'knockback' || subType === 'slam' ? 18 : 14;
  for (let i = 0; i < numShards; i++) {
    const angle = (i / numShards) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
    const speed = Math.random() * 5 + 2.5;
    shards.push({ x: targetX, y: targetY, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - (Math.random() * 2.5 + 1), size: Math.random() * 5 + 2.5, rot: Math.random() * Math.PI * 2, vrot: (Math.random() - 0.5) * 0.4, alpha: 1.0, color: Math.random() > 0.3 ? '#151922' : '#2A3344' });
  }
  const embers = [];
  for (let i = 0; i < 15; i++) {
    embers.push({ x: targetX + (Math.random() - 0.5) * 20, y: targetY + (Math.random() - 0.5) * 20, vx: (Math.random() - 0.5) * 2.5, vy: -(Math.random() * 3 + 1.5), size: Math.random() * 2 + 1, alpha: 1.0 });
  }
  gameState.shockwaves = gameState.shockwaves || [];
  gameState.shockwaves.push({ x: targetX, y: targetY, radius: 12, life: 1, color: '200, 215, 230' });
  gameState.obsidianPillarAnimations.push({ targetX, targetY, casterX, casterY, subType, ticks: 0, maxTicks: 75, shards, embers });
}

// SECTION: DRAW OBSIDIAN PILLAR ANIMATIONS
export function drawObsidianPillarAnimations(ctx, gameState, dt = 16.67) {
  const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));
  if (!gameState.obsidianPillarAnimations || gameState.obsidianPillarAnimations.length === 0) return;
  for (let i = gameState.obsidianPillarAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.obsidianPillarAnimations[i];
    anim.ticks++;
    const progress = Math.min(anim.ticks / anim.maxTicks, 1.0);
    if (anim.subType === 'shield') {
      const shieldProgress = Math.min(anim.ticks / 18, 1.0);
      const radius = C.CELL_SIZE * (0.58 - shieldProgress * 0.12);
      const alpha = 1.0 - progress * 0.7;
      ctx.save();
      ctx.translate(anim.targetX, anim.targetY);
      ctx.strokeStyle = `rgba(226, 232, 240, ${alpha * 0.85})`;
      ctx.lineWidth = 2.0;
      ctx.shadowColor = 'rgba(255, 255, 255, 0.4)';
      ctx.shadowBlur = 8;
      ctx.fillStyle = `rgba(15, 20, 28, ${alpha * 0.35})`;
      ctx.beginPath();
      for (let h = 0; h < 6; h++) {
        const ang = (h * Math.PI) / 3;
        const hx = Math.cos(ang) * radius;
        const hy = Math.sin(ang) * radius;
        if (h === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    for (let k = anim.shards.length - 1; k >= 0; k--) {
      const s = anim.shards[k];
      s.x += s.vx * dtScale; s.y += s.vy * dtScale; s.vy += 0.22 * dtScale; s.rot += s.vrot * dtScale; s.alpha -= 0.015 * dtScale;
      if (s.alpha <= 0) { anim.shards.splice(k, 1); continue; }
      ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.rot);
      ctx.fillStyle = `rgba(45, 15, 75, ${s.alpha})`;
      ctx.strokeStyle = `rgba(192, 132, 252, ${s.alpha})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(0, -s.size); ctx.lineTo(s.size * 0.6, s.size * 0.6); ctx.lineTo(-s.size * 0.6, s.size * 0.6); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    for (let k = anim.embers.length - 1; k >= 0; k--) {
      const em = anim.embers[k];
      em.x += em.vx * dtScale; em.y += em.vy * dtScale; em.alpha -= 0.016 * dtScale;
      if (em.alpha <= 0) { anim.embers.splice(k, 1); continue; }
      ctx.save();
      ctx.fillStyle = `rgba(249, 115, 22, ${em.alpha})`;
      ctx.shadowColor = 'rgba(239, 68, 68, 0.9)';
      ctx.shadowBlur = 6;
      ctx.beginPath(); ctx.arc(em.x, em.y, em.size, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    if (anim.ticks >= anim.maxTicks) gameState.obsidianPillarAnimations.splice(i, 1);
  }
}

// SECTION: SPAWN MAGMA BOLT
export function spawnMagmaBoltAttackEffect(sourceRow, sourceCol, targetRow, targetCol, gameState, onImpact = null) {
  gameState.magmaBoltAnimations = gameState.magmaBoltAnimations || [];
  const startX = (sourceCol + 0.5) * C.CELL_SIZE;
  const startY = (sourceRow + 0.5) * C.CELL_SIZE;
  const targetX = (targetCol + 0.5) * C.CELL_SIZE;
  const targetY = (targetRow + 0.5) * C.CELL_SIZE;
  gameState.magmaBoltAnimations.push({ startX, startY, targetX, targetY, x: startX, y: startY, angle: Math.atan2(targetY - startY, targetX - startX), ticks: 0, maxTicks: 16, trail: [], impacted: false, shards: [], onImpact });
}

// SECTION: DRAW MAGMA BOLT ANIMATIONS
export function drawMagmaBoltAnimations(ctx, gameState, dt = 16.67) {
  const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));
  if (!gameState?.magmaBoltAnimations?.length) return;
  for (let i = gameState.magmaBoltAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.magmaBoltAnimations[i];
    anim.ticks++;
    if (!anim.impacted) {
      const progress = Math.min(1, anim.ticks / anim.maxTicks);
      const eased = 1 - Math.pow(1 - progress, 2);
      anim.x = anim.startX + (anim.targetX - anim.startX) * eased;
      anim.y = anim.startY + (anim.targetY - anim.startY) * eased;
      if (!gameState.lowDetail) {
        anim.trail.push({ x: anim.x + (Math.random() - 0.5) * 8, y: anim.y + (Math.random() - 0.5) * 8, size: Math.random() * 3.5 + 2, alpha: 0.9 });
        for (let tIdx = anim.trail.length - 1; tIdx >= 0; tIdx--) {
          const t = anim.trail[tIdx];
          t.alpha -= 0.08 * dtScale;
          if (t.alpha <= 0) { anim.trail.splice(tIdx, 1); continue; }
          ctx.fillStyle = `rgba(251, 146, 60, ${t.alpha})`;
          ctx.beginPath(); ctx.arc(t.x, t.y, t.size, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.save(); ctx.translate(anim.x, anim.y); ctx.rotate(anim.angle);
      if (!gameState.lowDetail) { ctx.shadowColor = 'rgba(249, 115, 22, 0.95)'; ctx.shadowBlur = 14; }
      ctx.fillStyle = '#1f2937';
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(-8, -9); ctx.lineTo(-4, 0); ctx.lineTo(-8, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0; ctx.restore();
      if (anim.ticks >= anim.maxTicks) {
        anim.impacted = true;
        if (typeof anim.onImpact === 'function') { anim.onImpact(); anim.onImpact = null; }
        const count = gameState.lowDetail ? 5 : 10;
        for (let k = 0; k < count; k++) {
          const a = Math.random() * Math.PI * 2;
          const speed = Math.random() * 4 + 1.5;
          anim.shards.push({ x: anim.targetX, y: anim.targetY, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, rot: Math.random() * Math.PI, vrot: (Math.random() - 0.5) * 0.3, size: Math.random() * 4.5 + 2.5, alpha: 1 });
        }
        gameState.shockwaves = gameState.shockwaves || [];
        gameState.shockwaves.push({ x: anim.targetX, y: anim.targetY, radius: 10, life: 0.85, color: '249, 115, 22' });
      }
    } else {
      for (let k = anim.shards.length - 1; k >= 0; k--) {
        const s = anim.shards[k];
        s.x += s.vx; s.y += s.vy; s.vx *= 0.9; s.vy *= 0.9; s.rot += s.vrot; s.alpha -= 0.06;
        if (s.alpha <= 0) { anim.shards.splice(k, 1); continue; }
        ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.rot);
        ctx.fillStyle = `rgba(251, 146, 60, ${s.alpha})`;
        ctx.beginPath(); ctx.moveTo(0, -s.size); ctx.lineTo(s.size * 0.5, s.size); ctx.lineTo(-s.size * 0.5, s.size); ctx.closePath(); ctx.fill(); ctx.restore();
      }
      if (anim.shards.length === 0) gameState.magmaBoltAnimations.splice(i, 1);
    }
  }
}
