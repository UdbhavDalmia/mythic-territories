// SECTION: IMPORTS
import * as C from '@shared/constants.js';

// SECTION: SPAWN GLACIAL FRACTURE
export function spawnGlacialFractureEffect(row, col, gameState) {
  gameState.glacialFractureAnimations = gameState.glacialFractureAnimations || [];
  const targetX = col * C.CELL_SIZE + C.CELL_SIZE / 2;
  const targetY = row * C.CELL_SIZE + C.CELL_SIZE / 2;
  const maxRadiusPx = (C.ABILITY_VALUES.GlacialFracture?.radius || 2) * C.CELL_SIZE;

  const cracks = [];
  const numCracks = 8;
  for (let i = 0; i < numCracks; i++) {
    const baseAngle = (i / numCracks) * Math.PI * 2 + (Math.random() - 0.5) * 0.18;
    const crackLength = maxRadiusPx * (0.72 + Math.random() * 0.22);
    const points = [{ x: 0, y: 0 }];
    const segments = 5;
    let curDist = 0;
    let curAngle = baseAngle;
    for (let s = 1; s <= segments; s++) {
      curDist += crackLength / segments;
      curAngle += (Math.random() - 0.5) * 0.32;
      points.push({ x: Math.cos(curAngle) * curDist, y: Math.sin(curAngle) * curDist });
    }
    const branches = [];
    for (let b = 1; b < points.length - 1; b++) {
      if (Math.random() > 0.45) {
        const bOrigin = points[b];
        const bAngle = curAngle + (Math.random() > 0.5 ? 0.55 : -0.55);
        const bLen = maxRadiusPx * (0.16 + Math.random() * 0.14);
        branches.push({ x1: bOrigin.x, y1: bOrigin.y, x2: bOrigin.x + Math.cos(bAngle) * bLen, y2: bOrigin.y + Math.sin(bAngle) * bLen });
      }
    }
    cracks.push({ points, branches, width: Math.random() * 0.8 + 1.4 });
  }

  const spikes = [];
  const numSpikes = 16;
  const goldenAngle = 2.399963229728653;
  const angleOffset = Math.random() * Math.PI * 2;
  for (let i = 0; i < numSpikes; i++) {
    const angle = angleOffset + i * goldenAngle + (Math.random() - 0.5) * 0.12;
    const dist = Math.sqrt((i + 0.5) / numSpikes) * maxRadiusPx * 0.86;
    const sizeScale = 0.75 + Math.random() * 0.4;
    spikes.push({ x: Math.cos(angle) * dist, y: Math.sin(angle) * dist, height: (0.24 + Math.random() * 0.14) * C.CELL_SIZE * sizeScale, width: (0.065 + Math.random() * 0.035) * C.CELL_SIZE * sizeScale, rot: (Math.cos(angle) * 0.25) + (Math.random() - 0.5) * 0.15, delay: Math.floor((i / numSpikes) * 8), sparkle: i % 4 === 0 });
  }
  spikes.sort((a, b) => a.y - b.y);

  const shards = [];
  const mist = [];
  for (let i = 0; i < 18; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.random() * maxRadiusPx * 0.85;
    mist.push({ x: Math.cos(angle) * dist, y: Math.sin(angle) * dist, radius: Math.random() * 24 + 14, alpha: 0.6 });
  }
  const borderPoints = [];
  const numBorderPts = 48;
  for (let i = 0; i < numBorderPts; i++) {
    const a = (i / numBorderPts) * Math.PI * 2;
    const jaggedOffset = (i % 2 === 0 ? 0.06 : -0.05) + (Math.random() - 0.5) * 0.05;
    borderPoints.push({ angle: a, rFactor: 1 + jaggedOffset });
  }

  gameState.glacialFractureAnimations.push({ row, col, x: targetX, y: targetY, maxRadiusPx, ticks: 0, fadeAlpha: 1, maxTicks: 65, cracks, spikes, shards, mist, borderPoints });
  gameState.shockwaves = gameState.shockwaves || [];
  gameState.shockwaves.push({ x: targetX, y: targetY, radius: 10, life: 1, color: '56, 189, 248' });
}

