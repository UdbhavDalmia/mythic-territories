// SECTION: IMPORTS
import { applyAbilityDamage, applyDebuffToPiece, getPushbackDistance } from "../../combatHelpers.js";

// SECTION: OBSIDIAN PILLAR VALUES
export const OBSIDIAN_PILLAR_VALUES = {
  range: 2,
  wallDuration: 4,
  shieldDuration: 2,
  shieldHp: 2,
  cooldown: 5,
  damage: 1
};

// SECTION: LOCAL HELPERS
function inBounds(r, c) {
  return r >= 0 && r < 10 && c >= 0 && c < 10;
}

function getPieceAt(r, c, pieces = []) {
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p && Math.hypot(p.row - r, p.col - c) < 0.7) return p;
  }
  return null;
}

function emit(gs, event) {
  if (!gs || gs.quiet) return;
  if (!gs.events) gs.events = [];
  gs.events.push(event);
}

// SECTION: OBSIDIAN PILLAR ABILITY
export const ObsidianPillarAbility = {
  name: "Obsidian Pillar",
  cooldown: OBSIDIAN_PILLAR_VALUES.cooldown,
  range: OBSIDIAN_PILLAR_VALUES.range,
  targetType: "any",
  canBeBlocked: true,
  requiresTargeting: true,
  effect: (p, t, gs) => {
    const tp = getPieceAt(t.r, t.c, gs.pieces);

    if (!tp) {
      let blocked = false;

      const walls = gs.glacialWalls || [];
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        if (w && Math.hypot(w.row - t.r, w.col - t.c) < 0.6) { blocked = true; break; }
      }
      if (!blocked) {
        const voids = gs.voidSquares || [];
        for (let i = 0; i < voids.length; i++) {
          const v = voids[i];
          if (v && Math.hypot(v.row - t.r, v.col - t.c) < 0.6) { blocked = true; break; }
        }
      }
      if (!blocked) {
        const terrains = gs.specialTerrains || [];
        for (let i = 0; i < terrains.length; i++) {
          const st = terrains[i];
          if (st && st.type === 'crater' && Math.hypot(st.row - t.r, st.col - t.c) < 0.6) { blocked = true; break; }
        }
      }
      if (blocked) return;

      gs.glacialWalls = gs.glacialWalls || [];
      gs.glacialWalls.push({
        row: t.r,
        col: t.c,
        duration: OBSIDIAN_PILLAR_VALUES.wallDuration,
        type: 'obsidianPillar'
      });

      const pos = `${t.r},${t.c}`;
      if (gs.ashTerritory) gs.ashTerritory.add(pos);
      if (gs.snowTerritory) gs.snowTerritory.delete(pos);
      if (gs.territoryCaptureTurn) gs.territoryCaptureTurn[pos] = gs.turnCount;

      emit(gs, {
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

      emit(gs, {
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

      let isValid = inBounds(destR, destC) && !getPieceAt(destR, destC, gs.pieces);
      if (isValid) {
        const walls = gs.glacialWalls || [];
        for (let i = 0; i < walls.length; i++) {
          const w = walls[i];
          if (w && w.row === destR && w.col === destC) { isValid = false; break; }
        }
      }
      if (isValid) {
        const voids = gs.voidSquares || [];
        for (let i = 0; i < voids.length; i++) {
          const v = voids[i];
          if (v && v.row === destR && v.col === destC) { isValid = false; break; }
        }
      }
      if (isValid) {
        const terrains = gs.specialTerrains || [];
        for (let i = 0; i < terrains.length; i++) {
          const st = terrains[i];
          if (st && st.type === 'crater' && Math.round(st.row) === destR && Math.round(st.col) === destC) { isValid = false; break; }
        }
      }

      if (pushDist <= 0) {
        emit(gs, {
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
        emit(gs, {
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

        const pos = `${destR},${destC}`;
        if (tp.team === "snow") {
          if (gs.snowTerritory) gs.snowTerritory.add(pos);
          if (gs.ashTerritory) gs.ashTerritory.delete(pos);
        } else {
          if (gs.ashTerritory) gs.ashTerritory.add(pos);
          if (gs.snowTerritory) gs.snowTerritory.delete(pos);
        }
        if (gs.territoryCaptureTurn) gs.territoryCaptureTurn[pos] = gs.turnCount;

        gs.glacialWalls = gs.glacialWalls || [];
        gs.glacialWalls.push({
          row: t.r,
          col: t.c,
          duration: OBSIDIAN_PILLAR_VALUES.wallDuration,
          type: 'obsidianPillar'
        });
        const pillarPos = `${t.r},${t.c}`;
        if (gs.ashTerritory) gs.ashTerritory.add(pillarPos);
        if (gs.snowTerritory) gs.snowTerritory.delete(pillarPos);
        if (gs.territoryCaptureTurn) gs.territoryCaptureTurn[pillarPos] = gs.turnCount;
      } else {
        applyDebuffToPiece(tp, p.team, { type: "root", duration: 2 }, gs);

        const blocker = getPieceAt(destR, destC, gs.pieces);
        if (blocker) {
          if (blocker.team !== p.team) {
            applyDebuffToPiece(blocker, p.team, { type: "root", duration: 2 }, gs);
          } else if (!blocker.isSteadfast) {
            blocker.isRooted = true;
            blocker.rootedFor = Math.max(blocker.rootedFor || 0, 2);
          }
        }

        emit(gs, {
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
