/* ==========================================================================
   SECTION 1: CORE ENGINE METRICS
   Defines the fundamental grid math, tile types, and rendering dimensions 
   shared by both the logic engine and the client renderer.
   ========================================================================== */
import { UNIT_REGISTRY } from './units/registry.js';
import { ensureSpatialGrid, invalidateStatCache } from './stateCache.js';

export const CANVAS_SIZE = 920;
export const COLS = 10;
export const ROWS = 10;
export const CELL_SIZE = CANVAS_SIZE / COLS;
export const TILE_TYPES = {
  EMPTY: "empty",
  VOID: "void",
  ELEMENTAL_CORE: "core"
};
export const Teams = { ASH: "ash", SNOW: "snow" };
export const BOOST_NAMES = {};
export const RANGED_ATTACKER_KEYS = new Set([
  "snowGlacialMage",
  "snowIceWeaver",
  "snowFrostArcher",
  "ashMagmaShaper",
  "ashScorchPriest",
  "ashSlagMortar",
  "ashObsidianBinder"
]);
export const isRangedAttacker = (pieceOrKey) => {
  const key = typeof pieceOrKey === "string" ? pieceOrKey : pieceOrKey?.key;
  if (key === "snowGlacierMonk" && typeof pieceOrKey === "object" && pieceOrKey?.isCounterStance) {
    return true;
  }
  return RANGED_ATTACKER_KEYS.has(key);
};

/* ==========================================================================
   SECTION 2: ASSET REGISTRIES
   Dictionaries mapping unit keys to their visual assets and color palettes. 
   The server ignores this, but the client reads it to render the board.
   ========================================================================== */
export const BOARD_IMAGE_KEYS = ["gameBackgroundSnow", "gameBackgroundAsh"];
export const IMAGES = {
  ashAshTyrant: UNIT_REGISTRY.ashAshTyrant.image,
  ashAshblade: UNIT_REGISTRY.ashAshblade.image,
  ashFurnaceGolem: UNIT_REGISTRY.ashFurnaceGolem.image,
  ashObsidianBinder: UNIT_REGISTRY.ashObsidianBinder.image,
  ashSlagMortar: UNIT_REGISTRY.ashSlagMortar.image,
  ashAshMimic: UNIT_REGISTRY.ashAshMimic.image,
  ashAshClone: UNIT_REGISTRY.ashAshMimic.image,
  ashBloodWing: UNIT_REGISTRY.ashBloodWing.image,
  ashMagmaShaper: UNIT_REGISTRY.ashMagmaShaper.image,
  ashAshReaper: UNIT_REGISTRY.ashAshReaper.image,
  ashScorchPriest: UNIT_REGISTRY.ashScorchPriest.image,
  gameBackgroundAsh: "images/bg-game2.webp",
  gameBackgroundSnow: "images/bg-game.webp",
  iceShardsProjectile: "images/iceShardsProjectile.webp",
  obsidianPillar: "images/obsidian-pillar.webp",
  snowIcebladeDuelist: UNIT_REGISTRY.snowIcebladeDuelist.image,
  snowGlacialMage: UNIT_REGISTRY.snowGlacialMage.image,
  snowFrostLord: UNIT_REGISTRY.snowFrostLord.image,
  snowPermafrostRavager: UNIT_REGISTRY.snowPermafrostRavager.image,
  snowGlacialBrute: UNIT_REGISTRY.snowGlacialBrute.image,
  snowGlacierMonk: UNIT_REGISTRY.snowGlacierMonk.image,
  snowIceWeaver: UNIT_REGISTRY.snowIceWeaver.image,
  snowIceWisp: UNIT_REGISTRY.snowIceWisp.image,
  snowYeti: UNIT_REGISTRY.snowYeti.image,
  snowFrostArcher: UNIT_REGISTRY.snowFrostArcher.image,
  snowSoulLinker: UNIT_REGISTRY.snowSoulLinker.image
};

/* ==========================================================================
   SECTION 3: GAMEPLAY TUNING & BALANCE METRICS
   Centralized numerical values for abilities, thresholds, and timers. 
   Tweak these to balance the game without hunting through logic functions.
   ========================================================================== */
export const TERRITORY_UNLOCK_THRESHOLD = 30;
export const ANCHOR_AURA_POWER = 1;
export const TERRITORY_PASSIVES = {
  ICY_HIGHWAYS: "IcyHighways",
  VOLATILE_CLAIM: "ScorchedEarth",
  DEBUFF_AMOUNT: 1
};
export const ULTIMATE_MIN_TURN = 5;

export function cellIntersectsCircle(r, c, targetR, targetC, radius) {
  // Support both continuous float unit coordinates and legacy grid tiles
  const cx = targetC + 0.5;
  const cy = targetR + 0.5;
  const unitCx = c + 0.5;
  const unitCy = r + 0.5;
  const dist = Math.hypot(unitCx - cx, unitCy - cy);
  // Unit body radius is ~0.45; if body overlaps the circle, it intersects
  return dist <= radius + 0.45;
}

export function cellIntersectsSector(r, c, sourceR, sourceC, targetR, targetC, range, sectorAngleWidth = Math.PI / 3) {
  const cx = sourceC + 0.5;
  const cy = sourceR + 0.5;
  const tx = targetC + 0.5;
  const ty = targetR + 0.5;
  const unitX = c + 0.5;
  const unitY = r + 0.5;

  const dx = unitX - cx;
  const dy = unitY - cy;
  const dist = Math.hypot(dx, dy);

  if (dist > range + 0.45) return false;

  const theta = Math.atan2(ty - cy, tx - cx);
  let angle = Math.atan2(dy, dx);
  let diff = angle - theta;
  while (diff < -Math.PI) diff += Math.PI * 2;
  while (diff > Math.PI) diff -= Math.PI * 2;
  return Math.abs(diff) <= sectorAngleWidth / 2 + 0.2;
}

