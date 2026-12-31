import { boardFor, insideBoard, isQuick } from './modes/battleConfig.js';
// SECTION: IMPORTS
import { getUnitDynamicStats } from "./units/registry.js";
import { ZERO_SYNERGY_BONUS, boardFormationBonuses, getEffectiveControl, getEffectiveStrength } from "./utils.js";
import { isLeaderPiece } from "./unitHelpers.js";

// SECTION: CONSTANTS
export const MAP_BOUNDS = {
  minX: 0,
  minY: 0,
  maxX: 10,
  maxY: 10
};

// SECTION: TRIG TABLES (cached for fixed polygon side counts)
const TRIG_TABLE_16 = [];
const TRIG_TABLE_24 = [];
for (let i = 0; i < 16; i++) {
  const angle = (i * 2 * Math.PI) / 16;
  TRIG_TABLE_16.push({ cos: Math.cos(angle), sin: Math.sin(angle) });
}
for (let i = 0; i < 24; i++) {
  const angle = (i * 2 * Math.PI) / 24;
  TRIG_TABLE_24.push({ cos: Math.cos(angle), sin: Math.sin(angle) });
}

// SECTION: INFLUENCE RADIUS
export function getPieceInfluenceRadius(piece, synergy = null, gameState = null) {
  if (!piece) return 1.4;
  const rawCtrl = Number(piece.control ?? piece.stats?.control);
  const control = gameState
    ? getEffectiveControl(piece, gameState)
    : (Number.isFinite(rawCtrl) ? rawCtrl : 0.1);
  return influenceRadius(piece, synergy, control);
}

function influenceRadius(piece, synergy, control) {
  const rawStr = Number(piece.strength ?? piece.stats?.strength);
  const strength = Number.isFinite(rawStr) ? rawStr : 2;
  const isLeader = isLeaderPiece(piece);

  let r = 1.0 + (strength * 0.22) + (control * 0.4);
  if (isLeader) r += 0.8;
  if (piece.isVeteran) r += 0.3;
  if (synergy && synergy.radiusBonus) r += synergy.radiusBonus;
  if (r < 0.8) r = 0.8;
  if (r > 3.6) r = 3.6;
  return r;
}

// SECTION: BOUNDED POLYGON
export function createBoundedPolygon(cx, cy, radius, numSides = 16, bounds = MAP_BOUNDS) {
  const trig = numSides === 24 ? TRIG_TABLE_24 : TRIG_TABLE_16;
  const poly = new Array(numSides);
  for (let i = 0; i < numSides; i++) {
    const t = trig[i];
    poly[i] = { x: cx + radius * t.cos, y: cy + radius * t.sin };
  }
  let clipped = clipPolygonWithHalfPlane(poly, -1, 0, bounds.minX);
  clipped = clipPolygonWithHalfPlane(clipped, 1, 0, -bounds.maxX);
  clipped = clipPolygonWithHalfPlane(clipped, 0, -1, bounds.minY);
  clipped = clipPolygonWithHalfPlane(clipped, 0, 1, -bounds.maxY);
  return clipped;
}

// SECTION: TERRITORY WEIGHT
export function getPieceTerritoryWeight(piece, synergy = null, gameState = null) {
  if (!piece) return 1.0;
  const rawCtrl = Number(piece.control ?? piece.stats?.control);
  const control = gameState
    ? getEffectiveControl(piece, gameState)
    : (Number.isFinite(rawCtrl) ? rawCtrl : 0.1);
  const rawStr = Number(piece.strength ?? piece.stats?.strength);
  const strength = gameState
    ? getEffectiveStrength(piece, gameState)
    : (Number.isFinite(rawStr) ? rawStr : 2);
  return territoryWeight(piece, synergy, control, strength);
}

function territoryWeight(piece, synergy, control, strength) {
  const isLeader = isLeaderPiece(piece);

  const base = (strength * 2.2) + (control * 4.0);
  const leaderBonus = isLeader ? 3.0 : 0.0;
  const veteranBonus = piece.isVeteran ? 1.5 : 0.0;

  let total = base + leaderBonus + veteranBonus;
  if (total < 0.2) total = 0.2;
  if (synergy && synergy.weightMult) {
    total *= synergy.weightMult;
  }
  return total;
}

