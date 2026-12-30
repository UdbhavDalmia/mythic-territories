import { boardFor } from '@shared/modes/battleConfig.js';
// SECTION: IMPORTS
import * as C from '@shared/constants.js';
import { computePowerDiagram, isPointInPolygon } from '@shared/voronoi.js';
import { getPieceMoveRadius, getPieceAttackRadius, attackLimit } from '@shared/utils.js';
import { getPushbackDistance } from '@shared/combatHelpers.js';
import * as Effects from '@/effects';
import { drawCastAnimations } from '../services/spriteAnimator.js';
import { drawAllShrineEffects } from '../effects/shrineEffects.js';

// SECTION: TERRITORY POINT TEST (bbox-cached polygon hit test)
export function isPointInTeamTerritory(px, py, cells, CS) {
  if (!cells || cells.length === 0) return false;
  const gx = px / CS;
  const gy = py / CS;
  const cellsLen = cells.length;
  for (let c = 0; c < cellsLen; c++) {
    const cell = cells[c];
    const dx = gx - cell.center.x;
    const dy = gy - cell.center.y;
    const maxR = (cell.radius || 2.5) * 1.05;
    if (dx * dx + dy * dy > maxR * maxR) continue;

    if (!cell._bbox && cell.polygon && cell.polygon.length >= 3) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      const poly = cell.polygon;
      const polyLen = poly.length;
      for (let p = 0; p < polyLen; p++) {
        const pt = poly[p];
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
      }
      cell._bbox = { minX, maxX, minY, maxY };
    }
    if (cell._bbox) {
      if (gx < cell._bbox.minX || gx > cell._bbox.maxX || gy < cell._bbox.minY || gy > cell._bbox.maxY) {
        continue;
      }
    }

    if (cell.polygon && cell.polygon.length >= 3 && isPointInPolygon(gx, gy, cell.polygon)) {
      return true;
    }
  }
  return false;
}

// SECTION: SPRITE & GRADIENT CACHES
export const craterCache = new Map();
let lastRecordedCS = null;

const ambientSpriteCache = {};
function getAmbientParticleSprite(kind, coreColor, glowColor) {
  if (typeof document === 'undefined') return null;
  if (ambientSpriteCache[kind]) return ambientSpriteCache[kind];
  const size = 24;
  const half = size / 2;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const sCtx = c.getContext('2d');
  if (!sCtx) return null;
  const grad = sCtx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, coreColor);
  grad.addColorStop(0.38, glowColor);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, size, size);
  ambientSpriteCache[kind] = c;
  return c;
}

const reticleGradCache = new Map();
function getCachedRadialGrad(ctx, key, x0, y0, r0, x1, y1, r1, stops) {
  let grad = reticleGradCache.get(key);
  if (!grad) {
    grad = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
    const stopsLen = stops.length;
    for (let i = 0; i < stopsLen; i++) {
      grad.addColorStop(stops[i][0], stops[i][1]);
    }
    if (reticleGradCache.size > 64) reticleGradCache.clear();
    reticleGradCache.set(key, grad);
  }
  return grad;
}

// SECTION: CACHE INVALIDATION
export function clearCraterCache() {
  craterCache.clear();
}