/* ==========================================================================
   SECTION 4: ENGINE HELPERS & TARGETING LOGIC
   Pure functions used heavily by abilities to validate board state.
   ========================================================================== */
export const getPieceAt = (r, c, pieces) => {
  if (!pieces) return null;
  let best = null;
  let bestDistSq = 0.49;
  const len = pieces.length;
  for (let i = 0; i < len; i++) {
    const p = pieces[i];
    if (!p) continue;
    const dr = p.row - r;
    if (dr > 0.7 || dr < -0.7) continue;
    const dc = p.col - c;
    if (dc > 0.7 || dc < -0.7) continue;
    const dSq = dr * dr + dc * dc;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = p;
      if (dSq === 0) return p;
    }
  }
  return best;
};
export const inBounds = (r, c) => r >= 0 && r < ROWS && c >= 0 && c < COLS;

/**
 * Determines whether there is an unobstructed continuous line of sight between
 * a source position and a target position.
 * Obstacles include: other live pieces, glacial walls / obsidian pillars,
 * void squares, and craters.
 * 
 * @param {number} fromR - Source row
 * @param {number} fromC - Source col
 * @param {number} toR - Target row
 * @param {number} toC - Target col
 * @param {Object} gameState - Current game state
 * @param {Object} [options] - Optional settings
 * @param {number} [options.ignoredPieceId] - ID of piece that should not block (e.g. caster)
 * @param {number} [options.targetPieceId] - ID of piece being targeted (should not block itself)
 * @param {boolean} [options.ignoreTargetPiece=true] - If true, any entity within 0.45 of target does not block
 * @returns {{ hasLos: boolean, blocker: Object|null, hitDistance: number|null, hitRow: number|null, hitCol: number|null }}
 */
