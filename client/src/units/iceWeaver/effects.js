import * as C from '@shared/constants.js';

export function spawnGlacialWallEffect(targetRow, targetCol, gameState) {
  gameState.wallAnimations = gameState.wallAnimations || [];
  const targetX = targetCol * C.CELL_SIZE + C.CELL_SIZE / 2;
  const targetY = targetRow * C.CELL_SIZE + C.CELL_SIZE / 2;

  const spikes = [];
  const numSpikes = Math.floor(Math.random() * 2) + 3;
  for (let i = 0; i < numSpikes; i++) {
    spikes.push({ height: C.CELL_SIZE * (0.6 + Math.random() * 0.4), width: C.CELL_SIZE * (0.3 + Math.random() * 0.2), offsetX: (Math.random() - 0.5) * (C.CELL_SIZE * 0.6), tilt: (Math.random() - 0.5) * 0.3 });
  }

  const mist = [];
  for (let i = 0; i < 20; i++) {
    mist.push({ x: targetX, y: targetY + C.CELL_SIZE / 2, vx: (Math.random() - 0.5) * 8, vy: -(Math.random() * 2 + 1), alpha: 1, size: Math.random() * 4 + 2 });
  }

  gameState.wallAnimations.push({ x: targetX, y: targetY, ticks: 0, spikes, mist });
}

export function drawGlacialWallAnimations(ctx, gameState) {
  if (!gameState.wallAnimations) return;

  for (let i = gameState.wallAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.wallAnimations[i];

    // Low-detail: simplify wall visuals to reduce per-frame work
    if (gameState.lowDetail && !anim.isShatter) {
      anim.ticks++;
      // draw a simple translucent rectangle representing the wall
      ctx.fillStyle = `rgba(180, 230, 255, ${Math.min(0.6, anim.ticks / 40)})`;
      ctx.fillRect(anim.x - C.CELL_SIZE * 0.5, anim.y - C.CELL_SIZE / 2, C.CELL_SIZE, C.CELL_SIZE);
      if (anim.ticks > 60) gameState.wallAnimations.splice(i, 1);
      continue;
    }

    if (anim.isShatter) {
      // Smoothly dissolve remaining wall silhouette as shards crumble into the ground
      if (anim.wallAlpha > 0 && Array.isArray(anim.wallPts) && anim.wallPts.length >= 2) {
        anim.wallAlpha = Math.max(0, anim.wallAlpha - 0.025);
        ctx.save();
        ctx.globalAlpha = anim.wallAlpha * 0.65;
        ctx.strokeStyle = 'rgba(68, 136, 192, 0.8)';
        ctx.lineWidth = C.CELL_SIZE * 0.24 * anim.wallAlpha;
        ctx.lineCap = 'butt';
        ctx.lineJoin = 'miter';
        ctx.beginPath();
        ctx.moveTo((anim.wallPts[0].col + 0.5) * C.CELL_SIZE, (anim.wallPts[0].row + 0.5) * C.CELL_SIZE);
        for (let p = 1; p < anim.wallPts.length; p++) {
          ctx.lineTo((anim.wallPts[p].col + 0.5) * C.CELL_SIZE, (anim.wallPts[p].row + 0.5) * C.CELL_SIZE);
        }
        ctx.stroke();
        ctx.restore();
      }

      for (let k = anim.shards.length - 1; k >= 0; k--) {
        const s = anim.shards[k];
        s.x += s.vx; s.y += s.vy; s.vx *= 0.94; s.vy *= 0.94; s.rot += s.vrot; s.vrot *= 0.95; s.size *= 0.996; s.alpha -= 0.005;
        if (s.alpha <= 0) { anim.shards.splice(k, 1); continue; }

        ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.rot);
        ctx.fillStyle = s.color ? s.color.replace('ALPHA', Math.max(0, s.alpha)) : `rgba(150, 230, 255, ${s.alpha})`;
        ctx.beginPath(); ctx.moveTo(0, -s.size); ctx.lineTo(s.size / 2, s.size); ctx.lineTo(-s.size / 2, s.size); ctx.fill(); ctx.restore();
      }

      if (anim.shards.length === 0) gameState.wallAnimations.splice(i, 1);
    } else {
      anim.ticks++; const eruptDuration = 15; const mistDuration = 40;
      if (anim.ticks <= mistDuration) {
        const progress = Math.min(anim.ticks / eruptDuration, 1);
        const easeOutBounce = 1 - Math.pow(1 - progress, 3);
        ctx.save(); ctx.translate(anim.x, anim.y);
        anim.spikes.forEach(spike => {
          ctx.save(); ctx.translate(spike.offsetX, C.CELL_SIZE / 2); ctx.rotate(spike.tilt);
          ctx.fillStyle = `rgba(150, 220, 255, ${progress})`;
          ctx.strokeStyle = `rgba(200, 255, 255, ${progress})`; ctx.lineWidth = 2; ctx.shadowColor = '#00BFFF'; ctx.shadowBlur = 10;
          ctx.beginPath(); ctx.moveTo(-spike.width / 2, 0); ctx.lineTo(0, -spike.height * easeOutBounce); ctx.lineTo(spike.width / 2, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
        });
        ctx.restore();
      }

      if (anim.ticks <= mistDuration) {
        anim.mist.forEach(p => { p.x += p.vx; p.y += p.vy; p.vx *= 0.9; p.alpha -= 0.025; if (p.alpha > 0) { ctx.fillStyle = `rgba(200, 240, 255, ${Math.max(0, p.alpha)})`; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill(); } });
      } else {
        gameState.wallAnimations.splice(i, 1);
      }
    }
  }
}

