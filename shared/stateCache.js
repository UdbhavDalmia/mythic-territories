/**
 * Shared rules-state hygiene and caching helpers.
 * - Defines UI-only render state keys so rules state, cloning, serialization,
 *   and AI search never touch animation/particle/log arrays.
 * - Stores transient per-state caches in a WeakMap so nothing enumerable is
 *   added to gameState objects and serialization/structuredClone stay clean.
 */

export const RENDER_STATE_KEYS = Object.freeze([
  'attackTexts',
  'markOfCinderSparks',
  'snowParticles',
  'ashParticles',
  'battleParticles',
  'projectiles',
  'shockwaves',
  'knownFrostfallBlessings',
  'dyingFrostfallBlessings',
  'frostfallShards',
  'frostVignette',
  'farewellVignette',
  'fateLinkAnimations',
  'glacialFractureAnimations',
  'aColdFarewellAnimations',
  'deathMeteorAnimations',
  'flashEffects',
  'groundEffectParticles',
  'siphonParticles',
  'shrineParticles',
  'messageHistory',
]);

const RENDER_STATE_KEY_SET = new Set(RENDER_STATE_KEYS);

export function isRenderStateKey(key) {
  return RENDER_STATE_KEY_SET.has(key);
}

/**
 * Creates a fresh client-owned render state object containing all UI-only
 * animation, particle, vignette, and message history fields.
 */
export function createRenderState() {
  return {
    attackTexts: [],
    markOfCinderSparks: [],
    snowParticles: [],
    ashParticles: [],
    battleParticles: [],
    projectiles: [],
    shockwaves: [],
    knownFrostfallBlessings: [],
    dyingFrostfallBlessings: [],
    frostfallShards: [],
    frostVignette: null,
    farewellVignette: null,
    fateLinkAnimations: [],
    glacialFractureAnimations: [],
    aColdFarewellAnimations: [],
    deathMeteorAnimations: [],
    flashEffects: [],
    groundEffectParticles: [],
    siphonParticles: [],
    shrineParticles: [],
    messageHistory: [],
  };
}

/**
 * Removes any UI-only render keys from a rules state object in place.
 */
export function stripRenderState(gs) {
  if (!gs || typeof gs !== 'object') return gs;
  for (let i = 0; i < RENDER_STATE_KEYS.length; i++) {
    const key = RENDER_STATE_KEYS[i];
    if (key in gs) delete gs[key];
  }
  return gs;
}

// ============================================================================
// WeakMap-backed per-state cache (board version, occupancy/blocker grid,
// LOS cache, valid-moves cache, effective-stat memoization, Voronoi dirty flag)
// ============================================================================

const STATE_CACHE_MAP = new WeakMap();

function createEmptyCache() {
  return {
    boardVersion: 0,
    statVersion: 0,
    voronoiDirty: true,
    // Spatial snapshot (occupancy + static blockers)
    spatialSig: '',
    occGrid: new Array(100).fill(null),
    blockerGrid: new Uint8Array(100), // bit 1 = wall, bit 2 = void, bit 4 = crater
    // Compact list of active obstacles (pieces + walls + voids + craters) for fast LOS checks
    obsCount: 0,
    obsR: new Float64Array(128),
    obsC: new Float64Array(128),
    obsId: new Int32Array(128),
    obsKind: new Uint8Array(128), // 0 = piece, 1 = wall/void (ignoreTargetPiece=false), 2 = crater
    hasFractionalPiece: false,
    fractionalPieces: [],
    arcWalls: [],
    globalMoveSig: '',
    // LOS cache keyed by packed string within current spatialSig
    losCache: new Map(),
    // Valid moves cache keyed by pieceId -> { key, version, moves }
    moveCache: new Map(),
    moveSig: '',
    // Effective stat memoization keyed by `${stat}:${pieceId}:${opponentId}`
    statSig: '',
    statCache: new Map(),
  };
}

export function getStateCache(gs) {
  if (!gs || typeof gs !== 'object') return null;
  let cache = STATE_CACHE_MAP.get(gs);
  if (!cache) {
    cache = createEmptyCache();
    STATE_CACHE_MAP.set(gs, cache);
  }
  return cache;
}

