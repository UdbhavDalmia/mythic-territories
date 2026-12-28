/**
 * Shared browser/Worker-safe AI engine layer built on top of `shared/actions.js`.
 * Pure ESM: no Node-only APIs, no Math.random, testMode always false for search.
 *
 * Exports:
 *   - cloneForSearch(gs)
 *   - legalActions(gs)
 *   - applyAction(gs, action)
 *   - isTerminal(gs)
 *
 * Note on `isAiTurn = true` passed to `Logic.executeAbility`:
 *   - At `shared/logic.js:494`, `isAiTurn = true` skips `handleInvalidAbilityAttempt`
 *     so an invalid target simply returns `false` without mutating UI attempt counters.
 *   - At `shared/logic.js:636`, it skips interactive UI targeting/panel fallback.
 */
import * as C from '../constants.js';
import * as Logic from '../logic.js';
import { getValidMoves } from '../utils.js';
import { applyGameAction } from '../actions.js';
import { cloneStateForSimulation } from '../stateClone.js';
import { markVoronoiDirty, clearVoronoiDirty, bumpBoardVersion, invalidateStatCache, isVoronoiDirty, getStateCache, ensureSpatialGrid } from '../stateCache.js';
import { alive, isDazed, isLeader, isRooted, isStuck, pointToSegDist, segsIntersect, positionalKey } from './helpers.js';

const ASCENSION_CHOICES = ['PathA', 'PathB'];

const boardSignature = positionalKey;

/**
 * Fast clone for AI search. Copies only rules state (no render keys),
 * preserves ability functions, sets `quiet = true`, `gameStarted = true`,
 * and `testMode = false`.
 */
export function cloneForSearch(gs) {
  if (!gs) return gs;
  const cloned = cloneStateForSimulation(gs, { cloneAll: true });
  cloned.movePulses = [];
  cloned.abilityContext = null;
  cloned.selectedPiece = null;
  if (Array.isArray(gs._rngQueue)) cloned._rngQueue = gs._rngQueue.slice();

  for (let i = 0; i < cloned.pieces.length; i++) {
    const p = cloned.pieces[i];
    if (!p) continue;
    if (p.overloadBoost && typeof p.overloadBoost === 'object') p.overloadBoost = { ...p.overloadBoost };
  }

  cloned.quiet = true;
  cloned.searchMode = true;
  cloned.gameStarted = true;
  cloned.testMode = false;
  cloned.events = [];
  bumpBoardVersion(cloned);
  invalidateStatCache(cloned);
  if (gs.voronoiData && Array.isArray(gs.voronoiData.cells) && !isVoronoiDirty(gs)) {
    cloned.voronoiData = gs.voronoiData;
    clearVoronoiDirty(cloned);
  } else {
    markVoronoiDirty(cloned);
  }
  return cloned;
}

/**
 * Returns `{ over: boolean, winner: string | null }`.
 */
export function isTerminal(gs) {
  if (!gs) return { over: true, winner: null };
  if (gs.gameOver) return { over: true, winner: gs.winner || null };
  const pieces = gs.pieces || [];
  let hasSnow = false;
  let hasAsh = false;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!alive(p)) continue;
    if (isLeader(p)) {
      if (p.team === 'snow') hasSnow = true;
      else if (p.team === 'ash') hasAsh = true;
    }
    if (hasSnow && hasAsh) return { over: false, winner: null };
  }
  if (!hasSnow && !hasAsh) return { over: true, winner: null };
  return { over: true, winner: hasSnow ? 'snow' : 'ash' };
}

function isTileBlocked(r, c, gs) {
  if (r < 0 || r >= C.ROWS || c < 0 || c >= C.COLS) return true;
  const walls = gs.glacialWalls;
  if (walls) {
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (w && (w.duration === undefined || w.duration > 0) && w.row === r && w.col === c) return true;
    }
  }
  const voids = gs.voidSquares;
  if (voids) {
    for (let i = 0; i < voids.length; i++) {
      const v = voids[i];
      if (v && v.row === r && v.col === c) return true;
    }
  }
  const terrains = gs.specialTerrains;
  if (terrains) {
    for (let i = 0; i < terrains.length; i++) {
      const t = terrains[i];
      if (t && t.type === 'crater' && Math.round(t.row) === r && Math.round(t.col) === c) return true;
    }
  }
  return false;
}



