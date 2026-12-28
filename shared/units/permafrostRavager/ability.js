// SECTION: IMPORTS
import { applyAbilityDamage, applyDebuffToPiece, getPushbackDistance } from "../../combatHelpers.js";
import { bumpBoardVersion, invalidateStatCache, markVoronoiDirty } from "../../stateCache.js";

// SECTION: AVALANCHE CHARGE VALUES
export const AVALANCHE_CHARGE_VALUES = {
  cooldown: 6,
  range: 4,
  damage: 2,
  veteranBonusDamage: 0.5,
  veteranAgiPerHit: 0.3,
  veteranAgiDuration: 2
};

// SECTION: LOCAL HELPERS
function getPieceAt(r, c, pieces = []) {
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p && Math.hypot(p.row - r, p.col - c) < 0.7) return p;
  }
  return null;
}

function pointToSegmentDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.sqrt((px - x1) * (px - x1) + (py - y1) * (py - y1));
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return Math.sqrt((px - (x1 + t * dx)) * (px - (x1 + t * dx)) + (py - (y1 + t * dy)) * (py - (y1 + t * dy)));
}

function segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const cross = (ux, uy, vx, vy) => ux * vy - uy * vx;
  const abx = bx - ax, aby = by - ay;
  const cdx = dx - cx, cdy = dy - cy;
  const denom = cross(abx, aby, cdx, cdy);
  if (Math.abs(denom) < 1e-9) return false;
  const t = cross(cx - ax, cy - ay, cdx, cdy) / denom;
  const u = cross(cx - ax, cy - ay, abx, aby) / denom;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

function doesWallIntersectCharge(w, startR, startC, endR, endC) {
  if (!w || (w.duration !== undefined && w.duration <= 0)) return false;
  if (w.type === "glacialArc" && Array.isArray(w.points) && w.points.length > 0) {
    const points = w.points;
    const ptsLen = points.length;
    for (let i = 0; i < ptsLen; i++) {
      const pt = points[i];
      if (pointToSegmentDist(pt.row, pt.col, startR, startC, endR, endC) <= 0.85) return true;
      if (i > 0) {
        const prev = points[i - 1];
        if (segmentsIntersect(prev.row, prev.col, pt.row, pt.col, startR, startC, endR, endC)) return true;
        const midR = (prev.row + pt.row) / 2;
        const midC = (prev.col + pt.col) / 2;
        if (pointToSegmentDist(midR, midC, startR, startC, endR, endC) <= 0.7) return true;
      }
    }
    return false;
  }
  return pointToSegmentDist(w.row, w.col, startR, startC, endR, endC) <= 0.85;
}