export function spawnWallShatterEffect(row, col, gameState, isObsidian = false, points = null) {
  gameState.wallAnimations = gameState.wallAnimations || [];
  const shards = [];
  const targetX = col * C.CELL_SIZE + C.CELL_SIZE / 2;
  const targetY = row * C.CELL_SIZE + C.CELL_SIZE / 2;
  const icePalette = [
    'rgba(48, 112, 168, ALPHA)',
    'rgba(92, 160, 212, ALPHA)',
    'rgba(148, 204, 240, ALPHA)',
    'rgba(28, 74, 122, ALPHA)'
  ];
  const getShardColor = () => isObsidian
    ? 'rgba(25, 30, 42, ALPHA)'
    : icePalette[Math.floor(Math.random() * icePalette.length)];

  if (Array.isArray(points) && points.length >= 2) {
    // Crumble in place along the entire wall segments
    for (let s = 0; s < points.length - 1; s++) {
      const a = points[s];
      const b = points[s + 1];
      const ax = (a.col + 0.5) * C.CELL_SIZE;
      const ay = (a.row + 0.5) * C.CELL_SIZE;
      const bx = (b.col + 0.5) * C.CELL_SIZE;
      const by = (b.row + 0.5) * C.CELL_SIZE;
      const count = 16;
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const px = ax + (bx - ax) * t + (Math.random() - 0.5) * 10;
        const py = ay + (by - ay) * t + (Math.random() - 0.5) * 10;
        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 0.35 + 0.05;
        shards.push({
          x: px,
          y: py,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          alpha: 1,
          size: Math.random() * 4.5 + 2.5,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 0.03,
          color: getShardColor()
        });
      }
    }
  } else {
    for (let i = 0; i < 20; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spawnDist = C.CELL_SIZE * (0.22 + Math.random() * 0.25);
      const sx = targetX + Math.cos(angle) * spawnDist;
      const sy = targetY + Math.sin(angle) * spawnDist;
      shards.push({
        x: sx,
        y: sy,
        vx: (targetX - sx) * (0.018 + Math.random() * 0.015),
        vy: (targetY - sy) * (0.018 + Math.random() * 0.015),
        alpha: 1,
        size: Math.random() * 4.5 + 2.2,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 0.04,
        color: getShardColor()
      });
    }
  }
  gameState.shockwaves = gameState.shockwaves || [];
  gameState.shockwaves.push({
    x: targetX,
    y: targetY,
    radius: 15,
    life: 1,
    color: isObsidian ? '210, 225, 240' : '68, 136, 192'
  });
  gameState.wallAnimations.push({
    isShatter: true,
    shards,
    wallPts: points,
    wallAlpha: points ? 1 : 0
  });
}

/**
 * Spawns an Ice Shards ranged attack projectile from Ice Weaver toward its target.
 */