/**
 * Matches `movePiece` blocking checks in `shared/logic.js` for empty-tile moves,
 * including `glacialArc` segment distance/intersection, void squares, craters,
 * and non-highway line of sight.
 */
function isEmptyMoveBlocked(piece, targetRow, targetCol, isHighway, gs, spatial = null) {
  const voids = gs.voidSquares;
  if (voids) {
    for (let i = 0; i < voids.length; i++) {
      const v = voids[i];
      if (v && Math.hypot(v.row - targetRow, v.col - targetCol) < 0.6) return true;
    }
  }
  const walls = gs.glacialWalls;
  if (walls) {
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (!w || (w.duration !== undefined && w.duration <= 0)) continue;
      if (w.type === 'glacialArc' && Array.isArray(w.points) && w.points.length >= 2) {
        for (let k = 0; k < w.points.length - 1; k++) {
          const a = w.points[k];
          const b = w.points[k + 1];
          if (pointToSegDist(targetRow, targetCol, a.row, a.col, b.row, b.col) < 0.45) return true;
          if (segsIntersect(piece.row, piece.col, targetRow, targetCol, a.row, a.col, b.row, b.col)) return true;
        }
        continue;
      }
      if (Math.hypot(w.row - targetRow, w.col - targetCol) < 0.6) return true;
    }
  }
  const terrains = gs.specialTerrains;
  if (terrains) {
    for (let i = 0; i < terrains.length; i++) {
      const t = terrains[i];
      if (t && t.type === 'crater' && Math.hypot(t.row - targetRow, t.col - targetCol) < 0.65) return true;
    }
  }
  if (!isHighway) {
    const los = C.hasLineOfSight(piece.row, piece.col, targetRow, targetCol, gs, {
      ignoredPieceId: piece.id,
      spatial,
      booleanOnly: true
    });
    if (!los.hasLos) return true;
  }
  return false;
}

function pushAbilityActions(piece, gs, actions, spatial = null) {
  if (!piece || isStuck(piece) || isDazed(piece)) return;
  const rooted = isRooted(piece);

  if (piece.ability?.key && (piece.ability.cooldown || 0) <= 0) {
    if (!(rooted && piece.ability.key === 'AvalancheCharge')) {
      pushSingleAbilityActions(piece, piece.ability.key, gs, actions, spatial);
    }
  }
  if (piece.secondaryAbilityKey && piece.secondaryAbilityKey !== piece.ability?.key && (piece.secondaryAbilityCooldown || 0) <= 0) {
    if (!(rooted && piece.secondaryAbilityKey === 'AvalancheCharge')) {
      pushSingleAbilityActions(piece, piece.secondaryAbilityKey, gs, actions, spatial);
    }
  }
}