// SECTION: POLYGON CLIPPING (Sutherland-Hodgman)
export function clipPolygonWithHalfPlane(poly, A, B, C) {
  if (!poly || poly.length < 3) return [];
  const out = [];
  const len = poly.length;

  for (let i = 0; i < len; i++) {
    const cur = poly[i];
    const next = poly[(i + 1) % len];

    const curDist = A * cur.x + B * cur.y + C;
    const nextDist = A * next.x + B * next.y + C;

    const curInside = curDist <= 1e-7;
    const nextInside = nextDist <= 1e-7;

    if (curInside) {
      out.push(cur);
      if (!nextInside) {
        const denom = curDist - nextDist;
        const t = curDist / denom;
        out.push({
          x: cur.x + t * (next.x - cur.x),
          y: cur.y + t * (next.y - cur.y)
        });
      }
    } else if (nextInside) {
      const denom = curDist - nextDist;
      const t = curDist / denom;
      out.push({
        x: cur.x + t * (next.x - cur.x),
        y: cur.y + t * (next.y - cur.y)
      });
    }
  }

  return out;
}

// SECTION: POLYGON AREA (Shoelace)
export function getPolygonArea(poly) {
  if (!poly || poly.length < 3) return 0;
  let area = 0;
  const len = poly.length;
  for (let i = 0, j = len - 1; i < len; j = i++) {
    area += (poly[j].x + poly[i].x) * (poly[j].y - poly[i].y);
  }
  if (area < 0) area = -area;
  return area * 0.5;
}

// SECTION: POLYGON CENTROID
export function getPolygonCentroid(poly) {
  if (!poly || poly.length < 3) return null;
  let cx = 0, cy = 0, signedArea = 0;
  const len = poly.length;
  for (let i = 0, j = len - 1; i < len; j = i++) {
    const x0 = poly[j].x, y0 = poly[j].y;
    const x1 = poly[i].x, y1 = poly[i].y;
    const a = x0 * y1 - x1 * y0;
    signedArea += a;
    cx += (x0 + x1) * a;
    cy += (y0 + y1) * a;
  }
  if (Math.abs(signedArea) < 1e-7) return poly[0];
  const inv = 1 / (3 * signedArea);
  return { x: cx * inv, y: cy * inv };
}