export function hasLineOfSight(fromR, fromC, toR, toC, gameState, options = {}) {
  const { ignoredPieceId = null, targetPieceId = null, ignoreTargetPiece = true } = options;
  const dr = toR - fromR;
  const dc = toC - fromC;
  const totalDist = Math.hypot(dr, dc);

  // If source and target are essentially the same point, line of sight is clear
  if (totalDist < 0.15) {
    return { hasLos: true, blocker: null, hitDistance: null, hitRow: null, hitCol: null };
  }

  // Fast cached LOS lookup keyed by current spatial grid snapshot
  const useExternalSpatial = options.spatial !== undefined;
  const spatial = useExternalSpatial ? options.spatial : (gameState ? ensureSpatialGrid(gameState) : null);
  const useLosCache = spatial && !useExternalSpatial;
  let losCacheKey = null;
  if (useLosCache) {
    losCacheKey = `${fromR},${fromC}>${toR},${toC}:${ignoredPieceId ?? ''}:${targetPieceId ?? ''}:${ignoreTargetPiece ? 1 : 0}`;
    const cached = spatial.losCache.get(losCacheKey);
    if (cached !== undefined) return cached;
  }

  const uR = dr / totalDist;
  const uC = dc / totalDist;

  let closestBlocker = null;
  let minHitDist = Infinity;
  let hitR = null;
  let hitC = null;

  // Fast occupancy + blocker grid sweep when coordinates are integral (even with 0-few fractional pieces / arc walls)
  const booleanOnly = Boolean(options.booleanOnly);
  if (
    spatial &&
    Number.isInteger(fromR) && Number.isInteger(fromC) &&
    Number.isInteger(toR) && Number.isInteger(toC)
  ) {
    const minR = Math.max(0, Math.min(fromR, toR) - 1);
    const maxR = Math.min(ROWS - 1, Math.max(fromR, toR) + 1);
    const minC = Math.max(0, Math.min(fromC, toC) - 1);
    const maxC = Math.min(COLS - 1, Math.max(fromC, toC) + 1);
    const occ = spatial.occGrid;
    const blk = spatial.blockerGrid;
    const radSq = 0.48 * 0.48;
    const maxT = totalDist - 0.1;

    for (let r = minR; r <= maxR; r++) {
      const rowOffset = r * 10;
      const wR = r - fromR;
      for (let c = minC; c <= maxC; c++) {
        const idx = rowOffset + c;
        const p = occ[idx];
        const b = blk[idx];
        if (!p && !b) continue;

        const wC = c - fromC;
        const t = wR * uR + wC * uC;
        if (t <= 0.1 || t >= maxT) continue;
        const perpDistSq = (wR * wR + wC * wC) - (t * t);
        if (perpDistSq >= radSq) continue;

        if (p) {
          if (ignoredPieceId !== null && p.id === ignoredPieceId) continue;
          if (targetPieceId !== null && p.id === targetPieceId) continue;
          if (ignoreTargetPiece && Math.hypot(p.row - toR, p.col - toC) < 0.45) continue;
          if (booleanOnly) return { hasLos: false };
          if (t < minHitDist) {
            minHitDist = t;
            hitR = fromR + uR * t;
            hitC = fromC + uC * t;
            closestBlocker = { type: 'piece', piece: p, row: p.row, col: p.col };
          }
        } else if (b) {
          if (b & 1) {
            if (booleanOnly) return { hasLos: false };
            if (t < minHitDist) {
              minHitDist = t;
              hitR = fromR + uR * t;
              hitC = fromC + uC * t;
              closestBlocker = { type: 'wall', wall: null, row: r, col: c };
            }
          } else if (b & 2) {
            if (booleanOnly) return { hasLos: false };
            if (t < minHitDist) {
              minHitDist = t;
              hitR = fromR + uR * t;
              hitC = fromC + uC * t;
              closestBlocker = { type: 'void', void: null, row: r, col: c };
            }
          } else if (b & 4) {
            if (ignoreTargetPiece && Math.hypot(r - toR, c - toC) < 0.45) continue;
            if (booleanOnly) return { hasLos: false };
            if (t < minHitDist) {
              minHitDist = t;
              hitR = fromR + uR * t;
              hitC = fromC + uC * t;
              closestBlocker = { type: 'crater', terrain: null, row: r, col: c };
            }
          }
        }
      }
    }

    // Check any fractional-coordinate pieces (typically 0 or 1)
    const fps = spatial.fractionalPieces;
    if (fps && fps.length > 0) {
      for (let i = 0; i < fps.length; i++) {
        const p = fps[i];
        if (!p || (typeof p.currentHp === 'number' && p.currentHp <= 0)) continue;
        if (ignoredPieceId !== null && p.id === ignoredPieceId) continue;
        if (targetPieceId !== null && p.id === targetPieceId) continue;
        if (ignoreTargetPiece && Math.hypot(p.row - toR, p.col - toC) < 0.45) continue;
        const wR = p.row - fromR;
        const wC = p.col - fromC;
        const t = wR * uR + wC * uC;
        if (t <= 0.1 || t >= maxT) continue;
        if ((wR * wR + wC * wC) - (t * t) < radSq) {
          if (booleanOnly) return { hasLos: false };
          if (t < minHitDist) {
            minHitDist = t;
            hitR = fromR + uR * t;
            hitC = fromC + uC * t;
            closestBlocker = { type: 'piece', piece: p, row: p.row, col: p.col };
          }
        }
      }
    }

    // Check any glacialArc walls (typically 0 or 1)
    const aws = spatial.arcWalls;
    if (aws && aws.length > 0) {
      for (let i = 0; i < aws.length; i++) {
        const w = aws[i];
        if (!w || (w.duration !== undefined && w.duration <= 0)) continue;
        const pts = w.points;
        for (let s = 0; s < pts.length - 1; s++) {
          const a = pts[s];
          const b = pts[s + 1];
          const sR = b.row - a.row;
          const sC = b.col - a.col;
          const denom = dr * sC - dc * sR;
          if (Math.abs(denom) > 1e-6) {
            const diffR = a.row - fromR;
            const diffC = a.col - fromC;
            const rayFrac = (diffR * sC - diffC * sR) / denom;
            const segFrac = (diffR * dc - diffC * dr) / denom;
            if (rayFrac > 0.02 && rayFrac < 0.99 && segFrac >= -0.05 && segFrac <= 1.05) {
              if (booleanOnly) return { hasLos: false };
              const t = rayFrac * totalDist;
              if (t < minHitDist) {
                minHitDist = t;
                hitR = fromR + dr * rayFrac;
                hitC = fromC + dc * rayFrac;
                closestBlocker = { type: 'wall', wall: w, row: hitR, col: hitC };
              }
            }
          }
        }
      }
    }

    if (booleanOnly) return { hasLos: !closestBlocker };
    const result = closestBlocker
      ? { hasLos: false, blocker: closestBlocker, hitDistance: minHitDist, hitRow: hitR, hitCol: hitC }
      : { hasLos: true, blocker: null, hitDistance: null, hitRow: null, hitCol: null };
    if (losCacheKey !== null) spatial.losCache.set(losCacheKey, result);
    return result;
  }

  // 1. Check pieces as obstacles
  if (gameState && Array.isArray(gameState.pieces)) {
    const pLen = gameState.pieces.length;
    for (let i = 0; i < pLen; i++) {
      const p = gameState.pieces[i];
      if (!p || (typeof p.currentHp === 'number' && p.currentHp <= 0)) continue;
      if (ignoredPieceId !== null && p.id === ignoredPieceId) continue;
      if (targetPieceId !== null && p.id === targetPieceId) continue;

      const distToTarget = Math.hypot(p.row - toR, p.col - toC);
      if (ignoreTargetPiece && distToTarget < 0.45) continue;

      const wR = p.row - fromR;
      const wC = p.col - fromC;
      const t = wR * uR + wC * uC;
      if (t <= 0.1 || t >= totalDist - 0.1) continue;

      const perpDistSq = (wR * wR + wC * wC) - (t * t);
      const pieceRadius = 0.48;
      if (perpDistSq < pieceRadius * pieceRadius) {
        if (t < minHitDist) {
          minHitDist = t;
          hitR = fromR + uR * t;
          hitC = fromC + uC * t;
          closestBlocker = { type: 'piece', piece: p, row: p.row, col: p.col };
        }
      }
    }
  }

  // 2. Check Glacial Walls / Obsidian Pillars
  if (gameState && Array.isArray(gameState.glacialWalls)) {
    const wLen = gameState.glacialWalls.length;
    for (let i = 0; i < wLen; i++) {
      const w = gameState.glacialWalls[i];
      if (!w || (w.duration !== undefined && w.duration <= 0)) continue;

      if (w.type === 'glacialArc' && Array.isArray(w.points) && w.points.length >= 2) {
        for (let s = 0; s < w.points.length - 1; s++) {
          const a = w.points[s];
          const b = w.points[s + 1];
          const sR = b.row - a.row;
          const sC = b.col - a.col;
          const denom = dr * sC - dc * sR;
          if (Math.abs(denom) > 1e-6) {
            const diffR = a.row - fromR;
            const diffC = a.col - fromC;
            const rayFrac = (diffR * sC - diffC * sR) / denom;
            const segFrac = (diffR * dc - diffC * dr) / denom;
            if (rayFrac > 0.02 && rayFrac < 0.99 && segFrac >= -0.05 && segFrac <= 1.05) {
              const t = rayFrac * totalDist;
              if (t < minHitDist) {
                minHitDist = t;
                hitR = fromR + dr * rayFrac;
                hitC = fromC + dc * rayFrac;
                closestBlocker = { type: 'wall', wall: w, row: hitR, col: hitC };
              }
            }
          }
        }
        continue;
      }

      const wR = w.row - fromR;
      const wC = w.col - fromC;
      const t = wR * uR + wC * uC;
      if (t <= 0.1 || t >= totalDist - 0.1) continue;

      const perpDistSq = (wR * wR + wC * wC) - (t * t);
      const wallRadius = 0.48;
      if (perpDistSq < wallRadius * wallRadius) {
        if (t < minHitDist) {
          minHitDist = t;
          hitR = fromR + uR * t;
          hitC = fromC + uC * t;
          closestBlocker = { type: 'wall', wall: w, row: w.row, col: w.col };
        }
      }
    }
  }

  // 3. Check Void Squares
  if (gameState && Array.isArray(gameState.voidSquares)) {
    const vLen = gameState.voidSquares.length;
    for (let i = 0; i < vLen; i++) {
      const v = gameState.voidSquares[i];
      if (!v) continue;

      const wR = v.row - fromR;
      const wC = v.col - fromC;
      const t = wR * uR + wC * uC;
      if (t <= 0.1 || t >= totalDist - 0.1) continue;

      const perpDistSq = (wR * wR + wC * wC) - (t * t);
      const voidRadius = 0.48;
      if (perpDistSq < voidRadius * voidRadius) {
        if (t < minHitDist) {
          minHitDist = t;
          hitR = fromR + uR * t;
          hitC = fromC + uC * t;
          closestBlocker = { type: 'void', void: v, row: v.row, col: v.col };
        }
      }
    }
  }

  // 4. Check Craters (Special Terrains)
  if (gameState && Array.isArray(gameState.specialTerrains)) {
    const stLen = gameState.specialTerrains.length;
    for (let i = 0; i < stLen; i++) {
      const st = gameState.specialTerrains[i];
      if (!st || st.type !== 'crater') continue;

      const distToTarget = Math.hypot(st.row - toR, st.col - toC);
      if (ignoreTargetPiece && distToTarget < 0.45) continue;

      const wR = st.row - fromR;
      const wC = st.col - fromC;
      const t = wR * uR + wC * uC;
      if (t <= 0.1 || t >= totalDist - 0.1) continue;

      const perpDistSq = (wR * wR + wC * wC) - (t * t);
      const craterRadius = 0.48;
      if (perpDistSq < craterRadius * craterRadius) {
        if (t < minHitDist) {
          minHitDist = t;
          hitR = fromR + uR * t;
          hitC = fromC + uC * t;
          closestBlocker = { type: 'crater', terrain: st, row: st.row, col: st.col };
        }
      }
    }
  }

  const result = closestBlocker
    ? { hasLos: false, blocker: closestBlocker, hitDistance: minHitDist, hitRow: hitR, hitCol: hitC }
    : { hasLos: true, blocker: null, hitDistance: null, hitRow: null, hitCol: null };
  if (spatial && losCacheKey !== null) {
    spatial.losCache.set(losCacheKey, result);
  }
  return result;
}

