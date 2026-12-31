import { allocateSimulationGrid } from './spatial.js';

// SECTION: RENDER STATE KEYS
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
  'reapersTollAnimations',
  'reignOfFireAnimations',
  'frostArrowAnimations',
  'frostShowerAnimations',
  'guardianAnimations',
  'chainOfDeathAnimations',
  'glacialBoltAnimations',
  'chiOrbAnimations',
  'counterStanceAnimations',
  'counterReflectAnimations',
  'wallAnimations',
  'iceShardsAnimations',
  'wispAnimations',
  'shatterstrikeAnimations',
  'obsidianPillarAnimations',
  'magmaBoltAnimations',
  'avalancheChargeAnimations',
  'fireOrbAnimations',
  'fireStormAnimations',
  'groundStompAnimations',
  'ventAnimations',
  'shieldBreakAnimations',
  'shrineArcs',
  'knownBlizzardStorms',
  'dyingBlizzardStorms',
  'screenshake',
  'dyingPieces',
  'movePulses',
  'lastMoveIndicator',
  'flashEffects',
  'groundEffectParticles',
  'siphonParticles',
  'shrineParticles',
  'messageHistory'
]);

const RENDER_STATE_KEY_SET = new Set(RENDER_STATE_KEYS);

export function isRenderStateKey(key) {
  return RENDER_STATE_KEY_SET.has(key);
}

// SECTION: RENDER STATE FACTORY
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
    reapersTollAnimations: [],
    reignOfFireAnimations: [],
    frostArrowAnimations: [],
    frostShowerAnimations: [],
    guardianAnimations: [],
    chainOfDeathAnimations: [],
    glacialBoltAnimations: [],
    chiOrbAnimations: [],
    counterStanceAnimations: [],
    counterReflectAnimations: [],
    wallAnimations: [],
    iceShardsAnimations: [],
    wispAnimations: [],
    shatterstrikeAnimations: [],
    obsidianPillarAnimations: [],
    magmaBoltAnimations: [],
    avalancheChargeAnimations: [],
    fireOrbAnimations: [],
    fireStormAnimations: [],
    groundStompAnimations: [],
    ventAnimations: [],
    shieldBreakAnimations: [],
    shrineArcs: [],
    knownBlizzardStorms: [],
    dyingBlizzardStorms: [],
    screenshake: null,
    dyingPieces: [],
    movePulses: [],
    lastMoveIndicator: null,
    flashEffects: [],
    groundEffectParticles: [],
    siphonParticles: [],
    shrineParticles: [],
    messageHistory: []
  };
}

// SECTION: STRIP RENDER STATE
export function stripRenderState(gs) {
  if (!gs || typeof gs !== 'object') return gs;
  for (let i = 0; i < RENDER_STATE_KEYS.length; i++) {
    const key = RENDER_STATE_KEYS[i];
    if (key in gs) delete gs[key];
  }
  return gs;
}

// SECTION: WEAKMAP STATE CACHE
const STATE_CACHE_MAP = new WeakMap();