function pushSingleAbilityActions(piece, abilityKey, gs, actions, spatial = null) {
  const ability = C.ABILITIES[abilityKey];
  if (!ability) return;
  if (ability.canUse && !ability.canUse(piece, gs)) return;

  const occGrid = spatial && !spatial.hasFractionalPiece ? spatial.occGrid : null;
  const blkGrid = spatial && !spatial.hasFractionalPiece ? spatial.blockerGrid : null;
  const isBlockedFast = (r, c) => {
    if (r < 0 || r >= C.ROWS || c < 0 || c >= C.COLS) return true;
    if (blkGrid) return blkGrid[r * 10 + c] !== 0;
    return isTileBlocked(r, c, gs);
  };
  const hasPieceFast = (r, c) => {
    if (occGrid && r >= 0 && r < C.ROWS && c >= 0 && c < C.COLS) return Boolean(occGrid[r * 10 + c]);
    return Boolean(C.getPieceAt(r, c, gs.pieces));
  };

  if (abilityKey === 'SummonIceWisp') {
    const pieces = gs.pieces || [];
    let wispCount = 0;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (alive(p) && p.key === 'snowIceWisp' && p.team === piece.team) {
        if (++wispCount >= 2) return;
      }
    }
  }

  // Non-targeted instant ability (e.g., CounterStance)
  if (!ability.requiresTargeting) {
    actions.push({ type: 'ABILITY', data: { pieceId: piece.id, abilityKey, target: null, isAiTurn: true } });
    return;
  }

  // FateLink: atomic ABILITY with { r, c, target1: { r, c, id, team } }
  if (abilityKey === 'FateLink') {
    const range = ability.range || 3;
    const rangeSq = range * range;
    const allies = [];
    const enemies = [];
    const pieces = gs.pieces || [];
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (!alive(p) || p.id === piece.id) continue;
      const dr = p.row - piece.row;
      const dc = p.col - piece.col;
      if (dr * dr + dc * dc > rangeSq) continue;
      if (!C.hasLineOfSight(piece.row, piece.col, p.row, p.col, gs, { ignoredPieceId: piece.id, targetPieceId: p.id, booleanOnly: true, spatial }).hasLos) continue;
      if (p.team === piece.team) allies.push(p);
      else enemies.push(p);
    }
    for (const ally of allies) {
      for (const enemy of enemies) {
        actions.push({
          type: 'ABILITY',
          data: {
            pieceId: piece.id,
            abilityKey: 'FateLink',
            target: { r: enemy.row, c: enemy.col, target1: { r: ally.row, c: ally.col, id: ally.id, team: ally.team } },
            isAiTurn: true
          }
        });
      }
    }
    return;
  }

  // GlacialWall: composite action = activate + 3 HANDLE_CLICKs
  if (abilityKey === 'GlacialWall') {
    const range = ability.range || 1.5;
    const minR = Math.max(0, Math.floor(piece.row - range));
    const maxR = Math.min(C.ROWS - 1, Math.ceil(piece.row + range));
    const minC = Math.max(0, Math.floor(piece.col - range));
    const maxC = Math.min(C.COLS - 1, Math.ceil(piece.col + range));
    const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    let count = 0;
    for (let r = minR; r <= maxR && count < 8; r++) {
      for (let c = minC; c <= maxC && count < 8; c++) {
        const dr = r - piece.row;
        const dc = c - piece.col;
        if (dr * dr + dc * dc > range * range) continue;
        if (isBlockedFast(r, c) || hasPieceFast(r, c)) continue;
        if (!C.hasLineOfSight(piece.row, piece.col, r, c, gs, { ignoredPieceId: piece.id, booleanOnly: true, spatial }).hasLos) continue;
        for (let di = 0; di < dirs.length; di++) {
          const ddr = dirs[di][0];
          const ddc = dirs[di][1];
          const p2r = r + ddr;
          const p2c = c + ddc;
          const p3r = r + 2 * ddr;
          const p3c = c + 2 * ddc;
          if (isBlockedFast(p2r, p2c) || hasPieceFast(p2r, p2c)) continue;
          if (isBlockedFast(p3r, p3c) || hasPieceFast(p3r, p3c)) continue;
          actions.push({
            type: 'COMPOSITE',
            abilityKey: 'GlacialWall',
            pieceId: piece.id,
            steps: [
              { type: 'SELECT_PIECE', data: { pieceId: piece.id } },
              { type: 'ABILITY', data: { pieceId: piece.id, abilityKey: 'GlacialWall' } },
              { type: 'HANDLE_CLICK', data: { r: r + 0.5, c: c + 0.5 } },
              { type: 'HANDLE_CLICK', data: { r: p2r + 0.5, c: p2c + 0.5 } },
              { type: 'HANDLE_CLICK', data: { r: p3r + 0.5, c: p3c + 0.5 } }
            ]
          });
          count++;
          if (count >= 8) break;
        }
      }
    }
    return;
  }

  // Abilities providing getValidTargets (e.g., FurnaceBeam — dedupe to 1 tile per ray direction)
  if (typeof ability.getValidTargets === 'function') {
    const targets = ability.getValidTargets(piece, gs) || [];
    const seenDirs = abilityKey === 'FurnaceBeam' ? new Set() : null;
    for (const t of targets) {
      const r = t.r ?? t.row;
      const c = t.c ?? t.col;
      if (r === null || c === null) continue;
      if (seenDirs) {
        const dirKey = `${Math.sign(r - piece.row)},${Math.sign(c - piece.col)}`;
        if (seenDirs.has(dirKey)) continue;
        if (!Logic.isTargetValid(piece, { r, c }, ability, gs)) continue;
        seenDirs.add(dirKey);
      } else if (!Logic.isTargetValid(piece, { r, c }, ability, gs)) {
        continue;
      }
      actions.push({ type: 'ABILITY', data: { pieceId: piece.id, abilityKey, target: { r, c }, isAiTurn: true } });
    }
    return;
  }

  // Special-targeting abilities (e.g., CinderSwarm)
  const rad = ability.range > 0 ? ability.range : 3;
  const minR = Math.max(0, Math.floor(piece.row - rad));
  const maxR = Math.min(C.ROWS - 1, Math.ceil(piece.row + rad));
  const minC = Math.max(0, Math.floor(piece.col - rad));
  const maxC = Math.min(C.COLS - 1, Math.ceil(piece.col + rad));

  if (ability.specialTargeting) {
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (!Logic.isTargetValid(piece, { r, c }, ability, gs)) continue;
        actions.push({ type: 'ABILITY', data: { pieceId: piece.id, abilityKey, target: { r, c }, isAiTurn: true } });
      }
    }
    return;
  }

  // Standard single-target abilities validated by the game's own isTargetValid
  const rangePad = (typeof ability.range === 'number' ? ability.range : 3) + 0.75;
  const rangePadSq = rangePad * rangePad;
  const pieces = gs.pieces || [];
  if (ability.targetType === 'enemy') {
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (!alive(p) || p.team === piece.team) continue;
      const dr = p.row - piece.row;
      const dc = p.col - piece.col;
      if (dr * dr + dc * dc > rangePadSq) continue;
      if (Logic.isTargetValid(piece, { r: p.row, c: p.col }, ability, gs)) {
        actions.push({ type: 'ABILITY', data: { pieceId: piece.id, abilityKey, target: { r: p.row, c: p.col }, isAiTurn: true } });
      }
    }
  } else if (ability.targetType === 'friendly') {
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (!alive(p) || p.team !== piece.team) continue;
      const dr = p.row - piece.row;
      const dc = p.col - piece.col;
      if (dr * dr + dc * dc > rangePadSq) continue;
      if (Logic.isTargetValid(piece, { r: p.row, c: p.col }, ability, gs)) {
        actions.push({ type: 'ABILITY', data: { pieceId: piece.id, abilityKey, target: { r: p.row, c: p.col }, isAiTurn: true } });
      }
    }
  } else if (ability.targetType === 'empty' || ability.targetType === 'any') {
    for (let r = minR; r <= maxR; r++) {
      const dr = r - piece.row;
      const drSq = dr * dr;
      for (let c = minC; c <= maxC; c++) {
        const dc = c - piece.col;
        if (drSq + dc * dc > rangePadSq) continue;
        if (ability.targetType === 'empty' && (hasPieceFast(r, c) || isBlockedFast(r, c))) continue;
        if (Logic.isTargetValid(piece, { r, c }, ability, gs)) {
          actions.push({ type: 'ABILITY', data: { pieceId: piece.id, abilityKey, target: { r, c }, isAiTurn: true } });
        }
      }
    }
  }
}