export function emit(gs, eventPayload) {
  if (!gs || gs.quiet) return;
  if (!gs.events) gs.events = [];
  gs.events.push(eventPayload);
}

export function applyDebuff(gs, debuff) {
  if (!gs) return;
  if (typeof gs.tryInterceptDebuff === "function")
    return gs.tryInterceptDebuff(debuff);
  gs.debuffs = gs.debuffs || [];
  gs.debuffs.push(debuff);
  invalidateStatCache(gs);
}

/* ==========================================================================
   SECTION 5: ABILITY REGISTRY & VALUES
   Imported and re-exported from dedicated ./abilities.js module.
   ========================================================================== */
import { ABILITIES, ABILITY_VALUES } from './abilities.js';
export { ABILITIES, ABILITY_VALUES };


/* ==========================================================================
   SECTION 6: UNIT & FACTION REGISTRY
   Base stats, ability assignments, and cost/value metrics.
   ========================================================================== */
export const PIECE_TYPES = {
  ashAshTyrant: UNIT_REGISTRY.ashAshTyrant.stats,
  ashAshblade: UNIT_REGISTRY.ashAshblade.stats,
  ashFurnaceGolem: UNIT_REGISTRY.ashFurnaceGolem.stats,
  ashObsidianBinder: UNIT_REGISTRY.ashObsidianBinder.stats,
  ashSlagMortar: UNIT_REGISTRY.ashSlagMortar.stats,
  ashAshMimic: UNIT_REGISTRY.ashAshMimic.stats,
  ashAshClone: UNIT_REGISTRY.ashAshMimic.cloneStats,
  ashBloodWing: UNIT_REGISTRY.ashBloodWing.stats,
  ashMagmaShaper: UNIT_REGISTRY.ashMagmaShaper.stats,
  ashAshReaper: UNIT_REGISTRY.ashAshReaper.stats,
  ashScorchPriest: UNIT_REGISTRY.ashScorchPriest.stats,
  snowIcebladeDuelist: UNIT_REGISTRY.snowIcebladeDuelist.stats,
  snowGlacialMage: UNIT_REGISTRY.snowGlacialMage.stats,
  snowPermafrostRavager: UNIT_REGISTRY.snowPermafrostRavager.stats,
  snowFrostLord: UNIT_REGISTRY.snowFrostLord.stats,
  snowGlacialBrute: UNIT_REGISTRY.snowGlacialBrute.stats,
  snowGlacierMonk: UNIT_REGISTRY.snowGlacierMonk.stats,
  snowIceWeaver: UNIT_REGISTRY.snowIceWeaver.stats,
  snowIceWisp: UNIT_REGISTRY.snowIceWisp.stats,
  snowYeti: UNIT_REGISTRY.snowYeti.stats,
  snowFrostArcher: UNIT_REGISTRY.snowFrostArcher.stats,
  snowSoulLinker: UNIT_REGISTRY.snowSoulLinker.stats
};

