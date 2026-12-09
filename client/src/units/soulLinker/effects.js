import * as C from '@shared/constants.js';

function cellCenter(piece) {
  return {
    x: (piece.col + 0.5) * C.CELL_SIZE,
    y: (piece.row + 0.5) * C.CELL_SIZE
  };
}

function drawDiamondGlyph(ctx, x, y, r, rotation = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r * 0.65, 0);
  ctx.lineTo(0, r);
  ctx.lineTo(-r * 0.65, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawSigilRing(ctx, x, y, radius, time, primaryRgba, accentRgba, alpha = 1) {
  ctx.save();
  // Soft inner glow halo
  const grad = ctx.createRadialGradient(x, y, radius * 0.35, x, y, radius * 1.35);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(0.65, primaryRgba(0.16 * alpha));
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius * 1.35, 0, Math.PI * 2);
  ctx.fill();

  // Outer rotating segmented rune ring
  ctx.strokeStyle = primaryRgba(0.62 * alpha);
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const start = time * 0.9 + (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.arc(x, y, radius, start, start + Math.PI * 0.28);
    ctx.stroke();
  }

  // Inner counter-rotating ring
  ctx.strokeStyle = accentRgba(0.55 * alpha);
  ctx.lineWidth = 1.1;
  for (let i = 0; i < 3; i++) {
    const start = -time * 1.25 + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.74, start, start + Math.PI * 0.38);
    ctx.stroke();
  }

  // Orbiting diamond glyphs
  ctx.fillStyle = accentRgba(0.85 * alpha);
  for (let i = 0; i < 2; i++) {
    const angle = time * 1.4 + i * Math.PI;
    drawDiamondGlyph(
      ctx,
      x + Math.cos(angle) * radius,
      y + Math.sin(angle) * radius,
      3.2,
      angle + Math.PI / 4
    );
  }
  ctx.restore();
}

