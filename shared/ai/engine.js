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
import { getValidMoves, hasTerritory } from '../utils.js';
import { applyGameAction } from '../actions.js';
import { cloneStateForSimulation } from '../stateClone.js';
import { markVoronoiDirty, bumpBoardVersion, invalidateStatCache } from '../stateCache.js';

const alive = (p) => p && (typeof p.currentHp !== 'number' || p.currentHp > 0);
const ASCENSION_CHOICES = ['PathA', 'PathB'];

function cloneArray(arr) {
  if (!Array.isArray(arr) || arr.length === 0) return [];
  const out = new Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    const item = arr[i];
    out[i] = item && typeof item === 'object' ? { ...item } : item;
  }
  return out;
}

function boardSignature(gs) {
  const pieces = gs.pieces || [];
  let s = `${gs.currentTurn}|${gs.pendingAscension ? 1 : 0}|${gs.pendingHitAndRun ? 1 : 0}`;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p) s += `;${p.id}:${p.row},${p.col},${p.currentHp}`;
  }
  return s;
}

/**
 * Fast clone for AI search. Copies only rules state (no render keys),
 * preserves ability functions, sets `quiet = true`, `gameStarted = true`,
 * and `testMode = false`.
 */
export function cloneForSearch(gs) {
  if (!gs) return gs;
  const cloned = cloneStateForSimulation(gs, { cloneAll: true });

  cloned.territoryTrails = cloneArray(gs.territoryTrails);
  cloned.territoryCaptureTurn = gs.territoryCaptureTurn ? { ...gs.territoryCaptureTurn } : {};
  cloned.fateLinks = cloneArray(gs.fateLinks);
  cloned.moltenTethers = cloneArray(gs.moltenTethers);
  cloned.voidSquares = cloneArray(gs.voidSquares);
  cloned.elementalCores = cloneArray(gs.elementalCores);
  cloned.frostfallBlessings = cloneArray(gs.frostfallBlessings);
  cloned.blizzardStorms = cloneArray(gs.blizzardStorms);
  cloned.glacialFractureZones = cloneArray(gs.glacialFractureZones);
  cloned.deathMeteors = cloneArray(gs.deathMeteors);
  cloned.voidScarSquares = cloneArray(gs.voidScarSquares);
  cloned.pendingCaptures = cloneArray(gs.pendingCaptures);
  cloned.wallPoints = cloneArray(gs.wallPoints);
  cloned.TheReapersTolls = cloneArray(gs.TheReapersTolls);
  cloned.reignOfFires = cloneArray(gs.reignOfFires);
  cloned.spikeRains = cloneArray(gs.spikeRains);
  cloned.shatterstrikeSteals = cloneArray(gs.shatterstrikeSteals);
  cloned.counterStances = cloneArray(gs.counterStances);
  cloned.pendingHitAndRun = gs.pendingHitAndRun ? { ...gs.pendingHitAndRun } : null;
  cloned.pendingAscension = gs.pendingAscension ? { ...gs.pendingAscension } : null;
  cloned.ascensionHolders = gs.ascensionHolders ? { ...gs.ascensionHolders } : {};
  cloned.abilityContext = null;
  cloned.selectedPiece = null;
  if (Array.isArray(gs._rngQueue)) cloned._rngQueue = gs._rngQueue.slice();

  if (gs.factionPassives) {
    cloned.factionPassives = {
      snow: {
        ascension: { ...(gs.factionPassives.snow?.ascension || {}) },
        territory: { ...(gs.factionPassives.snow?.territory || {}) }
      },
      ash: {
        ascension: { ...(gs.factionPassives.ash?.ascension || {}) },
        territory: { ...(gs.factionPassives.ash?.territory || {}) }
      }
    };
  }

  for (let i = 0; i < cloned.pieces.length; i++) {
    const p = cloned.pieces[i];
    if (!p) continue;
    if (p.veteranAbility && typeof p.veteranAbility === 'object') p.veteranAbility = { ...p.veteranAbility };
    if (p.overloadBoost && typeof p.overloadBoost === 'object') p.overloadBoost = { ...p.overloadBoost };
  }

  cloned.quiet = true;
  cloned.searchMode = true;
  cloned.gameStarted = true;
  cloned.testMode = false;
  cloned.events = [];
  bumpBoardVersion(cloned);
  invalidateStatCache(cloned);
  markVoronoiDirty(cloned);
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
    if (p.team === 'snow' && p.key && p.key.includes('Lord')) hasSnow = true;
    else if (p.team === 'ash' && p.key && p.key.includes('Tyrant')) hasAsh = true;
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

function pointToSegDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function segsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const ccw = (p1x, p1y, p2x, p2y, p3x, p3y) =>
    (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
  return (
    ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) &&
    ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy)
  );
}