export const PIECE_VALUES = {
  ashAshTyrant: UNIT_REGISTRY.ashAshTyrant.value,
  ashAshblade: UNIT_REGISTRY.ashAshblade.value,
  ashFurnaceGolem: UNIT_REGISTRY.ashFurnaceGolem.value,
  ashObsidianBinder: UNIT_REGISTRY.ashObsidianBinder.value,
  ashSlagMortar: UNIT_REGISTRY.ashSlagMortar.value,
  ashAshMimic: UNIT_REGISTRY.ashAshMimic.value,
  ashAshClone: 0,
  ashBloodWing: UNIT_REGISTRY.ashBloodWing.value,
  ashMagmaShaper: UNIT_REGISTRY.ashMagmaShaper.value,
  ashAshReaper: UNIT_REGISTRY.ashAshReaper.value,
  ashScorchPriest: UNIT_REGISTRY.ashScorchPriest.value,
  snowIcebladeDuelist: UNIT_REGISTRY.snowIcebladeDuelist.value,
  snowGlacialMage: UNIT_REGISTRY.snowGlacialMage.value,
  snowPermafrostRavager: UNIT_REGISTRY.snowPermafrostRavager.value,
  snowFrostLord: UNIT_REGISTRY.snowFrostLord.value,
  snowGlacialBrute: UNIT_REGISTRY.snowGlacialBrute.value,
  snowGlacierMonk: UNIT_REGISTRY.snowGlacierMonk.value,
  snowIceWeaver: UNIT_REGISTRY.snowIceWeaver.value,
  snowIceWisp: UNIT_REGISTRY.snowIceWisp.value,
  snowYeti: UNIT_REGISTRY.snowYeti.value,
  snowFrostArcher: UNIT_REGISTRY.snowFrostArcher.value,
  snowSoulLinker: UNIT_REGISTRY.snowSoulLinker.value
};

/* ==========================================================================
   SECTION 7: MAP GENERATION & ASCENSION LOGIC
   Default starting layouts, territory parsing, and the dynamic buffs 
   granted by the Shrine Ascension system.
   ========================================================================== */
export const SHAPES = {
  bottomLayout: [
    [9, 0, "snowFrostLord"],
    [9, 1, "snowSoulLinker"],
    [9, 2, "snowYeti"],
    [9, 3, "snowIceWeaver"],
    [8, 0, "snowGlacialMage"],
    [8, 1, "snowFrostArcher"],
    [8, 2, "snowIcebladeDuelist"],
    [7, 0, "snowGlacialBrute"],
    [7, 1, "snowPermafrostRavager"],
    [6, 0, "snowGlacierMonk"]
  ],
  riftAreas: [],
  shrineArea: [
    [4, 4],
    [4, 5],
    [5, 4],
    [5, 5]
  ],
  topLayout: [
    [0, 9, "ashAshTyrant"],
    [0, 8, "ashAshReaper"],
    [0, 7, "ashFurnaceGolem"],
    [0, 6, "ashMagmaShaper"],
    [1, 9, "ashObsidianBinder"],
    [1, 8, "ashScorchPriest"],
    [1, 7, "ashAshblade"],
    [2, 9, "ashSlagMortar"],
    [2, 8, "ashBloodWing"],
    [3, 9, "ashAshMimic"]
  ]
};