// SECTION: COMPUTE POWER DIAGRAM
export function computePowerDiagram(pieces = [], bounds = MAP_BOUNDS, gameState = null) {
  if (bounds === MAP_BOUNDS && gameState?.battleFormat) bounds = boardFor(gameState).bounds;
  const activePieces = [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p && typeof p.col === 'number' && typeof p.row === 'number' && (p.currentHp === undefined || p.currentHp > 0)) {
      activePieces.push(p);
    }
  }
  const activeLen = activePieces.length;
  const formations = isQuick(gameState) ? null : boardFormationBonuses(activePieces, gameState);

  const sites = new Array(activeLen);
  for (let i = 0; i < activeLen; i++) {
    const p = activePieces[i];
    const x = p.col + 0.5;
    const y = p.row + 0.5;
    const synergy = formations ? formations[i] : ZERO_SYNERGY_BONUS;
    const weight = getPieceTerritoryWeight(p, synergy, gameState);
    const radius = getPieceInfluenceRadius(p, synergy, gameState);
    const isLeader = isLeaderPiece(p);
    const numSides = isLeader ? 24 : 16;
    const basePoly = createBoundedPolygon(x, y, radius, numSides, bounds);
    sites[i] = {
      piece: p,
      id: p.id,
      team: p.team,
      x,
      y,
      weight,
      radius,
      synergy,
      polygon: basePoly,
      renderPolygon: basePoly.slice()
    };
  }

  for (let i = 0; i < activeLen; i++) {
    const s1 = sites[i];
    const s1x = s1.x, s1y = s1.y;
    const s1r = s1.radius;
    const s1w = s1.weight;
    const s1Team = s1.team;

    for (let j = 0; j < activeLen; j++) {
      if (i === j) continue;
      const s2 = sites[j];

      const dx = s2.x - s1x;
      const dy = s2.y - s1y;
      const distSq = dx * dx + dy * dy;
      const maxR = s1r + s2.radius + 1.2;

      if (distSq > maxR * maxR) continue;

      if (distSq < 1e-9) {
        if (s1w < s2.weight) {
          s1.polygon = [];
          s1.renderPolygon = [];
          break;
        }
        continue;
      }

      const maxWeightDiff = distSq * 0.75;
      let effWeightDiff = s1w - s2.weight;
      if (effWeightDiff < -maxWeightDiff) effWeightDiff = -maxWeightDiff;
      else if (effWeightDiff > maxWeightDiff) effWeightDiff = maxWeightDiff;

      const A = 2 * dx;
      const B = 2 * dy;
      const C = -2 * dx * s1x - 2 * dy * s1y - distSq - effWeightDiff;

      s1.polygon = clipPolygonWithHalfPlane(s1.polygon, A, B, C);
      if (s1.polygon.length < 3) {
        s1.polygon = [];
      }

      if (s1Team !== s2.team && s1.renderPolygon && s1.renderPolygon.length >= 3) {
        s1.renderPolygon = clipPolygonWithHalfPlane(s1.renderPolygon, A, B, C);
        if (s1.renderPolygon.length < 3) {
          s1.renderPolygon = [];
        }
      }
    }
  }

  let frostArea = 0;
  let ashArea = 0;

  const cells = new Array(activeLen);
  for (let i = 0; i < activeLen; i++) {
    const s = sites[i];
    const area = getPolygonArea(s.polygon);
    if (s.team === 'snow') frostArea += area;
    else if (s.team === 'ash') ashArea += area;

    cells[i] = {
      pieceId: s.id,
      piece: s.piece,
      team: s.team,
      center: { x: s.x, y: s.y },
      weight: s.weight,
      radius: s.radius,
      polygon: s.polygon,
      renderPolygon: s.renderPolygon,
      area,
      centroid: getPolygonCentroid(s.polygon)
    };
  }

  const totalMapArea = (bounds.maxX - bounds.minX) * (bounds.maxY - bounds.minY);
  const frostShare = Number(frostArea.toFixed(1));
  const ashShare = Number(ashArea.toFixed(1));
  const neutralTotal = totalMapArea - frostArea - ashArea;
  const neutralShare = neutralTotal > 0 ? Number(neutralTotal.toFixed(1)) : 0;

  const frontlines = extractContestedFrontlines(cells);

  return {
    cells,
    frostArea,
    ashArea,
    totalArea: totalMapArea,
    frostShare,
    ashShare,
    neutralShare,
    frontlines
  };
}

