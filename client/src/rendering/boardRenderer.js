import * as C from '@shared/constants.js';
import { computePowerDiagram, isPointInPolygon } from '@shared/voronoi.js';
import { getValidMoves, getPieceMoveRadius, getPieceAttackRadius } from '@shared/utils.js';
import { getPushbackDistance } from '@shared/combatHelpers.js';
import { drawGlacialWallArcs } from '@iceWeaverClient/glacialWall.js';
import * as Effects from '@/effects';
import { drawCastAnimations } from '../services/spriteAnimator.js';
import { drawAllShrineEffects } from '../effects/shrineEffects.js';

export function isPointInTeamTerritory(px, py, cells, CS) {
  if (!cells || cells.length === 0) return false;
  const gx = px / CS;
  const gy = py / CS;
  for (let c = 0; c < cells.length; c++) {
    const cell = cells[c];
    const dx = gx - cell.center.x;
    const dy = gy - cell.center.y;
    const maxR = (cell.radius || 2.5) * 1.05;
    if (dx * dx + dy * dy > maxR * maxR) continue;

    // Cache polygon bounding box on cell for fast rejection (Optimization 7)
    if (!cell._bbox && cell.polygon && cell.polygon.length >= 3) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let p = 0; p < cell.polygon.length; p++) {
        const pt = cell.polygon[p];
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
    for (let i = 0; i < stops.length; i++) {
      grad.addColorStop(stops[i][0], stops[i][1]);
    }
    if (reticleGradCache.size > 64) reticleGradCache.clear();
    reticleGradCache.set(key, grad);
  }
  return grad;
}

export function clearCraterCache() {
  craterCache.clear();
}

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

      // Invalidate craterCache if cell size (CS) changed upon window resize (Optimization 9)
      if (lastRecordedCS !== null && lastRecordedCS !== CS) {
        craterCache.clear();
      }
      lastRecordedCS = CS;

      // --- Background canvas: Territory Trails (renders UNDER pieces at z-5) ---
      if (bgCtx) {
        bgCtx.save();
        if (isAshLocal) {
          bgCtx.translate(C.CANVAS_SIZE, C.CANVAS_SIZE);
          bgCtx.rotate(Math.PI);
        }

        const pieces = currentGs?.pieces || [];
        const piecesKey = currentGs?._piecesKey || (currentGs ? (currentGs._piecesKey = pieces
          .map(p => `${p.id}:${Number(p.col).toFixed(2)},${Number(p.row).toFixed(2)},${p.currentHp},${p.power},${p.isVeteran ? 1 : 0}`)
          .join('|')) : '');
        let terrainKey = '';
        const st = currentGs?.specialTerrains;
        if (st && st.length > 0) {
          for (let ti = 0; ti < st.length; ti++) {
            const t = st[ti];
            terrainKey += (ti > 0 ? ';' : '') + t.type + ':' + t.row + ',' + t.col;
          }
        }
        // Cache key tracks piece configuration, game start, and terrain without forcing cache invalidation on idle turn switches
        const newKey = `${piecesKey}_${currentGs?.gameStarted ? 1 : 0}_${terrainKey}`;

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

            // 1. Draw each unit's bounded territorial influence with seamless organic elemental blending
            (voronoi.cells || []).forEach(cell => {
              const poly = (cell.renderPolygon && cell.renderPolygon.length >= 3) ? cell.renderPolygon : cell.polygon;
              if (!poly || poly.length < 3) return;

              tCtx.beginPath();
              tCtx.moveTo(poly[0].x * CS, poly[0].y * CS);
              for (let k = 1; k < poly.length; k++) {
                tCtx.lineTo(poly[k].x * CS, poly[k].y * CS);
              }
              tCtx.closePath();

              const cx = cell.center.x * CS;
              const cy = cell.center.y * CS;
              const radiusPx = (cell.radius || 2.0) * CS;
              
              // Reuse cached gradient if available (Optimization 10)
              const gradKey = `${cell.team}_${Math.round(cx)}_${Math.round(cy)}_${Math.round(radiusPx)}`;
              let grad = gradCache && typeof gradCache.get === 'function' ? gradCache.get(gradKey) : null;
              if (!grad) {
                grad = tCtx.createRadialGradient(cx, cy, CS * 0.1, cx, cy, radiusPx);
                if (cell.team === 'snow') {
                  // Deep Glacial Permafrost (Darkened, Rich Cold Ice)
                  grad.addColorStop(0, 'rgba(4, 28, 48, 0.84)');
                  grad.addColorStop(0.3, 'rgba(2, 68, 108, 0.52)');
                  grad.addColorStop(0.65, 'rgba(7, 112, 160, 0.22)');
                  grad.addColorStop(0.85, 'rgba(14, 165, 233, 0.07)');
                  grad.addColorStop(1, 'rgba(2, 132, 199, 0.0)');
                } else {
                  // Deep Volcanic Scorched Magma (Darkened, Basalt Obsidian)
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
            });
          }
        }

        if (terrCacheRef.current) {
          bgCtx.drawImage(terrCacheRef.current, 0, 0);
        }

        // --- Ground Layer: Death Meteor Scorched Blast Radius ---
        if (currentGs.deathMeteors && currentGs.deathMeteors.length > 0) {
          currentGs.deathMeteors.forEach(m => {
            const radius = 2;
            const dur = m.duration !== undefined ? m.duration : 6;
            const decay = Math.max(0.2, dur / 6);
            for (let dr = -radius; dr <= radius; dr++) {
              for (let dc = -radius; dc <= radius; dc++) {
                const dist = Math.hypot(dr, dc);
                if (dist > radius) continue;
                const tr = m.r + dr, tc = m.c + dc;
                if (tr < 0 || tr >= 10 || tc < 0 || tc >= 10) continue;
                const alpha = Math.max(0.08, (0.65 - dist * 0.16) * decay);
                bgCtx.save();
                bgCtx.fillStyle = `rgba(30, 8, 2, ${alpha * 0.85})`;
                bgCtx.fillRect(tc * CS, tr * CS, CS, CS);
                bgCtx.strokeStyle = `rgba(255, 60, 0, ${alpha * 0.7})`;
                bgCtx.lineWidth = 1.5;
                const cx = (tc + 0.5) * CS;
                const cy = (tr + 0.5) * CS;
                for (let si = 0; si < 3; si++) {
                  const ang = (si / 3) * Math.PI * 2 + (tc * 1.3 + tr * 0.7);
                  bgCtx.beginPath();
                  bgCtx.moveTo(cx + Math.cos(ang) * 4, cy + Math.sin(ang) * 4);
                  bgCtx.lineTo(cx + Math.cos(ang) * (CS * 0.42), cy + Math.sin(ang) * (CS * 0.42));
                  bgCtx.stroke();
                }
                bgCtx.restore();
              }
            }
          });
        }

        // --- Ground Layer: Special Terrains (Permanent Crater Black Mass, Magma Shards, Icy Ground) ---
        if (currentGs.specialTerrains && currentGs.specialTerrains.length > 0) {
          currentGs.specialTerrains.forEach(t => {
            const cx = (t.col + 0.5) * CS;
            const cy = (t.row + 0.5) * CS;
            const x = t.col * CS;
            const y = t.row * CS;

            if (t.type === 'crater') {
              const seed = (Math.round(t.row) * 73 + Math.round(t.col) * 179);
              const craterKey = `${t.row},${t.col}_${CS}`;
              let offscreenCrater = craterCache.get(craterKey);

              // 1-3. Pre-render static crater components (debris, basalt blocks, pit layers) to offscreen canvas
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

                // Base Scorched Earth (Irregular dark charcoal rectangular & square blast slabs)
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

                // Fractured Basalt Rim Blocks (Solid Random Rectangles and Squares)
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

                // Sunken Central Pit (Deep Abyss Rectangles)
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

              bgCtx.save();
              if (offscreenCrater) {
                bgCtx.drawImage(offscreenCrater, cx - CS, cy - CS);
              }

              // 4. Molten Magma Core (layered glow avoids expensive shadowBlur)
              const pulse = 0.85 + 0.15 * Math.sin(performance.now() * 0.003 + seed);
              const magmaW = CS * 0.22;
              const magmaH = CS * 0.20;

              bgCtx.save();
              bgCtx.fillStyle = `rgba(255, 60, 0, ${pulse * 0.28})`;
              bgCtx.fillRect(cx - magmaW * 0.8, cy - magmaH * 0.8, magmaW * 1.6, magmaH * 1.6);

              bgCtx.fillStyle = `rgba(220, 50, 0, ${pulse * 0.9})`;
              bgCtx.fillRect(cx - magmaW / 2, cy - magmaH / 2, magmaW, magmaH);

              // Hot inner molten core
              bgCtx.fillStyle = `rgba(255, 160, 30, ${pulse * 0.95})`;
              bgCtx.fillRect(cx - magmaW * 0.3, cy - magmaH * 0.3, magmaW * 0.6, magmaH * 0.6);

              // Molten gold center sliver
              bgCtx.fillStyle = `rgba(255, 240, 180, ${pulse})`;
              bgCtx.fillRect(cx - magmaW * 0.12, cy - magmaH * 0.12, magmaW * 0.24, magmaH * 0.24);
              bgCtx.restore();

              bgCtx.shadowBlur = 0;
              bgCtx.shadowColor = 'transparent';
              bgCtx.restore();
            } else if (t.type === 'magmaShards') {
              bgCtx.save();
              bgCtx.fillStyle = 'rgba(255, 60, 0, 0.25)';
              bgCtx.fillRect(x, y, CS, CS);
              bgCtx.strokeStyle = 'rgba(255, 120, 0, 0.7)';
              bgCtx.lineWidth = 1.5;
              bgCtx.strokeRect(x + 2, y + 2, CS - 4, CS - 4);
              bgCtx.restore();
            } else if (t.type === 'icyGround') {
              bgCtx.save();
              bgCtx.fillStyle = 'rgba(0, 200, 255, 0.2)';
              bgCtx.fillRect(x, y, CS, CS);
              bgCtx.strokeStyle = 'rgba(100, 220, 255, 0.6)';
              bgCtx.lineWidth = 1.5;
              bgCtx.strokeRect(x + 2, y + 2, CS - 4, CS - 4);
              bgCtx.restore();
            }
          });
        }
        bgCtx.restore();
      }


}

