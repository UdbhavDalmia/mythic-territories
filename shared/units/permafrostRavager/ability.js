/**
 * Permafrost Ravager Abilities
 * - Active: Avalanche Charge (Bull-style straight-line charge: smashes walls/pillars, deals 2 dmg & knocks enemies aside)
 */

import { applyAbilityDamage, getPushbackDistance } from "../../combatHelpers.js";

export const AVALANCHE_CHARGE_VALUES = {
  cooldown: 6,
  range: 4,
  damage: 2,
  veteranBonusDamage: 0.5,
  veteranAgiPerHit: 0.3,
  veteranAgiDuration: 2
};

function getPieceAt(r, c, pieces = []) {
  return pieces.find((p) => Math.hypot(p.row - r, p.col - c) < 0.7) || null;
}

function pointToSegmentDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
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
    for (let i = 0; i < w.points.length; i++) {
      const pt = w.points[i];
      if (pointToSegmentDist(pt.row, pt.col, startR, startC, endR, endC) <= 0.85) return true;
      if (i > 0) {
        const prev = w.points[i - 1];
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

/**
 * Active Ability: Avalanche Charge
 * Barrels in a straight line to the target tile, destroying any Glacial Walls or
 * Obsidian Pillars in its path, dealing 2 damage (2.5 when Veteran: Bloodlust Frenzy)
 * and knocking aside enemies caught along the charge line (respecting displacement immunity).
 */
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

    // Destroy Glacial Walls (both glacialArc & legacy cells) and Obsidian Pillars along the charge line
    if (Array.isArray(gs.glacialWalls)) {
      const survivingWalls = [];
      for (const w of gs.glacialWalls) {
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
    if (Array.isArray(gs.obsidianPillars)) {
      gs.obsidianPillars = gs.obsidianPillars.filter(
        (op) => pointToSegmentDist(op.row, op.col, startR, startC, endR, endC) > 0.85
      );
    }

    // Hit and knock aside enemies along the charge line FIRST
    const dx = endC - startC;
    const dy = endR - startR;
    const len = Math.hypot(dy, dx) || 1;
    const perpR = -dx / len;
    const perpC = dy / len;

    const hitEnemies = (gs.pieces || []).filter(
      (u) =>
        u &&
        u.id !== p.id &&
        u.team !== p.team &&
        (u.currentHp === undefined || u.currentHp > 0) &&
        pointToSegmentDist(u.row, u.col, startR, startC, endR, endC) <= 0.85
    );

    const dmg = AVALANCHE_CHARGE_VALUES.damage + (isVet ? AVALANCHE_CHARGE_VALUES.veteranBonusDamage : 0);
    gs.lastAvalancheKnocks = [];
    for (const enemy of hitEnemies) {
      applyAbilityDamage(enemy, dmg, gs, { sourcePiece: p });

      // Respect displacement immunity / Steadfast / Thick Hide
      const pushDist = getPushbackDistance(enemy, 1, gs);
      if (pushDist <= 0) continue;

      const oldR = enemy.row;
      const oldC = enemy.col;
      const sideSign = (enemy.row - startR) * perpR + (enemy.col - startC) * perpC >= 0 ? 1 : -1;
      const destR = Math.round((enemy.row + perpR * sideSign * 1.4) * 100) / 100;
      const destC = Math.round((enemy.col + perpC * sideSign * 1.4) * 100) / 100;
      const voidBlocked = (gs.voidSquares || []).some((v) => Math.hypot(v.row - destR, v.col - destC) < 0.6);
      const craterBlocked = (gs.specialTerrains || []).some(
        (st) => st.type === "crater" && Math.round(st.row) === Math.round(destR) && Math.round(st.col) === Math.round(destC)
      );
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

    // Veteran (Bloodlust Frenzy): +0.3 Agility per enemy hit for 2 turns
    if (isVet && hitEnemies.length > 0) {
      gs.temporaryBoosts = gs.temporaryBoosts || [];
      gs.temporaryBoosts.push({
        pieceId: p.id,
        name: "BloodlustAgi",
        amount: Math.round(hitEnemies.length * AVALANCHE_CHARGE_VALUES.veteranAgiPerHit * 100) / 100,
        duration: AVALANCHE_CHARGE_VALUES.veteranAgiDuration,
        ownerTeam: p.team
      });
    }

    // Move Ravager to target tile (or furthest clear spot just before target if an immovable enemy blocks it)
    if (!getPieceAt(endR, endC, gs.pieces)) {
      p.row = endR;
      p.col = endC;
    } else if (len > 1) {
      for (let step = 0.85; step > 0.2; step -= 0.15) {
        const candR = Math.round((startR + dy * step) * 100) / 100;
        const candC = Math.round((startC + dx * step) * 100) / 100;
        if (!getPieceAt(candR, candC, gs.pieces)) {
          p.row = candR;
          p.col = candC;
          break;
        }
      }
    }
  }
};