// SECTION: CONTESTED FRONTLINES
function extractContestedFrontlines(cells) {
  const frontlines = [];
  const frontlineBuckets = new Map();
  const frostCells = [];
  const ashCells = [];
  const dupDistSq = 0.05 * 0.05;
  const bucketKey = (bx, by) => `${bx},${by}`;

  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (c.polygon.length < 3) continue;
    if (c.team === 'snow') frostCells.push(c);
    else if (c.team === 'ash') ashCells.push(c);
  }

  const frostLen = frostCells.length;
  const ashLen = ashCells.length;
  if (frostLen === 0 || ashLen === 0) return frontlines;

  const bboxes = new Array(frostLen + ashLen);
  for (let i = 0; i < frostLen; i++) {
    const c = frostCells[i];
    const poly = c.polygon;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let p = 0; p < poly.length; p++) {
      const pt = poly[p];
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    bboxes[i] = { minX, maxX, minY, maxY };
  }
  for (let i = 0; i < ashLen; i++) {
    const c = ashCells[i];
    const poly = c.polygon;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let p = 0; p < poly.length; p++) {
      const pt = poly[p];
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    bboxes[frostLen + i] = { minX, maxX, minY, maxY };
  }

  for (let fi = 0; fi < frostLen; fi++) {
    const fc = frostCells[fi];
    const fBBox = bboxes[fi];
    const fPoly = fc.polygon;
    const fLen = fPoly.length;

    for (let ai = 0; ai < ashLen; ai++) {
      const ac = ashCells[ai];
      const aBBox = bboxes[frostLen + ai];

      if (
        fBBox.maxX < aBBox.minX - 0.05 ||
        fBBox.minX > aBBox.maxX + 0.05 ||
        fBBox.maxY < aBBox.minY - 0.05 ||
        fBBox.minY > aBBox.maxY + 0.05
      ) {
        continue;
      }

      const aPoly = ac.polygon;
      const aLen = aPoly.length;

      for (let fij = 0; fij < fLen; fij++) {
        const f1 = fPoly[fij];
        const f2 = fPoly[(fij + 1) % fLen];
        const fMinX = Math.min(f1.x, f2.x) - 0.02;
        const fMaxX = Math.max(f1.x, f2.x) + 0.02;
        const fMinY = Math.min(f1.y, f2.y) - 0.02;
        const fMaxY = Math.max(f1.y, f2.y) + 0.02;

        for (let aij = 0; aij < aLen; aij++) {
          const a1 = aPoly[aij];
          const a2 = aPoly[(aij + 1) % aLen];

          if (
            fMaxX < Math.min(a1.x, a2.x) ||
            fMinX > Math.max(a1.x, a2.x) ||
            fMaxY < Math.min(a1.y, a2.y) ||
            fMinY > Math.max(a1.y, a2.y)
          ) {
            continue;
          }

          const cross1 = Math.abs((f1.y - a1.y) * (a2.x - a1.x) - (f1.x - a1.x) * (a2.y - a1.y));
          const cross2 = Math.abs((f2.y - a1.y) * (a2.x - a1.x) - (f2.x - a1.x) * (a2.y - a1.y));
          const cross3 = Math.abs((a1.y - f1.y) * (f2.x - f1.x) - (a1.x - f1.x) * (f2.y - f1.y));
          const cross4 = Math.abs((a2.y - f1.y) * (f2.x - f1.x) - (a2.x - f1.x) * (f2.y - f1.y));
          const eps = 0.02;
          const p1InA = cross1 <= eps;
          const p2InA = cross2 <= eps;
          const a1InF = cross3 <= eps;
          const a2InF = cross4 <= eps;

          if (!(p1InA || p2InA || a1InF || a2InF)) continue;

          const candX = [];
          const candY = [];
          let candN = 0;
          if (p1InA) { candX[candN] = f1.x; candY[candN] = f1.y; candN++; }
          if (p2InA) { candX[candN] = f2.x; candY[candN] = f2.y; candN++; }
          if (a1InF) { candX[candN] = a1.x; candY[candN] = a1.y; candN++; }
          if (a2InF) { candX[candN] = a2.x; candY[candN] = a2.y; candN++; }

          if (candN < 2) continue;

          let maxD = 0;
          let bx1 = 0, by1 = 0, bx2 = 0, by2 = 0;
          for (let m = 0; m < candN; m++) {
            for (let n = m + 1; n < candN; n++) {
              const dx = candX[m] - candX[n];
              const dy = candY[m] - candY[n];
              const d = dx * dx + dy * dy;
              if (d > maxD) {
                maxD = d;
                bx1 = candX[m]; by1 = candY[m];
                bx2 = candX[n]; by2 = candY[n];
              }
            }
          }

          if (maxD <= 0.0064) continue;

          const midX = Math.floor((bx1 + bx2) * 5);
          const midY = Math.floor((by1 + by2) * 5);
          let exists = false;
          for (let ox = -1; ox <= 1 && !exists; ox++) {
            for (let oy = -1; oy <= 1 && !exists; oy++) {
              const bucket = frontlineBuckets.get(bucketKey(midX + ox, midY + oy));
              if (!bucket) continue;
              for (let k = 0; k < bucket.length; k++) {
                const fl = bucket[k];
                const d1ax = fl.p1.x - bx1, d1ay = fl.p1.y - by1;
                const d1bx = fl.p2.x - bx2, d1by = fl.p2.y - by2;
                const d2ax = fl.p1.x - bx2, d2ay = fl.p1.y - by2;
                const d2bx = fl.p2.x - bx1, d2by = fl.p2.y - by1;
                if (
                  ((d1ax * d1ax + d1ay * d1ay) < dupDistSq && (d1bx * d1bx + d1by * d1by) < dupDistSq) ||
                  ((d2ax * d2ax + d2ay * d2ay) < dupDistSq && (d2bx * d2bx + d2by * d2by) < dupDistSq)
                ) {
                  exists = true;
                  break;
                }
              }
            }
          }

          if (!exists) {
            const seg = {
              p1: { x: bx1, y: by1 },
              p2: { x: bx2, y: by2 },
              frostPieceId: fc.pieceId,
              ashPieceId: ac.pieceId
            };
            frontlines.push(seg);
            const key = bucketKey(midX, midY);
            let bucket = frontlineBuckets.get(key);
            if (!bucket) {
              bucket = [];
              frontlineBuckets.set(key, bucket);
            }
            bucket.push(seg);
          }
        }
      }
    }
  }

  return frontlines;
}