function createEmptyCache(moves = new Map()) {
  return {
    boardVersion: 0,
    statVersion: 0,
    voronoiDirty: true,
    spatialSig: '',
    occGrid: null,
    indexedPieces: null,
    blockerGrid: null,
    obsCount: 0,
    obsOverflow: false,
    obsR: null,
    obsC: null,
    obsId: null,
    obsKind: null,
    hasFractionalPiece: false,
    fractionalPieces: [],
    arcWalls: [],
    // getValidMoves compares this numeric feature bitmask before using entries.
    globalMoveSig: -1,
    losCache: null,
    moveCache: moves,
    movesShared: false,
    moveSig: '',
    statSig: '',
    statCache: null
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

// Only for discarded, private search states. Shared move entries may
// still be in use by siblings, so detach the cache without clearing it.
export function releaseSearchCache(gs) {
  if (gs?.searchMode) STATE_CACHE_MAP.delete(gs);
}

export const SHARED_MOVE_CACHE_MAX = 4096;

let activeSharedMoveCache = null;

export function setActiveSharedMoveCache(cache) {
  const prev = activeSharedMoveCache;
  activeSharedMoveCache = cache || null;
  return prev;
}

export function getActiveSharedMoveCache() {
  return activeSharedMoveCache;
}

export function sharedMoveCacheSet(cache, key, moves) {
  if (!cache) return;
  if (cache.size >= SHARED_MOVE_CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, moves);
}

// Search leaves often never request moves. Share immutable entries until
// either branch needs to write. There are no references to ancestor boards.
export function inheritMoveCache(source, target) {
  const parent = STATE_CACHE_MAP.get(source);
  if (!parent || (!parent.sharedMoveCache && !parent.moveCache.size)) return;
  let child = STATE_CACHE_MAP.get(target);
  if (!child) {
    child = createEmptyCache(parent.moveCache.size ? parent.moveCache : undefined);
    STATE_CACHE_MAP.set(target, child);
  }
  if (parent.sharedMoveCache) child.sharedMoveCache = parent.sharedMoveCache;
  if (!parent.moveCache.size) return;
  child.globalMoveSig = parent.globalMoveSig;
  child.moveCache = parent.moveCache;
  child.movesShared = parent.movesShared = true;
}

export function writableMoves(cache, clear = false) {
  if (cache.movesShared) {
    cache.moveCache = clear ? new Map() : new Map(cache.moveCache);
    cache.movesShared = false;
  } else if (clear) cache.moveCache.clear();
  return cache.moveCache;
}

export function bumpRev(gs) {
  if (!gs || typeof gs !== 'object') return 0;
  const next = ((gs._rev || 0) + 1) | 0;
  gs._rev = next;
  return next;
}

// SECTION: VERSION INVALIDATION
export function bumpBoardVersion(gs) {
  const cache = getStateCache(gs);
  if (!cache) return 0;
  bumpRev(gs);
  cache.boardVersion += 1;
  cache.spatialSig = '';
  cache.losCache?.clear();
  cache.voronoiDirty = true;
  if (typeof gs === 'object') {
    gs._voronoiDirty = true;
  }
  return cache.boardVersion;
}

export function invalidateStatCache(gs) {
  const cache = getStateCache(gs);
  if (!cache) return 0;
  bumpRev(gs);
  cache.statVersion += 1;
  cache.statSig = '';
  cache.statCache?.clear();
  return cache.statVersion;
}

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

// SECTION: SPATIAL GRID
export function ensureSpatialGrid(gs) {
  const cache = getStateCache(gs);
  if (!cache) return null;

  const pieces = gs.pieces || [];
  const walls = gs.glacialWalls || [];
  const voids = gs.voidSquares || [];
  const terrains = gs.specialTerrains || [];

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
    if (w.type === 'glacialArc' && Array.isArray(w.points)) {
      sig = (sig * 31 + w.points.length) | 0;
      for (let s = 0; s < w.points.length; s++) {
        const pt = w.points[s];
        if (!pt) continue;
        sig = (sig * 31 + Math.round((pt.row || 0) * 100)) | 0;
        sig = (sig * 31 + Math.round((pt.col || 0) * 100)) | 0;
      }
    }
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
  if (cache.spatialSig === sigKey && (gs.searchMode ? cache.indexedPieces === pieces : !cache.indexedPieces)) {
    return cache;
  }

  // Many search leaves are evaluated and discarded without querying movement.
  // Allocate their spatial buffers only on the first grid lookup.
  if (gs.searchMode) {
    const capacity = Math.min(128, pieces.length + walls.length + voids.length + terrains.length);
    if (!cache.indexedPieces || cache.obsR.length < capacity) allocateSimulationGrid(cache, capacity);
    cache.indexedPieces = pieces;
  } else if (!cache.occGrid || cache.indexedPieces) {
    cache.indexedPieces = null;
    cache.occGrid = new Array(100).fill(null);
    cache.blockerGrid = new Uint8Array(100);
    cache.obsR = new Float64Array(128);
    cache.obsC = new Float64Array(128);
    cache.obsId = new Int32Array(128);
    cache.obsKind = new Uint8Array(128);
  }
  cache.spatialSig = sigKey;
  cache.losCache?.clear();
  const occ = cache.occGrid;
  const blk = cache.blockerGrid;
  occ.fill(cache.indexedPieces ? 0 : null);
  blk.fill(0);
  let hasFrac = false;
  const fracPieces = cache.fractionalPieces;
  fracPieces.length = 0;
  const arcWalls = cache.arcWalls;
  arcWalls.length = 0;
  let obsN = 0;
  let obsOverflow = false;
  const obsCap = cache.obsR.length;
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
      occ[gr * 10 + gc] = cache.indexedPieces ? i + 1 : p;
    }
    if (obsN < obsCap) {
      obsR[obsN] = p.row;
      obsC[obsN] = p.col;
      obsId[obsN] = p.id | 0;
      obsKind[obsN] = 0;
      obsN++;
    } else {
      obsOverflow = true;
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
    if (obsN < obsCap) {
      obsR[obsN] = w.row;
      obsC[obsN] = w.col;
      obsId[obsN] = -2147483648;
      obsKind[obsN] = 1;
      obsN++;
    } else {
      obsOverflow = true;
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
    if (obsN < obsCap) {
      obsR[obsN] = v.row;
      obsC[obsN] = v.col;
      obsId[obsN] = -2147483648;
      obsKind[obsN] = 1;
      obsN++;
    } else {
      obsOverflow = true;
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
    if (obsN < obsCap) {
      obsR[obsN] = t.row;
      obsC[obsN] = t.col;
      obsId[obsN] = -2147483648;
      obsKind[obsN] = 2;
      obsN++;
    } else {
      obsOverflow = true;
    }
  }
  cache.obsCount = obsN;
  cache.obsOverflow = obsOverflow;

  return cache;
}

// SECTION: CACHED STAT ACCESSOR
export function getCachedStat(gs, statName, piece, opponent, computeFn) {
  if (!gs || !piece || piece.id === null || piece.id === undefined) return computeFn();
  if (gs._rev === undefined) return computeFn();
  const cache = getStateCache(gs);
  if (!cache) return computeFn();
  const rev = gs._rev;
  if (cache.statSig !== rev) {
    cache.statSig = rev;
    cache.statCache?.clear();
  }
  const oppId = opponent?.id ?? -1;
  const key = `${statName}:${piece.id}:${oppId}`;
  cache.statCache ??= new Map();
  const hit = cache.statCache.get(key);
  if (hit !== undefined) return hit;
  const value = computeFn();
  cache.statCache.set(key, value);
  return value;
}
