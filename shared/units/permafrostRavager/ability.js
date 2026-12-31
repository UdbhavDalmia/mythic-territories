// SECTION: IMPORTS
import { applyAbilityDamage, applyDebuffToPiece, getPushbackDistance } from "../../combatHelpers.js";
import { bumpBoardVersion, invalidateStatCache, markVoronoiDirty } from "../../stateCache.js";
import {
  emitEvent,
  getPieceAt,
  isTileBlocked,
  pointToSegDist,
  segsIntersect
} from "../../unitHelpers.js";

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
function doesWallIntersectCharge(w, startR, startC, endR, endC) {
  if (!w || (w.duration !== undefined && w.duration <= 0)) return false;
  if (w.type === "glacialArc" && Array.isArray(w.points) && w.points.length > 0) {
    const points = w.points;
    const ptsLen = points.length;
    for (let i = 0; i < ptsLen; i++) {
      const pt = points[i];
      if (pointToSegDist(pt.row, pt.col, startR, startC, endR, endC) <= 0.85) return true;
      if (i > 0) {
        const prev = points[i - 1];
        if (segsIntersect(prev.row, prev.col, pt.row, pt.col, startR, startC, endR, endC)) return true;
        const midR = (prev.row + pt.row) / 2;
        const midC = (prev.col + pt.col) / 2;
        if (pointToSegDist(midR, midC, startR, startC, endR, endC) <= 0.7) return true;
      }
    }
    return false;
  }
  return pointToSegDist(w.row, w.col, startR, startC, endR, endC) <= 0.85;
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
          emitEvent(gs, {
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
      if (pointToSegDist(u.row, u.col, startR, startC, endR, endC) <= 0.85) {
        hitEnemies.push(u);
      }
    }

    const dmg = AVALANCHE_CHARGE_VALUES.damage + (isVet ? AVALANCHE_CHARGE_VALUES.veteranBonusDamage : 0);
    gs.lastAvalancheKnocks = [];
    const hitLen = hitEnemies.length;
    for (let i = 0; i < hitLen; i++) {
      const enemy = hitEnemies[i];
      applyAbilityDamage(enemy, dmg, gs);
      applyDebuffToPiece(enemy, p.team, { type: "dazed", duration: 1 }, gs);

      const pushDist = getPushbackDistance(enemy, 1, gs);
      if (pushDist <= 0) continue;

      const oldR = enemy.row;
      const oldC = enemy.col;
      const sideSign = (enemy.row - startR) * perpR + (enemy.col - startC) * perpC >= 0 ? 1 : -1;
      const destR = Math.round((enemy.row + perpR * sideSign * 1.4) * 100) / 100;
      const destC = Math.round((enemy.col + perpC * sideSign * 1.4) * 100) / 100;

      if (!isTileBlocked(destR, destC, gs, { checkPieces: true, excludeId: enemy.id })) {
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

    if (!isTileBlocked(endR, endC, gs, { checkPieces: true, excludeId: p.id })) {
      p.row = endR;
      p.col = endC;
    } else if (len > 1) {
      for (let step = 0.85; step > 0.2; step -= 0.15) {
        const candR = Math.round((startR + dy * step) * 100) / 100;
        const candC = Math.round((startC + dx * step) * 100) / 100;
        if (!isTileBlocked(candR, candC, gs, { checkPieces: true, excludeId: p.id }) && !getPieceAt(candR, candC, gs.pieces, { excludeId: p.id })) {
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