// SECTION: AVALANCHE CHARGE ABILITY
export const AvalancheChargeAbility = {
  name: "Avalanche Charge",
  cooldown: AVALANCHE_CHARGE_VALUES.cooldown,
  requiresTargeting: true,
  range: AVALANCHE_CHARGE_VALUES.range,
  targetType: "any",
  canBeBlocked: false,
  effect: (p, t, gs) => {
    const startR = p.row;
    const startC = p.col;
    const endR = t.r;
    const endC = t.c;
    const isVet = Boolean(p.isVeteran || p.isVeteranBloodlustFrenzy);

    if (Array.isArray(gs.glacialWalls)) {
      const survivingWalls = [];
      const walls = gs.glacialWalls;
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        if (doesWallIntersectCharge(w, startR, startC, endR, endC)) {
          if (!gs.events) gs.events = [];
          gs.events.push({
            type: "ANIMATION",
            name: "WallShatter",
            r: w.row,
            c: w.col,
            wallType: w.type,
            points: w.points
          });
        } else {
          survivingWalls.push(w);
        }
      }
      gs.glacialWalls = survivingWalls;
    }

    const dx = endC - startC;
    const dy = endR - startR;
    const len = Math.sqrt(dy * dy + dx * dx) || 1;
    const perpR = -dx / len;
    const perpC = dy / len;

    const pieces = gs.pieces || [];
    const hitEnemies = [];
    for (let i = 0; i < pieces.length; i++) {
      const u = pieces[i];
      if (!u || u.id === p.id || u.team === p.team) continue;
      if (typeof u.currentHp === "number" && u.currentHp <= 0) continue;
      if (pointToSegmentDist(u.row, u.col, startR, startC, endR, endC) <= 0.85) {
        hitEnemies.push(u);
      }
    }

    const dmg = AVALANCHE_CHARGE_VALUES.damage + (isVet ? AVALANCHE_CHARGE_VALUES.veteranBonusDamage : 0);
    gs.lastAvalancheKnocks = [];
    const hitLen = hitEnemies.length;
    for (let i = 0; i < hitLen; i++) {
      const enemy = hitEnemies[i];
      applyAbilityDamage(enemy, dmg, gs, { sourcePiece: p });
      applyDebuffToPiece(enemy, p.team, { type: "dazed", duration: 1 }, gs);

      const pushDist = getPushbackDistance(enemy, 1, gs);
      if (pushDist <= 0) continue;

      const oldR = enemy.row;
      const oldC = enemy.col;
      const sideSign = (enemy.row - startR) * perpR + (enemy.col - startC) * perpC >= 0 ? 1 : -1;
      const destR = Math.round((enemy.row + perpR * sideSign * 1.4) * 100) / 100;
      const destC = Math.round((enemy.col + perpC * sideSign * 1.4) * 100) / 100;

      let voidBlocked = false;
      const voids = gs.voidSquares || [];
      for (let j = 0; j < voids.length; j++) {
        const v = voids[j];
        if (v && Math.hypot(v.row - destR, v.col - destC) < 0.6) { voidBlocked = true; break; }
      }

      let craterBlocked = false;
      const terrains = gs.specialTerrains || [];
      for (let j = 0; j < terrains.length; j++) {
        const st = terrains[j];
        if (st && st.type === "crater" && Math.round(st.row) === Math.round(destR) && Math.round(st.col) === Math.round(destC)) { craterBlocked = true; break; }
      }

      if (
        destR >= 0 && destR <= 9 && destC >= 0 && destC <= 9 &&
        !voidBlocked && !craterBlocked && !getPieceAt(destR, destC, gs.pieces)
      ) {
        enemy.row = destR;
        enemy.col = destC;
        const projT = Math.max(0, Math.min(1, ((oldR - startR) * dy + (oldC - startC) * dx) / ((dy * dy + dx * dx) || 1)));
        enemy.knockbackDelay = Math.round(Math.max(0.08, projT * 0.4) * 100) / 100;
        gs.lastAvalancheKnocks.push({ id: enemy.id, oldR, oldC, newR: destR, newC: destC, tAlong: projT });
      }
    }

    if (isVet && hitLen > 0) {
      gs.temporaryBoosts = gs.temporaryBoosts || [];
      gs.temporaryBoosts.push({
        pieceId: p.id,
        name: "BloodlustAgi",
        amount: Math.round(hitLen * AVALANCHE_CHARGE_VALUES.veteranAgiPerHit * 100) / 100,
        duration: AVALANCHE_CHARGE_VALUES.veteranAgiDuration,
        ownerTeam: p.team
      });
    }

    const isEndBlocked = endR < 0 || endR > 9 || endC < 0 || endC > 9 ||
      (gs.voidSquares || []).some((v) => v && Math.hypot(v.row - endR, v.col - endC) < 0.6) ||
      (gs.specialTerrains || []).some((st) => st && st.type === "crater" && Math.round(st.row) === Math.round(endR) && Math.round(st.col) === Math.round(endC));
    if (!isEndBlocked && !getPieceAt(endR, endC, gs.pieces)) {
      p.row = endR;
      p.col = endC;
    } else if (len > 1) {
      for (let step = 0.85; step > 0.2; step -= 0.15) {
        const candR = Math.round((startR + dy * step) * 100) / 100;
        const candC = Math.round((startC + dx * step) * 100) / 100;
        const candBlocked = candR < 0 || candR > 9 || candC < 0 || candC > 9 ||
          (gs.voidSquares || []).some((v) => v && Math.hypot(v.row - candR, v.col - candC) < 0.6) ||
          (gs.specialTerrains || []).some((st) => st && st.type === "crater" && Math.round(st.row) === Math.round(candR) && Math.round(st.col) === Math.round(candC));
        if (!candBlocked && !getPieceAt(candR, candC, gs.pieces)) {
          p.row = candR;
          p.col = candC;
          break;
        }
      }
    }
    bumpBoardVersion(gs);
    invalidateStatCache(gs);
    markVoronoiDirty(gs);
  }
};
