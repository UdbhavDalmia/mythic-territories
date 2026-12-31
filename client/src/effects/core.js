// SECTION: IMPORTS
import * as C from '@shared/constants.js';
import * as Particles from './particles.js';
import * as Shrine from './shrine.js';
import * as Terrain from './terrain.js';
import { spawnCastAnimation } from '../services/spriteAnimator.js';

// SECTION: MODULE STATE
let ctx, effectsCtx;
const legacyParticles = [];

// SECTION: CTX ACCESSORS
export function initEffects(mCtx, eCtx) {
  ctx = mCtx;
  effectsCtx = eCtx;
}

export function getCtx() {
  return ctx;
}

export function getEffectsCtx() {
  return effectsCtx;
}

// SECTION: PARTICLE / PROJECTILE DRAWING
export const drawAttackTexts = (gs, dt) => Particles.drawAttackTexts(ctx, gs, dt);
export const drawGroundEffectParticles = gs => Terrain.drawGroundEffectParticles(ctx, gs);
export const drawParticles = (gs, dt, options) => Particles.drawParticles(ctx, gs, dt, options);
export const drawProjectiles = (gs, dt) => Particles.drawProjectiles(ctx, gs, dt);
export const drawShockwaves = (gs, dt) => Particles.drawShockwaves(ctx, gs, dt);
export const initParticles = gs => Particles.initParticles(gs);
export const spawnBattleParticles = (...a) => Particles.spawnBattleParticles(...a);
export const drawShrineEffects = (gs, dt) => Shrine.drawShrineEffects(ctx, gs, dt);
export const drawShrineOverloadEffects = (gs, dt) => Shrine.drawShrineOverloadEffects(ctx, gs, dt);
export const updateShrineParticles = (charge, gs) => Shrine.updateShrineParticles(charge, gs);

// SECTION: LEGACY PARTICLES (shatter capture)
export function triggerShatterCapture(x, y, color) {
  if (legacyParticles.length > 240) {
    legacyParticles.splice(0, legacyParticles.length - 200);
  }
  for (let i = 0; i < 20; i++) {
    legacyParticles.push({
      x, y,
      vx: (Math.random() - 0.5) * 12,
      vy: (Math.random() - 0.5) * 12,
      life: 1,
      color,
      size: Math.random() * 6 + 2,
      rotation: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.2
    });
  }
}

export function clearLegacyParticles() {
  legacyParticles.length = 0;
}

// SECTION: STATUS ICONS
export function drawStatusIcons(ctxParam, piece, x, y) {
  const s = C.CELL_SIZE * 0.15;
  const cctx = ctxParam || ctx;
  if (!cctx) return;
  if (piece.isChilled || piece.frozen) {
    cctx.save();
    cctx.strokeStyle = '#00f2ff';
    cctx.lineWidth = 2;
    const cx = x - C.CELL_SIZE * 0.3, cy = y - C.CELL_SIZE * 0.2;
    for (let i = 0; i < 6; i++) {
      cctx.beginPath();
      cctx.moveTo(cx, cy);
      cctx.lineTo(cx + Math.cos(i * Math.PI / 3) * s, cy + Math.sin(i * Math.PI / 3) * s);
      cctx.stroke();
    }
    cctx.restore();
  }
}

// SECTION: LEGACY PARTICLE UPDATE & RENDER
export function updateEffects(dt = 16.67) {
  const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));
  for (let i = legacyParticles.length - 1; i >= 0; i--) {
    const p = legacyParticles[i];
    p.x += p.vx * dtScale;
    p.y += p.vy * dtScale;
    p.life -= 0.02 * dtScale;
    p.rotation += p.vr * dtScale;
    if (p.life <= 0) legacyParticles.splice(i, 1);
  }
}

export function renderEffects(ctxParam) {
  const c = ctxParam || ctx;
  if (!c || legacyParticles.length === 0) return;
  for (let i = 0; i < legacyParticles.length; i++) {
    const p = legacyParticles[i];
    c.save();
    c.globalAlpha = Math.max(0, p.life);
    c.translate(p.x, p.y);
    c.rotate(p.rotation);
    c.fillStyle = p.color;
    const half = p.size * 0.5;
    c.fillRect(-half, -half, p.size, p.size);
    c.restore();
  }
}

// SECTION: TERRAIN BLOCK DRAWING
export const drawGlacialWallBlock = (...a) => Terrain.drawGlacialWallBlock(...a);
export const drawBurningGroundBlock = (...a) => Terrain.drawBurningGroundBlock(...a);
export const drawSnareTrapBlock = (...a) => Terrain.drawSnareTrapBlock(...a);
export const drawMagmaShardsBlock = (...a) => Terrain.drawMagmaShardsBlock(...a);

// SECTION: ABILITY CAST FRAME ANIMATIONS
export { spawnCastAnimation };
