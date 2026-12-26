// SECTION: IMPORTS
import * as C from '@shared/constants.js';
import { getPieceVisualState } from '../../effects/units/helpers.js';
import { soundEngine } from '../../sounds/soundEngine.js';

// SECTION: FROSTFALL BLESSING SPAWN
export function spawnFrostfallBlessingEffect(r, c, gameState) {
  const targetX = c * C.CELL_SIZE + C.CELL_SIZE / 2;
  const targetY = r * C.CELL_SIZE + C.CELL_SIZE / 2;
  const radiusPx = 2.0 * C.CELL_SIZE;
  gameState.shockwaves = gameState.shockwaves || [];
  gameState.shockwaves.push({ x: targetX, y: targetY, radius: radiusPx, life: 1, color: '135, 206, 250' });

  const spikes = [];
  for (let i = 0; i < 45; i++) {
    spikes.push({
      angle: Math.random() * Math.PI * 2,
      length: Math.random() * 200 + 80,
      thickness: Math.random() * 5 + 2,
      branchAngles: [Math.random() * 0.6 + 0.2, -Math.random() * 0.6 - 0.2],
      branchPos: Math.random() * 0.6 + 0.2
    });
  }
  gameState.frostVignette = { life: 0, maxLife: 180, spikes };
}

// SECTION: DRAW FROSTFALL BLESSING ANIMATIONS
export function drawFrostfallBlessingAnimations(ctx, gameState, dt = 16.67) {
  const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));
  if (!gameState.gameStarted) {
    gameState.frostfallShards = [];
    gameState.dyingFrostfallBlessings = [];
    gameState.knownFrostfallBlessings = [];
    gameState.frostfallBlessings = [];
    gameState.frostVignette = null;
    soundEngine.stopLoopingSfx('FrostfallBlizzard', 0.35);
    return;
  }
  if (!gameState.frostfallShards) gameState.frostfallShards = [];
  if (!gameState.dyingFrostfallBlessings) gameState.dyingFrostfallBlessings = [];
  if (!gameState.knownFrostfallBlessings) gameState.knownFrostfallBlessings = [];

  const fbLen = (gameState.frostfallBlessings || []).length;
  if (fbLen > 0) {
    soundEngine.startLoopingSfx('FrostfallBlizzard', 0.45, 0.5);
  } else {
    soundEngine.stopLoopingSfx('FrostfallBlizzard', 0.6);
  }

  const currentIds = (gameState.frostfallBlessings || []).map(b => `${b.r},${b.c}`);
  const knownLen = gameState.knownFrostfallBlessings.length;
  for (let i = 0; i < knownLen; i++) {
    const known = gameState.knownFrostfallBlessings[i];
    if (!currentIds.includes(`${known.r},${known.c}`)) {
      gameState.dyingFrostfallBlessings.push({ ...known, shatterLife: 1.0 });
    }
  }
  gameState.knownFrostfallBlessings = (gameState.frostfallBlessings || []).map(b => ({ ...b }));

  if (gameState.frostVignette && gameState.frostVignette.life < gameState.frostVignette.maxLife) {
    const currentProgress = gameState.frostVignette.life / gameState.frostVignette.maxLife;
    if (currentProgress >= 0.75) {
      gameState.frostVignette.life += 3 * dtScale;
    } else {
      gameState.frostVignette.life += dtScale;
    }
    const progress = Math.min(1.0, gameState.frostVignette.life / gameState.frostVignette.maxLife);
    let alpha = 1.0;
    let innerRadiusMod = 0.8;
    if (progress < 0.25) {
      alpha = progress / 0.25;
      innerRadiusMod = 0.9 - (progress / 0.25) * 0.7;
    } else if (progress < 0.75) {
      alpha = 1.0;
      innerRadiusMod = 0.2;
    } else {
      alpha = 1 - ((progress - 0.75) / 0.25);
      innerRadiusMod = 0.2;
    }

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    const w = C.CANVAS_SIZE;
    const h = C.CANVAS_SIZE;
    const grad = ctx.createRadialGradient(w / 2, h / 2, w * innerRadiusMod * 0.5, w / 2, h / 2, w * 0.8);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(0.3, `rgba(220, 250, 255, ${alpha * 0.3})`);
    grad.addColorStop(0.6, `rgba(100, 180, 240, ${alpha * 0.65})`);
    grad.addColorStop(0.85, `rgba(20, 40, 70, ${alpha * 0.85})`);
    grad.addColorStop(1, `rgba(5, 10, 15, ${alpha * 1.0})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w / 2, h / 2);
    const maxSpikeGrowth = 1.0 - innerRadiusMod;
    [
      { width: 8, color: `rgba(150, 220, 255, ${alpha * 0.2})` },
      { width: 1, color: `rgba(220, 250, 255, ${alpha * 0.9})` }
    ].forEach(pass => {
      ctx.strokeStyle = pass.color;
      const spikes = gameState.frostVignette.spikes;
      const spikesLen = spikes.length;
      for (let si = 0; si < spikesLen; si++) {
        const spike = spikes[si];
        ctx.save();
        ctx.rotate(spike.angle);
        const edgeDist = w * 0.7;
        const currentLength = spike.length * maxSpikeGrowth * 1.5;
        ctx.lineWidth = spike.thickness * pass.width;
        ctx.beginPath();
        ctx.moveTo(edgeDist, 0);
        ctx.lineTo(edgeDist - currentLength, 0);
        const branchStart = edgeDist - currentLength * spike.branchPos;
        const bAnglesLen = spike.branchAngles.length;
        for (let bi = 0; bi < bAnglesLen; bi++) {
          const ba = spike.branchAngles[bi];
          ctx.moveTo(branchStart, 0);
          ctx.lineTo(branchStart - Math.cos(ba) * currentLength * 0.4, -Math.sin(ba) * currentLength * 0.4);
        }
        ctx.stroke();
        ctx.restore();
      }
    });
    ctx.restore();

    ctx.strokeStyle = `rgba(180, 240, 255, ${alpha * 0.4})`;
    ctx.lineWidth = 25;
    ctx.shadowColor = 'rgba(0, 0, 0, 1.0)';
    ctx.shadowBlur = 25;
    ctx.strokeRect(0, 0, w, h);
    ctx.restore();
  } else if (gameState.frostVignette) {
    gameState.frostVignette = null;
  }

  const dyingLen = gameState.dyingFrostfallBlessings.length;
  for (let i = dyingLen - 1; i >= 0; i--) {
    const dying = gameState.dyingFrostfallBlessings[i];
    dying.shatterLife -= 0.03;
    const targetX = dying.c * C.CELL_SIZE + C.CELL_SIZE / 2;
    const targetY = dying.r * C.CELL_SIZE + C.CELL_SIZE / 2;
    const radiusPx = dying.radius * C.CELL_SIZE;
    if (dying.shatterLife <= 0) {
      gameState.dyingFrostfallBlessings.splice(i, 1);
      for (let j = 0; j < 25; j++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 8 + 4;
        gameState.battleParticles.push({
          x: targetX + Math.cos(angle) * (radiusPx * 0.8),
          y: targetY + Math.sin(angle) * (radiusPx * 0.8),
          vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
          alpha: 1, radius: Math.random() * 3 + 2, color: '150,220,255'
        });
      }
      continue;
    }
    ctx.save();
    const expandRadius = radiusPx * (1 + (1 - dying.shatterLife) * 0.3);
    ctx.beginPath();
    ctx.arc(targetX, targetY, expandRadius, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(100, 200, 255, ${dying.shatterLife})`;
    ctx.shadowColor = 'rgba(100, 200, 255, 1.0)';
    ctx.shadowBlur = 20;
    ctx.lineWidth = 6 * dying.shatterLife;
    ctx.stroke();
    ctx.translate(targetX, targetY);
    const timeOffset = performance.now() * 0.005;
    ctx.rotate(timeOffset);
    const numRunes = 8;
    const runeRadius = expandRadius * 0.89;
    ctx.fillStyle = `rgba(100, 220, 255, ${dying.shatterLife})`;
    ctx.strokeStyle = `rgba(100, 220, 255, ${dying.shatterLife})`;
    ctx.lineWidth = 2.5 * dying.shatterLife;
    for (let j = 0; j < numRunes; j++) {
      ctx.save();
      ctx.rotate((j / numRunes) * Math.PI * 2);
      ctx.translate(runeRadius, 0);
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      switch (j % 4) {
        case 0: ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.moveTo(0, -10); ctx.lineTo(0, 10); ctx.stroke(); break;
        case 1: ctx.arc(0, -5, 4, 0, Math.PI * 2); ctx.moveTo(0, -1); ctx.lineTo(0, 8); ctx.moveTo(-5, 2); ctx.lineTo(5, 2); ctx.stroke(); break;
        case 2: ctx.moveTo(-7, 4); ctx.lineTo(7, 4); ctx.moveTo(-7, -2); ctx.bezierCurveTo(-3, -7, 3, 3, 7, -2); ctx.stroke(); break;
        case 3: ctx.moveTo(0, -6); ctx.lineTo(0, 5); ctx.arc(0, 5, 5, 0, Math.PI); ctx.moveTo(-5, -3); ctx.lineTo(5, -3); ctx.stroke(); break;
      }
      ctx.restore();
    }
    ctx.restore();
  }

  const blessingsLen = (gameState.frostfallBlessings || []).length;
  if (gameState.frostfallBlessings && blessingsLen > 0) {
    const pieces = gameState.pieces || [];
    const blessings = gameState.frostfallBlessings;
    for (let bi = 0; bi < blessingsLen; bi++) {
      const blessing = blessings[bi];
      const targetX = blessing.c * C.CELL_SIZE + C.CELL_SIZE / 2;
      const targetY = blessing.r * C.CELL_SIZE + C.CELL_SIZE / 2;
      const radiusPx = blessing.radius * C.CELL_SIZE;
      ctx.save();
      ctx.beginPath();
      ctx.arc(targetX, targetY, radiusPx, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(100, 200, 255, 0.05)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(targetX, targetY, radiusPx, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(100, 200, 255, 0.85)';
      ctx.shadowColor = 'rgba(100, 200, 255, 1.0)';
      ctx.shadowBlur = 15;
      ctx.lineWidth = 6;
      ctx.stroke();
      const innerRadius = radiusPx * 0.78;
      ctx.beginPath();
      ctx.arc(targetX, targetY, innerRadius, 0, Math.PI * 2);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.translate(targetX, targetY);
      const timeOffset = performance.now() * 0.0004;
      ctx.rotate(timeOffset);
      const numRunes = 8;
      const runeRadius = radiusPx * 0.89;
      ctx.fillStyle = 'rgba(100, 220, 255, 0.9)';
      ctx.strokeStyle = 'rgba(100, 220, 255, 0.9)';
      ctx.lineWidth = 2.5;
      for (let i = 0; i < numRunes; i++) {
        ctx.save();
        ctx.rotate((i / numRunes) * Math.PI * 2);
        ctx.translate(runeRadius, 0);
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        switch (i % 4) {
          case 0: ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.moveTo(0, -10); ctx.lineTo(0, 10); ctx.stroke(); break;
          case 1: ctx.arc(0, -5, 4, 0, Math.PI * 2); ctx.moveTo(0, -1); ctx.lineTo(0, 8); ctx.moveTo(-5, 2); ctx.lineTo(5, 2); ctx.stroke(); break;
          case 2: ctx.moveTo(-7, 4); ctx.lineTo(7, 4); ctx.moveTo(-7, -2); ctx.bezierCurveTo(-3, -7, 3, 3, 7, -2); ctx.stroke(); break;
          case 3: ctx.moveTo(0, -6); ctx.lineTo(0, 5); ctx.arc(0, 5, 5, 0, Math.PI); ctx.moveTo(-5, -3); ctx.lineTo(5, -3); ctx.stroke(); break;
        }
        ctx.restore();
      }
      ctx.restore();
      if (Math.random() < 0.4) {
        const angle = Math.random() * Math.PI * 2;
        const distance = Math.sqrt(Math.random()) * (radiusPx - C.CELL_SIZE * 0.3);
        gameState.frostfallShards.push({
          cx: targetX, cy: targetY, maxRadius: radiusPx,
          x: targetX + Math.cos(angle) * distance,
          y: targetY - C.CELL_SIZE * 1.2 - Math.random() * C.CELL_SIZE * 1.0,
          targetY: targetY + Math.sin(angle) * distance,
          vx: (Math.random() - 0.5) * 1.5,
          vy: Math.random() * 1.5 + 2.5,
          alpha: Math.random() * 0.3 + 0.7,
          size: Math.random() * 3 + 3,
          hitProcessed: false
        });
      }
    }
  }

  const shardsLen = (gameState.frostfallShards || []).length;
  for (let k = shardsLen - 1; k >= 0; k--) {
    const s = gameState.frostfallShards[k];
    s.x += s.vx;
    s.y += s.vy;
    if (s.vy > 0 && Math.hypot(s.x - s.cx, s.targetY - s.cy) > s.maxRadius - s.size) {
      s.vx *= -1;
      s.x += s.vx;
    }
    if (!s.hitProcessed && s.y >= s.targetY) {
      s.hitProcessed = true;
      const col = Math.floor(s.x / C.CELL_SIZE);
      const row = Math.floor(s.targetY / C.CELL_SIZE);
      const hitPiece = C.getPieceAt(row, col, gameState.pieces);
      const isInsideRadius = hitPiece ? Math.hypot(hitPiece.row - Math.floor(s.cy / C.CELL_SIZE), hitPiece.col - Math.floor(s.cx / C.CELL_SIZE)) <= s.maxRadius / C.CELL_SIZE : false;
      if (hitPiece && isInsideRadius) {
        s.vy = 0;
        s.vx = 0;
        s.isPieceHit = true;
        s.y -= Math.random() * C.CELL_SIZE * 0.6;
        if (hitPiece.team !== 'snow') {
          s.hitColor = '255, 255, 255';
          s.hitType = 'enemy';
          s.shatterOffsets = Array.from({ length: 4 }, () => ({
            dx: (Math.random() - 0.5) * 15,
            dy: (Math.random() - 0.5) * 15,
            flickerSpeed: Math.random() * 0.015 + 0.01
          }));
        } else {
          s.hitColor = '100, 255, 100';
          s.hitType = 'ally';
          s.starRotation = Math.random() * Math.PI;
        }
      } else {
        s.vy = 0;
        s.vx = 0;
      }
    }
    if (s.alpha <= 0) {
      gameState.frostfallShards.splice(k, 1);
      continue;
    }
    ctx.save();
    if (s.vy === 0) {
      if (s.isPieceHit) {
        s.alpha -= 0.04;
        if (s.hitType === 'enemy') {
          ctx.shadowColor = `rgba(${s.hitColor}, 1.0)`;
          ctx.shadowBlur = 12;
          const offsLen = s.shatterOffsets.length;
          for (let oi = 0; oi < offsLen; oi++) {
            const off = s.shatterOffsets[oi];
            off.dy -= 0.3;
            const flickerAlpha = Math.max(0, s.alpha * (0.7 + 0.5 * Math.sin(performance.now() * off.flickerSpeed)));
            ctx.fillStyle = `rgba(${s.hitColor}, ${flickerAlpha})`;
            ctx.beginPath();
            ctx.arc(s.x + off.dx, s.y + off.dy, s.size / 1.5, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          const starAlpha = s.alpha * 0.7;
          ctx.save();
          ctx.shadowColor = `rgba(${s.hitColor}, 1.0)`;
          ctx.shadowBlur = 10;
          ctx.fillStyle = `rgba(${s.hitColor}, ${starAlpha})`;
          ctx.translate(s.x, s.y);
          ctx.rotate(s.starRotation + performance.now() * 0.001);
          const spikes = 4;
          const outerRadius = s.size * 1.5;
          const innerRadius = s.size * 0.4;
          ctx.beginPath();
          for (let si = 0; si < spikes * 2; si++) {
            const radius = si % 2 === 0 ? outerRadius : innerRadius;
            const angle = (si * Math.PI) / spikes;
            if (si === 0) ctx.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
            else ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
          }
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      } else {
        s.alpha -= 0.0015;
        ctx.fillStyle = `rgba(255, 255, 255, ${s.alpha})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(performance.now() * 0.003 + s.size);
      ctx.fillStyle = `rgba(220, 245, 255, ${s.alpha})`;
      ctx.shadowColor = '#88ddff';
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.moveTo(0, -s.size * 1.4);
      ctx.lineTo(s.size * 0.35, -s.size * 0.35);
      ctx.lineTo(s.size * 1.4, 0);
      ctx.lineTo(s.size * 0.35, s.size * 0.35);
      ctx.lineTo(0, s.size * 1.4);
      ctx.lineTo(-s.size * 0.35, s.size * 0.35);
      ctx.lineTo(-s.size * 1.4, 0);
      ctx.lineTo(-s.size * 0.35, -s.size * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}

// SECTION: DRAW FROST LORD SHIELD
export function drawFrostLordShield(ctx, piece, gameState) {
  if (!piece || piece.key !== 'snowFrostLord') return;
  if (!piece.hasHelpFromAboveActive) return;
  const life = Math.min(1, ((piece.helpFromAboveActiveTurns || 1) / 3));
  const vis = getPieceVisualState ? getPieceVisualState(piece) : null;
  const cx = vis ? (vis.x + C.CELL_SIZE / 2 + vis.offsetX) : (piece.col * C.CELL_SIZE + C.CELL_SIZE / 2);
  const cy = vis ? (vis.y + C.CELL_SIZE / 2 + vis.offsetY) : (piece.row * C.CELL_SIZE + C.CELL_SIZE / 2);
  const sphereRadius = C.CELL_SIZE * 0.54;
  ctx.save();
  const sphereGrad = ctx.createRadialGradient(
    cx - sphereRadius * 0.32, cy - sphereRadius * 0.32, 0,
    cx, cy, sphereRadius
  );
  sphereGrad.addColorStop(0, `rgba(240, 249, 255, ${life * 0.18})`);
  sphereGrad.addColorStop(0.35, `rgba(186, 230, 253, ${life * 0.09})`);
  sphereGrad.addColorStop(0.7, `rgba(56, 189, 248, ${life * 0.03})`);
  sphereGrad.addColorStop(0.92, `rgba(14, 165, 233, ${life * 0.16})`);
  sphereGrad.addColorStop(1, `rgba(56, 189, 248, ${life * 0.55})`);
  ctx.fillStyle = sphereGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, sphereRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, sphereRadius, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(56, 189, 248, ${life * 0.88})`;
  ctx.shadowColor = 'rgba(56, 189, 248, 0.9)';
  ctx.shadowBlur = 16;
  ctx.lineWidth = 2.4 * life;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.restore();
}

// SECTION: SPAWN GUARDIAN SAVE
export function spawnGuardianSaveEffect(piece, gameState) {
  if (!piece) return;
  if (gameState.pieces) {
    const pieces = gameState.pieces;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      p.helpFromAboveVisualActive = false;
      p.helpFromAboveGlowMultiplier = 0.0;
    }
  }
  gameState.guardianAnimations = gameState.guardianAnimations || [];
  gameState.guardianAnimations.push({
    x: piece.col * C.CELL_SIZE + C.CELL_SIZE / 2,
    y: piece.row * C.CELL_SIZE + C.CELL_SIZE / 2,
    pieceId: piece.id,
    life: 1.0,
    rays: [],
    raysSpawned: false
  });
}

// SECTION: DRAW GUARDIAN SAVE ANIMATIONS
export function drawGuardianSaveAnimations(ctx, gameState) {
  if (!gameState.guardianAnimations) return;
  for (let i = gameState.guardianAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.guardianAnimations[i];
    anim.life -= 0.006;
    const cx = anim.x;
    const cy = anim.y;
    if (anim.life > 0.4) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const beamWidth = C.CELL_SIZE * 1.5;
      const beamAlpha = Math.min(1.0, (anim.life - 0.4) / 0.6);
      const coreGrad = ctx.createLinearGradient(cx - beamWidth / 2, 0, cx + beamWidth / 2, 0);
      coreGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
      coreGrad.addColorStop(0.5, `rgba(255, 245, 200, ${0.8 * beamAlpha})`);
      coreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = coreGrad;
      ctx.fillRect(cx - beamWidth, 0, beamWidth * 2, cy);
      const outerGrad = ctx.createLinearGradient(cx - beamWidth, 0, cx + beamWidth, 0);
      outerGrad.addColorStop(0, 'rgba(0, 240, 255, 0)');
      outerGrad.addColorStop(0.5, `rgba(0, 220, 255, ${0.4 * beamAlpha})`);
      outerGrad.addColorStop(1, 'rgba(0, 240, 255, 0)');
      ctx.fillStyle = outerGrad;
      ctx.fillRect(cx - beamWidth * 2, 0, beamWidth * 4, cy);
      const radialGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, C.CELL_SIZE * 1.8);
      radialGrad.addColorStop(0, `rgba(255, 255, 255, ${0.9 * beamAlpha})`);
      radialGrad.addColorStop(0.3, `rgba(0, 230, 255, ${0.6 * beamAlpha})`);
      radialGrad.addColorStop(0.7, `rgba(0, 150, 255, ${0.25 * beamAlpha})`);
      radialGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = radialGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, C.CELL_SIZE * 1.8, 0, Math.PI * 2);
      ctx.fill();
      if (Math.random() < 0.4) {
        anim.rays.push({
          type: 'spark',
          x: cx + (Math.random() - 0.5) * C.CELL_SIZE * 1.2,
          y: cy,
          vy: -(Math.random() * 1.5 + 1.0),
          alpha: 1.0,
          size: Math.random() * 3 + 2
        });
      }
      ctx.restore();
    }
    if (anim.life <= 0.4 && !anim.raysSpawned) {
      anim.raysSpawned = true;
    }
    let activeParticles = 0;
    const raysLen = anim.rays.length;
    for (let r = 0; r < raysLen; r++) {
      const ray = anim.rays[r];
      if (ray.type === 'spark') {
        ray.y += ray.vy;
        ray.alpha -= 0.02;
        if (ray.alpha > 0) {
          activeParticles++;
          ctx.fillStyle = `rgba(255, 235, 150, ${ray.alpha})`;
          ctx.beginPath();
          ctx.arc(ray.x, ray.y, ray.size, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (ray.type === 'projectile') {
        const targetPiece = gameState.pieces.find(p => p.id === ray.targetPieceId);
        if (targetPiece) {
          if (!ray.arrived) {
            ray.progress += ray.speed;
            if (ray.progress < 1.0) {
              activeParticles++;
              const vis = getPieceVisualState(targetPiece);
              const tx = vis.x + C.CELL_SIZE / 2 + vis.offsetX;
              const ty = vis.y + C.CELL_SIZE / 2 + vis.offsetY;
              const rx = cx + (tx - cx) * ray.progress;
              const ry = cy + (ty - cy) * ray.progress;
              ray.trail.push({ x: rx, y: ry });
              if (ray.trail.length > 8) ray.trail.shift();
              ctx.save();
              ctx.globalCompositeOperation = 'lighter';
              ctx.beginPath();
              if (ray.trail.length > 0) {
                ctx.moveTo(ray.trail[0].x, ray.trail[0].y);
                for (let ti = 1; ti < ray.trail.length; ti++) {
                  ctx.lineTo(ray.trail[ti].x, ray.trail[ti].y);
                }
              }
              ctx.strokeStyle = 'rgba(255, 220, 100, 0.6)';
              ctx.lineWidth = 3;
              ctx.stroke();
              ctx.shadowColor = '#ffd700';
              ctx.shadowBlur = 12;
              ctx.fillStyle = '#ffffff';
              ctx.beginPath();
              ctx.arc(rx, ry, 6, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            } else {
              ray.arrived = true;
              targetPiece.helpFromAboveVisualActive = true;
              targetPiece.helpFromAboveGlowMultiplier = 0.0;
              ctx.save();
              ctx.globalCompositeOperation = 'lighter';
              const vis = getPieceVisualState(targetPiece);
              const tx = vis.x + C.CELL_SIZE / 2 + vis.offsetX;
              const ty = vis.y + C.CELL_SIZE / 2 + vis.offsetY;
              const radialGrad = ctx.createRadialGradient(tx, ty, 0, tx, ty, C.CELL_SIZE * 0.8);
              radialGrad.addColorStop(0, 'rgba(255, 240, 150, 0.9)');
              radialGrad.addColorStop(0.5, 'rgba(255, 200, 50, 0.4)');
              radialGrad.addColorStop(1, 'rgba(255, 200, 50, 0)');
              ctx.fillStyle = radialGrad;
              ctx.beginPath();
              ctx.arc(tx, ty, C.CELL_SIZE * 0.8, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }
          }
        }
      }
    }
    if (anim.life <= 0 && activeParticles === 0) {
      gameState.guardianAnimations.splice(i, 1);
    }
  }
}
