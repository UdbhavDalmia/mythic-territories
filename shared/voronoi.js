// SECTION: IMPORTS
import { getFormationSynergy, getEffectiveControl, getEffectiveStrength } from "./utils.js";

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
  const rawStr = Number(piece.strength ?? piece.stats?.strength);
  const strength = Number.isFinite(rawStr) ? rawStr : 2;
  const rawCtrl = Number(piece.stats?.control ?? piece.control);
  const control = gameState
    ? getEffectiveControl(piece, gameState)
    : (Number.isFinite(rawCtrl) ? rawCtrl : 0.1);
  const isLeader = piece.isLeader === true || (piece.key && (piece.key.includes('Lord') || piece.key.includes('Tyrant')));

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
  const rawCtrl = Number(piece.stats?.control ?? piece.control);
  const control = gameState
    ? getEffectiveControl(piece, gameState)
    : (Number.isFinite(rawCtrl) ? rawCtrl : 0.1);
  const rawStr = Number(piece.strength ?? piece.stats?.strength);
  const strength = gameState
    ? getEffectiveStrength(piece, gameState)
    : (Number.isFinite(rawStr) ? rawStr : 2);
  const isLeader = piece.isLeader === true || (piece.key && (piece.key.includes('Lord') || piece.key.includes('Tyrant')));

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
  const activePieces = [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p && typeof p.col === 'number' && typeof p.row === 'number' && (p.currentHp === undefined || p.currentHp > 0)) {
      activePieces.push(p);
    }
  }
  const activeLen = activePieces.length;

  const sites = new Array(activeLen);
  for (let i = 0; i < activeLen; i++) {
    const p = activePieces[i];
    const x = p.col + 0.5;
    const y = p.row + 0.5;
    const synergy = getFormationSynergy(p, { pieces: activePieces });
    const weight = getPieceTerritoryWeight(p, synergy, gameState);
    const radius = getPieceInfluenceRadius(p, synergy, gameState);
    const isLeader = p.isLeader || (p.key && (p.key.includes('Lord') || p.key.includes('Tyrant')));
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
  const frostCells = [];
  const ashCells = [];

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

          let exists = false;
          for (let k = 0; k < frontlines.length; k++) {
            const fl = frontlines[k];
            const d1a = Math.hypot(fl.p1.x - bx1, fl.p1.y - by1);
            const d1b = Math.hypot(fl.p2.x - bx2, fl.p2.y - by2);
            const d2a = Math.hypot(fl.p1.x - bx2, fl.p1.y - by2);
            const d2b = Math.hypot(fl.p2.x - bx1, fl.p2.y - by1);
            if ((d1a < 0.05 && d1b < 0.05) || (d2a < 0.05 && d2b < 0.05)) {
              exists = true;
              break;
            }
          }

          if (!exists) {
            frontlines.push({
              p1: { x: bx1, y: by1 },
              p2: { x: bx2, y: by2 },
              frostPieceId: fc.pieceId,
              ashPieceId: ac.pieceId
            });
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
      (px < (xj - xi) * (py - yi) / (yj - yi + 1e-12) + xi);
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

  if (Array.isArray(gameState.territoryTrails)) {
    const trails = gameState.territoryTrails;
    for (let i = 0; i < trails.length; i++) {
      const tr = trails[i];
      const rad = tr.radius >= 0.75 ? tr.radius : 1;
      const minR = tr.row - rad;
      const maxR = tr.row + rad;
      const minC = tr.col - rad;
      const maxC = tr.col + rad;
      const rStart = minR < 0 ? 0 : minR > 9 ? 9 : Math.floor(minR);
      const rEnd = maxR < 0 ? 0 : maxR > 9 ? 9 : Math.ceil(maxR);
      const cStart = minC < 0 ? 0 : minC > 9 ? 9 : Math.floor(minC);
      const cEnd = maxC < 0 ? 0 : maxC > 9 ? 9 : Math.ceil(maxC);
      const radSq = rad * rad;

      for (let gr = rStart; gr <= rEnd; gr++) {
        const dx = gr - tr.row;
        const dxSq = dx * dx;
        for (let gc = cStart; gc <= cEnd; gc++) {
          const dy = gc - tr.col;
          if (dxSq + dy * dy <= radSq) {
            const pos = `${gr},${gc}`;
            if (tr.team === 'snow') {
              gameState.snowTerritory.add(pos);
              gameState.ashTerritory.delete(pos);
            } else {
              gameState.ashTerritory.add(pos);
              gameState.snowTerritory.delete(pos);
            }
          }
        }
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
export function syncTerritorySetsDirect(gameState) {
  if (!gameState || !Array.isArray(gameState.pieces)) return;
  const pieces = gameState.pieces;

  const activePieces = [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p && typeof p.col === 'number' && typeof p.row === 'number' && (p.currentHp === undefined || p.currentHp > 0)) {
      activePieces.push(p);
    }
  }
  const activeLen = activePieces.length;
  const ctxObj = { pieces: activePieces };

  const sx = new Float64Array(activeLen);
  const sy = new Float64Array(activeLen);
  const sw = new Float64Array(activeLen);
  const sr = new Float64Array(activeLen);
  const srSq = new Float64Array(activeLen);
  const st = new Uint8Array(activeLen); // 1 = snow, 2 = ash, 0 = other

  for (let i = 0; i < activeLen; i++) {
    const p = activePieces[i];
    sx[i] = p.col + 0.5;
    sy[i] = p.row + 0.5;
    const synergy = getFormationSynergy(p, ctxObj);
    sw[i] = getPieceTerritoryWeight(p, synergy, gameState);
    const rad = getPieceInfluenceRadius(p, synergy, gameState);
    sr[i] = rad;
    srSq[i] = rad * rad;
    st[i] = p.team === 'snow' ? 1 : p.team === 'ash' ? 2 : 0;
  }

  if (!(gameState.snowTerritory instanceof Set)) {
    gameState.snowTerritory = new Set(Array.isArray(gameState.snowTerritory) ? gameState.snowTerritory : []);
  }
  if (!(gameState.ashTerritory instanceof Set)) {
    gameState.ashTerritory = new Set(Array.isArray(gameState.ashTerritory) ? gameState.ashTerritory : []);
  }
  gameState.snowTerritory.clear();
  gameState.ashTerritory.clear();

  // Reuse cached tile key strings ('r,c') to avoid 100 string allocations per sync
  for (let r = 0; r < 10; r++) {
    const py = r + 0.5;
    for (let c = 0; c < 10; c++) {
      const px = c + 0.5;
      let bestTeam = 0;
      let minPow = Infinity;

      for (let i = 0; i < activeLen; i++) {
        const s1x = sx[i];
        const s1y = sy[i];
        const dxp = px - s1x;
        const dyp = py - s1y;
        const dpSq = dxp * dxp + dyp * dyp;
        if (dpSq > srSq[i]) continue;

        const s1w = sw[i];
        const s1r = sr[i];
        let inside = true;
        for (let j = 0; j < activeLen; j++) {
          if (i === j) continue;
          const dx = sx[j] - s1x;
          const dy = sy[j] - s1y;
          const distSq = dx * dx + dy * dy;
          const maxR = s1r + sr[j] + 1.2;
          if (distSq > maxR * maxR) continue;
          if (distSq < 1e-9) {
            if (s1w < sw[j]) { inside = false; break; }
            continue;
          }
          const maxWeightDiff = distSq * 0.75;
          let effWeightDiff = s1w - sw[j];
          if (effWeightDiff < -maxWeightDiff) effWeightDiff = -maxWeightDiff;
          else if (effWeightDiff > maxWeightDiff) effWeightDiff = maxWeightDiff;
          const val = 2 * dx * (px - s1x) + 2 * dy * (py - s1y) - distSq - effWeightDiff;
          if (val > 1e-7) { inside = false; break; }
        }
        if (!inside) continue;

        const pow = dpSq - s1w;
        if (pow < minPow) {
          minPow = pow;
          bestTeam = st[i];
        }
      }

      if (bestTeam === 1) gameState.snowTerritory.add(`${r},${c}`);
      else if (bestTeam === 2) gameState.ashTerritory.add(`${r},${c}`);
    }
  }

  if (Array.isArray(gameState.territoryTrails) && gameState.territoryTrails.length > 0) {
    const trails = gameState.territoryTrails;
    for (let i = 0; i < trails.length; i++) {
      const tr = trails[i];
      const rad = tr.radius >= 0.75 ? tr.radius : 1;
      const minR = tr.row - rad;
      const maxR = tr.row + rad;
      const minC = tr.col - rad;
      const maxC = tr.col + rad;
      const rStart = minR < 0 ? 0 : minR > 9 ? 9 : Math.floor(minR);
      const rEnd = maxR < 0 ? 0 : maxR > 9 ? 9 : Math.ceil(maxR);
      const cStart = minC < 0 ? 0 : minC > 9 ? 9 : Math.floor(minC);
      const cEnd = maxC < 0 ? 0 : maxC > 9 ? 9 : Math.ceil(maxC);
      const radSq = rad * rad;

      for (let gr = rStart; gr <= rEnd; gr++) {
        const dx = gr - tr.row;
        const dxSq = dx * dx;
        for (let gc = cStart; gc <= cEnd; gc++) {
          const dy = gc - tr.col;
          if (dxSq + dy * dy <= radSq) {
            const pos = `${gr},${gc}`;
            if (tr.team === 'snow') {
              gameState.snowTerritory.add(pos);
              gameState.ashTerritory.delete(pos);
            } else {
              gameState.ashTerritory.add(pos);
              gameState.snowTerritory.delete(pos);
            }
          }
        }
      }
    }
  }
}
