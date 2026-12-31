// SECTION: GLACIAL WALL VALUES
export const GLACIAL_WALL_VALUES = {
  GlacialWall: { cooldown: 6, duration: 6, range: 1.5 }
};

// SECTION: GLACIAL WALL DESCRIPTIONS
export const GLACIAL_WALL_DESCRIPTIONS = {
  GlacialWall: "Select 3 connected points (each within 1.5 tiles of the caster or previous point) to raise an impassable 6-turn ice wall arc."
};

// SECTION: IMPORTS
import { insideBoard } from "../../modes/battleConfig.js";
import { bumpBoardVersion, invalidateStatCache, markVoronoiDirty } from "../../stateCache.js";
import { isAlivePiece } from "../../unitHelpers.js";

// SECTION: WALL VALIDATION
export function isValidWallPoint(row, col, gs, rows, cols) {
  if (gs?.battleFormat && !insideBoard(gs, row, col)) return false;
  if (row < 0 || row >= rows || col < 0 || col >= cols) return false;
  const pieces = gs.pieces || [];
  const piecesLen = pieces.length;
  for (let i = 0; i < piecesLen; i++) {
    const p = pieces[i];
    if (!p || !isAlivePiece(p)) continue;
    if (Math.hypot(row - p.row, col - p.col) < 0.45) return false;
  }
  const gridR = Math.floor(row);
  const gridC = Math.floor(col);
  const voids = gs.voidSquares || [];
  for (let i = 0; i < voids.length; i++) {
    const v = voids[i];
    if (v && v.row === gridR && v.col === gridC) return false;
  }
  const terrains = gs.specialTerrains || [];
  for (let i = 0; i < terrains.length; i++) {
    const st = terrains[i];
    if (st && st.type === "crater" && Math.round(st.row) === gridR && Math.round(st.col) === gridC) return false;
  }
  return true;
}

// SECTION: GLACIAL WALL PLACEMENT
export function executeGlacialWallPlacement(rawRow, rawCol, gs, deps) {
  const { C, GameState, isState, setCurrentState, flash, deselectPiece, emit, onInvalidPlacement } = deps;
  const row = Math.max(0, Math.min(C.ROWS - 1, rawRow - 0.5));
  const col = Math.max(0, Math.min(C.COLS - 1, rawCol - 0.5));
  const piece = gs.selectedPiece;
  if (!piece) return false;
  if (!insideBoard(gs, row, col)) {
    if (onInvalidPlacement) return onInvalidPlacement("Invalid wall point.");
    deselectPiece(gs);
    gs.wallPoints = [];
    return false;
  }
  if (!Array.isArray(gs.wallPoints)) gs.wallPoints = [];

  if (isState(GameState.WALL_PLACEMENT_FIRST, gs)) {
    const dr = row - piece.row;
    const dc = col - piece.col;
    const inRange = dr * dr + dc * dc <= 1.5 * 1.5;
    const hasLos = C.hasLineOfSight(piece.row, piece.col, row, col, gs, { ignoredPieceId: piece.id }).hasLos;
    if (inRange && hasLos && isValidWallPoint(row, col, gs, C.ROWS, C.COLS)) {
      gs.wallPoints = [{ row, col }];
      gs.invalidAbilityAttempts = 0;
      setCurrentState(GameState.WALL_PLACEMENT_SECOND, gs);
      emit(gs, { type: "ANIMATION", name: "GlacialWallAnchor", r: row, c: col, pieceId: piece.id });
      flash("Wall: Select point 2.", piece.team, gs);
    } else {
      const reason = inRange && !hasLos ? "Wall placement blocked by obstacle." : "Invalid wall point.";
      if (onInvalidPlacement) return onInvalidPlacement(reason);
      if (inRange && !hasLos) flash("Wall placement blocked by obstacle.", piece.team, gs);
      deselectPiece(gs);
      gs.wallPoints = [];
    }
    return false;
  }

  if (isState(GameState.WALL_PLACEMENT_SECOND, gs)) {
    const p1 = gs.wallPoints[0];
    const dr12 = row - (p1 ? p1.row : 0);
    const dc12 = col - (p1 ? p1.col : 0);
    const dist12 = p1 ? Math.hypot(dr12, dc12) : 0;
    const inRange = p1 && dist12 >= 0.35 && dist12 <= 1.5;
    if (inRange && isValidWallPoint(row, col, gs, C.ROWS, C.COLS)) {
      gs.wallPoints.push({ row, col });
      gs.invalidAbilityAttempts = 0;
      setCurrentState(GameState.WALL_PLACEMENT_THIRD, gs);
      emit(gs, { type: "ANIMATION", name: "GlacialWallAnchor", r: row, c: col, pieceId: piece.id });
      flash("Wall: Select point 3.", piece.team, gs);
    } else {
      if (onInvalidPlacement) return onInvalidPlacement("Invalid wall point.");
      flash("Wall cancelled.", piece.team, gs);
      deselectPiece(gs);
      gs.wallPoints = [];
    }
    return false;
  }

  const p1 = gs.wallPoints[0];
  const p2 = gs.wallPoints[1];
  const dr23 = row - (p2 ? p2.row : 0);
  const dc23 = col - (p2 ? p2.col : 0);
  const dist23 = p2 ? Math.hypot(dr23, dc23) : 0;
  const inRange = p2 && dist23 >= 0.35 && dist23 <= 1.5;
  const validAngle = !!(p1 && p2 && ((p2.row - p1.row) * dr23 + (p2.col - p1.col) * dc23) >= 0);

  if (inRange && validAngle && isValidWallPoint(row, col, gs, C.ROWS, C.COLS)) {
    gs.wallPoints.push({ row, col });
    const [pt1, pt2, pt3] = gs.wallPoints;
    const wallDuration = piece?.ability?.duration ?? C.ABILITY_VALUES.GlacialWall.duration;
    gs.glacialWalls = gs.glacialWalls || [];
    gs.glacialWalls.push({
      type: "glacialArc",
      team: piece.team,
      creatorId: piece.id,
      points: [pt1, pt2, pt3],
      row: pt2.row,
      col: pt2.col,
      duration: wallDuration
    });
    bumpBoardVersion(gs);
    invalidateStatCache(gs);
    markVoronoiDirty(gs);
    for (let i = 0; i < 3; i++) {
      const pt = gs.wallPoints[i];
      emit(gs, {
        type: "ANIMATION",
        name: "GlacialWall",
        r: pt.row,
        c: pt.col
      });
    }

    const boardPiece = (gs.pieces || []).find((p) => p.id === piece.id) || piece;
    if (boardPiece.ability) {
      const baseCd = C.ABILITIES.GlacialWall.cooldown;
      const reduction = boardPiece.cooldownReduction || 0;
      if (gs.searchMode) boardPiece.ability = { ...boardPiece.ability };
      boardPiece.ability.cooldown = Math.max(1, baseCd - reduction);
    }
    flash("Ice Weaver raised a Glacial Wall!", piece.team, gs);
  } else {
    if (onInvalidPlacement) {
      return onInvalidPlacement(!validAngle ? "Wall angle too sharp." : "Invalid wall point.");
    }
    flash("Wall cancelled.", piece.team, gs);
  }

  deselectPiece(gs);
  gs.wallPoints = [];
  return true;
}