export const ASCENSION_CHOICES = {
  // ─── Reworked Unit-Keyed Ascensions (Non-Leaders) ─────────────────────────
  snowSoulLinker: {
    unitName: "Soul Linker",
    A: {
      name: "Siphon Surge",
      team: {
        snow: "Lowest-HP Snow ally (excluding Frost Lord) within Range 3 of Frost Lord gains a 1-HP Frost Shield, refreshing whenever an enemy dies within Range 3 of Frost Lord."
      },
      key: "SiphonSurge"
    },
    B: {
      name: "Cold Harvest",
      passive: "Faction Passive: When an enemy unit dies, 1 random non-Leader, non-Wisp Snow teammate gains a 1.5-HP absorb shield.",
      key: "ColdHarvest"
    }
  },
  snowGlacialMage: {
    unitName: "Glacial Mage",
    A: {
      name: "Wisp Shepherd",
      team: {
        snow: "Frost Lord gains Summon Ice Wisp, and all Ice Wisps gain +1 HP and +0.5 explosion radius on A Cold Farewell."
      },
      key: "WispShepherd"
    },
    B: {
      name: "Glacial Spread",
      passive: "Faction Passive: All Snow units permanently gain +0.1 Agility and +0.1 Territory Control.",
      key: "GlacialSpread"
    }
  },
  snowIceWeaver: {
    unitName: "Ice Weaver",
    A: {
      name: "Crystalline Armor",
      team: {
        snow: "The highest-Defence Snow ally (excluding Frost Lord and Wisps) gains a 2-HP absorb shield that regenerates after 3 turns out of combat."
      },
      key: "CrystallineArmor"
    },
    B: {
      name: "Permafrost Anchor",
      passive: "Faction Passive: All Snow units gain a 25% chance to resist Ash team debuffs.",
      key: "PermafrostAnchor"
    }
  },
  ashAshReaper: {
    unitName: "Ash Reaper",
    A: {
      name: "Executioner's Edge",
      team: {
        ash: "All Ash units with base Strength 1 or 2 ignore enemy Defense when attacking targets at 50% or less max HP."
      },
      key: "ExecutionersEdge"
    },
    B: {
      name: "Soul Tax",
      passive: "Faction Passive: Enemies newly debuffed by Ash immediately take 0.5 unavoidable damage (ignores refreshes; bypasses Defence and Shields).",
      key: "SoulTax"
    }
  },
  ashMagmaShaper: {
    unitName: "Magma Shaper",
    A: {
      name: "Obsidian Bulwark",
      team: {
        ash: "The nearest surviving Ash ally (excluding Ash Tyrant) gains a 1-HP absorb shield that regenerates after 2 turns out of combat and drops Magma Shards on break."
      },
      key: "ObsidianBulwark"
    },
    B: {
      name: "Volcanic Slam",
      passive: "Faction Passive: Whenever an Ash unit moves at least 2 tiles and attacks, it has a 50% chance to Root the target for 1 turn.",
      key: "VolcanicSlam"
    }
  },
  ashScorchPriest: {
    unitName: "Scorch Priest",
    A: {
      name: "Ember Blessing",
      team: {
        ash: "Ash Tyrant and all ranged Ash allies (Range ≥ 2.5) permanently gain +0.5 Strength."
      },
      key: "EmberBlessing"
    },
    B: {
      name: "Wildfire",
      passive: "Faction Passive: All Ash damaging abilities deal +0.5 bonus damage.",
      key: "Wildfire"
    }
  },
  ashFurnaceGolem: {
    unitName: "Furnace Golem",
    A: {
      name: "Afterburn",
      team: {
        ash: "Ash Tyrant and Melee Ash allies gain +0.5 Strength on their next attack after taking damage."
      },
      key: "Afterburn"
    },
    B: {
      name: "Volatile Ash",
      passive: "Faction Passive: Whenever an Ash unit is killed by a melee attack, it deals 1.0 unavoidable damage to the attacker.",
      key: "VolatileAsh"
    }
  },
  ashAshblade: {
    unitName: "Ashblade",
    A: {
      name: "Ruthless Pursuit",
      team: {
        ash: "All Tier-1 Ash allies gain +0.5 Strength when attacking enemies at ≤50% HP."
      },
      key: "RuthlessPursuit"
    },
    B: {
      name: "Cinder Reflex",
      passive: "Faction Passive: Whenever an Ash unit scores a kill, it gains +1.0 Defence until the end of the opponent's next turn.",
      key: "CinderReflex"
    }
  },
  ashObsidianBinder: {
    unitName: "Obsidian Binder",
    A: {
      name: "Shared Agony",
      team: {
        ash: "Whenever an Ash ability damages a debuffed enemy, deal 0.5 splash damage to 1 adjacent enemy."
      },
      key: "SharedAgony"
    },
    B: {
      name: "Iron Shackles",
      passive: "Faction Passive: Enemies Rooted or Tethered by Ash take +0.5 bonus damage from all Ash attacks.",
      key: "IronShackles"
    }
  },
  ashSlagMortar: {
    unitName: "Slag Mortar",
    A: {
      name: "Shrapnel Shells",
      team: {
        ash: "All ranged Ash units (Range ≥ 2.5) deal 0.5 splash damage to 1 adjacent enemy on hit."
      },
      key: "ShrapnelShells"
    },
    B: {
      name: "Siegebreaker",
      passive: "Faction Passive: Ash attacks and abilities deal +1.0 bonus damage against Glacial Walls and shielded enemies.",
      key: "Siegebreaker"
    }
  },
  ashAshMimic: {
    unitName: "Ash Mimic",
    A: {
      name: "Phantom Vanguard",
      team: {
        ash: "All Tier-1 Ash units permanently gain +0.3 Agility."
      },
      key: "PhantomVanguard"
    },
    B: {
      name: "Smokescreen",
      passive: "Faction Passive: Ash units take 0.5 less damage from ranged attacks (Range ≥ 2.5).",
      key: "Smokescreen"
    }
  },
  ashBloodWing: {
    unitName: "Blood Wing",
    A: {
      name: "Night Lunge",
      team: {
        ash: "Ash Tyrant and Tier-1 Ash allies permanently gain +0.1 Agility."
      },
      key: "NightLunge"
    },
    B: {
      name: "Siphoning Embers",
      passive: "Faction Passive: Ash units heal 0.5 HP whenever they score a kill.",
      key: "SiphoningEmbers"
    }
  },
  snowYeti: {
    unitName: "Yeti",
    A: {
      name: "Avalanche Vanguard",
      team: {
        snow: "Frost Lord and all melee Snow allies (Range ≤ 1.5) permanently gain +0.5 Strength."
      },
      key: "AvalancheVanguard"
    },
    B: {
      name: "Brittle Impact",
      passive: "Faction Passive: Whenever any Snow unit attacks an enemy with 2 or more Defence, the attack ignores 1 Defence.",
      key: "BrittleImpact"
    }
  },
  snowGlacialBrute: {
    unitName: "Glacial Brute",
    A: {
      name: "Frostforged Armor",
      team: {
        snow: "The two lowest-Defence surviving Snow allies gain +1 Defence permanently."
      },
      key: "FrostforgedArmor"
    },
    B: {
      name: "Shattered Guard",
      passive: "Faction Passive: Attacks by Snow units against Rooted enemies deal +1 bonus damage.",
      key: "ShatteredGuard"
    }
  },
  snowFrostArcher: {
    unitName: "Frost Archer",
    A: {
      name: "Tailwind of Winter",
      team: {
        snow: "All ranged Snow allies (Range ≥ 2.5, excluding Frost Lord) permanently gain +0.5 Agility and +0.5 Range."
      },
      key: "TailwindOfWinter"
    },
    B: {
      name: "Biting Crosswind",
      passive: "Faction Passive: All Snow ranged attacks (Range ≥ 2.5) apply -0.2 Agility for 2 turns on hit.",
      key: "BitingCrosswind"
    }
  },
  snowIcebladeDuelist: {
    unitName: "Iceblade Duelist",
    A: {
      name: "Duelist's Reflex",
      team: {
        snow: "The highest-Agility surviving Snow ally permanently gains +0.4 Agility and ignores 1 Defence on all attacks."
      },
      key: "DuelistsReflex"
    },
    B: {
      name: "Crippling Edge",
      passive: "Faction Passive: Enemies hit by Snow melee attacks (Range ≤ 1.5) lose 0.3 Strength for 1 turn (non-stacking).",
      key: "CripplingEdge"
    }
  },
  snowPermafrostRavager: {
    unitName: "Permafrost Ravager",
    A: {
      name: "Frozen Fangs",
      team: {
        snow: "The two lowest-Strength surviving Snow melee allies (Range ≤ 1.5, excluding Frost Lord) permanently gain +0.5 Strength."
      },
      key: "FrozenFangs"
    },
    B: {
      name: "Armor Shred",
      passive: "Faction Passive: Enemies hit by Snow melee attacks (Range ≤ 1.5) lose 0.5 Defence for 1 turn (non-stacking).",
      key: "ArmorShred"
    }
  },
  snowGlacierMonk: {
    unitName: "Glacier Monk",
    A: {
      name: "Monastic Ward",
      team: {
        snow: "Frost Lord and all ranged Snow allies (Range ≥ 2.5) permanently gain +0.5 Defence."
      },
      key: "MonasticWard"
    },
    B: {
      name: "Chi Resonance",
      passive: "Faction Passive: Whenever any Snow unit takes damage from an enemy attack, there is a 20% chance to reflect 1 damage back to the attacker.",
      key: "ChiResonance"
    }
  }
};