export function spawnIceShardsAttackEffect(sourceRow, sourceCol, targetRow, targetCol, gameState, onImpact = null) {
  gameState.iceShardsAnimations = gameState.iceShardsAnimations || [];
  const startX = (sourceCol + 0.5) * C.CELL_SIZE;
  const startY = (sourceRow + 0.5) * C.CELL_SIZE;
  const targetX = (targetCol + 0.5) * C.CELL_SIZE;
  const targetY = (targetRow + 0.5) * C.CELL_SIZE;
  const angle = Math.atan2(targetY - startY, targetX - startX);

  gameState.iceShardsAnimations.push({
    startX,
    startY,
    targetX,
    targetY,
    x: startX,
    y: startY,
    angle,
    ticks: 0,
    maxTicks: 16,
    trail: [],
    impacted: false,
    shards: [],
    onImpact
  });
}

/**
 * Draws flying Ice Shards projectiles and their impact frost burst.
 */
export function drawIceShardsAnimations(ctx, gameState) {
  if (!gameState?.iceShardsAnimations?.length) return;
  const img = gameState.images?.iceShardsProjectile;
  const imgReady = img && img.complete && img.naturalWidth > 0;

  for (let i = gameState.iceShardsAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.iceShardsAnimations[i];
    anim.ticks++;

    if (!anim.impacted) {
      const progress = Math.min(1, anim.ticks / anim.maxTicks);
      const eased = 1 - Math.pow(1 - progress, 2);
      anim.x = anim.startX + (anim.targetX - anim.startX) * eased;
      anim.y = anim.startY + (anim.targetY - anim.startY) * eased;

      if (!gameState.lowDetail) {
        anim.trail.push({
          x: anim.x + (Math.random() - 0.5) * 10,
          y: anim.y + (Math.random() - 0.5) * 10,
          size: Math.random() * 3.5 + 1.5,
          alpha: 0.85
        });
        for (let tIdx = anim.trail.length - 1; tIdx >= 0; tIdx--) {
          const t = anim.trail[tIdx];
          t.alpha -= 0.08;
          if (t.alpha <= 0) {
            anim.trail.splice(tIdx, 1);
            continue;
          }
          ctx.fillStyle = `rgba(125, 211, 252, ${t.alpha})`;
          ctx.beginPath();
          ctx.arc(t.x, t.y, t.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.save();
      ctx.translate(anim.x, anim.y);
      ctx.rotate(anim.angle);
      if (imgReady) {
        const spriteSize = C.CELL_SIZE * 0.85;
        if (!gameState.lowDetail) {
          ctx.shadowColor = 'rgba(56, 189, 248, 0.85)';
          ctx.shadowBlur = 12;
        }
        ctx.drawImage(img, -spriteSize / 2, -spriteSize / 2, spriteSize, spriteSize);
        ctx.shadowBlur = 0;
      } else {
        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(-10, -8);
        ctx.lineTo(-6, 0);
        ctx.lineTo(-10, 8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      if (anim.ticks >= anim.maxTicks) {
        anim.impacted = true;
        if (typeof anim.onImpact === 'function') {
          anim.onImpact();
          anim.onImpact = null;
        }
        const count = gameState.lowDetail ? 6 : 12;
        for (let k = 0; k < count; k++) {
          const a = Math.random() * Math.PI * 2;
          const speed = Math.random() * 4.5 + 1.5;
          anim.shards.push({
            x: anim.targetX,
            y: anim.targetY,
            vx: Math.cos(a) * speed,
            vy: Math.sin(a) * speed,
            rot: Math.random() * Math.PI,
            vrot: (Math.random() - 0.5) * 0.3,
            size: Math.random() * 5 + 3,
            alpha: 1
          });
        }
        gameState.shockwaves = gameState.shockwaves || [];
        gameState.shockwaves.push({
          x: anim.targetX,
          y: anim.targetY,
          radius: 10,
          life: 0.9,
          color: '56, 189, 248'
        });
      }
    } else {
      for (let k = anim.shards.length - 1; k >= 0; k--) {
        const s = anim.shards[k];
        s.x += s.vx;
        s.y += s.vy;
        s.vx *= 0.9;
        s.vy *= 0.9;
        s.rot += s.vrot;
        s.alpha -= 0.06;
        if (s.alpha <= 0) {
          anim.shards.splice(k, 1);
          continue;
        }
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);
        ctx.fillStyle = `rgba(125, 211, 252, ${s.alpha})`;
        ctx.beginPath();
        ctx.moveTo(0, -s.size);
        ctx.lineTo(s.size * 0.5, s.size);
        ctx.lineTo(-s.size * 0.5, s.size);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      if (anim.shards.length === 0) {
        gameState.iceShardsAnimations.splice(i, 1);
      }
    }
  }
}