// SECTION: POINT IN POLYGON
export function isPointInPolygon(px, py, poly) {
  if (!poly || poly.length < 3) return false;
  let inside = false;
  const len = poly.length;
  for (let i = 0, j = len - 1; i < len; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = ((yi > py) !== (yj > py)) &&
      (px < (xj - xi) * (py - yi) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

// SECTION: SYNC TERRITORY SETS
export function syncTerritorySetsFromVoronoi(gameState, voronoiData) {
  if (!gameState || !voronoiData || !voronoiData.cells) return;

  if (!(gameState.snowTerritory instanceof Set)) {
    gameState.snowTerritory = new Set(Array.isArray(gameState.snowTerritory) ? gameState.snowTerritory : []);
  }
  if (!(gameState.ashTerritory instanceof Set)) {
    gameState.ashTerritory = new Set(Array.isArray(gameState.ashTerritory) ? gameState.ashTerritory : []);
  }

  const cells = voronoiData.cells;
  const cellLen = cells.length;
  const boundedCells = new Array(cellLen);
  let boundedLen = 0;

  for (let i = 0; i < cellLen; i++) {
    const c = cells[i];
    if (!c.polygon || c.polygon.length < 3) continue;
    const poly = c.polygon;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let p = 0; p < poly.length; p++) {
      const pt = poly[p];
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    boundedCells[boundedLen++] = { cell: c, minX, maxX, minY, maxY };
  }

  if (boundedLen === 0) return;

  gameState.snowTerritory.clear();
  gameState.ashTerritory.clear();

  for (let r = 0; r < 10; r++) {
    const py = r + 0.5;
    for (let c = 0; c < 10; c++) {
      if (gameState.battleFormat && !insideBoard(gameState, r, c)) continue;
      const px = c + 0.5;
      let bestTeam = null;
      let minPow = Infinity;

      for (let i = 0; i < boundedLen; i++) {
        const b = boundedCells[i];
        if (px < b.minX || px > b.maxX || py < b.minY || py > b.maxY) continue;
        const cell = b.cell;
        if (!isPointInPolygon(px, py, cell.polygon)) continue;
        const dx = px - cell.center.x;
        const dy = py - cell.center.y;
        const pow = dx * dx + dy * dy - cell.weight;
        if (pow < minPow) {
          minPow = pow;
          bestTeam = cell.team;
        }
      }

      const key = `${r},${c}`;
      if (bestTeam === 'snow') {
        gameState.snowTerritory.add(key);
      } else if (bestTeam === 'ash') {
        gameState.ashTerritory.add(key);
      }
    }
  }
}

// SECTION: ESTIMATE TERRITORY SCORES
export function estimateTerritoryScores(gameState) {
  const pieces = gameState?.pieces;
  if (!Array.isArray(pieces) || pieces.length === 0) {
    return { snowCount: 0, ashCount: 0, net: 0 };
  }

  const sitesX = [];
  const sitesY = [];
  const sitesWeight = [];
  const sitesRSq = [];
  const sitesTeam = [];
  let sLen = 0;

  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!p || typeof p.col !== 'number' || typeof p.row !== 'number') continue;
    if (p.currentHp !== undefined && p.currentHp <= 0) continue;
    sitesX[sLen] = p.col + 0.5;
    sitesY[sLen] = p.row + 0.5;
    sitesWeight[sLen] = getPieceTerritoryWeight(p, null, gameState);
    const r = getPieceInfluenceRadius(p, null, gameState);
    sitesRSq[sLen] = r * r;
    sitesTeam[sLen] = p.team;
    sLen++;
  }

  if (sLen === 0) return { snowCount: 0, ashCount: 0, net: 0 };

  let snowCount = 0;
  let ashCount = 0;

  for (let r = 0; r < 10; r++) {
    const py = r + 0.5;
    for (let c = 0; c < 10; c++) {
      if (gameState.battleFormat && !insideBoard(gameState, r, c)) continue;
      const px = c + 0.5;
      let bestTeam = null;
      let minPow = Infinity;

      for (let i = 0; i < sLen; i++) {
        const dx = px - sitesX[i];
        const dy = py - sitesY[i];
        const dSq = dx * dx + dy * dy;
        if (dSq > sitesRSq[i]) continue;
        const pow = dSq - sitesWeight[i];
        if (pow < minPow) {
          minPow = pow;
          bestTeam = sitesTeam[i];
        }
      }
      if (bestTeam === 'snow') snowCount++;
      else if (bestTeam === 'ash') ashCount++;
    }
  }

  return { snowCount, ashCount, net: snowCount - ashCount };
}

// SECTION: DIRECT EXACT TERRITORY SYNC (searchMode fast path — zero polygons)
// Matches computePowerDiagram + syncTerritorySetsFromVoronoi half-plane rules
// without allocating 16-24-sided Sutherland-Hodgman polygons or ray-casting.
const DIRECT_TILE_KEYS = Array.from({ length: 100 }, (_, idx) => `${(idx / 10) | 0},${idx % 10}`);
const _dirMinPow = new Float64Array(100);
const _dirBestTeam = new Uint8Array(100);
let _dirCap = 0;
let _dirSx = new Float64Array(0);
let _dirSy = new Float64Array(0);
let _dirSw = new Float64Array(0);
let _dirSr = new Float64Array(0);
let _dirSrSq = new Float64Array(0);
let _dirSt = new Uint8Array(0);
let _dirHpA = new Float64Array(0);
let _dirHpB = new Float64Array(0);
let _dirHpC = new Float64Array(0);
const _dirActivePieces = [];
let previousSiteCount = -1;
// Beyond a few edits, rebuilding costs less than testing every old/new pair.
const MAX_SITE_EDITS = 4;
const editedSites = new Uint32Array(MAX_SITE_EDITS);
const oldSites = new Float64Array(MAX_SITE_EDITS * 3);
// A site's surviving tile centers before resolving overlapping claims.
// Store its independent claims, including those beaten by another site.
let claimCount, claimTiles, claimPower;

function ensureDirBuffers(n) {
  if (n <= _dirCap) return;
  const next = Math.max(32, n);
  _dirCap = next;
  claimCount = new Uint8Array(next);
  claimTiles = new Uint8Array(next * 100);
  claimPower = new Float64Array(next * 100);
  _dirSx = new Float64Array(next);
  _dirSy = new Float64Array(next);
  _dirSw = new Float64Array(next);
  _dirSr = new Float64Array(next);
  _dirSrSq = new Float64Array(next);
  _dirSt = new Uint8Array(next);
  _dirHpA = new Float64Array(next);
  _dirHpB = new Float64Array(next);
  _dirHpC = new Float64Array(next);
}

export function syncTerritorySetsDirect(gameState) {
  if (!gameState || !Array.isArray(gameState.pieces)) return;
  const pieces = gameState.pieces;

  _dirActivePieces.length = 0;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p && typeof p.col === 'number' && typeof p.row === 'number' && (p.currentHp === undefined || p.currentHp > 0)) {
      _dirActivePieces.push(p);
    }
  }
  const activeLen = _dirActivePieces.length;
  ensureDirBuffers(activeLen);
  const formations = isQuick(gameState) ? null : boardFormationBonuses(_dirActivePieces, gameState);
  // Compare actual geometry, including bonuses, rather than move types. The
  // last result may belong to an unrelated branch or a different match.
  let changes = previousSiteCount === activeLen ? 0 : MAX_SITE_EDITS + 1;
  previousSiteCount = -1;

  for (let i = 0; i < activeLen; i++) {
    const p = _dirActivePieces[i];
    const x = p.col + 0.5;
    const y = p.row + 0.5;
    const synergy = formations ? formations[i] : ZERO_SYNERGY_BONUS;
    // The same formation and control apply to both calculations on this board.
    const stats = getUnitDynamicStats(p, gameState);
    const control = getEffectiveControl(p, gameState, synergy, stats);
    const strength = getEffectiveStrength(p, gameState, null, synergy, stats);
    const weight = territoryWeight(p, synergy, control, strength);
    const rad = influenceRadius(p, synergy, control);
    const team = p.team === 'snow' ? 1 : p.team === 'ash' ? 2 : 0;
    if (x !== _dirSx[i] || y !== _dirSy[i] || weight !== _dirSw[i] ||
        rad !== _dirSr[i] || team !== _dirSt[i]) {
      if (changes < MAX_SITE_EDITS) {
        editedSites[changes] = i;
        oldSites[3 * changes] = _dirSx[i];
        oldSites[3 * changes + 1] = _dirSy[i];
        oldSites[3 * changes + 2] = _dirSr[i];
      }
      changes++;
    }
    _dirSx[i] = x;
    _dirSy[i] = y;
    _dirSw[i] = weight;
    _dirSr[i] = rad;
    _dirSrSq[i] = rad * rad;
    _dirSt[i] = team;
  }

  if (changes) computeDirectTiles(activeLen, changes);
  previousSiteCount = activeLen;

  // Always restore the sets. Abilities may have changed them independently.
  if (!(gameState.snowTerritory instanceof Set)) {
    gameState.snowTerritory = new Set(Array.isArray(gameState.snowTerritory) ? gameState.snowTerritory : []);
  }
  if (!(gameState.ashTerritory instanceof Set)) {
    gameState.ashTerritory = new Set(Array.isArray(gameState.ashTerritory) ? gameState.ashTerritory : []);
  }
  gameState.snowTerritory.clear();
  gameState.ashTerritory.clear();

  for (let idx = 0; idx < 100; idx++) {
    if (gameState.battleFormat && !insideBoard(gameState, Math.floor(idx / 10), idx % 10)) continue;
    const t = _dirBestTeam[idx];
    if (t === 1) gameState.snowTerritory.add(DIRECT_TILE_KEYS[idx]);
    else if (t === 2) gameState.ashTerritory.add(DIRECT_TILE_KEYS[idx]);
  }
  _dirActivePieces.length = 0;
}