let _reticleTransition = {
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

export function renderInteractiveReticles(ctx, currentGs, isAshLocal, CS, mousePos, hoveredAbilityKey) {

      // Draw Shrine Circle
      const shrineCx = 5 * CS;
      const shrineCy = 5 * CS;
      const shrineRadius = CS * 1.0;
      ctx.save();
      if (currentGs.shrineIsOverloaded) {
        ctx.strokeStyle = `rgba(255, 30, 30, ${0.7 + 0.3 * Math.sin(performance.now() * 0.01)})`;
        ctx.lineWidth = 4;
        ctx.shadowColor = 'red';
        ctx.shadowBlur = 15;
      } else if (currentGs.shrineChargeLevel > 0) {
        ctx.strokeStyle = `rgba(186, 85, 211, ${0.7 + 0.3 * Math.sin(performance.now() * 0.005)})`;
        ctx.lineWidth = 4;
        ctx.shadowColor = 'mediumpurple';
        ctx.shadowBlur = 12;
      } else {
        // Subtle ancient arcane resonance ring (blends smoothly into the stone dais art, NO raw yellow wire)
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.22)';
        ctx.lineWidth = 1.5;
        ctx.shadowColor = 'rgba(192, 132, 252, 0.4)';
        ctx.shadowBlur = 6;
      }
      ctx.beginPath();
      ctx.arc(shrineCx, shrineCy, shrineRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Draw Glacial Wall 3-point targeting 1-radius circle & selected points preview
      if (
        currentGs.selectedPiece &&
        (currentGs.currentState === 'WALL_PLACEMENT_FIRST' ||
          currentGs.currentState === 'WALL_PLACEMENT_SECOND' ||
          currentGs.currentState === 'WALL_PLACEMENT_THIRD')
      ) {
        const selP = currentGs.selectedPiece;
        const pts = currentGs.wallPoints || [];
        let anchor = null;
        if (currentGs.currentState === 'WALL_PLACEMENT_FIRST') {
          anchor = { row: selP.row, col: selP.col };
        } else if (currentGs.currentState === 'WALL_PLACEMENT_SECOND' && pts[0]) {
          anchor = pts[0];
        } else if (currentGs.currentState === 'WALL_PLACEMENT_THIRD' && pts[1]) {
          anchor = pts[1];
        }

        if (anchor) {
          ctx.save();
          const ax = (anchor.col + 0.5) * CS;
          const ay = (anchor.row + 0.5) * CS;
          const targetRadiusPx = 1.5 * CS;
          const radiusPx = currentGs.currentState === 'WALL_PLACEMENT_FIRST'
            ? getAnimatedReticleRadius(selP.id, targetRadiusPx)
            : targetRadiusPx;

          ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
          ctx.strokeStyle = 'rgba(125, 211, 252, 0.9)';
          ctx.lineWidth = 2;
          if (currentGs.currentState === 'WALL_PLACEMENT_THIRD' && pts[0] && pts[1]) {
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
            pts.forEach((pt, idx) => {
              const px = (pt.col + 0.5) * CS;
              const py = (pt.row + 0.5) * CS;
              if (idx === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            });
            ctx.stroke();
            pts.forEach((pt) => {
              ctx.fillStyle = 'rgba(125, 211, 252, 0.95)';
              ctx.beginPath();
              ctx.arc((pt.col + 0.5) * CS, (pt.row + 0.5) * CS, 5, 0, Math.PI * 2);
              ctx.fill();
            });
          }
          ctx.restore();
        }
      }

      // Draw Selected Piece Movement: Highlight possible move region, and highlight final spot a bit
      if (currentGs.selectedPiece && currentGs.currentState !== 'ABILITY_TARGETING' && currentGs.currentState !== 'WALL_PLACEMENT_FIRST' && currentGs.currentState !== 'WALL_PLACEMENT_SECOND' && currentGs.currentState !== 'WALL_PLACEMENT_THIRD') {
        const selP = currentGs.selectedPiece;
        const selCenterC = selP.col + 0.5;
        const selCenterR = selP.row + 0.5;
        const selCx = selCenterC * CS;
        const selCy = selCenterR * CS;
        const maxRadius = (typeof getPieceMoveRadius === 'function') ? getPieceMoveRadius(selP, currentGs) : (selP.agility || 2);
        const attackRadius = (typeof getPieceAttackRadius === 'function') ? getPieceAttackRadius(selP, currentGs) : maxRadius;
        const moveRadiusPx = getAnimatedReticleRadius(selP.id, maxRadius * CS);
        const isSnow = selP.team === 'snow';
        const primaryColor = isSnow ? 'rgba(56, 189, 248, ' : 'rgba(249, 115, 22, ';
        const glowColor = isSnow ? 'rgba(56, 189, 248, 0.65)' : 'rgba(239, 68, 68, 0.65)';

        ctx.save();

        // Collect all obstacles that block line-of-sight
        const obstacles = [];
        (currentGs.pieces || []).forEach(p => {
          if (p.id === selP.id || (typeof p.currentHp === 'number' && p.currentHp <= 0)) return;
          obstacles.push({
            x: (p.col + 0.5) * CS,
            y: (p.row + 0.5) * CS,
            radius: 0.50 * CS
          });
        });
        const wallSegments = [];
        (currentGs.glacialWalls || []).forEach(w => {
          if (w.duration !== undefined && w.duration <= 0) return;
          if (w.type === 'glacialArc' && Array.isArray(w.points) && w.points.length >= 2) {
            for (let i = 0; i < w.points.length - 1; i++) {
              const a = w.points[i], b = w.points[i + 1];
              wallSegments.push({
                x1: (a.col + 0.5) * CS,
                y1: (a.row + 0.5) * CS,
                x2: (b.col + 0.5) * CS,
                y2: (b.row + 0.5) * CS
              });
            }
            return;
          }
          obstacles.push({
            x: (w.col + 0.5) * CS,
            y: (w.row + 0.5) * CS,
            radius: 0.50 * CS
          });
        });
        (currentGs.voidSquares || []).forEach(v => {
          obstacles.push({
            x: (v.col + 0.5) * CS,
            y: (v.row + 0.5) * CS,
            radius: 0.50 * CS
          });
        });
        (currentGs.specialTerrains || []).forEach(st => {
          if (st.type === 'crater') {
            obstacles.push({
              x: (st.col + 0.5) * CS,
              y: (st.row + 0.5) * CS,
              radius: 0.50 * CS
            });
          }
        });

        // 1. Highlight the possible move region (Darkened, atmospheric combat aura)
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

        // Elegant perimeter line defining the possible move boundary
        ctx.strokeStyle = `${primaryColor}0.65)`;
        ctx.lineWidth = 1.5;
        ctx.shadowColor = glowColor;
        ctx.shadowBlur = 7;
        ctx.beginPath();
        ctx.arc(selCx, selCy, moveRadiusPx, 0, Math.PI * 2);
        ctx.stroke();

        // 1b. Ranged Attackers: Draw outer Damage / Attack Range ring distinct from Movement Range
        if (attackRadius > maxRadius + 0.05) {
          const attackRadiusPx = getAnimatedReticleRadius(`${selP.id}_atk`, attackRadius * CS);
          ctx.save();
          ctx.fillStyle = 'rgba(239, 68, 68, 0.05)';
          ctx.beginPath();
          ctx.arc(selCx, selCy, attackRadiusPx, 0, Math.PI * 2);
          ctx.arc(selCx, selCy, moveRadiusPx, 0, Math.PI * 2, true);
          ctx.fill();

          ctx.setLineDash([8, 6]);
          ctx.strokeStyle = 'rgba(248, 113, 113, 0.78)';
          ctx.lineWidth = 1.75;
          ctx.shadowColor = 'rgba(239, 68, 68, 0.5)';
          ctx.shadowBlur = 6;
          ctx.beginPath();
          ctx.arc(selCx, selCy, attackRadiusPx, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }

        // 1b. Cut out covered / blocked shadow areas directly behind obstacles and draw line-of-sight borders
        if (obstacles.length > 0 || wallSegments.length > 0) {
          ctx.save();
          // Clip strictly inside the movement circle
          ctx.beginPath();
          ctx.arc(selCx, selCy, moveRadiusPx + 2, 0, Math.PI * 2);
          ctx.clip();

          // Use 'destination-out' to cleanly erase the highlighted move area in the covered cone
          ctx.globalCompositeOperation = 'destination-out';
          ctx.fillStyle = 'rgba(0, 0, 0, 1)';

          const visibleRays = [];
          const visibleWallRays = [];

          wallSegments.forEach(seg => {
            const theta1 = Math.atan2(seg.y1 - selCy, seg.x1 - selCx);
            const theta2 = Math.atan2(seg.y2 - selCy, seg.x2 - selCx);
            let diff = theta2 - theta1;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            const anticlockwise = diff < 0;

            const farDist = moveRadiusPx + 30;
            const f1x = selCx + farDist * Math.cos(theta1);
            const f1y = selCy + farDist * Math.sin(theta1);
            const f2x = selCx + farDist * Math.cos(theta2);
            const f2y = selCy + farDist * Math.sin(theta2);

            ctx.beginPath();
            ctx.moveTo(seg.x1, seg.y1);
            ctx.lineTo(f1x, f1y);
            ctx.arc(selCx, selCy, farDist, theta1, theta2, anticlockwise);
            ctx.lineTo(seg.x2, seg.y2);
            ctx.closePath();
            ctx.fill();

            visibleWallRays.push({ x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2, f1x, f1y, f2x, f2y });
          });

          obstacles.forEach(obs => {
            const dx = obs.x - selCx;
            const dy = obs.y - selCy;
            const dist = Math.hypot(dx, dy);

            if (dist <= obs.radius + 2 || dist > moveRadiusPx + obs.radius) return;

            const alpha = Math.atan2(dy, dx);
            const halfSpread = Math.asin(Math.min(0.999, obs.radius / dist));
            const theta1 = alpha - halfSpread;
            const theta2 = alpha + halfSpread;
            const L = Math.sqrt(Math.max(0, dist * dist - obs.radius * obs.radius));

            // Tangent contact points on obstacle silhouette
            const t1x = selCx + L * Math.cos(theta1);
            const t1y = selCy + L * Math.sin(theta1);
            const t2x = selCx + L * Math.cos(theta2);
            const t2y = selCy + L * Math.sin(theta2);

            // Projection points extending past movement boundary
            const farDist = moveRadiusPx + 30;
            const f1x = selCx + farDist * Math.cos(theta1);
            const f1y = selCy + farDist * Math.sin(theta1);
            const f2x = selCx + farDist * Math.cos(theta2);
            const f2y = selCy + farDist * Math.sin(theta2);

            ctx.beginPath();
            ctx.moveTo(t1x, t1y);
            ctx.lineTo(f1x, f1y);
            ctx.arc(selCx, selCy, farDist, theta1, theta2);
            ctx.lineTo(t2x, t2y);
            ctx.closePath();
            ctx.fill();

            visibleRays.push({ obs, alpha, theta1, theta2, t1x, t1y, t2x, t2y, f1x, f1y, f2x, f2y });
          });

          ctx.restore();
        }

        // 2. Highlight the final destination spot under the mouse with exact pixel synchronization
        if (mousePos && mousePos.active) {
          const mouseR = mousePos.r;
          const mouseC = mousePos.c;
          const mouseDist = Math.hypot(mouseC - selCenterC, mouseR - selCenterR);

          // Verify line-of-sight for hover target so covered area is not highlighted
          const mouseTargetPiece = (currentGs.pieces || []).find(
            p => Math.hypot((p.row + 0.5) - mouseR, (p.col + 0.5) - mouseC) <= 0.65
          );
          const losToMouse = C.hasLineOfSight(selP.row, selP.col, mouseR - 0.5, mouseC - 0.5, currentGs, {
            ignoredPieceId: selP.id,
            targetPieceId: mouseTargetPiece?.id || null
          });

          // Check if hovering near an enemy piece to attack (uses attackRadius for ranged attackers)
          const nearbyEnemy = (mouseDist <= attackRadius + 0.15 && losToMouse.hasLos)
            ? (currentGs.pieces || []).find(
                p => p.team !== selP.team && Math.hypot((p.row + 0.5) - mouseR, (p.col + 0.5) - mouseC) <= 0.65
              )
            : null;

          if (nearbyEnemy || (mouseDist <= maxRadius + 0.15 && losToMouse.hasLos)) {
            // Exact canvas coordinates matching mouse position directly (zero offset)
            const mCx = mouseC * CS;
            const mCy = mouseR * CS;

            if (nearbyEnemy) {
              const enCx = (nearbyEnemy.col + 0.5) * CS;
              const enCy = (nearbyEnemy.row + 0.5) * CS;
              
              // Tactical corner brackets framing the enemy
              const effR = CS * 0.44;
              const bracketLen = CS * 0.14;

              ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
              ctx.lineWidth = 1.6;
              ctx.shadowColor = 'rgba(239, 68, 68, 0.5)';
              ctx.shadowBlur = 6;

              // Top-Left
              ctx.beginPath();
              ctx.moveTo(enCx - effR, enCy - effR + bracketLen);
              ctx.lineTo(enCx - effR, enCy - effR);
              ctx.lineTo(enCx - effR + bracketLen, enCy - effR);
              ctx.stroke();

              // Top-Right
              ctx.beginPath();
              ctx.moveTo(enCx + effR - bracketLen, enCy - effR);
              ctx.lineTo(enCx + effR, enCy - effR);
              ctx.lineTo(enCx + effR, enCy - effR + bracketLen);
              ctx.stroke();

              // Bottom-Left
              ctx.beginPath();
              ctx.moveTo(enCx - effR, enCy + effR - bracketLen);
              ctx.lineTo(enCx - effR, enCy + effR);
              ctx.lineTo(enCx - effR + bracketLen, enCy + effR);
              ctx.stroke();

              // Bottom-Right
              ctx.beginPath();
              ctx.moveTo(enCx + effR - bracketLen, enCy + effR);
              ctx.lineTo(enCx + effR, enCy + effR);
              ctx.lineTo(enCx + effR, enCy + effR - bracketLen);
              ctx.stroke();
            } else {
              // Highlight the final spot a bit
              const spotRadius = CS * 0.38;

              // Soft radial destination ground glow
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

              // Clean destination ring
              ctx.strokeStyle = isSnow ? 'rgba(186, 230, 253, 0.65)' : 'rgba(254, 215, 170, 0.65)';
              ctx.lineWidth = 1.3;
              ctx.shadowColor = isSnow ? 'rgba(56, 189, 248, 0.45)' : 'rgba(239, 68, 68, 0.45)';
              ctx.shadowBlur = 5;
              ctx.beginPath();
              ctx.arc(mCx, mCy, spotRadius, 0, Math.PI * 2);
              ctx.stroke();

              // Subtle center pip
              ctx.fillStyle = isSnow ? 'rgba(224, 242, 254, 0.85)' : 'rgba(254, 240, 138, 0.85)';
              ctx.shadowBlur = 3;
              ctx.beginPath();
              ctx.arc(mCx, mCy, 2.0, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        ctx.restore();
      }

      // Draw dynamic Glacial Wall arcs (after movement shadow so walls are never clipped)
      drawGlacialWallArcs(ctx, currentGs, CS);

      // Valid Ability Usage Circle & Vector Targeting Reticles
      const activeHoveredAbility = hoveredAbilityKey;
      const isWallPlacement =
        currentGs.currentState === 'WALL_PLACEMENT_FIRST' ||
        currentGs.currentState === 'WALL_PLACEMENT_SECOND' ||
        currentGs.currentState === 'WALL_PLACEMENT_THIRD';
      const isAbilityActive = !isWallPlacement && currentGs.currentState === 'ABILITY_TARGETING' && currentGs.selectedPiece;

      if (isAbilityActive) {
        const caster = currentGs.selectedPiece;
        const abilityKey = currentGs.abilityContext?.abilityKey || activeHoveredAbility || caster.ability?.key;
        const ability = C.ABILITIES[abilityKey];

        if (ability) {
          const casterCenterC = caster.col + 0.5;
          const casterCenterR = caster.row + 0.5;
          const cCx = casterCenterC * CS;
          const cCy = casterCenterR * CS;
          const isTestCaster = currentGs.testMode && !!C.UNIT_REGISTRY?.[caster.key];
          const maxEffectiveRange = isTestCaster ? 10 : (ability.range !== undefined ? ability.range : 2.5);
          const rangePx = getAnimatedReticleRadius(caster.id, maxEffectiveRange * CS);
          const radiusPx = (ability.radius || (abilityKey === 'ObsidianPillar' ? 1.0 : 2.0)) * CS;
          const isSnow = caster.team === 'snow';

          ctx.save();

          // 1. Valid Ability Usage Circle — Luminous radial aura fill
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

          // 1b. Dynamic Vision Blocking & Line-of-Sight Indicators (No heavy blackening cone overlays)
          // Line-of-sight checks are evaluated dynamically for the targeting reticle/guide line without casting dark shadow cones across the board.
          const isSkyAbility = ['FrostfallBlessing', 'ReignOfFire', 'GlacialFracture'].includes(abilityKey);

          // 2. High-Luminance Perimeter Boundary Ring (The crisp boundary of valid range)
          ctx.strokeStyle = isSnow ? 'rgba(186, 230, 253, 0.95)' : 'rgba(254, 240, 138, 0.95)';
          ctx.lineWidth = 2.4;
          ctx.shadowColor = isSnow ? '#38bdf8' : '#f59e0b';
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.arc(cCx, cCy, rangePx, 0, Math.PI * 2);
          ctx.stroke();

          // 3. Counter-Rotating Outer Dashed Rune Arc
          ctx.save();
          ctx.translate(cCx, cCy);
          ctx.rotate(-animTime * 0.5);
          ctx.strokeStyle = isSnow ? 'rgba(56, 189, 248, 0.65)' : 'rgba(239, 68, 68, 0.65)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([8, 10]);
          ctx.beginPath();
          ctx.arc(0, 0, rangePx + 4, 0, Math.PI * 2);
          ctx.stroke();

          // 4. Subtle Cardinal Runic Ticks at 0, 90, 180, 270 degrees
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

          // 5. Targeting Reticle / Cursor
          if (mousePos && mousePos.active) {
            const mR = mousePos.r;
            const mC = mousePos.c;
            const distFromCaster = Math.hypot(mC - casterCenterC, mR - casterCenterR);
            let isValidTarget = distFromCaster <= maxEffectiveRange + 0.15;
            const mCx = mC * CS;
            const mCy = mR * CS;

            // Line-of-sight obstruction check for mouse hover
            const targetPiece = C.getPieceAt(mR, mC, currentGs.pieces);
            let isVisionBlocked = false;
            let blockerInfo = null;
            if (isValidTarget && !isSkyAbility && ability.canBeBlocked !== false) {
              const targetTileR = Math.max(0, Math.min(9, Math.floor(mR)));
              const targetTileC = Math.max(0, Math.min(9, Math.floor(mC)));
              const targetR = targetPiece ? targetPiece.row : targetTileR;
              const targetC = targetPiece ? targetPiece.col : targetTileC;
              const losResult = C.hasLineOfSight(caster.row, caster.col, targetR, targetC, currentGs, {
                ignoredPieceId: caster.id,
                targetPieceId: targetPiece?.id || null
              });
              if (!losResult.hasLos) {
                isVisionBlocked = true;
                blockerInfo = losResult.blocker;
                isValidTarget = false;
              }
            }

            // Targeting guide line from caster to reticle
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

                // Collision impact ring at blocker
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
              // Red obstruction ring
              ctx.strokeStyle = '#ef4444';
              ctx.lineWidth = 2;
              ctx.fillStyle = 'rgba(239, 68, 68, 0.18)';
              ctx.beginPath();
              ctx.arc(0, 0, 14, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();

              // Diagonal slash
              ctx.beginPath();
              ctx.moveTo(-9, -9);
              ctx.lineTo(9, 9);
              ctx.stroke();

              // Badge text
              ctx.font = 'bold 10px monospace';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillStyle = '#fca5a5';
              ctx.shadowColor = 'rgba(0,0,0,0.9)';
              ctx.shadowBlur = 4;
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
                  ctx.shadowBlur = 6;
                  ctx.beginPath();
                  ctx.arc(mCx, mCy, radiusPx, 0, Math.PI * 2);
                  ctx.stroke();

                  // Crystalline crosshair (same center icon as GlacialFracture)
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

                  // Minimal 60-degree directional fire arc anchored to Ash Tyrant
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
                  ctx.shadowBlur = 6;
                  ctx.beginPath();
                  ctx.moveTo(cCx, cCy);
                  ctx.arc(cCx, cCy, rangePx, angle - arcSpread, angle + arcSpread);
                  ctx.closePath();
                  ctx.stroke();
                  ctx.restore();

                  // Flaming Crosshair at center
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
                  ctx.shadowBlur = 12;
                  ctx.beginPath();
                  ctx.arc(mCx, mCy, radiusPx, 0, Math.PI * 2);
                  ctx.stroke();

                  // Crystalline crosshair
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
                // Out of range indicator at mouse position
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
            } else if (abilityKey === 'ObsidianPillar') {
              if (isValidTarget) {
                const targetPiece = C.getPieceAt(mR, mC, currentGs.pieces);
                const tileR = Math.max(0, Math.min(9, Math.floor(mR)));
                const tileC = Math.max(0, Math.min(9, Math.floor(mC)));
                const isWall = (currentGs.glacialWalls || []).some(w => Math.round(w.row) === tileR && Math.round(w.col) === tileC);
                const isVoid = (currentGs.voidSquares || []).some(v => Math.round(v.row) === tileR && Math.round(v.col) === tileC);
                const isCrater = (currentGs.specialTerrains || []).some(t => t.type === 'crater' && Math.round(t.row) === tileR && Math.round(t.col) === tileC);

                if (targetPiece) {
                  if (targetPiece.team === caster.team) {
                    // MODE 1: Friendly Ally -> Protective Obsidian Shield Hexagon
                    ctx.save();
                    const shieldR = CS * 0.44;
                    ctx.strokeStyle = 'rgba(192, 132, 252, 0.95)';
                    ctx.lineWidth = 2.4;
                    ctx.shadowColor = 'rgba(168, 85, 247, 0.9)';
                    ctx.shadowBlur = 12;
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
                    ctx.shadowBlur = 4;
                    ctx.fillText('+2 SHIELD', mCx, mCy - shieldR - 4);
                    ctx.restore();
                  } else {
                    // MODE 2: Enemy Unit -> Strike + Knockback + Pillar
                    ctx.save();
                    const tgtR = CS * 0.44;
                    ctx.strokeStyle = 'rgba(239, 68, 68, 0.95)';
                    ctx.lineWidth = 2.2;
                    ctx.shadowColor = 'rgba(239, 68, 68, 0.85)';
                    ctx.shadowBlur = 12;

                    // Corner brackets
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

                    // Direction vector for knockback
                    const pushDist = getPushbackDistance(targetPiece, 1, currentGs);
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
                      ctx.shadowBlur = 4;
                      ctx.fillText('STEADFAST (SLAM)', mCx, mCy + tgtR + 12);
                    } else {
                      const canMove = destR >= 0 && destR < 10 && destC >= 0 && destC < 10 &&
                        !C.getPieceAt(destR, destC, currentGs.pieces) &&
                        !(currentGs.glacialWalls || []).some(w => Math.round(w.row) === destR && Math.round(w.col) === destC) &&
                        !(currentGs.voidSquares || []).some(v => Math.round(v.row) === destR && Math.round(v.col) === destC) &&
                        !(currentGs.specialTerrains || []).some(st => st.type === 'crater' && Math.round(st.row) === destR && Math.round(st.col) === destC);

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
                      ctx.shadowBlur = 4;
                      ctx.fillText(canMove ? 'KNOCKBACK' : 'COLLISION (DAZE)', mCx, mCy + tgtR + 12);
                    }
                    ctx.restore();
                  }
                } else if (!isWall && !isVoid && !isCrater) {
                  // MODE 3: Empty Tile -> Minimal Obsidian Pillar Reticle Preview
                  ctx.save();
                  const pW = CS * 0.32;
                  const pH = CS * 0.32;
                  ctx.fillStyle = 'rgba(148, 163, 184, 0.08)';
                  ctx.strokeStyle = 'rgba(203, 213, 225, 0.55)';
                  ctx.lineWidth = 1.2;
                  ctx.beginPath();
                  ctx.arc(mCx, mCy, Math.max(pW, pH), 0, Math.PI * 2);
                  ctx.stroke();

                  // Minimal corner tick accents
                  const cLen = CS * 0.08;
                  ctx.strokeStyle = '#f8fafc';
                  ctx.lineWidth = 1.5;
                  ctx.beginPath();
                  // Top-left
                  ctx.moveTo(mCx - pW, mCy - pH + cLen);
                  ctx.lineTo(mCx - pW, mCy - pH);
                  ctx.lineTo(mCx - pW + cLen, mCy - pH);
                  // Top-right
                  ctx.moveTo(mCx + pW - cLen, mCy - pH);
                  ctx.lineTo(mCx + pW, mCy - pH);
                  ctx.lineTo(mCx + pW, mCy - pH + cLen);
                  // Bottom-left
                  ctx.moveTo(mCx - pW, mCy + pH - cLen);
                  ctx.lineTo(mCx - pW, mCy + pH);
                  ctx.lineTo(mCx - pW + cLen, mCy + pH);
                  // Bottom-right
                  ctx.moveTo(mCx + pW - cLen, mCy + pH);
                  ctx.lineTo(mCx + pW, mCy + pH);
                  ctx.lineTo(mCx + pW, mCy + pH - cLen);
                  ctx.stroke();

                  // Subtle center dot
                  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
                  ctx.beginPath();
                  ctx.arc(mCx, mCy, 2, 0, Math.PI * 2);
                  ctx.fill();
                  ctx.restore();
                } else {
                  // Blocked terrain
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
              // Single target or other abilities (tactical corner brackets matching normal attack lock-on)
              const hoveredPiece = (currentGs.pieces || []).find(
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
              ctx.shadowBlur = 6;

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
      }

      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
}

export function renderEnvironmentalEffects(ctx, currentGs, isAshLocal, CS, dt, ambientSnowRef, ambientEmbersRef) {
      const envDtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));

      // Draw all particle systems from effects.js
      if (Effects.drawParticles) Effects.drawParticles(currentGs, dt);
      if (Effects.drawGroundEffectParticles) Effects.drawGroundEffectParticles(currentGs);
      if (Effects.drawProjectiles) Effects.drawProjectiles(currentGs, dt);
      if (Effects.drawHelpFromAboveFog) Effects.drawHelpFromAboveFog(ctx, currentGs);
      if (Effects.drawHelpFromAboveVapors) Effects.drawHelpFromAboveVapors(ctx, currentGs);

      // Draw specific ability special animation ticks
      if (Effects.drawFrenziedDashAnimations) Effects.drawFrenziedDashAnimations(currentGs, dt);
      if (Effects.drawSummonWispAnimations) Effects.drawSummonWispAnimations(currentGs, dt);
      if (Effects.drawLavaGlobAnimations) Effects.drawLavaGlobAnimations(currentGs, dt);
      if (Effects.drawTrapDeployments) Effects.drawTrapDeployments(currentGs, dt);
      if (Effects.drawTrapTriggerAnimations) Effects.drawTrapTriggerAnimations(currentGs, dt);
      if (Effects.drawFrigidPathAnimations) Effects.drawFrigidPathAnimations(currentGs, dt);
      if (Effects.drawGlacialWallAnimations) Effects.drawGlacialWallAnimations(currentGs, dt);
      if (Effects.drawIceShardsAnimations) Effects.drawIceShardsAnimations(currentGs, dt);
      if (Effects.drawFrostArrowAnimations) Effects.drawFrostArrowAnimations(currentGs, dt);
      if (Effects.drawGroundStompAnimations) Effects.drawGroundStompAnimations(currentGs, dt);
      if (Effects.drawRimehookAnimations) Effects.drawRimehookAnimations(currentGs, dt);
      if (Effects.drawFrostShowerAnimations) Effects.drawFrostShowerAnimations(currentGs, dt);
      if (Effects.drawGlacialBoltAnimations) Effects.drawGlacialBoltAnimations(currentGs, dt);
      if (Effects.drawMagmaBoltAnimations) Effects.drawMagmaBoltAnimations(currentGs, dt);
      if (Effects.drawPummelKnockbackAnimations) Effects.drawPummelKnockbackAnimations(currentGs, dt);
      if (Effects.drawVentAnimations) Effects.drawVentAnimations(currentGs, dt);
      if (Effects.drawAColdFarewellAnimations) Effects.drawAColdFarewellAnimations(currentGs, dt);
      if (Effects.drawObsidianPillarAnimations) Effects.drawObsidianPillarAnimations(currentGs, dt);
      if (Effects.drawTheReapersTollAnimations) Effects.drawTheReapersTollAnimations(currentGs, dt);

      // Track Blizzard Storms to provide smooth spawn-in and resolve/fade-out transitions
      if (!currentGs.gameStarted) {
        currentGs.knownBlizzardStorms = [];
        currentGs.dyingBlizzardStorms = [];
      } else {
        if (!currentGs.knownBlizzardStorms) currentGs.knownBlizzardStorms = [];
        if (!currentGs.dyingBlizzardStorms) currentGs.dyingBlizzardStorms = [];
        const activeStormKeys = (currentGs.blizzardStorms || []).map(s => `${s.r},${s.c}`);
        currentGs.knownBlizzardStorms.forEach(known => {
          if (!activeStormKeys.includes(`${known.r},${known.c}`)) {
            currentGs.dyingBlizzardStorms.push({ ...known, fadeLife: 1.0 });
          }
        });
        currentGs.knownBlizzardStorms = (currentGs.blizzardStorms || []).map(s => ({ ...s }));
      }

      const drawSingleBlizzardStorm = (storm, sIdx, alphaScale, scaleFactor) => {
        const sCx = (storm.c + 0.5) * CS;
        const sCy = (storm.r + 0.5) * CS;
        const sRadiusPx = (storm.radius || 1.5) * CS * scaleFactor;
        const animTime = performance.now() * 0.002;
        if (sRadiusPx <= 2 || alphaScale <= 0.01) return;

        ctx.save();
        ctx.globalAlpha = alphaScale;
        // Subtle floating white shines only (no rotating circle or background)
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

      // Draw active Blizzard Storms with smooth spawn-in transition
      if (currentGs.blizzardStorms && currentGs.blizzardStorms.length > 0) {
        currentGs.blizzardStorms.forEach((storm, sIdx) => {
          storm._spawnProgress = Math.min(1, (storm._spawnProgress || 0) + 0.06 * envDtScale);
          const eased = 1 - Math.pow(1 - storm._spawnProgress, 3);
          drawSingleBlizzardStorm(storm, sIdx, eased, 0.45 + 0.55 * eased);
        });
      }

      // Draw resolving/fading Blizzard Storms when expired
      if (currentGs.dyingBlizzardStorms && currentGs.dyingBlizzardStorms.length > 0) {
        for (let d = currentGs.dyingBlizzardStorms.length - 1; d >= 0; d--) {
          const ds = currentGs.dyingBlizzardStorms[d];
          ds.fadeLife -= 0.035 * envDtScale;
          if (ds.fadeLife <= 0) {
            currentGs.dyingBlizzardStorms.splice(d, 1);
            continue;
          }
          drawSingleBlizzardStorm(ds, d, ds.fadeLife, 1 + (1 - ds.fadeLife) * 0.12);
        }
      }

      // Track known remnants to detect expiration and trigger smooth thawing exit transition
      if (!currentGs.gameStarted) {
        currentGs.knownGlacialRemnants = [];
        currentGs.dyingGlacialRemnants = [];
        currentGs.glacialRemnants = [];
        currentGs.blizzardStorms = [];
      } else {
        if (!currentGs.knownGlacialRemnants) currentGs.knownGlacialRemnants = [];
        if (!currentGs.dyingGlacialRemnants) currentGs.dyingGlacialRemnants = [];

        if (currentGs.glacialRemnants?.length || currentGs.knownGlacialRemnants.length) {
          const activeRemnantKeys = (currentGs.glacialRemnants || []).map(r => `${r.r},${r.c}`);
          currentGs.knownGlacialRemnants.forEach(known => {
            if (!activeRemnantKeys.includes(`${known.r},${known.c}`)) {
              currentGs.dyingGlacialRemnants.push({ ...known, thawLife: 1.0 });
            }
          });
          currentGs.knownGlacialRemnants = (currentGs.glacialRemnants || []).map(r => ({ ...r }));
        }
      }

      // Draw persistent Glacial Fracture Remnants (frost fissures, glassy ice glaze, protruding crystal shards)
      if (currentGs.glacialRemnants && currentGs.glacialRemnants.length > 0) {
        currentGs.glacialRemnants.forEach((remnant, rIdx) => {
          const rCx = (remnant.c + 0.5) * CS;
          const rCy = (remnant.r + 0.5) * CS;
          const rRadiusPx = (remnant.radius || 2) * CS;
          const animTime = performance.now() * 0.0015;
          const fadeRatio = Math.max(0.35, remnant.duration / (remnant.maxDuration || 3));

          ctx.save();

          // 1. Frosted permafrost ground glaze covering the fractured zone
          const glazeGrad = ctx.createRadialGradient(rCx, rCy, 0, rCx, rCy, rRadiusPx);
          const glazePulse = Math.sin(animTime * 1.2 + rIdx) * 0.03;
          glazeGrad.addColorStop(0, `rgba(224, 242, 254, ${(0.38 + glazePulse) * fadeRatio})`);
          glazeGrad.addColorStop(0.5, `rgba(56, 189, 248, ${(0.22 + glazePulse * 0.5) * fadeRatio})`);
          glazeGrad.addColorStop(0.85, `rgba(14, 116, 144, ${(0.14 + glazePulse * 0.3) * fadeRatio})`);
          glazeGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
          ctx.fillStyle = glazeGrad;
          ctx.beginPath();
          ctx.arc(rCx, rCy, rRadiusPx, 0, Math.PI * 2);
          ctx.fill();

          // 2. Persistent Jagged Permafrost Fissures (Thick, glowing cyan cracks with white cores)
          if (remnant.crackPaths && remnant.crackPaths.length > 0) {
            ctx.save();
            ctx.translate(rCx, rCy);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';

            // Pass A: Glowing cyan outer halo
            ctx.strokeStyle = `rgba(56, 189, 248, ${0.85 * fadeRatio})`;
            ctx.shadowColor = '#38bdf8';
            ctx.shadowBlur = 10;
            ctx.lineWidth = 4 * fadeRatio;

            remnant.crackPaths.forEach(path => {
              if (path.length < 2) return;
              ctx.beginPath();
              ctx.moveTo(path[0].c * CS, path[0].r * CS);
              for (let pt = 1; pt < path.length; pt++) {
                ctx.lineTo(path[pt].c * CS, path[pt].r * CS);
              }
              ctx.stroke();
            });

            // Pass B: Crisp white-hot crystalline core
            ctx.strokeStyle = `rgba(255, 255, 255, ${0.95 * fadeRatio})`;
            ctx.shadowBlur = 0;
            ctx.lineWidth = 1.8 * fadeRatio;

            remnant.crackPaths.forEach(path => {
              if (path.length < 2) return;
              ctx.beginPath();
              ctx.moveTo(path[0].c * CS, path[0].r * CS);
              for (let pt = 1; pt < path.length; pt++) {
                ctx.lineTo(path[pt].c * CS, path[pt].r * CS);
              }
              ctx.stroke();
            });

            ctx.restore();
          }

          // 3. Protruding faceted Ice Crystals (Prominent crystalline spires with specular gleam)
          if (remnant.crystals && remnant.crystals.length > 0) {
            remnant.crystals.forEach((cryst, cIdx) => {
              const cX = rCx + cryst.relC * CS;
              const cY = rCy + cryst.relR * CS;
              const cSize = (cryst.size || 0.4) * CS * fadeRatio;
              const glint = (Math.sin(animTime * 2.2 + cIdx * 1.5) + 1) * 0.5;

              ctx.save();
              ctx.translate(cX, cY);
              ctx.rotate(cryst.angle || 0);

              // Crystal Shadow / Frost Base
              ctx.fillStyle = `rgba(14, 116, 144, ${0.4 * fadeRatio})`;
              ctx.beginPath();
              ctx.ellipse(0, cSize * 0.25, cSize * 0.6, cSize * 0.2, 0, 0, Math.PI * 2);
              ctx.fill();

              // Facet A: Brilliant Ice-Cyan highlight
              ctx.fillStyle = `rgba(224, 242, 254, ${(0.82 + glint * 0.18) * fadeRatio})`;
              ctx.shadowColor = '#38bdf8';
              ctx.shadowBlur = 10;
              ctx.beginPath();
              ctx.moveTo(0, -cSize);
              ctx.lineTo(-cSize * 0.45, cSize * 0.3);
              ctx.lineTo(0, cSize * 0.15);
              ctx.closePath();
              ctx.fill();

              // Facet B: Deep Glacial Blue facet
              ctx.fillStyle = `rgba(56, 189, 248, ${(0.72 + glint * 0.15) * fadeRatio})`;
              ctx.beginPath();
              ctx.moveTo(0, -cSize);
              ctx.lineTo(cSize * 0.45, cSize * 0.3);
              ctx.lineTo(0, cSize * 0.15);
              ctx.closePath();
              ctx.fill();

              // Facet C: Specular spine and diamond facet border
              ctx.strokeStyle = `rgba(255, 255, 255, ${(0.92 + glint * 0.08) * fadeRatio})`;
              ctx.lineWidth = 1.4;
              ctx.beginPath();
              ctx.moveTo(0, -cSize);
              ctx.lineTo(0, cSize * 0.15);
              ctx.moveTo(-cSize * 0.45, cSize * 0.3);
              ctx.lineTo(0, -cSize);
              ctx.lineTo(cSize * 0.45, cSize * 0.3);
              ctx.stroke();

              ctx.restore();
            });
          }

          // 4. Floating Frost Motes / Glimmer
          for (let m = 0; m < 5; m++) {
            const mAngle = animTime * 0.6 + (m * Math.PI * 2 / 5);
            const mDist = rRadiusPx * (0.2 + 0.35 * Math.sin(animTime * 0.8 + m));
            const mX = rCx + Math.cos(mAngle) * mDist;
            const mY = rCy + Math.sin(mAngle) * mDist - (animTime * 10 % 18);
            ctx.fillStyle = `rgba(255, 255, 255, ${0.75 * fadeRatio})`;
            ctx.shadowColor = '#38bdf8';
            ctx.shadowBlur = 6;
            ctx.beginPath();
            ctx.arc(mX, mY, 1.8, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.restore();
        });
      }

      // Draw dying / thawing Glacial Fracture Remnants (smooth melting exit transition)
      for (let dIdx = currentGs.dyingGlacialRemnants.length - 1; dIdx >= 0; dIdx--) {
        const dying = currentGs.dyingGlacialRemnants[dIdx];
        dying.thawLife -= 0.024 * envDtScale; // ~40 frames smooth thaw
        if (dying.thawLife <= 0) {
          currentGs.dyingGlacialRemnants.splice(dIdx, 1);
          continue;
        }

        const rCx = (dying.c + 0.5) * CS;
        const rCy = (dying.r + 0.5) * CS;
        const rRadiusPx = (dying.radius || 2) * CS;
        const fadeRatio = dying.thawLife * 0.35;

        ctx.save();
        // Fading permafrost ground glaze
        const glazeGrad = ctx.createRadialGradient(rCx, rCy, 0, rCx, rCy, rRadiusPx);
        glazeGrad.addColorStop(0, `rgba(224, 242, 254, ${0.35 * fadeRatio})`);
        glazeGrad.addColorStop(0.6, `rgba(56, 189, 248, ${0.15 * fadeRatio})`);
        glazeGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = glazeGrad;
        ctx.beginPath();
        ctx.arc(rCx, rCy, rRadiusPx, 0, Math.PI * 2);
        ctx.fill();

        // Melting crystals evaporating
        if (dying.crystals) {
          dying.crystals.forEach(cryst => {
            const cX = rCx + cryst.relC * CS;
            const cY = rCy + cryst.relR * CS;
            const cSize = (cryst.size || 0.4) * CS * fadeRatio;
            ctx.save();
            ctx.translate(cX, cY);
            ctx.rotate(cryst.angle || 0);
            ctx.fillStyle = `rgba(224, 242, 254, ${0.7 * fadeRatio})`;
            ctx.beginPath();
            ctx.moveTo(0, -cSize);
            ctx.lineTo(-cSize * 0.4, cSize * 0.3);
            ctx.lineTo(cSize * 0.4, cSize * 0.3);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          });
        }

        // Rising thaw steam vapor motes
        for (let s = 0; s < 4; s++) {
          const steamAngle = (s * Math.PI / 2) + dying.thawLife * 2;
          const steamDist = rRadiusPx * (0.25 + 0.25 * s);
          const sX = rCx + Math.cos(steamAngle) * steamDist;
          const sY = rCy + Math.sin(steamAngle) * steamDist - (1 - dying.thawLife) * 30;
          ctx.fillStyle = `rgba(224, 242, 254, ${dying.thawLife * 0.45})`;
          ctx.beginPath();
          ctx.arc(sX, sY, 2.2 * dying.thawLife, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      }
      if (Effects.drawFrostfallBlessingAnimations) Effects.drawFrostfallBlessingAnimations(currentGs, dt);
      if (Effects.drawGuardianSaveAnimations) Effects.drawGuardianSaveAnimations(ctx, currentGs, dt);
      if (Effects.drawFateLinkAnimations) Effects.drawFateLinkAnimations(ctx, currentGs, dt);
      if (Effects.drawReignOfFireAnimations) Effects.drawReignOfFireAnimations(currentGs, dt);
      if (Effects.drawDeathMeteorAnimations) Effects.drawDeathMeteorAnimations(currentGs, dt);

      // Shield break shatter animations
      if (Effects.drawShieldBreakAnimations) {
        Effects.drawShieldBreakAnimations(ctx, currentGs, dt);
      }

      // Shrine dynamic ambient & atmospheric effects (Basin micro-bubbles, vapors, etc.)
      drawAllShrineEffects(ctx, currentGs, CS, dt);

      if (Effects.drawShrineEffects) Effects.drawShrineEffects(currentGs, dt);

      // ── Cast-frame ability animations (ring expand + spike rays per frame) ──
      drawCastAnimations(ctx, currentGs, CS, dt);

      // --- Ambient Elemental Territory Effects & Contested Frontline Particle Tension ---
      const isReducedMotion = typeof window !== 'undefined' && (
        window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        document.documentElement.classList.contains('reduced-motion') ||
        document.body.classList.contains('reduced-motion')
      );

      if (!isReducedMotion && currentGs.voronoiData) {
        const voronoi = currentGs.voronoiData;
        const now = performance.now();

        // 0. Contested Clash Borders: Pure elemental particle tension motion (No harsh solid line)
        if (voronoi.frontlines && voronoi.frontlines.length > 0) {
          ctx.save();
          voronoi.frontlines.forEach((fl, fIdx) => {
            const x1 = fl.p1.x * CS, y1 = fl.p1.y * CS;
            const x2 = fl.p2.x * CS, y2 = fl.p2.y * CS;
            const dx = x2 - x1, dy = y2 - y1;
            const len = Math.hypot(dx, dy);
            if (len < 5) return;

            const ux = dx / len, uy = dy / len;
            const nx = -uy, ny = ux;

            // Find orientation of Ash vs Frost sides
            const ac = (voronoi.cells || []).find(c => c.pieceId === fl.ashPieceId);
            const midX = (x1 + x2) / 2, midY = (y1 + y2) / 2;
            const dotAsh = ac ? (ac.center.x * CS - midX) * nx + (ac.center.y * CS - midY) * ny : 1;
            const nxAsh = dotAsh >= 0 ? nx : -nx;
            const nyAsh = dotAsh >= 0 ? ny : -ny;
            const nxFrost = -nxAsh;
            const nyFrost = -nyAsh;

            const numTensionParticles = 0;

            for (let i = 0; i < numTensionParticles; i++) {
              const t = (i + 0.5) / numTensionParticles;
              const baseLX = x1 + t * dx;
              const baseLY = y1 + t * dy;

              // Ash side: Fiery clash sparks vibrating against the frontline
              const firePhase = now * 0.012 + i * 1.7 + fIdx;
              const fireDist = 3 + Math.sin(firePhase) * 5 + (Math.sin(firePhase * 2.3) * 2.5);
              const fireJitter = Math.cos(firePhase * 1.8) * 2.5;
              const fx = baseLX + nxAsh * fireDist + ux * fireJitter;
              const fy = baseLY + nyAsh * fireDist + uy * fireJitter;
              const fireSize = 1.4 + 0.9 * Math.abs(Math.sin(firePhase));
              const fireAlpha = 0.65 + 0.35 * Math.sin(firePhase * 1.5);

              ctx.fillStyle = i % 2 === 0 ? `rgba(255, 69, 0, ${fireAlpha})` : `rgba(255, 180, 40, ${fireAlpha})`;
              ctx.shadowColor = '#ff4500';
              ctx.shadowBlur = 6;
              ctx.beginPath();
              ctx.arc(fx, fy, fireSize, 0, Math.PI * 2);
              ctx.fill();

              // Frost side: Frost crystal sparks counter-pressing against the frontline
              const frostPhase = now * 0.010 + i * 2.1 + fIdx * 0.5;
              const frostDist = 3 + Math.sin(frostPhase) * 5 + (Math.cos(frostPhase * 1.9) * 2.5);
              const frostJitter = Math.sin(frostPhase * 2.1) * 2.5;
              const sx = baseLX + nxFrost * frostDist + ux * frostJitter;
              const sy = baseLY + nyFrost * frostDist + uy * frostJitter;
              const frostSize = 1.3 + 0.8 * Math.abs(Math.cos(frostPhase));
              const frostAlpha = 0.60 + 0.40 * Math.cos(frostPhase * 1.4);

              ctx.fillStyle = i % 2 === 0 ? `rgba(224, 242, 254, ${frostAlpha})` : `rgba(56, 189, 248, ${frostAlpha})`;
              ctx.shadowColor = '#38bdf8';
              ctx.shadowBlur = 6;
              ctx.beginPath();
              ctx.arc(sx, sy, frostSize, 0, Math.PI * 2);
              ctx.fill();
            }
          });
          ctx.restore();
        }

        const dtScale = Math.min(3, Math.max(0.25, (dt || 16.67) / 16.67));
        const snowSprite = getAmbientParticleSprite('snow', 'rgba(240, 249, 255, 1)', 'rgba(186, 230, 253, 0.55)');

        // 1. Ambient Snow across Map (Full intensity in Frost territory, lessened intensity in rest of map)
        const snowCells = voronoi._snowCells || (voronoi._snowCells = (voronoi.cells || []).filter(c => c.team === 'snow' && c.polygon && c.polygon.length >= 3));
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

          // Throttle territory polygon check to every 6th frame per particle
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

        // 3. Ambient Flickering Embers across Map (Full intensity in Ash territory, lessened intensity in rest of map)
        const ashCells = voronoi._ashCells || (voronoi._ashCells = (voronoi.cells || []).filter(c => c.team === 'ash' && c.polygon && c.polygon.length >= 3));
        const emberOrangeSprite = getAmbientParticleSprite('emberOrange', 'rgba(255, 110, 40, 1)', 'rgba(255, 80, 20, 0.55)');
        const emberGoldSprite = getAmbientParticleSprite('emberGold', 'rgba(255, 200, 60, 1)', 'rgba(255, 175, 35, 0.55)');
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

          // Throttle territory polygon check to every 6th frame per particle
          ember._tick = ((ember._tick || 0) + 1) % 6;
          if (ember._tick === 0) {
            ember.inZone = isPointInTeamTerritory(ember.x, ember.y, ashCells, CS);
          }
          const inAsh = ember.inZone;
          const targetIntensity = inAsh ? 1.0 : 0.25;
          ember.intensity = ember.intensity !== undefined ? ember.intensity + (targetIntensity - ember.intensity) * 0.12 * dtScale : targetIntensity;

          const fadeIn = Math.min(1, (ember.maxLife - ember.life) / 20);
          const fadeOut = Math.min(1, ember.life / 20);
          const flick = 0.55 + 0.45 * Math.sin(now * ember.flickerSpeed + ember.seed);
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