function drawSoulOrb(ctx, x, y, r, coreColor, glowColor, alpha = 1) {
  ctx.save();
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.8);
  g.addColorStop(0, `rgba(255, 255, 255, ${0.95 * alpha})`);
  g.addColorStop(0.35, coreColor(0.85 * alpha));
  g.addColorStop(1, glowColor(0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

const violet = (a) => `rgba(196, 181, 253, ${a})`;
const cyan = (a) => `rgba(103, 232, 249, ${a})`;
const rose = (a) => `rgba(244, 114, 182, ${a})`;
const deepViolet = (a) => `rgba(139, 92, 246, ${a})`;

export function spawnFateLinkCast(src, dst, gameState, caster = null) {
  if (!gameState.fateLinkAnimations) gameState.fateLinkAnimations = [];
  if (!src || !dst) return;

  const s = cellCenter(src);
  const d = cellCenter(dst);
  const c = caster ? cellCenter(caster) : null;

  const sparks = [];
  for (let i = 0; i < 16; i++) {
    const angle = (Math.PI * 2 * i) / 16 + (Math.random() - 0.5) * 0.3;
    const speed = 1.1 + Math.random() * 1.8;
    sparks.push({
      endpoint: i % 2 === 0 ? 'src' : 'dst',
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: 1.4 + Math.random() * 1.6,
      isCyan: i % 3 === 0
    });
  }

  gameState.fateLinkAnimations.push({
    sx: s.x,
    sy: s.y,
    dx: d.x,
    dy: d.y,
    cx: c ? c.x : null,
    cy: c ? c.y : null,
    sparks,
    ticks: 0,
    maxTicks: 64
  });
}

function drawPersistentFateLink(ctx, link, pieces, time) {
  if (link.duration !== undefined && link.duration <= 0) return;
  const src = pieces.find(
    (p) => p.id === link.sourceId && (typeof p.currentHp !== 'number' || p.currentHp > 0)
  );
  const dst = pieces.find(
    (p) => p.id === link.targetId && (typeof p.currentHp !== 'number' || p.currentHp > 0)
  );
  if (!src || !dst) return;

  const s = cellCenter(src);
  const d = cellCenter(dst);
  const dx = d.x - s.x;
  const dy = d.y - s.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const pulse = 0.8 + 0.2 * Math.sin(time * 2.2);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Soft outer arcane beam aura
  const beamGrad = ctx.createLinearGradient(s.x, s.y, d.x, d.y);
  beamGrad.addColorStop(0, cyan(0.22 * pulse));
  beamGrad.addColorStop(0.5, deepViolet(0.28 * pulse));
  beamGrad.addColorStop(1, rose(0.22 * pulse));
  ctx.strokeStyle = beamGrad;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(s.x, s.y);
  ctx.lineTo(d.x, d.y);
  ctx.stroke();

  // Inner luminous soul filament
  ctx.strokeStyle = violet(0.45 * pulse);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(s.x, s.y);
  ctx.lineTo(d.x, d.y);
  ctx.stroke();

  // Twin braided helical energy strands
  const steps = 22;
  const strandDefs = [
    { phase: 0, color: cyan(0.62 * pulse), ampScale: 5.2 },
    { phase: Math.PI, color: rose(0.55 * pulse), ampScale: 5.2 }
  ];
  for (const strand of strandDefs) {
    ctx.strokeStyle = strand.color;
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const amp = Math.sin(t * Math.PI) * strand.ampScale * Math.sin(t * Math.PI * 3.5 - time * 2.1 + strand.phase);
      const px = s.x + dx * t + nx * amp;
      const py = s.y + dy * t + ny * amp;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Bidirectional travelling soul motes
  for (let m = 0; m < 3; m++) {
    const dir = m % 2 === 0 ? 1 : -1;
    const rawT = (time * 0.42 + m * 0.33) % 1;
    const t = dir === 1 ? rawT : 1 - rawT;
    const wave = Math.sin(t * Math.PI) * 3.5 * Math.sin(t * Math.PI * 3.5 - time * 2.1 + (dir === 1 ? 0 : Math.PI));
    const mx = s.x + dx * t + nx * wave;
    const my = s.y + dy * t + ny * wave;
    drawSoulOrb(ctx, mx, my, 2.4, dir === 1 ? cyan : rose, deepViolet, 0.9);
  }

  // Center resonance knot
  const midX = s.x + dx * 0.5;
  const midY = s.y + dy * 0.5;
  ctx.fillStyle = violet(0.75 * pulse);
  drawDiamondGlyph(ctx, midX, midY, 4.2 + Math.sin(time * 3) * 0.8, time * 1.1);

  // Rotating arcane sigil halos around both linked units
  const ringR = C.CELL_SIZE * 0.34;
  drawSigilRing(ctx, s.x, s.y, ringR, time, violet, cyan, 0.88);
  drawSigilRing(ctx, d.x, d.y, ringR, -time, violet, rose, 0.88);

  ctx.restore();
}

function drawFateLinkCastBurst(ctx, anim) {
  const extendProgress = Math.min(anim.ticks / 16, 1);
  const fadeAlpha = Math.max(0, 1 - Math.max(0, anim.ticks - 20) / (anim.maxTicks - 20));
  if (fadeAlpha <= 0) return false;

  const ex = anim.sx + (anim.dx - anim.sx) * extendProgress;
  const ey = anim.sy + (anim.dy - anim.sy) * extendProgress;
  const dx = ex - anim.sx;
  const dy = ey - anim.sy;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Caster-to-target soul-weaving arcs during initial cast
  if (anim.cx !== null && anim.cy !== null) {
    const weaveAlpha = Math.max(0, 1 - anim.ticks / 34) * fadeAlpha;
    if (weaveAlpha > 0.02) {
      const weaveProg = Math.min(anim.ticks / 12, 1);
      for (const [tx, ty, color] of [
        [anim.sx, anim.sy, cyan],
        [anim.dx, anim.dy, rose]
      ]) {
        const curX = anim.cx + (tx - anim.cx) * weaveProg;
        const curY = anim.cy + (ty - anim.cy) * weaveProg;
        const ctrlX = (anim.cx + curX) * 0.5 + (ty - anim.cy) * 0.22;
        const ctrlY = (anim.cy + curY) * 0.5 - (tx - anim.cx) * 0.22;
        ctx.strokeStyle = color(0.7 * weaveAlpha);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(anim.cx, anim.cy);
        ctx.quadraticCurveTo(ctrlX, ctrlY, curX, curY);
        ctx.stroke();
      }
      drawSigilRing(ctx, anim.cx, anim.cy, C.CELL_SIZE * 0.36, anim.ticks * 0.14, violet, cyan, weaveAlpha);
    }
  }

  // Intense outer glow beam + bright core
  ctx.strokeStyle = deepViolet(0.42 * fadeAlpha);
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(anim.sx, anim.sy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  ctx.strokeStyle = `rgba(255, 255, 255, ${0.72 * fadeAlpha})`;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(anim.sx, anim.sy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Twin high-energy helical strands
  const steps = 24;
  for (const [phase, color] of [
    [0, cyan],
    [Math.PI, rose]
  ]) {
    ctx.strokeStyle = color(0.9 * fadeAlpha);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const amp = Math.sin(t * Math.PI) * 8 * Math.sin(t * Math.PI * 3.5 - anim.ticks * 0.32 + phase);
      const px = anim.sx + dx * t + nx * amp;
      const py = anim.sy + dy * t + ny * amp;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Travelling burst orb streaking along the beam
  const orbT = (anim.ticks * 0.085) % 1;
  drawSoulOrb(ctx, anim.sx + dx * orbT, anim.sy + dy * orbT, 4.2, violet, cyan, fadeAlpha);

  // Expanding shockwave rings + spark bursts at endpoints
  const ringR = C.CELL_SIZE * (0.28 + Math.sin(anim.ticks * 0.22) * 0.06);
  const shockR = C.CELL_SIZE * (0.2 + extendProgress * 0.34);
  drawSigilRing(ctx, anim.sx, anim.sy, ringR, anim.ticks * 0.15, violet, cyan, fadeAlpha);

  ctx.strokeStyle = cyan(0.55 * fadeAlpha);
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(anim.sx, anim.sy, shockR, 0, Math.PI * 2);
  ctx.stroke();

  if (extendProgress >= 0.85) {
    const impactAge = Math.max(0, anim.ticks - 13);
    const impactShockR = C.CELL_SIZE * (0.2 + Math.min(impactAge / 18, 1) * 0.38);
    drawSigilRing(ctx, anim.dx, anim.dy, ringR, -anim.ticks * 0.15, violet, rose, fadeAlpha);
    ctx.strokeStyle = rose(0.55 * fadeAlpha);
    ctx.beginPath();
    ctx.arc(anim.dx, anim.dy, impactShockR, 0, Math.PI * 2);
    ctx.stroke();

    // Radial endpoint sparks
    for (const sp of anim.sparks || []) {
      const bx = sp.endpoint === 'src' ? anim.sx : anim.dx;
      const by = sp.endpoint === 'src' ? anim.sy : anim.dy;
      const px = bx + sp.vx * impactAge;
      const py = by + sp.vy * impactAge;
      ctx.fillStyle = (sp.isCyan ? cyan : violet)(0.85 * fadeAlpha);
      ctx.beginPath();
      ctx.arc(px, py, sp.size * fadeAlpha, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
  return true;
}

export function drawFateLinkAnimations(ctx, gameState) {
  if (Array.isArray(gameState?.fateLinks) && Array.isArray(gameState?.pieces)) {
    const now = performance.now() * 0.0025;
    for (const link of gameState.fateLinks) {
      drawPersistentFateLink(ctx, link, gameState.pieces, now);
    }
  }

  if (!gameState.fateLinkAnimations) return;
  for (let i = gameState.fateLinkAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.fateLinkAnimations[i];
    anim.ticks++;
    if (!drawFateLinkCastBurst(ctx, anim)) {
      gameState.fateLinkAnimations.splice(i, 1);
    }
  }
}