// SECTION: DRAW GLACIAL FRACTURE ANIMATIONS
export function drawGlacialFractureAnimations(ctx, gameState, dt = 16.67) {
  const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));
  if (!gameState.glacialFractureAnimations) return;
  for (let i = gameState.glacialFractureAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.glacialFractureAnimations[i];
    anim.ticks++;
    const zones = gameState.glacialFractureZones || [];
    const zonesLen = zones.length;
    let hasActiveZone = false;
    for (let z = 0; z < zonesLen; z++) {
      const zz = zones[z];
      if (Math.abs(zz.r - anim.row) < 0.25 && Math.abs(zz.c - anim.col) < 0.25 && zz.duration > 0) { hasActiveZone = true; break; }
    }
    if (!hasActiveZone && anim.ticks > 20) {
      anim.fadeAlpha = Math.max(0, (anim.fadeAlpha ?? 1) - 0.04);
      if (anim.fadeAlpha <= 0) { gameState.glacialFractureAnimations.splice(i, 1); continue; }
    }
    ctx.save();
    ctx.globalAlpha = anim.fadeAlpha ?? 1;
    ctx.translate(anim.x, anim.y);
    const R = anim.maxRadiusPx;
    const overallProg = Math.min(anim.ticks / anim.maxTicks, 1);
    const bloomAlpha = anim.ticks < 12 ? (anim.ticks / 12) : 1;
    const grad = ctx.createRadialGradient(0, 0, R * 0.1, 0, 0, R);
    grad.addColorStop(0, `rgba(30, 64, 175, ${bloomAlpha * 0.16})`);
    grad.addColorStop(0.65, `rgba(37, 99, 235, ${bloomAlpha * 0.20})`);
    grad.addColorStop(0.92, `rgba(56, 189, 248, ${bloomAlpha * 0.22})`);
    grad.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = grad;
    const ringScale = anim.ticks < 10 ? 0.4 + 0.6 * Math.sin((anim.ticks / 10) * (Math.PI / 2)) : 1;
    const pts = anim.borderPoints || [];
    if (pts.length >= 3) {
      ctx.beginPath();
      const ptsLen = pts.length;
      for (let pi = 0; pi < ptsLen; pi++) {
        const pt = pts[pi];
        const pr = R * ringScale * pt.rFactor;
        const px = Math.cos(pt.angle) * pr;
        const py = Math.sin(pt.angle) * pr;
        if (pi === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.strokeStyle = `rgba(12, 34, 64, ${bloomAlpha * 0.72})`;
      ctx.lineWidth = 4.2;
      ctx.lineJoin = 'miter';
      ctx.stroke();
      ctx.strokeStyle = `rgba(125, 211, 252, ${bloomAlpha * 0.78})`;
      ctx.lineWidth = 1.8;
      ctx.shadowColor = '#22d3ee';
      ctx.shadowBlur = 8;
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, R * ringScale, 0, Math.PI * 2);
      ctx.fill();
    }
    const crackProg = Math.min(anim.ticks / 12, 1);
    const crackFade = anim.ticks > 28 ? Math.max(0.25, 1 - (anim.ticks - 28) / 28) : 1;
    if (crackFade > 0) {
      ctx.save();
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'miter';
      const cracksLen = anim.cracks.length;
      for (let ci = 0; ci < cracksLen; ci++) {
        const c = anim.cracks[ci];
        const segCount = Math.ceil(c.points.length * crackProg);
        if (segCount < 2) continue;
        ctx.strokeStyle = `rgba(12, 34, 64, ${0.75 * crackFade})`;
        ctx.lineWidth = c.width + 1.4;
        ctx.beginPath();
        ctx.moveTo(c.points[0].x, c.points[0].y);
        for (let s = 1; s < segCount; s++) ctx.lineTo(c.points[s].x, c.points[s].y);
        ctx.stroke();
        ctx.strokeStyle = `rgba(165, 232, 255, ${0.85 * crackFade})`;
        ctx.lineWidth = c.width * 0.7;
        ctx.stroke();
        if (crackProg > 0.5 && c.branches.length > 0) {
          const branchesLen = c.branches.length;
          for (let bi = 0; bi < branchesLen; bi++) {
            const b = c.branches[bi];
            ctx.strokeStyle = `rgba(12, 34, 64, ${0.6 * crackFade})`;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(b.x1, b.y1);
            ctx.lineTo(b.x2, b.y2);
            ctx.stroke();
            ctx.strokeStyle = `rgba(165, 232, 255, ${0.7 * crackFade})`;
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }
    const spikesLen = anim.spikes.length;
    for (let si = 0; si < spikesLen; si++) {
      const sp = anim.spikes[si];
      if (anim.ticks < sp.delay) continue;
      const spTicks = anim.ticks - sp.delay;
      const spProg = Math.min(spTicks / 9, 1);
      const curH = sp.height * Math.sin((spProg * Math.PI) / 2);
      const curW = sp.width * Math.min(1, spProg * 1.4);
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(sp.rot);
      ctx.fillStyle = `rgba(15, 23, 42, 0.22)`;
      ctx.beginPath();
      ctx.ellipse(0, curW * 0.15, curW * 1.15, curW * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(56, 189, 248, 0.65)`;
      ctx.beginPath();
      ctx.moveTo(0, -curH);
      ctx.lineTo(-curW, 0);
      ctx.lineTo(0, curW * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = `rgba(29, 78, 216, 0.65)`;
      ctx.beginPath();
      ctx.moveTo(0, -curH);
      ctx.lineTo(curW, 0);
      ctx.lineTo(0, curW * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = `rgba(186, 230, 253, 0.55)`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(0, -curH);
      ctx.lineTo(0, curW * 0.35);
      ctx.stroke();
      if (sp.sparkle && spProg >= 0.8) {
        const glintPulse = 0.5 + 0.5 * Math.sin(anim.ticks * 0.12 + sp.x);
        const sR = 2.5 + 2.0 * glintPulse;
        ctx.fillStyle = `rgba(255, 255, 255, 0.65)`;
        ctx.beginPath();
        ctx.moveTo(0, -curH - sR);
        ctx.lineTo(sR * 0.25, -curH - sR * 0.25);
        ctx.lineTo(sR, -curH);
        ctx.lineTo(sR * 0.25, -curH + sR * 0.25);
        ctx.lineTo(0, -curH + sR);
        ctx.lineTo(-sR * 0.25, -curH + sR * 0.25);
        ctx.lineTo(-sR, -curH);
        ctx.lineTo(-sR * 0.25, -curH - sR * 0.25);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    const shardsLen = anim.shards.length;
    for (let si2 = 0; si2 < shardsLen; si2++) {
      const sh = anim.shards[si2];
      if (anim.ticks < sh.delay) continue;
      sh.x += sh.vx; sh.y += sh.vy; sh.vx *= 0.90; sh.vy *= 0.90; sh.rot += sh.vrot; sh.vrot *= 0.94;
      const r = sh.size;
      ctx.save();
      ctx.translate(sh.x, sh.y);
      ctx.rotate(sh.rot);
      ctx.fillStyle = `rgba(103, 232, 249, 0.62)`;
      ctx.strokeStyle = `rgba(14, 116, 144, 0.62)`;
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.85, -r * 0.35);
      ctx.lineTo(r * 0.7, r * 0.75);
      ctx.lineTo(-r * 0.5, r * 0.85);
      ctx.lineTo(-r * 0.9, -r * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = `rgba(2, 132, 199, 0.58)`;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.3);
      ctx.lineTo(r * 0.7, r * 0.75);
      ctx.lineTo(-r * 0.5, r * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    const mistLen = anim.mist.length;
    for (let mi = 0; mi < mistLen; mi++) {
      const m = anim.mist[mi];
      m.alpha = Math.max(0, m.alpha - 0.012 * dtScale);
      if (m.alpha <= 0) continue;
      const mGrad = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.radius);
      mGrad.addColorStop(0, `rgba(186, 230, 253, ${m.alpha * 0.35})`);
      mGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = mGrad;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// SECTION: SPAWN GLACIAL BOLT
export function spawnGlacialBoltAttackEffect(sourceRow, sourceCol, targetRow, targetCol, gameState, onImpact = null) {
  gameState.glacialBoltAnimations = gameState.glacialBoltAnimations || [];
  const startX = (sourceCol + 0.5) * C.CELL_SIZE;
  const startY = (sourceRow + 0.5) * C.CELL_SIZE;
  const targetX = (targetCol + 0.5) * C.CELL_SIZE;
  const targetY = (targetRow + 0.5) * C.CELL_SIZE;
  gameState.glacialBoltAnimations.push({ startX, startY, targetX, targetY, x: startX, y: startY, angle: Math.atan2(targetY - startY, targetX - startX), ticks: 0, maxTicks: 16, trail: [], impacted: false, shards: [], onImpact });
}

// SECTION: DRAW GLACIAL BOLT ANIMATIONS
export function drawGlacialBoltAnimations(ctx, gameState, dt = 16.67) {
  const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));
  if (!gameState?.glacialBoltAnimations?.length) return;
  for (let i = gameState.glacialBoltAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.glacialBoltAnimations[i];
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
          ctx.fillStyle = `rgba(103, 232, 249, ${t.alpha})`;
          ctx.beginPath();
          ctx.arc(t.x, t.y, t.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.save();
      ctx.translate(anim.x, anim.y);
      ctx.rotate(anim.angle);
      if (!gameState.lowDetail) { ctx.shadowColor = 'rgba(56, 189, 248, 0.95)'; ctx.shadowBlur = 14; }
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.lineTo(-8, -9);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-8, 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.restore();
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
        gameState.shockwaves.push({ x: anim.targetX, y: anim.targetY, radius: 10, life: 0.85, color: '56, 189, 248' });
      }
    } else {
      for (let k = anim.shards.length - 1; k >= 0; k--) {
        const s = anim.shards[k];
        s.x += s.vx * dtScale; s.y += s.vy * dtScale; const drag = Math.pow(0.9, dtScale); s.vx *= drag; s.vy *= drag; s.rot += s.vrot * dtScale; s.alpha -= 0.06 * dtScale;
        if (s.alpha <= 0) { anim.shards.splice(k, 1); continue; }
        ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.rot);
        ctx.fillStyle = `rgba(186, 230, 253, ${s.alpha})`;
        ctx.beginPath(); ctx.moveTo(0, -s.size); ctx.lineTo(s.size * 0.5, s.size); ctx.lineTo(-s.size * 0.5, s.size); ctx.closePath(); ctx.fill(); ctx.restore();
      }
      if (anim.shards.length === 0) gameState.glacialBoltAnimations.splice(i, 1);
    }
  }
}