/**
 * Matches `movePiece` blocking checks in `shared/logic.js` for empty-tile moves,
 * including `glacialArc` segment distance/intersection, void squares, craters,
 * and non-highway line of sight.
 */
function isEmptyMoveBlocked(piece, targetRow, targetCol, isHighway, gs) {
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
      ignoredPieceId: piece.id
    });
    if (!los.hasLos) return true;
  }
  return false;
}

function pushAbilityActions(piece, gs, actions) {
  if (!piece || !piece.ability?.key) return;
  if ((piece.stuck || 0) > 0 || (piece.rootedFor ?? 0) > 0 || (piece.isRooted && piece.rootedFor === undefined)) return;

  const abilityKey = piece.ability.key;
  if ((piece.ability.cooldown || 0) > 0) return;
  const ability = C.ABILITIES[abilityKey];
  if (!ability) return;
  if (
    (abilityKey === 'GlacialFracture' || abilityKey === 'FrostfallBlessing' || abilityKey === 'ReignOfFire') &&
    (gs.turnCount || 0) < C.ULTIMATE_MIN_TURN
  ) {
    return;
  }
  if (ability.canUse && !ability.canUse(piece, gs)) return;

  if (abilityKey === 'SummonIceWisp') {
    const activeWisps = (gs.pieces || []).filter((p) => alive(p) && p.key === 'snowIceWisp' && p.team === piece.team);
    if (activeWisps.length >= 2) return;
  }

  // Non-targeted instant ability (e.g., CounterStance)
  if (!ability.requiresTargeting) {
    actions.push({ type: 'ABILITY', data: { pieceId: piece.id, abilityKey, target: null, isAiTurn: true } });
    return;
  }

  // FateLink: atomic ABILITY with { r, c, target1: { r, c, id, team } }
  if (abilityKey === 'FateLink') {
    const range = ability.range || 3;
    const allies = [];
    const enemies = [];
    for (const p of gs.pieces || []) {
      if (!alive(p) || p.id === piece.id) continue;
      if (Math.hypot(p.col - piece.col, p.row - piece.row) > range) continue;
      if (!C.hasLineOfSight(piece.row, piece.col, p.row, p.col, gs, { ignoredPieceId: piece.id, targetPieceId: p.id, booleanOnly: true }).hasLos) continue;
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
        if (isTileBlocked(r, c, gs) || C.getPieceAt(r, c, gs.pieces)) continue;
        for (const [ddr, ddc] of dirs) {
          const p2 = { r: r + ddr, c: c + ddc };
          const p3 = { r: r + 2 * ddr, c: c + 2 * ddc };
          if (isTileBlocked(p2.r, p2.c, gs) || C.getPieceAt(p2.r, p2.c, gs.pieces)) continue;
          if (isTileBlocked(p3.r, p3.c, gs) || C.getPieceAt(p3.r, p3.c, gs.pieces)) continue;
          actions.push({
            type: 'COMPOSITE',
            abilityKey: 'GlacialWall',
            pieceId: piece.id,
            steps: [
              { type: 'SELECT_PIECE', data: { pieceId: piece.id } },
              { type: 'ABILITY', data: { pieceId: piece.id, abilityKey: 'GlacialWall' } },
              { type: 'HANDLE_CLICK', data: { r: r + 0.5, c: c + 0.5 } },
              { type: 'HANDLE_CLICK', data: { r: p2.r + 0.5, c: p2.c + 0.5 } },
              { type: 'HANDLE_CLICK', data: { r: p3.r + 0.5, c: p3.c + 0.5 } }
            ]
          });
          count++;
          if (count >= 8) break;
        }
      }
    }
    return;
  }

  // Abilities providing getValidTargets (e.g., FurnaceBeam)
  if (typeof ability.getValidTargets === 'function') {
    const targets = ability.getValidTargets(piece, gs) || [];
    for (const t of targets) {
      const r = t.r ?? t.row;
      const c = t.c ?? t.col;
      if (r == null || c == null) continue;
      if (!Logic.isTargetValid(piece, { r, c }, ability, gs)) continue;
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
  const check = (r, c) => {
    if (r < 0 || r >= C.ROWS || c < 0 || c >= C.COLS) return;
    if (!Logic.isTargetValid(piece, { r, c }, ability, gs)) return;
    actions.push({ type: 'ABILITY', data: { pieceId: piece.id, abilityKey, target: { r, c }, isAiTurn: true } });
  };

  if (ability.targetType === 'enemy') {
    for (const p of gs.pieces || []) {
      if (alive(p) && p.team !== piece.team) check(p.row, p.col);
    }
  } else if (ability.targetType === 'friendly') {
    for (const p of gs.pieces || []) {
      if (alive(p) && p.team === piece.team) check(p.row, p.col);
    }
  } else if (ability.targetType === 'empty' || ability.targetType === 'any') {
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (ability.targetType === 'empty' && (C.getPieceAt(r, c, gs.pieces) || isTileBlocked(r, c, gs))) continue;
        check(r, c);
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
  if (gs.shrineIsOverloaded && gs.trappedPiece != null) {
    const trapped = (gs.pieces || []).find((p) => alive(p) && p.id === gs.trappedPiece && p.isTrapped);
    if (trapped && trapped.team === side) {
      if (
        !gs.factionPassives?.[side]?.ascension?.isChosen &&
        trapped.key !== 'snowFrostLord' &&
        trapped.key !== 'ashAshTyrant' &&
        trapped.key !== 'snowIceWisp'
      ) {
        actions.push({ type: 'SACRIFICE', data: { pieceId: trapped.id } });
      }
      actions.push({ type: 'RELEASE', data: { pieceId: trapped.id } });
    }
  }

  const isIcyHighways = side === 'snow' && gs.factionPassives?.snow?.territory?.IcyHighways;
  const pieces = gs.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!alive(p) || p.team !== side) continue;

    const moves = getValidMoves(p, gs);
    for (let j = 0; j < moves.length; j++) {
      const m = moves[j];
      const isHighway = Boolean(
        m.isIcyHighway ||
        (isIcyHighways && hasTerritory(gs.snowTerritory, `${p.row},${p.col}`) && hasTerritory(gs.snowTerritory, `${m.row},${m.col}`))
      );
      const targetPiece = pieces.find(
        (other) => other && other.id !== p.id && alive(other) && Math.hypot(other.col - m.col, other.row - m.row) < 0.7
      );
      if (targetPiece && targetPiece.team === p.team) continue;
      if (targetPiece && targetPiece.team !== p.team) {
        if (p.key === 'ashSlagMortar') {
          const minR = (p.isVeteran || p.isVeteranHeavyPayload) ? 1.2 : 1.5;
          if (Math.hypot(targetPiece.row - p.row, targetPiece.col - p.col) <= minR) continue;
        }
        if (!isHighway) {
          const los = C.hasLineOfSight(p.row, p.col, targetPiece.row, targetPiece.col, gs, {
            ignoredPieceId: p.id,
            targetPieceId: targetPiece.id
          });
          if (!los.hasLos) continue;
        }
      } else if (isEmptyMoveBlocked(p, m.row, m.col, isHighway, gs)) {
        continue;
      }
      actions.push({ type: 'MOVE', data: { pieceId: p.id, r: m.row, c: m.col, isHighway } });
    }

    pushAbilityActions(p, gs, actions);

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
export function applyAction(gs, action) {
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
        const res = applyGameAction(gs, step.type, step.data || {});
        if (!res) {
          return { ...lastRes, applied: false, corrupt: true };
        }
        lastRes = res;
        if (lastRes.gameOver) break;
      }
      const applied = boardSignature(gs) !== beforeSig;
      return applied ? { ...lastRes, applied: true } : { ...lastRes, applied: false, corrupt: true };
    }
    const res = applyGameAction(gs, action.type, action.data || {});
    const applied = boardSignature(gs) !== beforeSig;
    return { ...res, applied };
  });
}
