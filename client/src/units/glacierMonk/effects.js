import * as C from '@shared/constants.js';

let chiOrbSpriteImg = null;
function getChiOrbSprite() {
  if (chiOrbSpriteImg || typeof Image === 'undefined') return chiOrbSpriteImg;
  const img = new Image();
  img.decoding = 'async';
  img.src = '/units/sprites/glacierMonk/projectile.webp';
  if (typeof img.decode === 'function') img.decode().catch(() => {});
  chiOrbSpriteImg = img;
  return chiOrbSpriteImg;
}

/**
 * Spawns a spinning Cryo-Chi Orb projectile from Glacier Monk to the target tile.
 */
export function spawnChiOrbAttackEffect(sourceRow, sourceCol, targetRow, targetCol, gameState, onImpact = null, delayMs = 0) {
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
    delayMs,
    progress: 0,
    speed: 0.055,
    onImpact,
    impacted: false
  });
}

export function drawChiOrbAnimations(ctx, gameState, dt = 16.67) {
  if (!gameState?.chiOrbAnimations?.length) return;
  const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));
  for (let i = gameState.chiOrbAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.chiOrbAnimations[i];
    if (anim.delayMs && anim.delayMs > 0) {
      anim.delayMs -= dt || 16.67;
      continue;
    }
    anim.progress = Math.min(1, anim.progress + anim.speed * dtScale);
    const t = anim.progress;
    const x = anim.startX + (anim.endX - anim.startX) * t;
    const y = anim.startY + (anim.endY - anim.startY) * t;
    const angle = Math.atan2(anim.endY - anim.startY, anim.endX - anim.startX);
    const spriteImg = getChiOrbSprite();

    ctx.save();
    ctx.translate(x, y);

    if (spriteImg && spriteImg.complete && spriteImg.naturalWidth > 0) {
      const frameIdx = Math.floor(t * 8) % 4;
      const cw = spriteImg.naturalWidth / 2;
      const ch = spriteImg.naturalHeight / 2;
      const sx = (frameIdx % 2) * cw;
      const sy = Math.floor(frameIdx / 2) * ch;
      const drawSize = C.CELL_SIZE * 0.42;

      ctx.rotate(angle);
      ctx.shadowColor = 'rgba(56, 189, 248, 0.85)';
      ctx.shadowBlur = gameState.lowDetail ? 4 : 14;
      ctx.drawImage(spriteImg, sx, sy, cw, ch, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
    } else {
      // Fallback canvas chi ring before sprite finishes decoding
      ctx.rotate(t * Math.PI * 6);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 1.4);
      ctx.stroke();

      const grad = ctx.createRadialGradient(0, 0, 1, 0, 0, 8);
      grad.addColorStop(0, '#f0f9ff');
      grad.addColorStop(0.6, '#7dd3fc');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill();
    }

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

/**
 * Spawns an expanding cryo-chi barrier ring when Counter-Stance is toggled.
 */
export function spawnCounterStanceEffect(row, col, gameState, active = true) {
  if (!gameState) return;
  gameState.counterStanceAnimations = gameState.counterStanceAnimations || [];
  gameState.counterStanceAnimations.push({
    x: (col + 0.5) * C.CELL_SIZE,
    y: (row + 0.5) * C.CELL_SIZE,
    active,
    progress: 0,
    speed: 0.03
  });
}

/**
 * Spawns a crisp cryo-chi counter-reflect arc from Glacier Monk / Chi Resonance defender back to attacker.
 */
export function spawnCounterReflectEffect(sourceRow, sourceCol, targetRow, targetCol, gameState, damage = 1.5) {
  if (!gameState) return;
  gameState.counterReflectAnimations = gameState.counterReflectAnimations || [];
  gameState.counterReflectAnimations.push({
    startX: (sourceCol + 0.5) * C.CELL_SIZE,
    startY: (sourceRow + 0.5) * C.CELL_SIZE,
    endX: (targetCol + 0.5) * C.CELL_SIZE,
    endY: (targetRow + 0.5) * C.CELL_SIZE,
    damage,
    progress: 0,
    speed: 0.04
  });
}

/**
 * Draws persistent Counter-Stance levitation mandalas and active toggle/reflect VFX.
 */
export function drawCounterStanceAnimations(ctx, gameState, dt = 16.67) {
  if (!ctx || !gameState) return;
  const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));
  const nowSec = typeof performance !== 'undefined' ? performance.now() * 0.001 : 0;

  // Persistent rotating cryo-chi barrier ring under levitating Glacier Monks
  for (const p of gameState.pieces || []) {
    if (!p || !p.isCounterStance || (typeof p.currentHp === 'number' && p.currentHp <= 0)) continue;
    const cx = (p.col + 0.5) * C.CELL_SIZE;
    const cy = (p.row + 0.5) * C.CELL_SIZE;
    const r = C.CELL_SIZE * 0.42;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(nowSec * 1.1);
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.72)';
    ctx.lineWidth = 2;
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 10;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.rotate(-nowSec * 2.2);
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.6)';
    ctx.lineWidth = 1.4;
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (r * 0.72), Math.sin(a) * (r * 0.72));
      ctx.lineTo(Math.cos(a) * (r * 0.98), Math.sin(a) * (r * 0.98));
      ctx.stroke();
    }
    ctx.restore();
  }

  // Toggle burst rings
  for (let i = (gameState.counterStanceAnimations?.length || 0) - 1; i >= 0; i--) {
    const anim = gameState.counterStanceAnimations[i];
    anim.progress = Math.min(1, anim.progress + anim.speed * dtScale);
    const t = anim.progress;
    const alpha = 1 - t;

    ctx.save();
    ctx.translate(anim.x, anim.y);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = anim.active ? '#7dd3fc' : '#94a3b8';
    ctx.lineWidth = 3 * alpha;
    ctx.beginPath();
    ctx.arc(0, 0, C.CELL_SIZE * (0.28 + t * 0.55), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    if (anim.progress >= 1) {
      gameState.counterStanceAnimations.splice(i, 1);
    }
  }

  // Counter-reflect shock arcs
  for (let i = (gameState.counterReflectAnimations?.length || 0) - 1; i >= 0; i--) {
    const anim = gameState.counterReflectAnimations[i];
    anim.progress = Math.min(1, anim.progress + anim.speed * dtScale);
    const t = anim.progress;
    const alpha = t < 0.4 ? 1 : Math.max(0, (1 - t) / 0.6);
    const curX = anim.startX + (anim.endX - anim.startX) * Math.min(1, t * 2);
    const curY = anim.startY + (anim.endY - anim.startY) * Math.min(1, t * 2);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#bae6fd';
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 12;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(anim.startX, anim.startY);
    const midX = (anim.startX + curX) / 2 + (Math.sin(t * 20) * 6);
    const midY = (anim.startY + curY) / 2 - 8;
    ctx.quadraticCurveTo(midX, midY, curX, curY);
    ctx.stroke();

    if (t >= 0.45) {
      const ringT = (t - 0.45) / 0.55;
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(anim.endX, anim.endY, C.CELL_SIZE * (0.15 + ringT * 0.42), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    if (anim.progress >= 1) {
      gameState.counterReflectAnimations.splice(i, 1);
    }
  }
}