// SECTION: DPR CANVAS SCALING
export function ensureCanvasDPR(canvas, logicalSize = C.CANVAS_SIZE, maxDpr = 2) {
  if (!canvas || typeof window === 'undefined') return 1;
  const dpr = Math.min(maxDpr, Math.max(1, window.devicePixelRatio || 1));
  const target = Math.round(logicalSize * dpr);
  if (canvas.width !== target || canvas.height !== target) {
    canvas.width = target;
    canvas.height = target;
  }
  const ctx = canvas.getContext('2d');
  if (ctx && typeof ctx.setTransform === 'function') {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  return dpr;
}

// SECTION: TERRITORY LAYER RENDERER
export function renderTerritoryLayer(bgCtx, currentGs, isAshLocal, arg4, arg5, arg6, arg7) {
  let CS, terrCacheRef, terrKeyRef, gradCache;
  if (typeof arg4 === 'number') {
    CS = arg4;
    terrCacheRef = arg5;
    terrKeyRef = arg6;
    gradCache = arg7;
  } else {
    terrKeyRef = arg4;
    terrCacheRef = arg5;
    CS = typeof arg7 === 'number' ? arg7 : (typeof arg6 === 'number' ? arg6 : 70);
    gradCache = null;
  }
  if (!terrKeyRef) terrKeyRef = { current: null };
  if (!terrCacheRef) terrCacheRef = { current: null };
  if (!CS) CS = 70;

  if (lastRecordedCS !== null && lastRecordedCS !== CS) {
    craterCache.clear();
  }
  lastRecordedCS = CS;

  if (!bgCtx) return;
  bgCtx.save();
  if (isAshLocal) {
    bgCtx.translate(C.CANVAS_SIZE, C.CANVAS_SIZE);
    bgCtx.rotate(Math.PI);
  }

  const pieces = currentGs?.pieces || [];
  const piecesKey = currentGs?._piecesKey || (currentGs ? (currentGs._piecesKey = buildPiecesKey(pieces)) : '');
  const st = currentGs?.specialTerrains;
  let terrainKey = '';
  if (st && st.length > 0) {
    const stLen = st.length;
    for (let ti = 0; ti < stLen; ti++) {
      const t = st[ti];
      terrainKey += (ti > 0 ? ';' : '') + t.type + ':' + t.row + ',' + t.col;
    }
  }
  const newKey = `${piecesKey}_${currentGs?.gameStarted ? 1 : 0}_${isAshLocal ? 1 : 0}_${terrainKey}`;

  if (newKey !== terrKeyRef.current || !terrCacheRef.current) {
    terrKeyRef.current = newKey;
    if (!terrCacheRef.current && typeof document !== 'undefined') {
      terrCacheRef.current = document.createElement('canvas');
      terrCacheRef.current.width = C.CANVAS_SIZE;
      terrCacheRef.current.height = C.CANVAS_SIZE;
    }
    if (terrCacheRef.current) {
      const tCtx = terrCacheRef.current.getContext('2d');
      tCtx.clearRect(0, 0, C.CANVAS_SIZE, C.CANVAS_SIZE);

      const voronoi = currentGs?.voronoiData || computePowerDiagram(pieces, undefined, currentGs);
      if (currentGs) currentGs.voronoiData = voronoi;

      const cells = voronoi.cells || [];
      const cellsLen = cells.length;
      for (let i = 0; i < cellsLen; i++) {
        const cell = cells[i];
        const poly = (cell.renderPolygon && cell.renderPolygon.length >= 3) ? cell.renderPolygon : cell.polygon;
        if (!poly || poly.length < 3) continue;

        tCtx.beginPath();
        tCtx.moveTo(poly[0].x * CS, poly[0].y * CS);
        for (let k = 1; k < poly.length; k++) {
          tCtx.lineTo(poly[k].x * CS, poly[k].y * CS);
        }
        tCtx.closePath();

        const cx = cell.center.x * CS;
        const cy = cell.center.y * CS;
        const radiusPx = (cell.radius || 2.0) * CS;

        const gradKey = `${cell.team}_${Math.round(cx)}_${Math.round(cy)}_${Math.round(radiusPx)}`;
        let grad = gradCache && typeof gradCache.get === 'function' ? gradCache.get(gradKey) : null;
        if (!grad) {
          grad = tCtx.createRadialGradient(cx, cy, CS * 0.1, cx, cy, radiusPx);
          if (cell.team === 'snow') {
            grad.addColorStop(0, 'rgba(4, 28, 48, 0.84)');
            grad.addColorStop(0.3, 'rgba(2, 68, 108, 0.52)');
            grad.addColorStop(0.65, 'rgba(7, 112, 160, 0.22)');
            grad.addColorStop(0.85, 'rgba(14, 165, 233, 0.07)');
            grad.addColorStop(1, 'rgba(2, 132, 199, 0.0)');
          } else {
            grad.addColorStop(0, 'rgba(32, 6, 5, 0.88)');
            grad.addColorStop(0.3, 'rgba(105, 18, 18, 0.54)');
            grad.addColorStop(0.65, 'rgba(165, 28, 28, 0.22)');
            grad.addColorStop(0.85, 'rgba(220, 38, 38, 0.07)');
            grad.addColorStop(1, 'rgba(185, 28, 28, 0.0)');
          }
          if (gradCache && typeof gradCache.set === 'function') {
            if (gradCache.size >= 128) {
              const oldestKey = gradCache.keys().next().value;
              if (oldestKey !== undefined) gradCache.delete(oldestKey);
            }
            gradCache.set(gradKey, grad);
          }
        }

        tCtx.fillStyle = grad;
        tCtx.fill();
      }
    }
  }

  if (terrCacheRef.current) {
    bgCtx.drawImage(terrCacheRef.current, 0, 0);
  }
  drawDeathMeteors(bgCtx, currentGs, CS);
  drawSpecialTerrains(bgCtx, currentGs, CS, craterCache);
  bgCtx.restore();
}

function buildPiecesKey(pieces) {
  const piecesLen = pieces.length;
  const parts = new Array(piecesLen);
  for (let i = 0; i < piecesLen; i++) {
    const p = pieces[i];
    parts[i] = `${p.id}:${Number(p.col).toFixed(2)},${Number(p.row).toFixed(2)},${p.currentHp},${p.isVeteran ? 1 : 0}`;
  }
  return parts.join('|');
}

function drawDeathMeteors(ctx, gs, CS) {
  const meteors = gs.deathMeteors;
  if (!meteors || meteors.length === 0) return;
  const meteorsLen = meteors.length;
  for (let i = 0; i < meteorsLen; i++) {
    const m = meteors[i];
    const radius = 2;
    const dur = m.duration !== undefined ? m.duration : 6;
    const decay = Math.max(0.2, dur / 6);
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        const dist = Math.sqrt(dr * dr + dc * dc);
        if (dist > radius) continue;
        const tr = m.r + dr;
        const tc = m.c + dc;
        if (tr < 0 || tr >= 10 || tc < 0 || tc >= 10) continue;
        const alpha = Math.max(0.08, (0.65 - dist * 0.16) * decay);
        ctx.save();
        ctx.fillStyle = `rgba(30, 8, 2, ${alpha * 0.85})`;
        ctx.fillRect(tc * CS, tr * CS, CS, CS);
        ctx.strokeStyle = `rgba(255, 60, 0, ${alpha * 0.7})`;
        ctx.lineWidth = 1.5;
        const cx = (tc + 0.5) * CS;
        const cy = (tr + 0.5) * CS;
        for (let si = 0; si < 3; si++) {
          const ang = (si / 3) * Math.PI * 2 + (tc * 1.3 + tr * 0.7);
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * 4, cy + Math.sin(ang) * 4);
          ctx.lineTo(cx + Math.cos(ang) * (CS * 0.42), cy + Math.sin(ang) * (CS * 0.42));
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }
}

function drawSpecialTerrains(ctx, gs, CS, craterCache) {
  const terrains = gs.specialTerrains;
  if (!terrains || terrains.length === 0) return;
  const terrainsLen = terrains.length;
  for (let i = 0; i < terrainsLen; i++) {
    const t = terrains[i];
    const cx = (t.col + 0.5) * CS;
    const cy = (t.row + 0.5) * CS;
    const x = t.col * CS;
    const y = t.row * CS;

    if (t.type === 'crater') {
      const seed = (Math.round(t.row) * 73 + Math.round(t.col) * 179);
      const craterKey = `${t.row},${t.col}_${CS}`;
      let offscreenCrater = craterCache.get(craterKey);

      if (!offscreenCrater && typeof document !== 'undefined') {
        offscreenCrater = document.createElement('canvas');
        offscreenCrater.width = CS * 2;
        offscreenCrater.height = CS * 2;
        const cCtx = offscreenCrater.getContext('2d');
        const ocx = CS;
        const ocy = CS;

        const rnd = (i) => {
          const s = Math.sin(seed * 9.1 + i * 13.37) * 43758.5453;
          return s - Math.floor(s);
        };

        const numDebris = 14;
        for (let d = 0; d < numDebris; d++) {
          const dw = CS * (0.28 + rnd(d * 2) * 0.38);
          const dh = CS * (0.28 + rnd(d * 2 + 1) * 0.38);
          const ox = (rnd(d * 3) - 0.5) * CS * 0.88;
          const oy = (rnd(d * 3 + 1) - 0.5) * CS * 0.88;
          const shade = Math.floor(10 + rnd(d) * 15);
          cCtx.fillStyle = `rgba(${shade}, ${Math.floor(shade * 0.38)}, ${Math.floor(shade * 0.18)}, 0.88)`;
          cCtx.fillRect(ocx + ox - dw / 2, ocy + oy - dh / 2, dw, dh);
        }

        const numBlocks = 14;
        for (let b = 0; b < numBlocks; b++) {
          const angle = (b / numBlocks) * Math.PI * 2 + (rnd(b) - 0.5) * 0.28;
          const dist = CS * (0.20 + rnd(b * 4) * 0.20);
          const bx = ocx + Math.cos(angle) * dist;
          const by = ocy + Math.sin(angle) * dist;
          const bw = CS * (0.26 + rnd(b * 5) * 0.22);
          const bh = CS * (0.24 + rnd(b * 5 + 1) * 0.22);

          const tone = Math.floor(4 + rnd(b * 3) * 8);
          cCtx.fillStyle = `rgb(${tone}, ${Math.floor(tone * 0.5)}, ${Math.floor(tone * 0.3)})`;
          cCtx.fillRect(bx - bw / 2, by - bh / 2, bw, bh);

          cCtx.fillStyle = 'rgba(0, 0, 0, 0.7)';
          cCtx.fillRect(bx - bw / 2, by + bh / 2 - 2, bw, 2);
          cCtx.fillRect(bx + bw / 2 - 2, by - bh / 2, 2, bh);
        }

        const pitW = CS * 0.52;
        const pitH = CS * 0.48;
        cCtx.fillStyle = '#050201';
        cCtx.fillRect(ocx - pitW / 2, ocy - pitH / 2, pitW, pitH);

        const innerPitW = CS * 0.36;
        const innerPitH = CS * 0.32;
        cCtx.fillStyle = '#010000';
        cCtx.fillRect(ocx - innerPitW / 2, ocy - innerPitH / 2, innerPitW, innerPitH);

        craterCache.set(craterKey, offscreenCrater);
      }

      ctx.save();
      if (offscreenCrater) {
        ctx.drawImage(offscreenCrater, cx - CS, cy - CS);
      }

      const pulse = 0.85 + 0.15 * Math.sin(performance.now() * 0.003 + seed);
      const magmaW = CS * 0.22;
      const magmaH = CS * 0.20;

      ctx.save();
      ctx.fillStyle = `rgba(255, 60, 0, ${pulse * 0.28})`;
      ctx.fillRect(cx - magmaW * 0.8, cy - magmaH * 0.8, magmaW * 1.6, magmaH * 1.6);

      ctx.fillStyle = `rgba(220, 50, 0, ${pulse * 0.9})`;
      ctx.fillRect(cx - magmaW / 2, cy - magmaH / 2, magmaW, magmaH);

      ctx.fillStyle = `rgba(255, 160, 30, ${pulse * 0.95})`;
      ctx.fillRect(cx - magmaW * 0.3, cy - magmaH * 0.3, magmaW * 0.6, magmaH * 0.6);

      ctx.fillStyle = `rgba(255, 240, 180, ${pulse})`;
      ctx.fillRect(cx - magmaW * 0.12, cy - magmaH * 0.12, magmaW * 0.24, magmaH * 0.24);
      ctx.restore();

      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.restore();
    } else if (t.type === 'magmaShards') {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 60, 0, 0.25)';
      ctx.fillRect(x, y, CS, CS);
      ctx.strokeStyle = 'rgba(255, 120, 0, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 2, y + 2, CS - 4, CS - 4);
      ctx.restore();
    }
  }
}

// SECTION: RETICLE ANIMATION
const _reticleTransition = {
  pieceId: null,
  currentRadius: null,
  lastTime: 0
};

function getAnimatedReticleRadius(pieceId, targetRadiusPx) {
  const now = performance.now();
  if (_reticleTransition.pieceId !== pieceId || _reticleTransition.currentRadius === null) {
    _reticleTransition.pieceId = pieceId;
    _reticleTransition.currentRadius = targetRadiusPx;
    _reticleTransition.lastTime = now;
    return targetRadiusPx;
  }
  const dt = Math.min(0.1, Math.max(0, (now - _reticleTransition.lastTime) / 1000));
  _reticleTransition.lastTime = now;
  const factor = Math.min(1, dt * 14);
  _reticleTransition.currentRadius += (targetRadiusPx - _reticleTransition.currentRadius) * factor;
  if (Math.abs(targetRadiusPx - _reticleTransition.currentRadius) < 0.5) {
    _reticleTransition.currentRadius = targetRadiusPx;
  }
  return _reticleTransition.currentRadius;
}