/**
 * Returns every legal action for the side to move (`gs.currentTurn`) in
 * `applyGameAction`'s `{ type, data }` shape (plus `COMPOSITE` for GlacialWall).
 */
export function legalActions(gs) {
  if (!gs || gs.gameOver) return [];
  const actions = [];
  const side = gs.currentTurn;

  // While pendingAscension is set, the ONLY legal actions are the two ASCENSION_CHOICE options.
  if (gs.pendingAscension) {
    for (const choice of ASCENSION_CHOICES) {
      actions.push({ type: 'ASCENSION_CHOICE', data: { choice } });
    }
    return actions;
  }

  // While pendingHitAndRun is set, the ONLY legal actions are MOVE within maxDist and CANCEL_HIT_AND_RUN.
  if (gs.pendingHitAndRun?.team === side) {
    const hrPiece = (gs.pieces || []).find((p) => alive(p) && p.id === gs.pendingHitAndRun.pieceId);
    if (hrPiece) {
      for (const m of getValidMoves(hrPiece, gs)) {
        if (isEmptyMoveBlocked(hrPiece, m.row, m.col, Boolean(m.isIcyHighway), gs)) continue;
        actions.push({
          type: 'MOVE',
          data: { pieceId: hrPiece.id, r: m.row, c: m.col, isHighway: Boolean(m.isIcyHighway) }
        });
      }
    }
    actions.push({ type: 'CANCEL_HIT_AND_RUN', data: {} });
    return actions;
  }

  // Trapped piece actions (SACRIFICE / RELEASE)
  if (gs.shrineIsOverloaded && gs.trappedPiece !== null && gs.trappedPiece !== undefined) {
    const trapped = (gs.pieces || []).find((p) => alive(p) && p.id === gs.trappedPiece && p.isTrapped);
    if (trapped && trapped.team === side) {
      if (
        !gs.factionPassives?.[side]?.ascension?.isChosen &&
        trapped.key !== 'snowFrostLord' &&
        trapped.key !== 'ashAshTyrant' &&
        trapped.key !== 'snowIceWisp' &&
        trapped.key !== 'ashAshClone'
      ) {
        actions.push({ type: 'SACRIFICE', data: { pieceId: trapped.id } });
      }
      actions.push({ type: 'RELEASE', data: { pieceId: trapped.id } });
    }
  }

  const pieces = gs.pieces || [];
  const spatial = ensureSpatialGrid(gs);
  const occGrid = spatial && !spatial.hasFractionalPiece ? spatial.occGrid : null;
  const hasBlockers = Boolean(
    gs.glacialArc ||
    (gs.voidSquares && gs.voidSquares.length > 0) ||
    (gs.glacialWalls && gs.glacialWalls.length > 0) ||
    (gs.specialTerrains && gs.specialTerrains.length > 0)
  );
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!alive(p) || p.team !== side) continue;

    const moves = getValidMoves(p, gs);
    for (let j = 0; j < moves.length; j++) {
      const m = moves[j];
      const isHighway = Boolean(m.isIcyHighway);
      let targetPiece = null;
      if (occGrid && Number.isInteger(m.row) && Number.isInteger(m.col) && m.row >= 0 && m.row < C.ROWS && m.col >= 0 && m.col < C.COLS) {
        const occ = occGrid[m.row * 10 + m.col];
        if (occ && occ.id !== p.id && alive(occ)) targetPiece = occ;
      } else {
        for (let k = 0; k < pieces.length; k++) {
          const other = pieces[k];
          if (!other || other.id === p.id || !alive(other)) continue;
          const dr = other.row - m.row;
          const dc = other.col - m.col;
          if (dr * dr + dc * dc < 0.49) {
            targetPiece = other;
            break;
          }
        }
      }
      if (targetPiece && targetPiece.team === p.team) continue;
      if (targetPiece && targetPiece.team !== p.team) {
        if (p.key === 'ashSlagMortar') {
          const minR = (p.isVeteran || p.isVeteranHeavyPayload) ? 1.2 : 1.5;
          const dr = targetPiece.row - p.row;
          const dc = targetPiece.col - p.col;
          if (dr * dr + dc * dc <= minR * minR) continue;
        }
        if (!isHighway && p.key !== 'ashSlagMortar') {
          const los = C.hasLineOfSight(p.row, p.col, targetPiece.row, targetPiece.col, gs, {
            ignoredPieceId: p.id,
            targetPieceId: targetPiece.id,
            spatial
          });
          if (!los.hasLos) continue;
        }
      } else if (hasBlockers && isEmptyMoveBlocked(p, m.row, m.col, isHighway, gs, spatial)) {
        continue;
      }
      actions.push({ type: 'MOVE', data: { pieceId: p.id, r: m.row, c: m.col, isHighway } });
    }

    pushAbilityActions(p, gs, actions, spatial);

    // DESPAWN is only legal for snowIceWisp
    if (p.key === 'snowIceWisp') {
      actions.push({ type: 'DESPAWN', data: { pieceId: p.id } });
    }
  }

  // SWITCH_TURN only when no other legal action exists (note: server ignores SWITCH_TURN)
  if (actions.length === 0) {
    actions.push({ type: 'SWITCH_TURN', data: {} });
  }

  return actions;
}