export function bumpRev(gs) {
  if (!gs || typeof gs !== 'object') return 0;
  const next = ((gs._rev || 0) + 1) | 0;
  gs._rev = next;
  return next;
}

/**
 * Marks the board layout as modified (piece moved, added, removed, or
 * wall/void/crater changed). Invalidates LOS & spatial grids and flags
 * Voronoi as dirty.
 */
export function bumpBoardVersion(gs) {
  const cache = getStateCache(gs);
  if (!cache) return 0;
  bumpRev(gs);
  cache.boardVersion += 1;
  cache.spatialSig = '';
  cache.losCache.clear();
  cache.voronoiDirty = true;
  if (typeof gs === 'object') {
    gs._voronoiDirty = true;
  }
  return cache.boardVersion;
}

/**
 * Marks effective stat caches as stale (turn change, debuff, boost, shield,
 * or HP/ascension change).
 */
export function invalidateStatCache(gs) {
  const cache = getStateCache(gs);
  if (!cache) return 0;
  bumpRev(gs);
  cache.statVersion += 1;
  cache.statSig = '';
  cache.statCache.clear();
  return cache.statVersion;
}

/**
 * Flags Voronoi territory as dirty without running polygon clipping.
 */
export function markVoronoiDirty(gs) {
  if (!gs || typeof gs !== 'object') return;
  gs._voronoiDirty = true;
  const cache = getStateCache(gs);
  if (cache) cache.voronoiDirty = true;
}

export function clearVoronoiDirty(gs) {
  if (!gs || typeof gs !== 'object') return;
  gs._voronoiDirty = false;
  const cache = getStateCache(gs);
  if (cache) cache.voronoiDirty = false;
}

export function isVoronoiDirty(gs) {
  if (!gs || typeof gs !== 'object') return true;
  if (gs._voronoiDirty === true) return true;
  const cache = STATE_CACHE_MAP.get(gs);
  if (cache && cache.voronoiDirty) return true;
  return !gs.voronoiData || !Array.isArray(gs.voronoiData.cells);
}

/**
 * Computes a fast compact signature for the current stat modifier state so
 * direct external mutations in tests or abilities never hit stale memo entries.
 */
