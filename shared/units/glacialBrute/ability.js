// SECTION: IMPORTS
import { applyAbilityDamage, applyDebuffToPiece, getPushbackDistance } from "../../combatHelpers.js";

// SECTION: CONSTANTS
export const CHAIN_OF_DEATH_VALUES = {
  cooldown: 5,
  range: 3.5,
  damage: 1,
  rootDuration: 1
};

const BOARD_ROWS = 10;
const BOARD_COLS = 10;
const inBounds = (r, c) => r >= 0 && r < BOARD_ROWS && c >= 0 && c < BOARD_COLS;

// SECTION: LOCAL HELPER
function getPieceAt(r, c, pieces = []) {
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p && Math.hypot(p.row - r, p.col - c) < 0.7) return p;
  }
  return null;
}

function isDestinationBlocked(r, c, gs, excludeId = null) {
  if (!inBounds(r, c)) return true;
  const occ = getPieceAt(r, c, gs.pieces);
  if (occ && occ.id !== excludeId) return true;
  const voids = gs.voidSquares || [];
  for (let i = 0; i < voids.length; i++) {
    const v = voids[i];
    if (v && Math.hypot(v.row - r, v.col - c) < 0.6) return true;
  }
  const terrains = gs.specialTerrains || [];
  for (let i = 0; i < terrains.length; i++) {
    const st = terrains[i];
    if (st && st.type === "crater" && Math.round(st.row) === Math.round(r) && Math.round(st.col) === Math.round(c)) return true;
  }
  const walls = gs.glacialWalls || [];
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (!w || (w.duration !== undefined && w.duration <= 0)) continue;
    if (w.type === "glacialArc" && Array.isArray(w.points)) {
      for (let s = 0; s < w.points.length; s++) {
        const pt = w.points[s];
        if (pt && Math.hypot(pt.row - r, pt.col - c) < 0.65) return true;
      }
      continue;
    }
    if (Math.hypot(w.row - r, w.col - c) < 0.65) return true;
  }
  return false;
}

// SECTION: CHAIN OF DEATH ABILITY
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

    const chainDmg = CHAIN_OF_DEATH_VALUES.damage + ((p.isVeteran || p.isVeteranExecutionersChill) ? 0.5 : 0);
    applyAbilityDamage(enemy, chainDmg, gs);

    const fromR = enemy.row;
    const fromC = enemy.col;
    let pulled = false;
    const pullDist = getPushbackDistance(enemy, 1, gs);
    const vecR = p.row - enemy.row;
    const vecC = p.col - enemy.col;
    const dist = Math.hypot(vecR, vecC);
    if (pullDist > 0 && dist > 1.4) {
      const moveDist = dist - 1.35;
      const scale = moveDist / dist;
      const destR = Math.round((enemy.row + vecR * scale) * 100) / 100;
      const destC = Math.round((enemy.col + vecC * scale) * 100) / 100;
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

    applyDebuffToPiece(
      enemy,
      p.team,
      { type: "root", duration: CHAIN_OF_DEATH_VALUES.rootDuration },
      gs
    );
  }
};