/**
 * Applies one action **in place** (mutates `gs`; call `cloneForSearch(gs)` first
 * when you need immutability). Silences `emit`/`flash` via `gs.quiet = true` and
 * forces `gs.gameStarted = true`.
 *
 * @returns {{ turnEnded: boolean, ascensionPending: boolean, gameOver: boolean, applied: boolean, corrupt?: boolean }}
 */
export function applyAction(gs, action, hooks = undefined) {
  if (!gs || !action) {
    return { turnEnded: false, ascensionPending: false, gameOver: Boolean(gs?.gameOver), applied: false };
  }
  gs.quiet = true;
  gs.gameStarted = true;
  gs.testMode = false;
  if (!gs.events) gs.events = [];

  const beforeSig = boardSignature(gs);
  return Logic.withGameState(gs, () => {
    if (action.type === 'COMPOSITE' && Array.isArray(action.steps)) {
      let lastRes = { turnEnded: false, ascensionPending: false, gameOver: Boolean(gs.gameOver) };
      for (const step of action.steps) {
        const res = applyGameAction(gs, step.type, step.data || {}, hooks);
        if (!res) {
          return { ...lastRes, applied: false, corrupt: true };
        }
        lastRes = res;
        if (lastRes.gameOver) break;
      }
      const applied = boardSignature(gs) !== beforeSig;
      return applied ? { ...lastRes, applied: true } : { ...lastRes, applied: false, corrupt: true };
    }
    const res = applyGameAction(gs, action.type, action.data || {}, hooks);
    const applied = boardSignature(gs) !== beforeSig;
    return { ...res, applied };
  });
}