export function computeStatSignature(gs) {
  const pieces = gs?.pieces || [];
  let h = (gs?.turnCount || 0) * 31 + (gs?.currentTurn === 'ash' ? 17 : 7);
  h = (h * 31 + pieces.length) | 0;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!p) continue;
    h = (h * 31 + (p.id | 0)) | 0;
    h = (h * 31 + Math.round((p.row || 0) * 100)) | 0;
    h = (h * 31 + Math.round((p.col || 0) * 100)) | 0;
    h = (h * 31 + Math.round((p.currentHp ?? 0) * 10)) | 0;
    h = (h * 31 + Math.round((p.strength ?? 0) * 10)) | 0;
    h = (h * 31 + Math.round((p.def ?? 0) * 10)) | 0;
    h = (h * 31 + Math.round((p.agility ?? 0) * 100)) | 0;
    h = (h * 31 + Math.round((p.control ?? 0) * 100)) | 0;
    h = (h * 31 + (p.stuck || 0) + (p.isTrapped ? 16 : 0) + (p.isRooted ? 32 : 0) + (p.isVeteran ? 64 : 0) + (p.innerChillActive ? 128 : 0) + (p.isCounterStance ? 256 : 0)) | 0;
    h = (h * 31 + Math.round(((p.shrineBoost || 0) + (p.anchorBoost || 0)) * 10)) | 0;
    h = (h * 31 + (p.charges || 0)) | 0;
  }
  const boosts = gs?.temporaryBoosts;
  if (boosts) {
    h = (h * 31 + boosts.length) | 0;
    for (let i = 0; i < boosts.length; i++) {
      const b = boosts[i];
      if (!b) continue;
      h = (h * 31 + (b.pieceId | 0) + Math.round((b.amount || 0) * 10) + (b.duration || 0) * 7) | 0;
      if (b.name) h = (h * 31 + b.name.charCodeAt(0) + b.name.length) | 0;
    }
  }
  const debuffs = gs?.debuffs;
  if (debuffs) {
    h = (h * 31 + debuffs.length) | 0;
    for (let i = 0; i < debuffs.length; i++) {
      const d = debuffs[i];
      if (!d) continue;
      h = (h * 31 + (d.pieceId | 0) + Math.round((d.amount || 0) * 10) + (d.duration || 0) * 7) | 0;
      if (d.name) h = (h * 31 + d.name.charCodeAt(0) + d.name.length) | 0;
    }
  }
  const shields = gs?.shields;
  if (shields) {
    h = (h * 31 + shields.length) | 0;
    for (let i = 0; i < shields.length; i++) {
      const s = shields[i];
      if (!s) continue;
      h = (h * 31 + (s.pieceId | 0) + Math.round((s.hp ?? 0) * 10)) | 0;
    }
  }
  const marks = gs?.markedPieces;
  if (marks) {
    h = (h * 31 + marks.length) | 0;
    for (let i = 0; i < marks.length; i++) {
      if (marks[i]) h = (h * 31 + (marks[i].targetId | 0)) | 0;
    }
  }
  const walls = gs?.glacialWalls;
  if (walls) h = (h * 31 + walls.length) | 0;
  const grounds = gs?.unstableGrounds;
  if (grounds) h = (h * 31 + grounds.length) | 0;
  const tethers = gs?.moltenTethers;
  if (tethers) h = (h * 31 + tethers.length) | 0;
  const fp = gs?.factionPassives;
  if (fp) {
    const snowA = fp.snow?.ascension;
    const ashA = fp.ash?.ascension;
    if (snowA) h = (h * 31 + (snowA.GlacialSpread ? 1 : 0) + (snowA.HomeFieldAdvantage ? 2 : 0) + (snowA.TargetedWeakness ? 4 : 0)) | 0;
    if (ashA) h = (h * 31 + (ashA.ruthlessPursuit ? 1 : 0) + (ashA.phantomVanguard ? 2 : 0) + (ashA.nightLunge ? 4 : 0) + (ashA.HomeFieldAdvantage ? 8 : 0) + (ashA.TargetedWeakness ? 16 : 0)) | 0;
    if (fp.snow?.territory?.IcyHighways) h = (h * 31 + 101) | 0;
    if (fp.ash?.territory?.ScorchedEarth) h = (h * 31 + 103) | 0;
  }
  const cache = getStateCache(gs);
  const v = cache ? cache.statVersion : 0;
  return `${v}:${h}`;
}

/**
 * Ensures the 10x10 occupancy and blocker grids on the state cache are fresh.
 * Returns null if gameState is missing.
 */
