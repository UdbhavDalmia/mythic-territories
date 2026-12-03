import * as C from '@shared/constants.js';

export function spawnGlacialFractureEffect(row, col, gameState) {
  gameState.glacialFractureAnimations = gameState.glacialFractureAnimations || [];
  const targetX = col * C.CELL_SIZE + C.CELL_SIZE / 2;
  const targetY = row * C.CELL_SIZE + C.CELL_SIZE / 2;
  const maxRadiusPx = (C.ABILITY_VALUES.GlacialFracture?.radius || 2) * C.CELL_SIZE;

  // 1. Crisp crystalline frost-fracture web radiating from epicenter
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
      points.push({
        x: Math.cos(curAngle) * curDist,
        y: Math.sin(curAngle) * curDist
      });
    }

    const branches = [];
    for (let b = 1; b < points.length - 1; b++) {
      if (Math.random() > 0.45) {
        const bOrigin = points[b];
        const bAngle = curAngle + (Math.random() > 0.5 ? 0.55 : -0.55);
        const bLen = maxRadiusPx * (0.16 + Math.random() * 0.14);
        branches.push({
          x1: bOrigin.x,
          y1: bOrigin.y,
          x2: bOrigin.x + Math.cos(bAngle) * bLen,
          y2: bOrigin.y + Math.sin(bAngle) * bLen
        });
      }
    }

    cracks.push({ points, branches, width: Math.random() * 0.8 + 1.4 });
  }

  // 2. Evenly spread field of 3D conical/faceted blue ice spikes across the zone
  const spikes = [];
  const numSpikes = 16;
  const goldenAngle = 2.399963229728653;
  const angleOffset = Math.random() * Math.PI * 2;
  for (let i = 0; i < numSpikes; i++) {
    const angle = angleOffset + i * goldenAngle + (Math.random() - 0.5) * 0.12;
    const dist = Math.sqrt((i + 0.5) / numSpikes) * maxRadiusPx * 0.86;
    const sizeScale = 0.75 + Math.random() * 0.4;
    spikes.push({
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist,
      height: (0.24 + Math.random() * 0.14) * C.CELL_SIZE * sizeScale,
      width: (0.065 + Math.random() * 0.035) * C.CELL_SIZE * sizeScale,
      rot: (Math.cos(angle) * 0.25) + (Math.random() - 0.5) * 0.15,
      delay: Math.floor((i / numSpikes) * 8),
      sparkle: i % 4 === 0
    });
  }
  // Sort top-to-bottom so spikes overlap naturally in 2.5D
  spikes.sort((a, b) => a.y - b.y);

  // 3. No pentagon chunks
  const shards = [];

  // 4. Soft volumetric frost mist
  const mist = [];
  for (let i = 0; i < 18; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.random() * maxRadiusPx * 0.85;
    mist.push({
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist,
      radius: Math.random() * 24 + 14,
      alpha: 0.6
    });
  }

  gameState.glacialFractureAnimations.push({
    row,
    col,
    x: targetX,
    y: targetY,
    maxRadiusPx,
    ticks: 0,
    fadeAlpha: 1,
    maxTicks: 65,
    cracks,
    spikes,
    shards,
    mist
  });

  // Circular shockwave in global pool
  gameState.shockwaves = gameState.shockwaves || [];
  gameState.shockwaves.push({ x: targetX, y: targetY, radius: 10, life: 1, color: '56, 189, 248' });
}