export const ABILITY_DESCRIPTIONS = {
  SummonIceWisp: 'Summons an Ice Wisp (STR 0, HP 2, CTRL 0.4; STR 1 when Glacial Mage is Veteran) to an empty square within 4 squares.',
  GlacialWall: 'Select 3 connected points (each within 1.5 tiles of the caster or previous point) to raise an impassable 6-turn ice wall arc (8 turns when Veteran).',
  ObsidianPillar: 'Spawns an Obsidian Pillar: deals damage and pushback to enemies, works as cover, and forms an Obsidian Shield when targeting allies.',
  UnstableGround: 'Make an empty square within 4 squares hazardous.',
  FrostfallBlessing: 'Blesses a target area (Range 2.5, Radius 2) for 5 turns: deals 2 damage/turn to enemies, heals non-Leader allies 1 HP/turn, and grants allies a 1-HP Frost Shield (2 turns) on cast.',
  ReignOfFire: 'Directional cone (Range 2.5) deals 2 damage to enemies; deals 1 damage to allies but grants them +2 Strength for 3 turns.',
  FateLink: 'Links an ally and an enemy (both within Range 3) for 4 turns: any damage the ally takes is also dealt directly to the enemy.',
  TheReapersToll: 'Steals 1 Defence and 0.4 Agility from an enemy (Range 3) for 4 turns, transferring the stats to self.',
  GlacialFracture: 'Blasts a target area (Range 2.5, Radius 2) for 2 damage, leaves a 3-turn frost zone (1 damage/turn to enemies), claims Frost territory, and summons 1 Ice Wisp away from hit enemies (max 2 Wisps).',
  GroundStomp: 'Stomps the target area (Radius 1.5), dealing 2 damage to enemies caught inside and applying Frostbite (-0.5 Strength, -0.3 Agility for 2 turns).',
  ChainOfDeath: 'Hurls a chained ice hook (Range 3.5), pulling the enemy adjacent to Glacial Brute, dealing 1 damage (1.5 Veteran), and Dazing them for 1 turn.',
  FrostShower: 'Rains ice arrows (Range 3.2, Radius 1.5; Radius 2.0 Veteran), dealing 4 base damage minus target Defence and claiming the center tile for Frost.',
  FireStorm: 'Calls down sacred fire (Range 3.2, Radius 1.5; Radius 2.0 Veteran), dealing 4 base damage minus target Defence, scorching -1 Defence for 2 turns, and creating Unstable Ground on the center tile.',
  FurnaceBeam: 'Fires an infinite-range straight-line beam across the board (Cooldown 4, requires ≥1 Heat), dealing (2 + 0.5 × Heat) damage reduced by target Defence (6 / (DEF + 6), min 0.5) to all enemies in the line and consuming all Heat.',
  PressurizedCore: 'Veteran Passive: Max Heat increases from 3 to 4 (up to 3.5 Strength), and Furnace Beam heals 0.5 HP per Heat spent.',
  ExecutionersMomentum: 'Veteran Passive: Scoring a kill heals 1.5 HP and increases Fade Into Ash disengage range from 1.5 to 2.5 tiles.',
  MoltenTether: 'Links an enemy within 3 tiles to another enemy within 2.5 tiles (or Obsidian Binder), yanking the second 1 tile closer. For 2 turns (3 Veteran), linked units cannot move >2 tiles apart, lose 0.5 Agility (-0.8 Veteran), and echo 50% (65% Veteran) damage. If either dies, Chain Snap deals 2.0 unavoidable damage and Roots the survivor for 1 turn.',
  SoulforgedLinks: 'Veteran Passive: Molten Tether lasts 3 turns, echoes 65% damage, and slows by -0.8 Agility.',
  HeavyPayload: 'Veteran Passive: Slag Mortar splash damage increases from 0.8 to 1.2 and minimum blind-spot range shrinks from 1.5 to 1.2 tiles.',
  ShadowProjection: 'Spawns an Ash Clone (3 HP, 1 Def, 3 turns; 4 HP, 1.5 Def, 4 turns Veteran) on an adjacent empty tile. The Clone marches 1 tile toward the nearest enemy each turn; if destroyed, the attacker is Rooted for 1 turn and takes 1.0 unavoidable burn damage (1.5 Veteran).',
  DoubleVision: 'Veteran Passive: Ash Clone has 4 HP, 1.5 Def, lasts 4 turns, and Backfire deals 1.5 damage.',
  CinderSwarm: 'Sends a wave of night-embers in a line (Range 2.5, Cooldown 3), dealing 1.5 damage (2.0 Veteran) to enemies hit and healing 0.5 HP (0.8 Veteran) per enemy hit.',
  CreepyHarvest: 'Veteran Passive: Cinder Swarm deals 2.0 damage and heals 0.8 HP per enemy hit.',
  Shatterstrike: 'Strikes an adjacent enemy, ignoring 100% of enemy Defence (+1 bonus damage when Veteran) and stealing 0.5 Strength for 2 turns.',
  AvalancheCharge: 'Charges in a straight line (up to Range 4), smashing Glacial Walls and Obsidian Pillars, dealing 2 damage (2.5 Veteran), and knocking enemies aside 1 tile.',
  CounterStance: 'Toggle stance: levitates in place (cannot move, can still attack at range), gaining +2 Defence and push immunity (Steadfast). Attackers take 1.5 unavoidable damage (2.0 Veteran) and are Rooted for 1 turn. Cast again to exit.',
  PermafrostPlating: 'Veteran Passive: Yeti permanently gains +1 Defence.',
  WispEnhancement: 'Veteran Passive: Existing and summoned Ice Wisps gain +1 HP, +1 Defence, and 1 Strength (allowing attacks).',
  SoulAnchor: 'Veteran Passive: Fate Link lasts +1 turn (5 turns total) and Cold Snap heals +1 extra HP (3 HP total).',
  GlacialFortress: 'Veteran Passive: Ice Weaver gains +1 Defence while any Glacial Wall is active, and cast walls last 8 turns instead of 6.',
  ExecutionersChill: 'Veteran Passive: Predator\'s Instinct bonus damage increases to +1.5 and Chain of Death deals 1.5 damage.',
  EyeOfTheBlizzard: 'Veteran Passive: Frost Shower radius increases from 1.5 to 2.0 tiles.',
  HeartOfTheInferno: 'Veteran Passive: Fire Storm radius increases from 1.5 to 2.0 tiles, and Heat Wave aura burn increases from 0.5 to 1.0 damage.',
  WintersEdge: 'Veteran Passive: Shatterstrike deals +1 bonus damage and Hit and Run can step diagonally as well as orthogonally.',
  BloodlustFrenzy: 'Veteran Passive: Avalanche Charge deals 2.5 damage and grants +0.3 Agility per enemy hit for 2 turns; basic attacks deal +0.5 bonus damage against Defence-shredded targets.',
  EnlightenedFocus: 'Veteran Passive: Counter-Stance reflects 2.0 unavoidable damage and heals Glacier Monk for 1.5 HP when activated.'
};

