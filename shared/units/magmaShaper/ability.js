// SECTION: IMPORTS
import { insideBoard } from '../../modes/battleConfig.js';
import { applyAbilityDamage, applyDebuffToPiece, getPushbackDistance } from "../../combatHelpers.js";
import { bumpBoardVersion, invalidateStatCache, markVoronoiDirty } from "../../stateCache.js";
import { emitEvent, getPieceAt, isTileBlocked } from "../../unitHelpers.js";

// SECTION: OBSIDIAN PILLAR VALUES
export const OBSIDIAN_PILLAR_VALUES = {
  range: 2,
  wallDuration: 4,
  shieldDuration: 3, // The casting turn consumes the first tick.
  shieldHp: 2,
  cooldown: 5,
  damage: 1
};

// SECTION: OBSIDIAN PILLAR ABILITY
export const ObsidianPillarAbility = {
  name: "Obsidian Pillar",
  cooldown: OBSIDIAN_PILLAR_VALUES.cooldown,
  range: OBSIDIAN_PILLAR_VALUES.range,
  targetType: "any",
  canBeBlocked: true,
  requiresTargeting: true,
  effect: (p, t, gs) => {
    if (!insideBoard(gs, t.r, t.c)) return;
    const tp = getPieceAt(t.r, t.c, gs.pieces);

    if (!tp) {
      if (isTileBlocked(t.r, t.c, gs, { checkPieces: false, craterRound: false })) return;

      gs.glacialWalls = gs.glacialWalls || [];
      gs.glacialWalls.push({
        row: t.r,
        col: t.c,
        duration: OBSIDIAN_PILLAR_VALUES.wallDuration,
        type: 'obsidianPillar'
      });
      bumpBoardVersion(gs);
      invalidateStatCache(gs);
      markVoronoiDirty(gs);

      emitEvent(gs, {
        type: "ANIMATION",
        name: "ObsidianPillarCast",
        subType: "wall",
        targetR: t.r,
        targetC: t.c,
        casterR: p.row,
        casterC: p.col,
        casterId: p.id
      });
      return;
    }

    if (tp.team === p.team) {
      gs.shields = gs.shields || [];
      const shieldHp = OBSIDIAN_PILLAR_VALUES.shieldHp + ((p.isVeteran || p.isVeteranVolcanicBastion) ? 1 : 0);
      const shieldData = {
        pieceId: tp.id,
        duration: OBSIDIAN_PILLAR_VALUES.shieldDuration,
        hp: shieldHp,
        maxHp: shieldHp,
        name: "ObsidianPillarShield"
      };

      let existingIdx = -1;
      const shields = gs.shields;
      for (let i = 0; i < shields.length; i++) {
        if (shields[i] && shields[i].pieceId === tp.id && shields[i].name === "ObsidianPillarShield") { existingIdx = i; break; }
      }
      if (existingIdx !== -1) {
        shields[existingIdx] = shieldData;
      } else {
        shields.push(shieldData);
      }
      invalidateStatCache(gs);
      markVoronoiDirty(gs);

      emitEvent(gs, {
        type: "ANIMATION",
        name: "ObsidianPillarCast",
        subType: "shield",
        targetR: t.r,
        targetC: t.c,
        casterR: p.row,
        casterC: p.col,
        casterId: p.id,
        targetPieceId: tp.id
      });
    } else {
      const dmg = OBSIDIAN_PILLAR_VALUES.damage;
      if (typeof tp.currentHp === "number") {
        applyAbilityDamage(tp, dmg, gs);
      }
      if (typeof tp.currentHp === "number" && tp.currentHp <= 0) {
        return true;
      }

      const pushDist = getPushbackDistance(tp, 1, gs);
      const dr = tp.row - p.row;
      const dc = tp.col - p.col;
      const maxDist = Math.max(Math.abs(dr), Math.abs(dc));
      const stepR = maxDist > 0 ? Math.round(dr / maxDist) : 0;
      const stepC = maxDist > 0 ? Math.round(dc / maxDist) : 0;

      const destR = tp.row + stepR;
      const destC = tp.col + stepC;
      const isValid = !isTileBlocked(destR, destC, gs, { checkPieces: true });

      if (pushDist <= 0) {
        emitEvent(gs, {
          type: "ANIMATION",
          name: "ObsidianPillarCast",
          subType: "slam",
          targetPieceId: tp.id,
          casterR: p.row,
          casterC: p.col,
          targetR: t.r,
          targetC: t.c
        });
      } else if (isValid) {
        emitEvent(gs, {
          type: "ANIMATION",
          name: "ObsidianPillarCast",
          subType: "knockback",
          targetPieceId: tp.id,
          casterR: p.row,
          casterC: p.col,
          oldRow: tp.row,
          oldCol: tp.col,
          newRow: destR,
          newCol: destC,
          pillarR: t.r,
          pillarC: t.c
        });
        tp.row = destR;
        tp.col = destC;

        gs.glacialWalls = gs.glacialWalls || [];
        gs.glacialWalls.push({
          row: t.r,
          col: t.c,
          duration: OBSIDIAN_PILLAR_VALUES.wallDuration,
          type: 'obsidianPillar'
        });
        bumpBoardVersion(gs);
        invalidateStatCache(gs);
        markVoronoiDirty(gs);
      } else {
        applyDebuffToPiece(tp, p.team, { type: "dazed", duration: 1 }, gs);

        const blocker = getPieceAt(destR, destC, gs.pieces);
        if (blocker) {
          if (blocker.team !== p.team) {
            applyDebuffToPiece(blocker, p.team, { type: "dazed", duration: 1 }, gs);
          } else if (blocker.key !== "snowYeti" && !blocker.isSteadfast && !blocker.hasPermanentSteadfast) {
            blocker.isDazed = true;
            blocker.dazedFor = Math.max(blocker.dazedFor || 0, 1);
            invalidateStatCache(gs);
          }
        }

        emitEvent(gs, {
          type: "ANIMATION",
          name: "ObsidianPillarCast",
          subType: "slam",
          targetPieceId: tp.id,
          casterR: p.row,
          casterC: p.col,
          targetR: t.r,
          targetC: t.c
        });
      }
    }
  }
};