// SECTION: INTERACTIVE RETICLES RENDERER
export function renderInteractiveReticles(ctx, currentGs, isAshLocal, CS, mousePos, hoveredAbilityKey) {
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';

  // Draw Shrine Circle
  const shrineCx = (boardFor(currentGs).center + 0.5) * CS;
  const shrineCy = shrineCx;
  const shrineRadius = CS * 1.0;
  ctx.save();
  if (currentGs.shrineIsOverloaded) {
    ctx.strokeStyle = `rgba(255, 30, 30, ${0.7 + 0.3 * Math.sin(performance.now() * 0.01)})`;
    ctx.lineWidth = 4;
    ctx.shadowColor = 'red';
    ctx.shadowBlur = 8;
  } else if (currentGs.shrineChargeLevel > 0) {
    ctx.strokeStyle = `rgba(186, 85, 211, ${0.7 + 0.3 * Math.sin(performance.now() * 0.005)})`;
    ctx.lineWidth = 4;
    ctx.shadowColor = 'mediumpurple';
    ctx.shadowBlur = 6;
  } else {
    ctx.strokeStyle = 'rgba(192, 132, 252, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.shadowColor = 'rgba(192, 132, 252, 0.4)';
    ctx.shadowBlur = 3;
  }
  ctx.beginPath();
  ctx.arc(shrineCx, shrineCy, shrineRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Draw Glacial Wall 3-point targeting
  if (
    currentGs.selectedPiece &&
    (currentGs.currentState === 'WALL_PLACEMENT_FIRST' ||
      currentGs.currentState === 'WALL_PLACEMENT_SECOND' ||
      currentGs.currentState === 'WALL_PLACEMENT_THIRD')
  ) {
    renderWallReticle(ctx, currentGs, CS);
  }

  // Draw Selected Piece Movement
  if (currentGs.selectedPiece &&
    currentGs.currentState !== 'ABILITY_TARGETING' &&
    currentGs.currentState !== 'WALL_PLACEMENT_FIRST' &&
    currentGs.currentState !== 'WALL_PLACEMENT_SECOND' &&
    currentGs.currentState !== 'WALL_PLACEMENT_THIRD') {
    renderMoveReticle(ctx, currentGs, CS, mousePos);
  }

  // Valid Ability Usage Circle & Vector Targeting Reticles
  const activeHoveredAbility = hoveredAbilityKey;
  const isWallPlacement =
    currentGs.currentState === 'WALL_PLACEMENT_FIRST' ||
    currentGs.currentState === 'WALL_PLACEMENT_SECOND' ||
    currentGs.currentState === 'WALL_PLACEMENT_THIRD';
  const isAbilityActive = !isWallPlacement && currentGs.currentState === 'ABILITY_TARGETING' && currentGs.selectedPiece;

  if (isAbilityActive) {
    renderAbilityReticle(ctx, currentGs, CS, mousePos, activeHoveredAbility);
  }

  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
}

function renderWallReticle(ctx, gs, CS) {
  const selP = gs.selectedPiece;
  const pts = gs.wallPoints || [];
  let anchor = null;
  if (gs.currentState === 'WALL_PLACEMENT_FIRST') {
    anchor = { row: selP.row, col: selP.col };
  } else if (gs.currentState === 'WALL_PLACEMENT_SECOND' && pts[0]) {
    anchor = pts[0];
  } else if (gs.currentState === 'WALL_PLACEMENT_THIRD' && pts[1]) {
    anchor = pts[1];
  }

  if (!anchor) return;

  ctx.save();
  const ax = (anchor.col + 0.5) * CS;
  const ay = (anchor.row + 0.5) * CS;
  const targetRadiusPx = 1.5 * CS;
  const radiusPx = gs.currentState === 'WALL_PLACEMENT_FIRST'
    ? getAnimatedReticleRadius(selP.id, targetRadiusPx)
    : targetRadiusPx;

  ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.9)';
  ctx.lineWidth = 2;
  if (gs.currentState === 'WALL_PLACEMENT_THIRD' && pts[0] && pts[1]) {
    const theta = Math.atan2(pts[1].row - pts[0].row, pts[1].col - pts[0].col);
    const minR = 0.35 * CS;
    ctx.beginPath();
    ctx.arc(ax, ay, radiusPx, theta - Math.PI / 2, theta + Math.PI / 2);
    ctx.arc(ax, ay, minR, theta + Math.PI / 2, theta - Math.PI / 2, true);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(ax, ay, radiusPx, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  if (pts.length > 0) {
    ctx.strokeStyle = 'rgba(224, 247, 255, 0.9)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const ptsLen = pts.length;
    for (let i = 0; i < ptsLen; i++) {
      const pt = pts[i];
      const px = (pt.col + 0.5) * CS;
      const py = (pt.row + 0.5) * CS;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    for (let i = 0; i < ptsLen; i++) {
      const pt = pts[i];
      ctx.fillStyle = 'rgba(125, 211, 252, 0.95)';
      ctx.beginPath();
      ctx.arc((pt.col + 0.5) * CS, (pt.row + 0.5) * CS, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function renderMoveReticle(ctx, gs, CS, mousePos) {
  const selP = gs.selectedPiece;
  const selCenterC = selP.col + 0.5;
  const selCenterR = selP.row + 0.5;
  const selCx = selCenterC * CS;
  const selCy = selCenterR * CS;
  const maxRadius = (typeof getPieceMoveRadius === 'function') ? getPieceMoveRadius(selP, gs) : (selP.agility || 2);
  const attackRadius = (typeof getPieceAttackRadius === 'function') ? getPieceAttackRadius(selP, gs) : maxRadius;
  const moveRadiusPx = getAnimatedReticleRadius(selP.id, maxRadius * CS);
  const isSnow = selP.team === 'snow';
  const primaryColor = isSnow ? 'rgba(56, 189, 248, ' : 'rgba(249, 115, 22, ';
  const glowColor = isSnow ? 'rgba(56, 189, 248, 0.65)' : 'rgba(239, 68, 68, 0.65)';

  ctx.save();

  const obstacles = [];
  const pieces = gs.pieces || [];
  const piecesLen = pieces.length;
  for (let i = 0; i < piecesLen; i++) {
    const p = pieces[i];
    if (p.id === selP.id || (typeof p.currentHp === 'number' && p.currentHp <= 0)) continue;
    obstacles.push({
      x: (p.col + 0.5) * CS,
      y: (p.row + 0.5) * CS,
      radius: 0.50 * CS
    });
  }
  const wallSegments = [];
  const walls = gs.glacialWalls || [];
  const wallsLen = walls.length;
  for (let i = 0; i < wallsLen; i++) {
    const w = walls[i];
    if (w.duration !== undefined && w.duration <= 0) continue;
    if (w.type === 'glacialArc' && Array.isArray(w.points) && w.points.length >= 2) {
      const points = w.points;
      const pointsLen = points.length;
      for (let i = 0; i < pointsLen - 1; i++) {
        const a = points[i], b = points[i + 1];
        wallSegments.push({
          x1: (a.col + 0.5) * CS,
          y1: (a.row + 0.5) * CS,
          x2: (b.col + 0.5) * CS,
          y2: (b.row + 0.5) * CS
        });
      }
      continue;
    }
    obstacles.push({
      x: (w.col + 0.5) * CS,
      y: (w.row + 0.5) * CS,
      radius: 0.50 * CS
    });
  }
  const voids = gs.voidSquares || [];
  const voidsLen = voids.length;
  for (let i = 0; i < voidsLen; i++) {
    const v = voids[i];
    obstacles.push({
      x: (v.col + 0.5) * CS,
      y: (v.row + 0.5) * CS,
      radius: 0.50 * CS
    });
  }
  const terrains = gs.specialTerrains || [];
  const terrainsLen = terrains.length;
  for (let i = 0; i < terrainsLen; i++) {
    const st = terrains[i];
    if (st.type === 'crater') {
      obstacles.push({
        x: (st.col + 0.5) * CS,
        y: (st.row + 0.5) * CS,
        radius: 0.50 * CS
      });
    }
  }

  const moveStops = isSnow
    ? [
      [0, 'rgba(3, 20, 36, 0.0)'],
      [0.5, 'rgba(3, 40, 68, 0.16)'],
      [0.8, 'rgba(7, 72, 115, 0.30)'],
      [1, 'rgba(14, 116, 175, 0.44)']
    ]
    : [
      [0, 'rgba(30, 8, 4, 0.0)'],
      [0.5, 'rgba(68, 16, 8, 0.16)'],
      [0.8, 'rgba(120, 24, 10, 0.30)'],
      [1, 'rgba(185, 38, 14, 0.44)']
    ];
  const moveGradKey = `move:${isSnow ? 's' : 'a'}:${Math.round(selCx)}:${Math.round(selCy)}:${Math.round(moveRadiusPx)}`;
  const moveGrad = getCachedRadialGrad(
    ctx,
    moveGradKey,
    selCx,
    selCy,
    moveRadiusPx * 0.25,
    selCx,
    selCy,
    moveRadiusPx,
    moveStops
  );

  ctx.fillStyle = moveGrad;
  ctx.beginPath();
  ctx.arc(selCx, selCy, moveRadiusPx, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = `${primaryColor}0.65)`;
  ctx.lineWidth = 1.5;
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 4;
  ctx.beginPath();
  ctx.arc(selCx, selCy, moveRadiusPx, 0, Math.PI * 2);
  ctx.stroke();

  if (Math.abs(attackRadius - maxRadius) > 0.05) {
    const attackRadiusPx = getAnimatedReticleRadius(`${selP.id}_atk`, attackRadius * CS);
    ctx.save();
    if (attackRadius > maxRadius) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.05)';
      ctx.beginPath();
      ctx.arc(selCx, selCy, attackRadiusPx, 0, Math.PI * 2);
      ctx.arc(selCx, selCy, moveRadiusPx, 0, Math.PI * 2, true);
      ctx.fill();
    }

    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.78)';
    ctx.lineWidth = 1.75;
    ctx.shadowColor = 'rgba(239, 68, 68, 0.5)';
    ctx.shadowBlur = 3;
    ctx.beginPath();
    ctx.arc(selCx, selCy, attackRadiusPx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  if (obstacles.length > 0 || wallSegments.length > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(selCx, selCy, moveRadiusPx + 2, 0, Math.PI * 2);
    ctx.clip();

    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(2, 6, 23, 0.35)';

    const farDist = moveRadiusPx + 30;

    const wallsLen = wallSegments.length;
    for (let i = 0; i < wallsLen; i++) {
      const seg = wallSegments[i];
      const theta1 = Math.atan2(seg.y1 - selCy, seg.x1 - selCx);
      const theta2 = Math.atan2(seg.y2 - selCy, seg.x2 - selCx);
      let diff = theta2 - theta1;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const anticlockwise = diff < 0;

      const f1x = selCx + farDist * Math.cos(theta1);
      const f1y = selCy + farDist * Math.sin(theta1);

      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(f1x, f1y);
      ctx.arc(selCx, selCy, farDist, theta1, theta2, anticlockwise);
      ctx.lineTo(seg.x2, seg.y2);
      ctx.closePath();
      ctx.fill();
    }

    const obsLen = obstacles.length;
    for (let i = 0; i < obsLen; i++) {
      const obs = obstacles[i];
      const dx = obs.x - selCx;
      const dy = obs.y - selCy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist <= obs.radius + 2 || dist > moveRadiusPx + obs.radius) continue;

      const alpha = Math.atan2(dy, dx);
      const halfSpread = Math.asin(Math.min(0.999, obs.radius / dist));
      const theta1 = alpha - halfSpread;
      const theta2 = alpha + halfSpread;
      const L = Math.sqrt(Math.max(0, dist * dist - obs.radius * obs.radius));

      const t1x = selCx + L * Math.cos(theta1);
      const t1y = selCy + L * Math.sin(theta1);
      const t2x = selCx + L * Math.cos(theta2);
      const t2y = selCy + L * Math.sin(theta2);

      const f1x = selCx + farDist * Math.cos(theta1);
      const f1y = selCy + farDist * Math.sin(theta1);

      ctx.beginPath();
      ctx.moveTo(t1x, t1y);
      ctx.lineTo(f1x, f1y);
      ctx.arc(selCx, selCy, farDist, theta1, theta2);
      ctx.lineTo(t2x, t2y);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  if (mousePos && mousePos.active) {
    const mouseR = mousePos.r;
    const mouseC = mousePos.c;
    const mouseDist = Math.sqrt((mouseC - selCenterC) * (mouseC - selCenterC) + (mouseR - selCenterR) * (mouseR - selCenterR));

    const mouseTargetPiece = (gs.pieces || []).find(
      p => Math.hypot((p.row + 0.5) - mouseR, (p.col + 0.5) - mouseC) <= 0.65
    );
    const losToMouse = C.hasLineOfSight(selP.row, selP.col, mouseR - 0.5, mouseC - 0.5, gs, {
      ignoredPieceId: selP.id,
      targetPieceId: mouseTargetPiece?.id || null
    });

    const nearbyEnemy = (mouseDist <= attackLimit(selP, gs, attackRadius) && losToMouse.hasLos)
      ? (gs.pieces || []).find(
        p => p.team !== selP.team && Math.hypot((p.row + 0.5) - mouseR, (p.col + 0.5) - mouseC) <= 0.65
      )
      : null;

    if (nearbyEnemy || (mouseDist <= maxRadius + 0.15 && losToMouse.hasLos)) {
      const mCx = mouseC * CS;
      const mCy = mouseR * CS;

      if (nearbyEnemy) {
        const enCx = (nearbyEnemy.col + 0.5) * CS;
        const enCy = (nearbyEnemy.row + 0.5) * CS;
        const effR = CS * 0.44;
        const bracketLen = CS * 0.14;

        ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
        ctx.lineWidth = 1.6;
        ctx.shadowColor = 'rgba(239, 68, 68, 0.5)';
        ctx.shadowBlur = 3;

        ctx.beginPath();
        ctx.moveTo(enCx - effR, enCy - effR + bracketLen);
        ctx.lineTo(enCx - effR, enCy - effR);
        ctx.lineTo(enCx - effR + bracketLen, enCy - effR);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(enCx + effR - bracketLen, enCy - effR);
        ctx.lineTo(enCx + effR, enCy - effR);
        ctx.lineTo(enCx + effR, enCy - effR + bracketLen);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(enCx - effR, enCy + effR - bracketLen);
        ctx.lineTo(enCx - effR, enCy + effR);
        ctx.lineTo(enCx - effR + bracketLen, enCy + effR);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(enCx + effR - bracketLen, enCy + effR);
        ctx.lineTo(enCx + effR, enCy + effR);
        ctx.lineTo(enCx + effR, enCy + effR - bracketLen);
        ctx.stroke();
      } else {
        const spotRadius = CS * 0.38;
        const spotGrad = ctx.createRadialGradient(mCx, mCy, 0, mCx, mCy, spotRadius);
        if (isSnow) {
          spotGrad.addColorStop(0, 'rgba(56, 189, 248, 0.26)');
          spotGrad.addColorStop(0.7, 'rgba(14, 165, 233, 0.08)');
          spotGrad.addColorStop(1, 'rgba(2, 132, 199, 0.0)');
        } else {
          spotGrad.addColorStop(0, 'rgba(239, 68, 68, 0.26)');
          spotGrad.addColorStop(0.7, 'rgba(220, 38, 38, 0.08)');
          spotGrad.addColorStop(1, 'rgba(185, 28, 28, 0.0)');
        }

        ctx.fillStyle = spotGrad;
        ctx.beginPath();
        ctx.arc(mCx, mCy, spotRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = isSnow ? 'rgba(186, 230, 253, 0.65)' : 'rgba(254, 215, 170, 0.65)';
        ctx.lineWidth = 1.3;
        ctx.shadowColor = isSnow ? 'rgba(56, 189, 248, 0.45)' : 'rgba(239, 68, 68, 0.45)';
        ctx.shadowBlur = 2;
        ctx.beginPath();
        ctx.arc(mCx, mCy, spotRadius, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = isSnow ? 'rgba(224, 242, 254, 0.85)' : 'rgba(254, 240, 138, 0.85)';
        ctx.shadowBlur = 2;
        ctx.beginPath();
        ctx.arc(mCx, mCy, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

function renderAbilityReticle(ctx, gs, CS, mousePos, hoveredAbilityKey) {
  const caster = gs.selectedPiece;
  const abilityKey = gs.abilityContext?.abilityKey || hoveredAbilityKey || caster.ability?.key;
  const ability = C.ABILITIES[abilityKey];

  if (!ability) return;

  const casterCenterC = caster.col + 0.5;
  const casterCenterR = caster.row + 0.5;
  const cCx = casterCenterC * CS;
  const cCy = casterCenterR * CS;
  const isTestCaster = gs.testMode && !!C.UNIT_REGISTRY?.[caster.key];
  const maxEffectiveRange = isTestCaster ? 10 : (ability.range !== undefined ? ability.range : 2.5);
  const rangePx = getAnimatedReticleRadius(caster.id, maxEffectiveRange * CS);
  const dynamicRadius = abilityKey === 'FrostShower'
    ? ((caster.isVeteran || caster.isVeteranEyeOfTheBlizzard) ? 2.0 : 1.5)
    : abilityKey === 'FireStorm'
      ? ((caster.isVeteran || caster.isVeteranHeartOfTheInferno) ? 2.0 : 1.5)
      : abilityKey === 'GroundStomp'
        ? 1.5
        : (ability.radius || (abilityKey === 'ObsidianPillar' ? 1.0 : 2.0));
  const radiusPx = dynamicRadius * CS;
  const isSnow = caster.team === 'snow';

  ctx.save();

  const animTime = performance.now() * 0.002;
  const pulse = Math.sin(animTime * 2.5) * 0.03;

  const rangeGrad = ctx.createRadialGradient(cCx, cCy, rangePx * 0.2, cCx, cCy, rangePx);
  if (isSnow) {
    rangeGrad.addColorStop(0, `rgba(186, 230, 253, ${0.06 + pulse})`);
    rangeGrad.addColorStop(0.7, `rgba(56, 189, 248, ${0.12 + pulse})`);
    rangeGrad.addColorStop(1, `rgba(14, 165, 233, ${0.22 + pulse * 1.5})`);
  } else {
    rangeGrad.addColorStop(0, `rgba(254, 240, 138, ${0.06 + pulse})`);
    rangeGrad.addColorStop(0.7, `rgba(245, 158, 11, ${0.12 + pulse})`);
    rangeGrad.addColorStop(1, `rgba(239, 68, 68, ${0.22 + pulse * 1.5})`);
  }
  ctx.fillStyle = rangeGrad;
  ctx.beginPath();
  ctx.arc(cCx, cCy, rangePx, 0, Math.PI * 2);
  ctx.fill();

  const isSkyAbility = ['FrostfallBlessing', 'ReignOfFire', 'GlacialFracture'].includes(abilityKey);

  ctx.strokeStyle = isSnow ? 'rgba(186, 230, 253, 0.95)' : 'rgba(254, 240, 138, 0.95)';
  ctx.lineWidth = 2.4;
  ctx.shadowColor = isSnow ? '#38bdf8' : '#f59e0b';
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.arc(cCx, cCy, rangePx, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.translate(cCx, cCy);
  ctx.rotate(-animTime * 0.5);
  ctx.strokeStyle = isSnow ? 'rgba(56, 189, 248, 0.65)' : 'rgba(239, 68, 68, 0.65)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([8, 10]);
  ctx.beginPath();
  ctx.arc(0, 0, rangePx + 4, 0, Math.PI * 2);
  ctx.stroke();

  for (let a = 0; a < 4; a++) {
    const tickAngle = (a * Math.PI) / 2;
    const inR = rangePx - 6;
    const outR = rangePx + 7;
    ctx.strokeStyle = isSnow ? '#ffffff' : '#fef08a';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(Math.cos(tickAngle) * inR, Math.sin(tickAngle) * inR);
    ctx.lineTo(Math.cos(tickAngle) * outR, Math.sin(tickAngle) * outR);
    ctx.stroke();
  }
  ctx.restore();

  if (mousePos && mousePos.active) {
    const mR = mousePos.r;
    const mC = mousePos.c;
    const distFromCaster = Math.sqrt((mC - casterCenterC) * (mC - casterCenterC) + (mR - casterCenterR) * (mR - casterCenterR));
    let isValidTarget = distFromCaster <= maxEffectiveRange + 0.15;
    const mCx = mC * CS;
    const mCy = mR * CS;

    const targetPiece = C.getPieceAt(mR - 0.5, mC - 0.5, gs.pieces);
    let isVisionBlocked = false;
    let blockerInfo = null;
    if (isValidTarget && !isSkyAbility && ability.canBeBlocked !== false) {
      const targetTileR = Math.max(0, Math.min(9, Math.floor(mR)));
      const targetTileC = Math.max(0, Math.min(9, Math.floor(mC)));
      const targetR = targetPiece ? targetPiece.row : targetTileR;
      const targetC = targetPiece ? targetPiece.col : targetTileC;
      const losResult = C.hasLineOfSight(caster.row, caster.col, targetR, targetC, gs, {
        ignoredPieceId: caster.id,
        targetPieceId: targetPiece?.id || null
      });
      if (!losResult.hasLos) {
        isVisionBlocked = true;
        blockerInfo = losResult.blocker;
        isValidTarget = false;
      }
    }

    ctx.save();
    ctx.lineWidth = 1.5;
    if (isValidTarget) {
      ctx.strokeStyle = isSnow ? 'rgba(186, 230, 253, 0.45)' : 'rgba(254, 240, 138, 0.45)';
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(cCx, cCy);
      ctx.lineTo(mCx, mCy);
      ctx.stroke();
    } else if (isVisionBlocked) {
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.75)';
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(cCx, cCy);
      if (blockerInfo) {
        const bX = (blockerInfo.col + 0.5) * CS;
        const bY = (blockerInfo.row + 0.5) * CS;
        ctx.lineTo(bX, bY);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(239, 68, 68, 0.9)';
        ctx.lineWidth = 2;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(bX, bY, 0.42 * CS, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.lineTo(mCx, mCy);
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(cCx, cCy);
      ctx.lineTo(mCx, mCy);
      ctx.stroke();
    }
    ctx.restore();

    if (!isValidTarget) {
      const reason = isVisionBlocked ? 'Blocked' : 'Out of range';
      ctx.save();
      ctx.font = '600 10.5px Inter, system-ui, sans-serif';
      const textW = ctx.measureText(reason).width;
      const pillW = textW + 14;
      const pillH = 20;
      const boardPx = 10 * CS;
      const px = Math.max(6, Math.min(boardPx - pillW - 6, mCx + 12));
      const py = Math.max(6, Math.min(boardPx - pillH - 6, mCy - 26));
      ctx.fillStyle = 'rgba(69, 10, 10, 0.88)';
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.72)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(px, py, pillW, pillH, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fecaca';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(reason, px + pillW / 2, py + pillH / 2 + 0.5);
      ctx.restore();
    }

    if (isVisionBlocked) {
      ctx.save();
      ctx.translate(mCx, mCy);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.18)';
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-9, -9);
      ctx.lineTo(9, 9);
      ctx.stroke();

      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fca5a5';
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 2;
      ctx.fillText('BLOCKED', 0, 22);
      ctx.restore();
    } else if (['FrostfallBlessing', 'ReignOfFire', 'GlacialFracture'].includes(abilityKey)) {
      if (isValidTarget) {
        ctx.setLineDash([]);
        if (abilityKey === 'FrostfallBlessing') {
          const grad = ctx.createRadialGradient(mCx, mCy, 0, mCx, mCy, radiusPx);
          grad.addColorStop(0, 'rgba(186, 230, 253, 0.24)');
          grad.addColorStop(0.7, 'rgba(56, 189, 248, 0.12)');
          grad.addColorStop(1, 'rgba(14, 165, 233, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(mCx, mCy, radiusPx, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = 'rgba(186, 230, 253, 0.9)';
          ctx.lineWidth = 2.0;
          ctx.shadowColor = 'rgba(56, 189, 248, 0.65)';
          ctx.shadowBlur = 3;
          ctx.beginPath();
          ctx.arc(mCx, mCy, radiusPx, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(mCx - 8, mCy);
          ctx.lineTo(mCx + 8, mCy);
          ctx.moveTo(mCx, mCy - 8);
          ctx.lineTo(mCx, mCy + 8);
          ctx.stroke();
        } else if (abilityKey === 'ReignOfFire') {
          const angle = Math.atan2(mCy - cCy, mCx - cCx);
          const arcSpread = Math.PI / 6;

          ctx.save();
          const coneGrad = ctx.createRadialGradient(cCx, cCy, CS * 0.2, cCx, cCy, rangePx);
          coneGrad.addColorStop(0, 'rgba(254, 240, 138, 0.24)');
          coneGrad.addColorStop(0.7, 'rgba(249, 115, 22, 0.14)');
          coneGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
          ctx.fillStyle = coneGrad;
          ctx.beginPath();
          ctx.moveTo(cCx, cCy);
          ctx.arc(cCx, cCy, rangePx, angle - arcSpread, angle + arcSpread);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = 'rgba(251, 146, 60, 0.9)';
          ctx.lineWidth = 2.0;
          ctx.shadowColor = 'rgba(239, 68, 68, 0.65)';
          ctx.shadowBlur = 3;
          ctx.beginPath();
          ctx.arc(cCx, cCy, rangePx, angle - arcSpread, angle + arcSpread);
          ctx.closePath();
          ctx.stroke();
          ctx.restore();

          ctx.strokeStyle = '#ffedd5';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(mCx - 14, mCy);
          ctx.lineTo(mCx + 14, mCy);
          ctx.moveTo(mCx, mCy - 14);
          ctx.lineTo(mCx, mCy + 14);
          ctx.stroke();
        } else if (abilityKey === 'GlacialFracture') {
          const grad = ctx.createRadialGradient(mCx, mCy, 0, mCx, mCy, radiusPx);
          grad.addColorStop(0, 'rgba(165, 243, 252, 0.4)');
          grad.addColorStop(0.8, 'rgba(6, 182, 212, 0.18)');
          grad.addColorStop(1, 'rgba(8, 145, 178, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(mCx, mCy, radiusPx, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = 'rgba(165, 243, 252, 0.95)';
          ctx.lineWidth = 2.2;
          ctx.shadowColor = 'rgba(6, 182, 212, 0.85)';
          ctx.shadowBlur = 6;
          ctx.beginPath();
          ctx.arc(mCx, mCy, radiusPx, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(mCx - 8, mCy);
          ctx.lineTo(mCx + 8, mCy);
          ctx.moveTo(mCx, mCy - 8);
          ctx.lineTo(mCx, mCy + 8);
          ctx.stroke();
        }
      } else {
        ctx.save();
        ctx.fillStyle = 'rgba(239, 68, 68, 0.12)';
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.75)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(mCx, mCy, radiusPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(239, 68, 68, 0.9)';
        ctx.lineWidth = 2;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(mCx - 6, mCy - 6);
        ctx.lineTo(mCx + 6, mCy + 6);
        ctx.moveTo(mCx + 6, mCy - 6);
        ctx.lineTo(mCx - 6, mCy + 6);
        ctx.stroke();
        ctx.restore();
      }
    } else if (abilityKey === 'FrostShower' || abilityKey === 'FireStorm' || abilityKey === 'GroundStomp') {
      const targetEnemy = abilityKey === 'GroundStomp' && targetPiece && targetPiece.team !== caster.team ? targetPiece : null;
      const aoeX = targetEnemy ? (targetEnemy.col + 0.5) * CS : mCx;
      const aoeY = targetEnemy ? (targetEnemy.row + 0.5) * CS : mCy;
      const showActivePreview = isValidTarget && (abilityKey === 'FrostShower' || abilityKey === 'FireStorm' || !!targetEnemy);
      ctx.save();
      ctx.setLineDash(showActivePreview ? [] : [5, 5]);
      if (showActivePreview) {
        const grad = ctx.createRadialGradient(aoeX, aoeY, 0, aoeX, aoeY, radiusPx);
        grad.addColorStop(0, 'rgba(186, 230, 253, 0.25)');
        grad.addColorStop(0.75, 'rgba(56, 189, 248, 0.14)');
        grad.addColorStop(1, 'rgba(14, 165, 233, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(aoeX, aoeY, radiusPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = abilityKey === 'GroundStomp' ? 'rgba(148, 163, 184, 0.9)' : 'rgba(125, 211, 252, 0.92)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(aoeX, aoeY, radiusPx, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(aoeX - 7, aoeY); ctx.lineTo(aoeX + 7, aoeY);
        ctx.moveTo(aoeX, aoeY - 7); ctx.lineTo(aoeX, aoeY + 7);
        ctx.stroke();
      } else {
        ctx.strokeStyle = isValidTarget ? 'rgba(148, 163, 184, 0.5)' : 'rgba(239, 68, 68, 0.65)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(aoeX, aoeY, radiusPx, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    } else if (abilityKey === 'AvalancheCharge') {
      ctx.save();
      const angle = Math.atan2(mCy - cCy, mCx - cCx);
      if (isValidTarget) {
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.24)';
        ctx.lineWidth = CS * 1.1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cCx, cCy);
        ctx.lineTo(mCx, mCy);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(224, 242, 254, 0.85)';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(cCx, cCy);
        ctx.lineTo(mCx, mCy);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.translate(mCx, mCy);
        ctx.rotate(angle);
        ctx.fillStyle = '#bae6fd';
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-4, -7);
        ctx.lineTo(-1, 0);
        ctx.lineTo(-4, 7);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.7)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(mCx, mCy, radiusPx, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    } else if (abilityKey === 'ObsidianPillar') {
      if (isValidTarget) {
        const targetPiece = C.getPieceAt(mR - 0.5, mC - 0.5, gs.pieces);
        const tileR = Math.max(0, Math.min(9, Math.floor(mR)));
        const tileC = Math.max(0, Math.min(9, Math.floor(mC)));
        const walls = gs.glacialWalls || [];
        const wallsLen = walls.length;
        let isWall = false;
        for (let i = 0; i < wallsLen; i++) {
          const w = walls[i];
          if (Math.round(w.row) === tileR && Math.round(w.col) === tileC) { isWall = true; break; }
        }
        let isVoid = false;
        const voids = gs.voidSquares || [];
        const voidsLen = voids.length;
        for (let i = 0; i < voidsLen; i++) {
          const v = voids[i];
          if (Math.round(v.row) === tileR && Math.round(v.col) === tileC) { isVoid = true; break; }
        }
        let isCrater = false;
        const terrains = gs.specialTerrains || [];
        const terrainsLen = terrains.length;
        for (let i = 0; i < terrainsLen; i++) {
          const st = terrains[i];
          if (st.type === 'crater' && Math.round(st.row) === tileR && Math.round(st.col) === tileC) { isCrater = true; break; }
        }

        if (targetPiece) {
          if (targetPiece.team === caster.team) {
            ctx.save();
            const shieldR = CS * 0.44;
            ctx.strokeStyle = 'rgba(192, 132, 252, 0.95)';
            ctx.lineWidth = 2.4;
            ctx.shadowColor = 'rgba(168, 85, 247, 0.9)';
            ctx.shadowBlur = 6;
            ctx.fillStyle = 'rgba(147, 51, 234, 0.22)';
            ctx.beginPath();
            for (let h = 0; h < 6; h++) {
              const ang = (h * Math.PI) / 3 - Math.PI / 6;
              const hx = mCx + Math.cos(ang) * shieldR;
              const hy = mCy + Math.sin(ang) * shieldR;
              if (h === 0) ctx.moveTo(hx, hy);
              else ctx.lineTo(hx, hy);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = '#f3e8ff';
            ctx.font = 'bold 10px monospace';
            ctx.textAlign = 'center';
            ctx.shadowColor = 'rgba(0,0,0,0.85)';
            ctx.shadowBlur = 2;
            ctx.fillText('+2 SHIELD', mCx, mCy - shieldR - 4);
            ctx.restore();
          } else {
            ctx.save();
            const tgtR = CS * 0.44;
            ctx.strokeStyle = 'rgba(239, 68, 68, 0.95)';
            ctx.lineWidth = 2.2;
            ctx.shadowColor = 'rgba(239, 68, 68, 0.85)';
            ctx.shadowBlur = 6;

            const bLen = CS * 0.14;
            ctx.beginPath();
            ctx.moveTo(mCx - tgtR, mCy - tgtR + bLen);
            ctx.lineTo(mCx - tgtR, mCy - tgtR);
            ctx.lineTo(mCx - tgtR + bLen, mCy - tgtR);
            ctx.moveTo(mCx + tgtR - bLen, mCy - tgtR);
            ctx.lineTo(mCx + tgtR, mCy - tgtR);
            ctx.lineTo(mCx + tgtR, mCy - tgtR + bLen);
            ctx.moveTo(mCx - tgtR, mCy + tgtR - bLen);
            ctx.lineTo(mCx - tgtR, mCy + tgtR);
            ctx.lineTo(mCx - tgtR + bLen, mCy + tgtR);
            ctx.moveTo(mCx + tgtR - bLen, mCy + tgtR);
            ctx.lineTo(mCx + tgtR, mCy + tgtR);
            ctx.lineTo(mCx + tgtR, mCy + tgtR - bLen);
            ctx.stroke();

            const pushDist = getPushbackDistance(targetPiece, 1, gs);
            const dr = targetPiece.row - caster.row;
            const dc = targetPiece.col - caster.col;
            const maxDist = Math.max(Math.abs(dr), Math.abs(dc));
            const stepR = maxDist > 0 ? Math.round(dr / maxDist) : 0;
            const stepC = maxDist > 0 ? Math.round(dc / maxDist) : 0;
            const destR = targetPiece.row + stepR;
            const destC = targetPiece.col + stepC;

            if (pushDist <= 0) {
              ctx.fillStyle = '#fdba74';
              ctx.font = 'bold 9px monospace';
              ctx.textAlign = 'center';
              ctx.shadowColor = 'rgba(0,0,0,0.85)';
              ctx.shadowBlur = 2;
              ctx.fillText('STEADFAST (SLAM)', mCx, mCy + tgtR + 12);
            } else {
              const canMove = destR >= 0 && destR < 10 && destC >= 0 && destC < 10 &&
                !C.getPieceAt(destR, destC, gs.pieces) &&
                !(gs.glacialWalls || []).some(w => Math.round(w.row) === destR && Math.round(w.col) === destC) &&
                !(gs.voidSquares || []).some(v => Math.round(v.row) === destR && Math.round(v.col) === destC) &&
                !(gs.specialTerrains || []).some(st => st.type === 'crater' && Math.round(st.row) === destR && Math.round(st.col) === destC);

              const arrowDx = stepC * CS * 0.65;
              const arrowDy = stepR * CS * 0.65;
              ctx.strokeStyle = canMove ? 'rgba(249, 115, 22, 0.95)' : 'rgba(239, 68, 68, 0.95)';
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.moveTo(mCx, mCy);
              ctx.lineTo(mCx + arrowDx, mCy + arrowDy);
              ctx.stroke();

              ctx.fillStyle = canMove ? '#fed7aa' : '#fecaca';
              ctx.font = 'bold 9px monospace';
              ctx.textAlign = 'center';
              ctx.shadowColor = 'rgba(0,0,0,0.85)';
              ctx.shadowBlur = 2;
              ctx.fillText(canMove ? 'KNOCKBACK' : 'COLLISION (ROOT)', mCx, mCy + tgtR + 12);
            }
            ctx.restore();
          }
        } else if (!isWall && !isVoid && !isCrater) {
          ctx.save();
          const pW = CS * 0.32;
          const pH = CS * 0.32;
          ctx.fillStyle = 'rgba(148, 163, 184, 0.08)';
          ctx.strokeStyle = 'rgba(203, 213, 225, 0.55)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(mCx, mCy, Math.max(pW, pH), 0, Math.PI * 2);
          ctx.stroke();

          const cLen = CS * 0.08;
          ctx.strokeStyle = '#f8fafc';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(mCx - pW, mCy - pH + cLen);
          ctx.lineTo(mCx - pW, mCy - pH);
          ctx.lineTo(mCx - pW + cLen, mCy - pH);
          ctx.moveTo(mCx + pW - cLen, mCy - pH);
          ctx.lineTo(mCx + pW, mCy - pH);
          ctx.lineTo(mCx + pW, mCy - pH + cLen);
          ctx.moveTo(mCx - pW, mCy + pH - cLen);
          ctx.lineTo(mCx - pW, mCy + pH);
          ctx.lineTo(mCx - pW + cLen, mCy + pH);
          ctx.moveTo(mCx + pW - cLen, mCy + pH);
          ctx.lineTo(mCx + pW, mCy + pH);
          ctx.lineTo(mCx + pW, mCy + pH - cLen);
          ctx.stroke();

          ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
          ctx.beginPath();
          ctx.arc(mCx, mCy, 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.save();
          ctx.fillStyle = 'rgba(239, 68, 68, 0.2)';
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.8)';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(mCx, mCy, CS * 0.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      } else {
        ctx.save();
        ctx.fillStyle = 'rgba(239, 68, 68, 0.12)';
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.75)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(mCx, mCy, CS * 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    } else {
      const hoveredPiece = (gs.pieces || []).find(
        p => (typeof p.currentHp !== 'number' || p.currentHp > 0) && Math.hypot((p.row + 0.5) - mousePos.r, (p.col + 0.5) - mousePos.c) <= 0.65
      );
      const lockX = hoveredPiece ? (hoveredPiece.col + 0.5) * CS : mCx;
      const lockY = hoveredPiece ? (hoveredPiece.row + 0.5) * CS : mCy;
      const isAlly = hoveredPiece && hoveredPiece.team === caster.team;
      const lockColor = !isValidTarget
        ? 'rgba(239, 68, 68, 0.85)'
        : isAlly
          ? 'rgba(56, 189, 248, 0.9)'
          : 'rgba(239, 68, 68, 0.85)';

      ctx.save();
      ctx.strokeStyle = lockColor;
      ctx.shadowColor = lockColor;
      ctx.shadowBlur = 3;

      if (hoveredPiece) {
        const effR = CS * 0.44;
        const bracketLen = CS * 0.14;
        ctx.lineWidth = 1.6;

        ctx.beginPath();
        ctx.moveTo(lockX - effR, lockY - effR + bracketLen); ctx.lineTo(lockX - effR, lockY - effR); ctx.lineTo(lockX - effR + bracketLen, lockY - effR);
        ctx.moveTo(lockX + effR - bracketLen, lockY - effR); ctx.lineTo(lockX + effR, lockY - effR); ctx.lineTo(lockX + effR, lockY - effR + bracketLen);
        ctx.moveTo(lockX - effR, lockY + effR - bracketLen); ctx.lineTo(lockX - effR, lockY + effR); ctx.lineTo(lockX - effR + bracketLen, lockY + effR);
        ctx.moveTo(lockX + effR - bracketLen, lockY + effR); ctx.lineTo(lockX + effR, lockY + effR); ctx.lineTo(lockX + effR, lockY + effR - bracketLen);
        ctx.stroke();
      } else {
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(lockX, lockY, 0.44 * CS, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

// SECTION: ENVIRONMENTAL EFFECTS RENDERER
export function renderEnvironmentalEffects(ctx, currentGs, isAshLocal, CS, dt, ambientSnowRef, ambientEmbersRef) {
  const envDtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));
  const now = performance.now();

  if (Effects.drawParticles) Effects.drawParticles(currentGs, dt);
  if (Effects.drawGroundEffectParticles) Effects.drawGroundEffectParticles(currentGs, dt);
  if (Effects.drawProjectiles) Effects.drawProjectiles(currentGs, dt);
  if (Effects.drawSummonWispAnimations) Effects.drawSummonWispAnimations(currentGs, dt);
  // Render persistent Glacial Wall arcs and ice blocks (DOM cells skip glacialArc)
  if (Array.isArray(currentGs.glacialWalls) && currentGs.glacialWalls.length > 0) {
    ctx.save();
    for (let wi = 0; wi < currentGs.glacialWalls.length; wi++) {
      const w = currentGs.glacialWalls[wi];
      if (!w || (w.duration !== undefined && w.duration <= 0)) continue;
      if (w.type === 'glacialArc' && Array.isArray(w.points) && w.points.length >= 2) {
        const pts = w.points;
        const wallAlpha = w.duration !== undefined ? Math.min(1, 0.45 + w.duration * 0.2) : 1;
        ctx.save();
        ctx.globalAlpha = wallAlpha;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const trace = () => {
          ctx.beginPath();
          ctx.moveTo((pts[0].col + 0.5) * CS, (pts[0].row + 0.5) * CS);
          for (let pi = 1; pi < pts.length; pi++) {
            ctx.lineTo((pts[pi].col + 0.5) * CS, (pts[pi].row + 0.5) * CS);
          }
        };
        // Outer frost halo
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
        ctx.lineWidth = CS * 0.36;
        trace();
        ctx.stroke();
        // Main crystalline ice wall
        ctx.strokeStyle = 'rgba(100, 200, 255, 0.92)';
        ctx.lineWidth = CS * 0.22;
        trace();
        ctx.stroke();
        // Crisp inner highlight ridge
        ctx.strokeStyle = 'rgba(240, 252, 255, 0.88)';
        ctx.lineWidth = Math.max(2, CS * 0.06);
        trace();
        ctx.stroke();
        ctx.restore();
      } else if (w.type !== 'obsidianPillar' && Effects.drawGlacialWallBlock) {
        Effects.drawGlacialWallBlock(ctx, w.row, w.col, CS, currentGs, w.duration ?? 3);
      }
    }
    ctx.restore();
  }
  if (Effects.drawGlacialWallAnimations) Effects.drawGlacialWallAnimations(currentGs, dt);
  if (Effects.drawIceShardsAnimations) Effects.drawIceShardsAnimations(currentGs, dt);
  if (Effects.drawFrostArrowAnimations) Effects.drawFrostArrowAnimations(currentGs, dt);
  if (Effects.drawGroundStompAnimations) Effects.drawGroundStompAnimations(currentGs, dt);
  if (Effects.drawChainOfDeathAnimations) Effects.drawChainOfDeathAnimations(currentGs, dt);
  if (Effects.drawFrostShowerAnimations) Effects.drawFrostShowerAnimations(currentGs, dt);
  if (Effects.drawFireOrbAnimations) Effects.drawFireOrbAnimations(currentGs, dt);
  if (Effects.drawFireStormAnimations) Effects.drawFireStormAnimations(currentGs, dt);
  if (Effects.drawAvalancheChargeAnimations) Effects.drawAvalancheChargeAnimations(currentGs, dt);
  if (Effects.drawChiOrbAnimations) Effects.drawChiOrbAnimations(currentGs, dt);
  if (Effects.drawShatterstrikeAnimations) Effects.drawShatterstrikeAnimations(currentGs, dt);
  if (Effects.drawCounterStanceAnimations) Effects.drawCounterStanceAnimations(currentGs, dt);
  if (Effects.drawGlacialBoltAnimations) Effects.drawGlacialBoltAnimations(currentGs, dt);
  if (Effects.drawMagmaBoltAnimations) Effects.drawMagmaBoltAnimations(currentGs, dt);
  if (Effects.drawVentAnimations) Effects.drawVentAnimations(currentGs, dt);
  if (Effects.drawAColdFarewellAnimations) Effects.drawAColdFarewellAnimations(currentGs, dt);
  if (Effects.drawObsidianPillarAnimations) Effects.drawObsidianPillarAnimations(currentGs, dt);
  if (Effects.drawTheReapersTollAnimations) Effects.drawTheReapersTollAnimations(currentGs, dt);

  if (!currentGs.gameStarted) {
    currentGs.knownBlizzardStorms = [];
    currentGs.dyingBlizzardStorms = [];
  } else {
    if (!currentGs.knownBlizzardStorms) currentGs.knownBlizzardStorms = [];
    if (!currentGs.dyingBlizzardStorms) currentGs.dyingBlizzardStorms = [];
    const activeStormKeys = (currentGs.blizzardStorms || []).map(s => `${s.r},${s.c}`);
    const knownLen = currentGs.knownBlizzardStorms.length;
    for (let i = 0; i < knownLen; i++) {
      const known = currentGs.knownBlizzardStorms[i];
      if (!activeStormKeys.includes(`${known.r},${known.c}`)) {
        currentGs.dyingBlizzardStorms.push({ ...known, fadeLife: 1.0 });
      }
    }
    currentGs.knownBlizzardStorms = (currentGs.blizzardStorms || []).map(s => ({ ...s }));
  }

  const drawSingleBlizzardStorm = (storm, sIdx, alphaScale, scaleFactor) => {
    const sCx = (storm.c + 0.5) * CS;
    const sCy = (storm.r + 0.5) * CS;
    const sRadiusPx = (storm.radius || 1.5) * CS * scaleFactor;
    const animTime = now * 0.002;
    if (sRadiusPx <= 2 || alphaScale <= 0.01) return;

    ctx.save();
    ctx.globalAlpha = alphaScale;
    for (let sp = 0; sp < 6; sp++) {
      const spAngle = animTime * 0.8 + (sp * Math.PI / 3) + sIdx;
      const spDist = sRadiusPx * (0.28 + 0.45 * Math.sin(animTime + sp));
      const spX = sCx + Math.cos(spAngle) * spDist;
      const spY = sCy + Math.sin(spAngle) * spDist;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.beginPath();
      ctx.arc(spX, spY, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath();
      ctx.arc(spX, spY, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  const blizzardStorms = currentGs.blizzardStorms || [];
  const bsLen = blizzardStorms.length;
  if (bsLen > 0) {
    for (let i = 0; i < bsLen; i++) {
      const storm = blizzardStorms[i];
      storm._spawnProgress = Math.min(1, (storm._spawnProgress || 0) + 0.06 * envDtScale);
      const eased = 1 - Math.pow(1 - storm._spawnProgress, 3);
      drawSingleBlizzardStorm(storm, i, eased, 0.45 + 0.55 * eased);
    }
  }

  const dyingStorms = currentGs.dyingBlizzardStorms || [];
  for (let d = dyingStorms.length - 1; d >= 0; d--) {
    const ds = dyingStorms[d];
    ds.fadeLife -= 0.035 * envDtScale;
    if (ds.fadeLife <= 0) {
      dyingStorms.splice(d, 1);
      continue;
    }
    drawSingleBlizzardStorm(ds, d, ds.fadeLife, 1 + (1 - ds.fadeLife) * 0.12);
  }

  if (Effects.drawFrostfallBlessingAnimations) Effects.drawFrostfallBlessingAnimations(currentGs, dt);
  if (Effects.drawGuardianSaveAnimations) Effects.drawGuardianSaveAnimations(ctx, currentGs, dt);
  if (Effects.drawFateLinkAnimations) Effects.drawFateLinkAnimations(ctx, currentGs, dt);
  if (Effects.drawReignOfFireAnimations) Effects.drawReignOfFireAnimations(currentGs, dt);
  if (Effects.drawDeathMeteorAnimations) Effects.drawDeathMeteorAnimations(currentGs, dt);

  if (Effects.drawShieldBreakAnimations) {
    Effects.drawShieldBreakAnimations(ctx, currentGs, dt);
  }

  drawAllShrineEffects(ctx, currentGs, CS, dt);
  if (Effects.drawShrineEffects) Effects.drawShrineEffects(currentGs, dt);
  drawCastAnimations(ctx, currentGs, CS, dt);

  const isReducedMotion = typeof window !== 'undefined' && (
    (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ||
    document.documentElement.classList.contains('reduced-motion') ||
    document.body.classList.contains('reduced-motion')
  );

  if (!isReducedMotion && currentGs.voronoiData) {
    const voronoi = currentGs.voronoiData;
    const cells = voronoi.cells || [];

    if (voronoi.frontlines && voronoi.frontlines.length > 0) {
      ctx.save();
      const frontlinesLen = voronoi.frontlines.length;
      for (let fIdx = 0; fIdx < frontlinesLen; fIdx++) {
        const fl = voronoi.frontlines[fIdx];
        const x1 = fl.p1.x * CS, y1 = fl.p1.y * CS;
        const x2 = fl.p2.x * CS, y2 = fl.p2.y * CS;
        const dx = x2 - x1, dy = y2 - y1;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len < 5) continue;

        const ux = dx / len, uy = dy / len;
        const nx = -uy, ny = ux;

        const ac = cells.find(c => c.pieceId === fl.ashPieceId);
        const midX = (x1 + x2) / 2, midY = (y1 + y2) / 2;
        const dotAsh = ac ? (ac.center.x * CS - midX) * nx + (ac.center.y * CS - midY) * ny : 1;
        const nxAsh = dotAsh >= 0 ? nx : -nx;
        const nyAsh = dotAsh >= 0 ? ny : -ny;
        const nxFrost = -nxAsh;
        const nyFrost = -nyAsh;

        const animTime = now * 0.002;

        for (let side = 0; side < 2; side++) {
          const sideNx = side === 0 ? nxAsh : nxFrost;
          const sideNy = side === 0 ? nyAsh : nyFrost;
          const isFire = side === 0;

          for (let i = 0; i < 14; i++) {
            const seed = i * 1.9 + fIdx * 3.1 + (isFire ? 0.4 : 2.3);
            const cycle = ((animTime * (isFire ? 1.55 : 1.2) + i * 0.37 + fIdx * 0.61) % 1);
            const t = (i + 0.5) / 14 + Math.sin(animTime * 0.9 + seed) * 0.03;
            const baseLX = x1 + t * dx;
            const baseLY = y1 + t * dy;
            const outward = (isFire ? 2 : 1.5) + cycle * (isFire ? 14 : 11);
            const tangent = Math.sin(cycle * Math.PI * 2 + seed) * (isFire ? 5.5 : 4.0);
            const fx = baseLX + sideNx * outward + ux * tangent;
            const fy = baseLY + sideNy * outward + uy * tangent;
            const lifeFade = Math.sin(cycle * Math.PI);
            const size = (isFire ? 1.6 : 1.4) + (isFire ? 1.6 : 1.3) * lifeFade;
            const alpha = (0.25 + 0.75 * lifeFade) * (0.75 + 0.25 * Math.sin(animTime * 4.5 + seed));

            ctx.fillStyle = isFire
              ? (i % 3 === 0 ? `rgba(255, 240, 150, ${alpha})` : i % 2 === 0 ? `rgba(255, 90, 20, ${alpha})` : `rgba(255, 175, 45, ${alpha})`)
              : (i % 3 === 0 ? `rgba(255, 255, 255, ${alpha})` : i % 2 === 0 ? `rgba(186, 230, 253, ${alpha})` : `rgba(56, 189, 248, ${alpha})`);
            ctx.shadowColor = isFire ? '#ff5a14' : '#38bdf8';
            ctx.shadowBlur = isFire ? 5 : 4;
            ctx.beginPath();
            ctx.arc(fx, fy, size, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }

    const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));
    const snowSprite = getAmbientParticleSprite('snow', 'rgba(240, 249, 255, 1)', 'rgba(186, 230, 253, 0.55)');
    const snowCells = voronoi._snowCells || (voronoi._snowCells = cells.filter(c => c.team === 'snow' && c.polygon && c.polygon.length >= 3));
    ctx.save();
    while (ambientSnowRef.current.length < 28) {
      const inTerritorySpawn = snowCells.length > 0 && Math.random() < 0.65;
      let sx, sy;
      if (inTerritorySpawn) {
        const cell = snowCells[Math.floor(Math.random() * snowCells.length)];
        const ang = Math.random() * Math.PI * 2;
        const dist = Math.sqrt(Math.random()) * ((cell.radius || 2) * CS * 0.95);
        sx = cell.center.x * CS + Math.cos(ang) * dist;
        sy = cell.center.y * CS + Math.sin(ang) * dist - Math.random() * 20;
      } else {
        sx = Math.random() * C.CANVAS_SIZE;
        sy = Math.random() * C.CANVAS_SIZE * 0.85 - 20;
      }
      ambientSnowRef.current.push({
        x: sx,
        y: sy,
        vy: Math.random() * 0.60 + 0.40,
        vx: (Math.random() - 0.5) * 0.35,
        size: Math.random() * 1.6 + 1.2,
        baseAlpha: Math.random() * 0.35 + 0.45,
        life: Math.floor(Math.random() * 140 + 90),
        maxLife: 230,
        sway: Math.random() * Math.PI * 2,
        swaySpeed: Math.random() * 0.025 + 0.015,
        intensity: inTerritorySpawn ? 1.0 : 0.25,
        inZone: inTerritorySpawn,
        _tick: Math.floor(Math.random() * 6)
      });
    }

    for (let i = ambientSnowRef.current.length - 1; i >= 0; i--) {
      const flake = ambientSnowRef.current[i];
      flake.y += flake.vy * dtScale;
      flake.sway += flake.swaySpeed * dtScale;
      flake.x += (flake.vx + Math.sin(flake.sway) * 0.28) * dtScale;
      flake.life -= dtScale;

      flake._tick = ((flake._tick || 0) + 1) % 6;
      if (flake._tick === 0) {
        flake.inZone = isPointInTeamTerritory(flake.x, flake.y, snowCells, CS);
      }
      const inFrost = flake.inZone;
      const targetIntensity = inFrost ? 1.0 : 0.25;
      flake.intensity = flake.intensity !== undefined ? flake.intensity + (targetIntensity - flake.intensity) * 0.12 * dtScale : targetIntensity;

      const fadeIn = Math.min(1, (flake.maxLife - flake.life) / 25);
      const fadeOut = Math.min(1, flake.life / 25);
      const a = Math.max(0, Math.min(1, flake.baseAlpha * fadeIn * fadeOut * flake.intensity));

      if (snowSprite) {
        const drawR = flake.size * (inFrost ? 3.2 : 2.5);
        ctx.globalAlpha = a;
        ctx.drawImage(snowSprite, flake.x - drawR, flake.y - drawR, drawR * 2, drawR * 2);
      } else {
        ctx.fillStyle = `rgba(224, 242, 254, ${a})`;
        ctx.beginPath();
        ctx.arc(flake.x, flake.y, flake.size * (inFrost ? 1.0 : 0.85), 0, Math.PI * 2);
        ctx.fill();
      }

      if (flake.life <= 0 || flake.y > C.CANVAS_SIZE || flake.x < 0 || flake.x > C.CANVAS_SIZE) {
        ambientSnowRef.current.splice(i, 1);
      }
    }
    ctx.restore();

    const emberOrangeSprite = getAmbientParticleSprite('emberOrange', 'rgba(255, 110, 40, 1)', 'rgba(255, 80, 20, 0.55)');
    const emberGoldSprite = getAmbientParticleSprite('emberGold', 'rgba(255, 200, 60, 1)', 'rgba(255, 175, 35, 0.55)');
    const ashCells = voronoi._ashCells || (voronoi._ashCells = cells.filter(c => c.team === 'ash' && c.polygon && c.polygon.length >= 3));
    ctx.save();
    while (ambientEmbersRef.current.length < 28) {
      const inTerritorySpawn = ashCells.length > 0 && Math.random() < 0.65;
      let ex, ey;
      if (inTerritorySpawn) {
        const cell = ashCells[Math.floor(Math.random() * ashCells.length)];
        const ang = Math.random() * Math.PI * 2;
        const dist = Math.sqrt(Math.random()) * ((cell.radius || 2) * CS * 0.95);
        ex = cell.center.x * CS + Math.cos(ang) * dist;
        ey = cell.center.y * CS + Math.sin(ang) * dist + Math.random() * 15;
      } else {
        ex = Math.random() * C.CANVAS_SIZE;
        ey = Math.random() * C.CANVAS_SIZE * 0.85 + 20;
      }
      const isOrange = Math.random() > 0.45;
      ambientEmbersRef.current.push({
        x: ex,
        y: ey,
        vy: -(Math.random() * 0.55 + 0.30),
        vx: (Math.random() - 0.5) * 0.35,
        size: Math.random() * 1.8 + 1.1,
        baseAlpha: Math.random() * 0.40 + 0.50,
        life: Math.floor(Math.random() * 130 + 80),
        maxLife: 210,
        flickerSpeed: Math.random() * 0.08 + 0.05,
        seed: Math.random() * 10,
        isOrange,
        color: isOrange ? '255, 80, 20' : '255, 175, 35',
        intensity: inTerritorySpawn ? 1.0 : 0.25,
        inZone: inTerritorySpawn,
        _tick: Math.floor(Math.random() * 6)
      });
    }

    for (let i = ambientEmbersRef.current.length - 1; i >= 0; i--) {
      const ember = ambientEmbersRef.current[i];
      ember.y += ember.vy * dtScale;
      ember.x += ember.vx * dtScale;
      ember.life -= dtScale;

      ember._tick = ((ember._tick || 0) + 1) % 6;
      if (ember._tick === 0) {
        ember.inZone = isPointInTeamTerritory(ember.x, ember.y, ashCells, CS);
      }
      const inAsh = ember.inZone;
      const targetIntensity = inAsh ? 1.0 : 0.25;
      ember.intensity = ember.intensity !== undefined ? ember.intensity + (targetIntensity - ember.intensity) * 0.12 * dtScale : targetIntensity;

      const fadeIn = Math.min(1, (ember.maxLife - ember.life) / 20);
      const fadeOut = Math.min(1, ember.life / 20);
      const flick = 0.55 + 0.45 * Math.sin((now * 0.016) * ember.flickerSpeed + ember.seed);
      const a = Math.max(0, Math.min(1, ember.baseAlpha * fadeIn * fadeOut * Math.max(0.15, flick) * ember.intensity));

      const emberSprite = ember.isOrange ? emberOrangeSprite : emberGoldSprite;
      if (emberSprite) {
        const drawR = ember.size * (inAsh ? 3.4 : 2.5);
        ctx.globalAlpha = a;
        ctx.drawImage(emberSprite, ember.x - drawR, ember.y - drawR, drawR * 2, drawR * 2);
      } else {
        ctx.fillStyle = `rgba(${ember.color}, ${a})`;
        ctx.beginPath();
        ctx.arc(ember.x, ember.y, ember.size * (inAsh ? 1.0 : 0.85), 0, Math.PI * 2);
        ctx.fill();
      }

      if (ember.life <= 0 || ember.y < 0 || ember.x < 0 || ember.x > C.CANVAS_SIZE) {
        ambientEmbersRef.current.splice(i, 1);
      }
    }
    ctx.restore();
  }

  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
}
