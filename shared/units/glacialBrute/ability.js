// SECTION: IMPORTS
import { applyAbilityDamage, applyDebuffToPiece, getPushbackDistance } from "../../combatHelpers.js";
import { bumpBoardVersion, invalidateStatCache, markVoronoiDirty } from "../../stateCache.js";
import { claimTerritory, getPieceAt, isTileBlocked } from "../../unitHelpers.js";

// SECTION: CONSTANTS
export const CHAIN_OF_DEATH_VALUES = {
  cooldown: 5,
  range: 3.5,
  damage: 1,
  rootDuration: 1
};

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
    if (typeof enemy.currentHp === "number" && enemy.currentHp <= 0) {
      return;
    }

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
      if (!isTileBlocked(destR, destC, gs, { checkPieces: true, excludeId: enemy.id, wallTolerance: 0.65, arcTolerance: 0.65 })) {
        enemy.row = destR;
        enemy.col = destC;
        pulled = true;
        bumpBoardVersion(gs);
        invalidateStatCache(gs);
        markVoronoiDirty(gs);
        claimTerritory(destR, destC, enemy.team, gs);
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