export const PASSIVE_DESCRIPTIONS = {
  snowFrostLord: UNIT_REGISTRY.snowFrostLord.passiveDescription,
  ashAshTyrant: UNIT_REGISTRY.ashAshTyrant.passiveDescription,
  snowSoulLinker: UNIT_REGISTRY.snowSoulLinker.passiveDescription,
  ashAshReaper: UNIT_REGISTRY.ashAshReaper.passiveDescription,
  snowGlacialMage: UNIT_REGISTRY.snowGlacialMage.passiveDescription,
  snowIceWeaver: UNIT_REGISTRY.snowIceWeaver.passiveDescription,
  snowIceWisp: UNIT_REGISTRY.snowIceWisp.passiveDescription,
  snowYeti: UNIT_REGISTRY.snowYeti.passiveDescription,
  snowGlacialBrute: UNIT_REGISTRY.snowGlacialBrute.passiveDescription,
  snowFrostArcher: UNIT_REGISTRY.snowFrostArcher.passiveDescription,
  snowIcebladeDuelist: UNIT_REGISTRY.snowIcebladeDuelist.passiveDescription,
  snowPermafrostRavager: UNIT_REGISTRY.snowPermafrostRavager.passiveDescription,
  snowGlacierMonk: UNIT_REGISTRY.snowGlacierMonk.passiveDescription,
  ashScorchPriest: UNIT_REGISTRY.ashScorchPriest.passiveDescription,
  ashFurnaceGolem: UNIT_REGISTRY.ashFurnaceGolem.passiveDescription,
  ashAshblade: UNIT_REGISTRY.ashAshblade.passiveDescription,
  ashSlagMortar: UNIT_REGISTRY.ashSlagMortar.passiveDescription,
  ashAshMimic: UNIT_REGISTRY.ashAshMimic.passiveDescription,
  ashBloodWing: UNIT_REGISTRY.ashBloodWing.passiveDescription
};

export { UNIT_REGISTRY, getUnit } from './units/registry.js';