function hasAny(arr) {
  return Array.isArray(arr) && arr.length > 0;
}

/**
 * Cheap guard checking whether `action` is a plain non-attacking MOVE on a board
 * free of turn-start/terrain expiry arrays that could mutate complex structures.
 */
export function canFastPlainMove(gs, action) {
  if (!gs || !action || action.type !== 'MOVE') return false;
  if (gs.pendingAscension || gs.pendingHitAndRun || gs.gameOver) return false;
  if (hasAny(gs.unstableGrounds) || hasAny(gs.specialTerrains) || hasAny(gs.glacialWalls) ||
      hasAny(gs.voidSquares) || hasAny(gs.voidScarSquares) || hasAny(gs.temporaryBoosts) ||
      hasAny(gs.debuffs) || hasAny(gs.markedPieces) || hasAny(gs.shields) ||
      hasAny(gs.fateLinks) || hasAny(gs.moltenTethers) || hasAny(gs.TheReapersTolls) ||
      hasAny(gs.reignOfFires) || hasAny(gs.frostfallBlessings) || hasAny(gs.glacialFractureZones) ||
      hasAny(gs.blizzardStorms) || hasAny(gs.spikeRains) || hasAny(gs.deathMeteors) ||
      hasAny(gs.counterStances) || hasAny(gs.pendingCaptures) || hasAny(gs.shatterstrikeSteals) ||
      hasAny(gs.elementalCores)) {
    return false;
  }
  const data = action.data;
  if (!data || data.isHighway) return false;
  const pieces = gs.pieces;
  if (!pieces) return false;
  let mover = null;
  let target = null;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!p || !alive(p)) continue;
    if (p.id === data.pieceId) mover = p;
    else if (Math.hypot(p.col - data.c, p.row - data.r) < 0.7) {
      if (target) return false;
      target = p;
    }
  }
  if (!mover || mover.rootedFor || mover.stuck || mover.isTrapped) return false;
  if (!Number.isInteger(data.r) || !Number.isInteger(data.c)) return false;
  if (data.r === 4 && (data.c === 4 || data.c === 5) || data.r === 5 && (data.c === 4 || data.c === 5)) return false;
  if (target) {
    // Allow zero-clone make/unmake for simple guaranteed non-lethal attacks.
    if (target.team === mover.team) return false;
    if (target.isCounterStance || target.isLeader || target.key === 'snowFrostLord' || target.key === 'ashAshTyrant') return false;
    if (target.key === 'ashAshClone' || target.key === 'snowIceWisp' || mover.key === 'ashAshblade') return false;
    const estStr = (mover.strength ?? 2) + 1.5;
    if ((target.currentHp ?? target.maxHp ?? 0) <= estStr) return false;
    if (gs.factionPassives?.ash?.ascension?.volatileAsh || gs.factionPassives?.ash?.ascension?.siphoningEmbers) return false;
  }
  return true;
}

/**
 * Applies a plain MOVE in place and returns a minimal undo snapshot for `unmakePlainMove`.
 * Caller must verify `canFastPlainMove(gs, action)` first.
 */