function canReplayClaims(i, changes) {
  if (changes > MAX_SITE_EDITS) return false;
  for (let k = 0; k < changes; k++) {
    const j = editedSites[k];
    if (i === j) return false;
    const oldLimit = _dirSr[i] + oldSites[3 * k + 2] + 1.2;
    const newLimit = _dirSr[i] + _dirSr[j] + 1.2;
    const ox = oldSites[3 * k] - _dirSx[i], oy = oldSites[3 * k + 1] - _dirSy[i];
    const dx = _dirSx[j] - _dirSx[i], dy = _dirSy[j] - _dirSy[i];
    if (ox * ox + oy * oy <= oldLimit * oldLimit || dx * dx + dy * dy <= newLimit * newLimit) return false;
  }
  return true;
}

function computeDirectTiles(activeLen, changes) {
  _dirMinPow.fill(Infinity);
  _dirBestTeam.fill(0);

  // Piece-outer bounding-box loop: precompute neighbor half-planes once per piece
  for (let i = 0; i < activeLen; i++) {
    const s1x = _dirSx[i];
    const s1y = _dirSy[i];
    const s1w = _dirSw[i];
    const s1r = _dirSr[i];
    const s1rSq = _dirSrSq[i];
    const team = _dirSt[i];

    const start = i * 100;
    // Replay unaffected claims in the original tie-breaking order.
    if (canReplayClaims(i, changes)) {
      for (let k = start; k < start + claimCount[i]; k++) {
        const idx = claimTiles[k];
        if (claimPower[k] < _dirMinPow[idx]) {
          _dirMinPow[idx] = claimPower[k];
          _dirBestTeam[idx] = team;
        }
      }
      continue;
    }
    claimCount[i] = 0;
    let hpCount = 0;
    let alwaysOutside = false;
    for (let j = 0; j < activeLen; j++) {
      if (i === j) continue;
      const dx = _dirSx[j] - s1x;
      const dy = _dirSy[j] - s1y;
      const distSq = dx * dx + dy * dy;
      const maxR = s1r + _dirSr[j] + 1.2;
      if (distSq > maxR * maxR) continue;
      if (distSq < 1e-9) {
        if (s1w < _dirSw[j]) { alwaysOutside = true; break; }
        continue;
      }
      const maxWeightDiff = distSq * 0.75;
      let effWeightDiff = s1w - _dirSw[j];
      if (effWeightDiff < -maxWeightDiff) effWeightDiff = -maxWeightDiff;
      else if (effWeightDiff > maxWeightDiff) effWeightDiff = maxWeightDiff;
      _dirHpA[hpCount] = 2 * dx;
      _dirHpB[hpCount] = 2 * dy;
      _dirHpC[hpCount] = distSq + effWeightDiff;
      hpCount++;
    }
    if (alwaysOutside) continue;

    // Only visit tile centers inside the bounding box. Pad for roundoff
    // at exact boundaries, then use the original squared-distance test.
    let minR = Math.ceil(s1y - s1r - 0.5 - 1e-9);
    let maxR = Math.floor(s1y + s1r - 0.5 + 1e-9);
    let minC = Math.ceil(s1x - s1r - 0.5 - 1e-9);
    let maxC = Math.floor(s1x + s1r - 0.5 + 1e-9);
    if (minR < 0) minR = 0;
    if (maxR > 9) maxR = 9;
    if (minC < 0) minC = 0;
    if (maxC > 9) maxC = 9;

    for (let r = minR; r <= maxR; r++) {
      const py = r + 0.5;
      const dyp = py - s1y;
      const dypSq = dyp * dyp;
      const rowOff = r * 10;
      for (let c = minC; c <= maxC; c++) {
        const px = c + 0.5;
        const dxp = px - s1x;
        const dpSq = dxp * dxp + dypSq;
        if (dpSq > s1rSq) continue;
        const pow = dpSq - s1w;
        const idx = rowOff + c;

        let inside = true;
        for (let k = 0; k < hpCount; k++) {
          if (_dirHpA[k] * dxp + _dirHpB[k] * dyp - _dirHpC[k] > 1e-7) {
            inside = false;
            break;
          }
        }
        if (inside) {
          const slot = start + claimCount[i]++;
          claimTiles[slot] = idx;
          claimPower[slot] = pow;
          if (pow >= _dirMinPow[idx]) continue;
          _dirMinPow[idx] = pow;
          _dirBestTeam[idx] = team;
        }
      }
    }
  }
}
