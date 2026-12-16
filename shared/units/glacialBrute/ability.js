/**
 * Glacial Brute Abilities
 * - Active: ChainOfDeath (Pull 1 tile, 1.5 damage, Daze 1 turn)
 */

import { applyAbilityDamage, applyDebuffToPiece, getPushbackDistance } from "../../combatHelpers.js";

const BOARD_ROWS = 10;
const BOARD_COLS = 10;
const inBounds = (r, c) => r >= 0 && r < BOARD_ROWS && c >= 0 && c < BOARD_COLS;

export const CHAIN_OF_DEATH_VALUES = {
  cooldown: 5,
  range: 3.5,
  damage: 1,
  dazeDuration: 1
};

function getPieceAt(r, c, pieces = []) {
  return pieces.find((p) => Math.hypot(p.row - r, p.col - c) < 0.7) || null;
}

function isDestinationBlocked(r, c, gs) {
  if (!inBounds(r, c)) return true;
  if (getPieceAt(r, c, gs.pieces)) return true;
  if ((gs.voidSquares || []).some((v) => Math.hypot(v.row - r, v.col - c) < 0.6)) return true;
  if ((gs.specialTerrains || []).some((st) => st.type === "crater" && Math.round(st.row) === Math.round(r) && Math.round(st.col) === Math.round(c))) return true;
  return (gs.glacialWalls || []).some((w) => {
    if (w.duration !== undefined && w.duration <= 0) return false;
    if (w.type === "glacialArc" && Array.isArray(w.points)) {
      return w.points.some((pt) => Math.hypot(pt.row - r, pt.col - c) < 0.65);
    }
    return Math.hypot(w.row - r, w.col - c) < 0.65;
  });
}

/**
 * Active Ability: ChainOfDeath
 * Hurls a chained ice hook at an enemy within 3.5 tiles, pulling them 1 tile
 * toward Glacial Brute (if empty and unobstructed), dealing 1.5 damage, and Dazing them for 1 turn.
 */
export const ChainOfDeathAbility = {
  name: "Chain of Death",
  cooldown: CHAIN_OF_DEATH_VALUES.cooldown,
  requiresTargeting: true,
  range: CHAIN_OF_DEATH_VALUES.range,
  targetType: "enemy",
  canBeBlocked: true,
  effect: (p, t, gs) => {
    const enemy = getPieceAt(t.r, t.c, gs.pieces);
    if (!enemy || enemy.team === p.team) return;

    // Deal 1.5 damage (+0.5 with Executioner's Chill Veteran)
    const chainDmg = CHAIN_OF_DEATH_VALUES.damage + ((p.isVeteran || p.isVeteranExecutionersChill) ? 0.5 : 0);
    applyAbilityDamage(enemy, chainDmg, gs);

    // Pull in a continuous straight line toward Glacial Brute (stopping 1.0 unit in front)
    const fromR = enemy.row;
    const fromC = enemy.col;
    let pulled = false;
    const pullDist = getPushbackDistance(enemy, 1, gs);
    const vecR = p.row - enemy.row;
    const vecC = p.col - enemy.col;
    const dist = Math.hypot(vecR, vecC);
    if (pullDist > 0 && dist > 1.4) {
      const moveDist = dist - 1.35;
      const destR = Math.round((enemy.row + (vecR / dist) * moveDist) * 100) / 100;
      const destC = Math.round((enemy.col + (vecC / dist) * moveDist) * 100) / 100;
      if (!isDestinationBlocked(destR, destC, gs)) {
        enemy.row = destR;
        enemy.col = destC;
        pulled = true;
        const pos = `${Math.round(destR)},${Math.round(destC)}`;
        if (gs.snowTerritory && gs.ashTerritory) {
          (enemy.team === "snow" ? gs.snowTerritory : gs.ashTerritory).add(pos);
          (enemy.team === "snow" ? gs.ashTerritory : gs.snowTerritory).delete(pos);
        }
        if (gs.territoryCaptureTurn) {
          gs.territoryCaptureTurn[pos] = gs.turnCount;
        }
      }
    }
    gs.lastChainPull = {
      casterId: p.id,
      targetId: enemy.id,
      pulled,
      fromR,
      fromC,
      toR: enemy.row,
      toC: enemy.col
    };

    // Apply Daze for 1 turn
    applyDebuffToPiece(
      enemy,
      p.team,
      { type: "daze", duration: CHAIN_OF_DEATH_VALUES.dazeDuration },
      gs
    );
  }
};
