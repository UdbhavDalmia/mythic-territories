// SECTION: IMPORTS
import { insideBoard } from './modes/battleConfig.js';
import { invalidateStatCache, markVoronoiDirty } from './stateCache.js';

// SECTION: NUMERIC & STATUS HELPERS
export function round1(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return 0;
  const r = Math.round(num * 10) / 10;
  return Object.is(r, -0) ? 0 : r;
}

export function isAlivePiece(p) {
  return Boolean(p && (typeof p.currentHp !== 'number' || p.currentHp > 0));
}

export function isUnitInvulnerable(piece) {
  if (!piece) return false;
  return Boolean(
    (piece.key === 'snowFrostLord' && piece.hasHelpFromAboveActive) ||
    (piece.key === 'ashAshTyrant' && piece.hasDeathMeteorInvincibility)
  );
}

export function isLeaderPiece(piece) {
  if (!piece) return false;
  return Boolean(
    piece.isLeader === true ||
    piece.key === 'snowFrostLord' ||
    piece.key === 'ashAshTyrant' ||
    (typeof piece.key === 'string' && (piece.key.includes('Lord') || piece.key.includes('Tyrant')))
  );
}

export function isUnitRooted(p) {
  return Boolean(p && ((p.rootedFor ?? 0) > 0 || (p.isRooted && p.rootedFor === undefined)));
}

export function isUnitDazed(p) {
  return Boolean(p && ((p.dazedFor ?? 0) > 0 || (p.isDazed && p.dazedFor === undefined)));
}

// SECTION: EVENTS
export function emitEvent(gs, event) {
  if (!gs || gs.quiet) return;
  if (!gs.events) gs.events = [];
  gs.events.push(event);
}

// SECTION: GEOMETRY HELPERS
export function pointToSegDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function segsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const cross = (ux, uy, vx, vy) => ux * vy - uy * vx;
  const abx = bx - ax;
  const aby = by - ay;
  const cdx = dx - cx;
  const cdy = dy - cy;
  const denom = cross(abx, aby, cdx, cdy);
  if (Math.abs(denom) < 1e-9) return false;
  const t = cross(cx - ax, cy - ay, cdx, cdy) / denom;
  const u = cross(cx - ax, cy - ay, abx, aby) / denom;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

// SECTION: PIECE LOOKUP
export function getPieceAt(r, c, pieces, { excludeId = null, aliveOnly = true } = {}) {
  if (!pieces) return null;
  let best = null;
  let bestDistSq = 0.49;
  const hasExclude = excludeId !== null && excludeId !== undefined;
  const len = pieces.length;
  for (let i = 0; i < len; i++) {
    const p = pieces[i];
    if (!p) continue;
    if (hasExclude && p.id === excludeId) continue;
    if (aliveOnly && typeof p.currentHp === 'number' && p.currentHp <= 0) continue;
    const dr = p.row - r;
    if (dr > 0.7 || dr < -0.7) continue;
    const dc = p.col - c;
    if (dc > 0.7 || dc < -0.7) continue;
    const dSq = dr * dr + dc * dc;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = p;
      if (dSq === 0) return p;
    }
  }
  return best;
}

// SECTION: TILE OBSTRUCTION CHECK
export function isTileBlocked(r, c, gs, opts = {}) {
  const {
    checkPieces = false,
    excludeId = null,
    aliveOnly = true,
    allowOutOfBounds = false,
    wallTolerance = 0.6,
    arcTolerance = 0.6,
    voidTolerance = 0.6,
    craterRound = true,
    craterTolerance = 0.6,
    ignoreCraterNear = null,
    startR = null,
    startC = null
  } = opts;

  if (!allowOutOfBounds && !insideBoard(gs, r, c)) return true;

  if (checkPieces && gs?.pieces && getPieceAt(r, c, gs.pieces, { excludeId, aliveOnly })) {
    return true;
  }

  const walls = gs?.glacialWalls;
  if (Array.isArray(walls)) {
    const checkSegCross = startR !== null && startC !== null;
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (!w || (w.duration !== undefined && w.duration <= 0)) continue;
      if (w.type === 'glacialArc' && Array.isArray(w.points)) {
        const pts = w.points;
        if (pts.length === 1) {
          const pt = pts[0];
          if (pt && Math.hypot(pt.row - r, pt.col - c) < arcTolerance) return true;
        } else {
          for (let s = 0; s < pts.length - 1; s++) {
            const a = pts[s];
            const b = pts[s + 1];
            if (!a || !b) continue;
            if (pointToSegDist(r, c, a.row, a.col, b.row, b.col) < arcTolerance) return true;
            if (checkSegCross && segsIntersect(startR, startC, r, c, a.row, a.col, b.row, b.col)) return true;
          }
        }
        continue;
      }
      if (Math.hypot(w.row - r, w.col - c) < wallTolerance) return true;
    }
  }

  const voids = gs?.voidSquares;
  if (Array.isArray(voids)) {
    for (let i = 0; i < voids.length; i++) {
      const v = voids[i];
      if (v && Math.hypot(v.row - r, v.col - c) < voidTolerance) return true;
    }
  }

  const terrains = gs?.specialTerrains;
  if (Array.isArray(terrains)) {
    const roundR = Math.round(r);
    const roundC = Math.round(c);
    for (let i = 0; i < terrains.length; i++) {
      const st = terrains[i];
      if (!st || st.type !== 'crater') continue;
      if (ignoreCraterNear && Math.hypot(st.row - ignoreCraterNear.r, st.col - ignoreCraterNear.c) < 0.2) continue;
      if (craterRound) {
        if (Math.round(st.row) === roundR && Math.round(st.col) === roundC) return true;
      } else if (Math.hypot(st.row - r, st.col - c) < craterTolerance) {
        return true;
      }
    }
  }

  return false;
}

// SECTION: TERRITORY CLAIM
export function claimTerritory(r, c, team, gs) {
  if (!gs || (team !== 'snow' && team !== 'ash')) return false;
  const gridR = Math.round(r);
  const gridC = Math.round(c);
  if (!insideBoard(gs, gridR, gridC)) return false;

  const pos = `${gridR},${gridC}`;
  let changed = false;
  if (gs.snowTerritory && gs.ashTerritory) {
    const mine = team === 'snow' ? gs.snowTerritory : gs.ashTerritory;
    const theirs = team === 'snow' ? gs.ashTerritory : gs.snowTerritory;
    if (!mine.has(pos)) {
      mine.add(pos);
      changed = true;
    }
    if (theirs.delete(pos)) changed = true;
  }
  if (gs.territoryCaptureTurn) {
    gs.territoryCaptureTurn[pos] = gs.turnCount;
  }
  if (changed) {
    invalidateStatCache(gs);
    markVoronoiDirty(gs);
  }
  return changed;
}