export function ensureSpatialGrid(gs) {
  const cache = getStateCache(gs);
  if (!cache) return null;

  const pieces = gs.pieces || [];
  const walls = gs.glacialWalls || [];
  const voids = gs.voidSquares || [];
  const terrains = gs.specialTerrains || [];

  // Fast structural signature for board geometry
  let sig = cache.boardVersion * 1000003;
  sig = (sig * 31 + pieces.length) | 0;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!p) continue;
    sig = (sig * 31 + (p.id | 0)) | 0;
    sig = (sig * 31 + Math.round((p.row || 0) * 100)) | 0;
    sig = (sig * 31 + Math.round((p.col || 0) * 100)) | 0;
    sig = (sig * 31 + ((typeof p.currentHp === 'number' && p.currentHp <= 0) ? 0 : 1)) | 0;
  }
  sig = (sig * 31 + walls.length) | 0;
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (!w || (w.duration !== undefined && w.duration <= 0)) continue;
    sig = (sig * 31 + ((w.row | 0) << 4) + (w.col | 0) + (w.type === 'glacialArc' ? 256 : 0)) | 0;
  }
  sig = (sig * 31 + voids.length) | 0;
  for (let i = 0; i < voids.length; i++) {
    const v = voids[i];
    if (!v) continue;
    sig = (sig * 31 + ((v.row | 0) << 4) + (v.col | 0)) | 0;
  }
  sig = (sig * 31 + terrains.length) | 0;
  for (let i = 0; i < terrains.length; i++) {
    const t = terrains[i];
    if (!t || t.type !== 'crater') continue;
    sig = (sig * 31 + ((Math.round(t.row) << 4) + Math.round(t.col))) | 0;
  }

  const sigKey = `${sig}`;
  if (cache.spatialSig === sigKey) {
    return cache;
  }

  cache.spatialSig = sigKey;
  cache.losCache.clear();
  const occ = cache.occGrid;
  const blk = cache.blockerGrid;
  occ.fill(null);
  blk.fill(0);
  let hasFrac = false;
  const fracPieces = cache.fractionalPieces;
  fracPieces.length = 0;
  const arcWalls = cache.arcWalls;
  arcWalls.length = 0;
  let obsN = 0;
  const obsR = cache.obsR;
  const obsC = cache.obsC;
  const obsId = cache.obsId;
  const obsKind = cache.obsKind;

  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!p || (typeof p.currentHp === 'number' && p.currentHp <= 0)) continue;
    const gr = Math.round(p.row);
    const gc = Math.round(p.col);
    if (Math.abs(p.row - gr) > 0.05 || Math.abs(p.col - gc) > 0.05) {
      hasFrac = true;
      fracPieces.push(p);
    } else if (gr >= 0 && gr < 10 && gc >= 0 && gc < 10) {
      occ[gr * 10 + gc] = p;
    }
    if (obsN < 128) {
      obsR[obsN] = p.row;
      obsC[obsN] = p.col;
      obsId[obsN] = p.id | 0;
      obsKind[obsN] = 0;
      obsN++;
    }
  }
  cache.hasFractionalPiece = hasFrac;

  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (!w || (w.duration !== undefined && w.duration <= 0)) continue;
    if (w.type === 'glacialArc' && Array.isArray(w.points)) {
      cache.hasFractionalPiece = true;
      arcWalls.push(w);
      continue;
    }
    const gr = Math.round(w.row);
    const gc = Math.round(w.col);
    if (gr >= 0 && gr < 10 && gc >= 0 && gc < 10) {
      blk[gr * 10 + gc] |= 1;
    }
    if (obsN < 128) {
      obsR[obsN] = w.row;
      obsC[obsN] = w.col;
      obsId[obsN] = -2147483648;
      obsKind[obsN] = 1;
      obsN++;
    }
  }
  for (let i = 0; i < voids.length; i++) {
    const v = voids[i];
    if (!v) continue;
    const gr = Math.round(v.row);
    const gc = Math.round(v.col);
    if (gr >= 0 && gr < 10 && gc >= 0 && gc < 10) {
      blk[gr * 10 + gc] |= 2;
    }
    if (obsN < 128) {
      obsR[obsN] = v.row;
      obsC[obsN] = v.col;
      obsId[obsN] = -2147483648;
      obsKind[obsN] = 1;
      obsN++;
    }
  }
  for (let i = 0; i < terrains.length; i++) {
    const t = terrains[i];
    if (!t || t.type !== 'crater') continue;
    const gr = Math.round(t.row);
    const gc = Math.round(t.col);
    if (gr >= 0 && gr < 10 && gc >= 0 && gc < 10) {
      blk[gr * 10 + gc] |= 4;
    }
    if (obsN < 128) {
      obsR[obsN] = t.row;
      obsC[obsN] = t.col;
      obsId[obsN] = -2147483648;
      obsKind[obsN] = 2;
      obsN++;
    }
  }
  cache.obsCount = obsN;

  return cache;
}

/**
 * Memoizes a stat getter result per (statName, pieceId, opponentId) keyed on
 * the lightweight monotonically increasing revision counter `gs._rev`.
 * Avoids expensive full-state signature hashing on every stat read.
 */
export function getCachedStat(gs, statName, piece, opponent, computeFn) {
  if (!gs || !piece || piece.id == null) return computeFn();
  // Only cache when piece belongs to the active rules state revision
  if (gs._rev === undefined) return computeFn();
  const cache = getStateCache(gs);
  if (!cache) return computeFn();
  const rev = gs._rev;
  if (cache.statSig !== rev) {
    cache.statSig = rev;
    cache.statCache.clear();
  }
  const oppId = opponent?.id ?? -1;
  const key = `${statName}:${piece.id}:${oppId}`;
  const hit = cache.statCache.get(key);
  if (hit !== undefined) return hit;
  const value = computeFn();
  cache.statCache.set(key, value);
  return value;
}