export function makePlainMove(gs, action) {
  const data = action.data;
  const pieces = gs.pieces;
  let piece = null;
  const prevCooldowns = new Array(pieces.length);
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!p) continue;
    if (p.id === data.pieceId) piece = p;
    prevCooldowns[i] = [
      p.ability ? p.ability.cooldown : undefined,
      p.secondaryAbilityCooldown,
      p.turnsSinceAttack,
      p.coiledCharges,
      p.rootedFor,
      p.dazedFor,
      p.isDazed,
      p.stuck,
      p.heat,
      p.hasMoved,
      p.currentHp,
      p.damageDealt,
      p.readyForVeteranPromotion,
      p.isEntrenched
    ];
  }
  const cache = getStateCache(gs);

  const undo = {
    piece,
    prevRow: piece.row,
    prevCol: piece.col,
    prevCooldowns,
    prevTurn: gs.currentTurn,
    prevTurnCount: gs.turnCount,
    prevMovesLeft: gs.movesLeft,
    prevGameOver: gs.gameOver,
    prevWinner: gs.winner,
    prevShrineCharge: gs.shrineChargeLevel,
    prevShrineOverloaded: gs.shrineIsOverloaded,
    prevLastMovedId: gs.lastMovedPieceId,
    prevBoardMap: gs.boardMap,
    prevSnowTerritory: gs.snowTerritory ? new Set(gs.snowTerritory) : null,
    prevAshTerritory: gs.ashTerritory ? new Set(gs.ashTerritory) : null,
    prevTerritoryCaptureTurn: gs.territoryCaptureTurn ? { ...gs.territoryCaptureTurn } : null,
    prevRev: gs._rev,
    prevVoronoiKey: gs._voronoiKey,
    prevPiecesKey: gs._piecesKey,
    prevBoardVersion: cache ? cache.boardVersion : 0,
    prevVoronoiDirty: cache ? cache.voronoiDirty : false,
    prevVoronoiData: gs.voronoiData,
    prevEventsLen: gs.events ? gs.events.length : 0,
    prevPendingAscension: gs.pendingAscension,
    prevPendingHitAndRun: gs.pendingHitAndRun,
    prevPieceMoves: gs.pieceMoves
  };

  bumpBoardVersion(gs);
  invalidateStatCache(gs);
  const res = applyAction(gs, action);
  invalidateStatCache(gs);
  if (cache) {
    cache.spatialSig = '';
    cache.voronoiDirty = true;
  }
  undo.applied = res.applied;
  undo.res = res;
  return undo;
}

export function unmakePlainMove(gs, undo) {
  if (!undo) return;
  const pieces = gs.pieces;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    const snap = undo.prevCooldowns[i];
    if (!p || !snap) continue;
    if (p.ability && snap[0] !== undefined) p.ability.cooldown = snap[0];
    p.secondaryAbilityCooldown = snap[1];
    p.turnsSinceAttack = snap[2];
    p.coiledCharges = snap[3];
    p.rootedFor = snap[4];
    p.dazedFor = snap[5];
    p.isDazed = snap[6];
    p.stuck = snap[7];
    p.heat = snap[8];
    p.hasMoved = snap[9];
    p.currentHp = snap[10];
    p.damageDealt = snap[11];
    p.readyForVeteranPromotion = snap[12];
    p.isEntrenched = snap[13];
  }
  undo.piece.row = undo.prevRow;
  undo.piece.col = undo.prevCol;
  gs.currentTurn = undo.prevTurn;
  gs.turnCount = undo.prevTurnCount;
  gs.movesLeft = undo.prevMovesLeft;
  gs.gameOver = undo.prevGameOver;
  gs.winner = undo.prevWinner;
  gs.shrineChargeLevel = undo.prevShrineCharge;
  gs.shrineIsOverloaded = undo.prevShrineOverloaded;
  gs.lastMovedPieceId = undo.prevLastMovedId;
  gs.boardMap = undo.prevBoardMap;
  gs.pendingAscension = undo.prevPendingAscension;
  gs.pendingHitAndRun = undo.prevPendingHitAndRun;
  gs.pieceMoves = undo.prevPieceMoves;

  if (undo.prevSnowTerritory) gs.snowTerritory = undo.prevSnowTerritory;
  if (undo.prevAshTerritory) gs.ashTerritory = undo.prevAshTerritory;
  if (undo.prevTerritoryCaptureTurn) gs.territoryCaptureTurn = undo.prevTerritoryCaptureTurn;
  if (gs.events && gs.events.length > undo.prevEventsLen) gs.events.length = undo.prevEventsLen;

  gs._rev = undo.prevRev;
  gs._voronoiKey = undo.prevVoronoiKey;
  gs._piecesKey = undo.prevPiecesKey;
  gs.voronoiData = undo.prevVoronoiData;
  const cache = getStateCache(gs);
  if (cache) {
    cache.boardVersion = undo.prevBoardVersion;
    cache.voronoiDirty = undo.prevVoronoiDirty;
    cache.spatialSig = '';
    cache.statSig = '';
  }
}