export function drawGlacialFractureAnimations(ctx, gameState) {
  if (!gameState.glacialFractureAnimations) return;

  for (let i = gameState.glacialFractureAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.glacialFractureAnimations[i];
    anim.ticks++;

    const hasActiveZone = !Array.isArray(gameState.glacialFractureZones) || gameState.glacialFractureZones.some(
      z => Math.abs(z.r - anim.row) < 0.25 && Math.abs(z.c - anim.col) < 0.25 && z.duration > 0
    );
    if (!hasActiveZone && anim.ticks > 20) {
      anim.fadeAlpha = Math.max(0, (anim.fadeAlpha ?? 1) - 0.04);
      if (anim.fadeAlpha <= 0) {
        gameState.glacialFractureAnimations.splice(i, 1);
        continue;
      }
    }

    ctx.save();
    ctx.globalAlpha = anim.fadeAlpha ?? 1;
    ctx.translate(anim.x, anim.y);

    const R = anim.maxRadiusPx;
    const overallProg = Math.min(anim.ticks / anim.maxTicks, 1);

    // 1. Deep cryo-blue radial ground bloom + subtle glowing cyan perimeter ring
    const bloomAlpha = anim.ticks < 12 ? (anim.ticks / 12) : 1;
    const grad = ctx.createRadialGradient(0, 0, R * 0.1, 0, 0, R);
    grad.addColorStop(0, `rgba(30, 64, 175, ${bloomAlpha * 0.14})`);
    grad.addColorStop(0.65, `rgba(37, 99, 235, ${bloomAlpha * 0.18})`);
    grad.addColorStop(0.92, `rgba(56, 189, 248, ${bloomAlpha * 0.20})`);
    grad.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.fill();

    // Crisp glowing cyan boundary ring (subdued intensity)
    const ringScale = anim.ticks < 10 ? 0.4 + 0.6 * Math.sin((anim.ticks / 10) * (Math.PI / 2)) : 1;
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, R * ringScale, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(103, 232, 249, ${bloomAlpha * 0.55})`;
    ctx.lineWidth = 2.0;
    ctx.shadowColor = '#22d3ee';
    ctx.shadowBlur = 6;
    ctx.stroke();
    ctx.restore();

    // 3. Crisp Frost-Fracture Web (dark fissure under-stroke + bright ice-cyan core)
    const crackProg = Math.min(anim.ticks / 12, 1);
    const crackFade = anim.ticks > 28 ? Math.max(0.25, 1 - (anim.ticks - 28) / 28) : 1;
    if (crackFade > 0) {
      ctx.save();
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'miter';

      anim.cracks.forEach(c => {
        const segCount = Math.ceil(c.points.length * crackProg);
        if (segCount < 2) return;

        // Dark abyssal fissure under-stroke for depth
        ctx.strokeStyle = `rgba(12, 34, 64, ${0.75 * crackFade})`;
        ctx.lineWidth = c.width + 1.4;
        ctx.beginPath();
        ctx.moveTo(c.points[0].x, c.points[0].y);
        for (let s = 1; s < segCount; s++) {
          ctx.lineTo(c.points[s].x, c.points[s].y);
        }
        ctx.stroke();

        // Pale ice-cyan fracture core
        ctx.strokeStyle = `rgba(165, 232, 255, ${0.85 * crackFade})`;
        ctx.lineWidth = c.width * 0.7;
        ctx.stroke();

        // Sub-branches
        if (crackProg > 0.5 && c.branches.length > 0) {
          c.branches.forEach(b => {
            ctx.strokeStyle = `rgba(12, 34, 64, ${0.6 * crackFade})`;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(b.x1, b.y1);
            ctx.lineTo(b.x2, b.y2);
            ctx.stroke();

            ctx.strokeStyle = `rgba(165, 232, 255, ${0.7 * crackFade})`;
            ctx.lineWidth = 0.8;
            ctx.stroke();
          });
        }
      });
      ctx.restore();
    }

    // 4. Dense Erupting 3D Blue Ice Spikes + 4-point star sparkles (permanent)
    anim.spikes.forEach(sp => {
      if (anim.ticks < sp.delay) return;
      const spTicks = anim.ticks - sp.delay;
      const spProg = Math.min(spTicks / 9, 1);
      const spFade = 1;

      const curH = sp.height * Math.sin((spProg * Math.PI) / 2);
      const curW = sp.width * Math.min(1, spProg * 1.4);

      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(sp.rot);

      // Subtle dark base shadow
      ctx.fillStyle = `rgba(15, 23, 42, ${0.22 * spFade})`;
      ctx.beginPath();
      ctx.ellipse(0, curW * 0.15, curW * 1.15, curW * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();

      // Left Lit Facet (Bright sky-cyan blue)
      ctx.fillStyle = `rgba(56, 189, 248, ${0.65 * spFade})`;
      ctx.beginPath();
      ctx.moveTo(0, -curH);
      ctx.lineTo(-curW, 0);
      ctx.lineTo(0, curW * 0.35);
      ctx.closePath();
      ctx.fill();

      // Right Shadow Facet (Deep cobalt blue)
      ctx.fillStyle = `rgba(29, 78, 216, ${0.65 * spFade})`;
      ctx.beginPath();
      ctx.moveTo(0, -curH);
      ctx.lineTo(curW, 0);
      ctx.lineTo(0, curW * 0.35);
      ctx.closePath();
      ctx.fill();

      // Crisp tip highlight
      ctx.strokeStyle = `rgba(186, 230, 253, ${0.55 * spFade})`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(0, -curH);
      ctx.lineTo(0, curW * 0.35);
      ctx.stroke();

      // 4-point star glint on select spike tips
      if (sp.sparkle && spProg >= 0.8) {
        const glintPulse = 0.5 + 0.5 * Math.sin(anim.ticks * 0.12 + sp.x);
        const sR = 2.5 + 2.0 * glintPulse;
        ctx.fillStyle = `rgba(255, 255, 255, ${0.65 * spFade})`;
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
    });

    // 5. Chunky Faceted Ice Crystal Boulders tumbling & settling
    anim.shards.forEach(sh => {
      if (anim.ticks < sh.delay) return;
      sh.x += sh.vx;
      sh.y += sh.vy;
      sh.vx *= 0.90;
      sh.vy *= 0.90;
      sh.rot += sh.vrot;
      sh.vrot *= 0.94;
      const shFade = 1;

      const r = sh.size;
      ctx.save();
      ctx.translate(sh.x, sh.y);
      ctx.rotate(sh.rot);

      // Base hexagon-like crystal chunk
      ctx.fillStyle = `rgba(103, 232, 249, ${0.62 * shFade})`;
      ctx.strokeStyle = `rgba(14, 116, 144, ${0.62 * shFade})`;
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

      // Inner dark-blue top facet
      ctx.fillStyle = `rgba(2, 132, 199, ${0.58 * shFade})`;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.3);
      ctx.lineTo(r * 0.7, r * 0.75);
      ctx.lineTo(-r * 0.5, r * 0.85);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    });

    // 6. Volumetric Frost Mist
    anim.mist.forEach(m => {
      m.alpha = Math.max(0, m.alpha - 0.012);
      if (m.alpha <= 0) return;
      const mGrad = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.radius);
      mGrad.addColorStop(0, `rgba(186, 230, 253, ${m.alpha * 0.35})`);
      mGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = mGrad;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.restore();
  }
}


