// SECTION: IMPORTS
import { inheritMoveCache, isRenderStateKey } from './stateCache.js';

// SECTION: DEEP CLONE (structuredClone with JSON fallback)
export function deepClone(obj) {
  if (!obj) return obj;

  let newState;
  if (typeof structuredClone === 'function') {
    try {
      newState = structuredClone(obj);
    } catch {
      newState = JSON.parse(JSON.stringify(obj, (k, v) => (v instanceof Set ? Array.from(v) : v)));
    }
  } else {
    newState = JSON.parse(JSON.stringify(obj, (k, v) => (v instanceof Set ? Array.from(v) : v)));
  }

  // SECTION: TERRITORY SET REHYDRATION
  if (newState.snowTerritory) newState.snowTerritory = new Set(newState.snowTerritory);
  if (newState.ashTerritory) newState.ashTerritory = new Set(newState.ashTerritory);

  // SECTION: PIECE REFERENCE RE-LINKING
  const pieceMap = new Map((newState.pieces || []).filter(Boolean).map(p => [p.id, p]));

  const linkArray = (arr, idField, objField) => {
    if (!Array.isArray(arr)) return;
    for (let i = 0; i < arr.length; i++) {
      const item = arr[i];
      const id = item?.[idField];
      if (id !== null && id !== undefined && pieceMap.has(id)) {
        item[objField] = pieceMap.get(id);
      }
    }
  };

  linkArray(newState.temporaryBoosts, 'pieceId', 'piece');
  linkArray(newState.debuffs, 'pieceId', 'piece');
  linkArray(newState.markedPieces, 'targetId', 'target');
  linkArray(newState.shields, 'pieceId', 'piece');

  if (Array.isArray(newState.unstableGrounds)) {
    for (let i = 0; i < newState.unstableGrounds.length; i++) {
      const g = newState.unstableGrounds[i];
      if (!g) continue;
      const creatorId = (typeof g.creator === 'object' && g.creator !== null) ? g.creator.id : g.creator;
      if (creatorId !== null && creatorId !== undefined && pieceMap.has(creatorId)) {
        g.creator = pieceMap.get(creatorId);
      }
    }
  }

  return newState;
}

// Helper: clone arrays of shallow objects without allocating closures on empty arrays.
function cloneObjArr(arr) {
  if (!arr || arr.length === 0) return [];
  const out = new Array(arr.length);
  for (let i = 0; i < arr.length; i++) out[i] = { ...arr[i] };
  return out;
}

// SECTION: SIMULATION CLONE (lightweight, no render state, quiet mode)
export function cloneStateForSimulation(gameState, { cloneAll = true } = {}) {
  if (!gameState) return gameState;

  const base = {};
  const keys = Object.keys(gameState);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (isRenderStateKey(key)) continue;
    if (key === 'voronoiData' || key === '_voronoiKey' || key === '_piecesKey') continue;
    base[key] = gameState[key];
  }

  const srcPieces = gameState.pieces;
  const pLen = srcPieces ? srcPieces.length : 0;
  const pieces = new Array(pLen);
  for (let i = 0; i < pLen; i++) {
    const p = srcPieces[i];
    pieces[i] = p ? {
      ...p,
      ability: p.ability ? { ...p.ability } : undefined
    } : p;
  }
  base.pieces = pieces;
  base.quiet = true;
  base.events = [];
  inheritMoveCache(gameState, base);

  if (!cloneAll) return base;

  const needsPieceMap =
    (gameState.unstableGrounds?.length > 0) ||
    (gameState.temporaryBoosts?.length > 0) ||
    (gameState.debuffs?.length > 0) ||
    (gameState.markedPieces?.length > 0) ||
    (gameState.shields?.length > 0) ||
    (gameState.selectedPiece !== null && gameState.selectedPiece !== undefined) ||
    (gameState.abilityContext?.piece !== null && gameState.abilityContext?.piece !== undefined);

  let pieceMap = null;
  if (needsPieceMap) {
    pieceMap = new Map();
    for (let i = 0; i < pLen; i++) {
      const p = pieces[i];
      if (p) pieceMap.set(p.id, p);
    }
  }

  base.snowTerritory = gameState.snowTerritory ? new Set(gameState.snowTerritory) : new Set();
  base.ashTerritory = gameState.ashTerritory ? new Set(gameState.ashTerritory) : new Set();
  base.specialTerrains = gameState.specialTerrains?.length > 0 ? cloneObjArr(gameState.specialTerrains) : [];
  if (gameState.glacialWalls?.length > 0) {
    const gwSrc = gameState.glacialWalls;
    const gwOut = new Array(gwSrc.length);
    for (let i = 0; i < gwSrc.length; i++) {
      const w = gwSrc[i];
      gwOut[i] = w && Array.isArray(w.points) ? { ...w, points: cloneObjArr(w.points) } : { ...w };
    }
    base.glacialWalls = gwOut;
  } else {
    base.glacialWalls = [];
  }
  base.fateLinks = gameState.fateLinks?.length > 0 ? cloneObjArr(gameState.fateLinks) : [];
  base.moltenTethers = gameState.moltenTethers?.length > 0 ? cloneObjArr(gameState.moltenTethers) : [];
  base.TheReapersTolls = gameState.TheReapersTolls?.length > 0 ? cloneObjArr(gameState.TheReapersTolls) : [];
  base.reignOfFires = gameState.reignOfFires?.length > 0 ? cloneObjArr(gameState.reignOfFires) : [];
  base.frostfallBlessings = gameState.frostfallBlessings?.length > 0 ? cloneObjArr(gameState.frostfallBlessings) : [];
  base.glacialFractureZones = gameState.glacialFractureZones?.length > 0 ? cloneObjArr(gameState.glacialFractureZones) : [];
  base.blizzardStorms = gameState.blizzardStorms?.length > 0 ? cloneObjArr(gameState.blizzardStorms) : [];
  base.spikeRains = gameState.spikeRains?.length > 0 ? cloneObjArr(gameState.spikeRains) : [];
  base.voidSquares = gameState.voidSquares?.length > 0 ? cloneObjArr(gameState.voidSquares) : [];
  base.voidScarSquares = gameState.voidScarSquares?.length > 0 ? cloneObjArr(gameState.voidScarSquares) : [];
  base.deathMeteors = gameState.deathMeteors?.length > 0 ? cloneObjArr(gameState.deathMeteors) : [];
  base.shatterstrikeSteals = gameState.shatterstrikeSteals?.length > 0 ? cloneObjArr(gameState.shatterstrikeSteals) : [];
  base.counterStances = gameState.counterStances?.length > 0 ? cloneObjArr(gameState.counterStances) : [];
  base.pendingCaptures = gameState.pendingCaptures?.length > 0 ? cloneObjArr(gameState.pendingCaptures) : [];
  base.wallPoints = gameState.wallPoints?.length > 0 ? cloneObjArr(gameState.wallPoints) : [];
  base.elementalCores = gameState.elementalCores?.length > 0 ? cloneObjArr(gameState.elementalCores) : [];
  base.territoryTrails = [];
  base.territoryCaptureTurn = gameState.territoryCaptureTurn ? { ...gameState.territoryCaptureTurn } : {};
  base.ascensionHolders = gameState.ascensionHolders ? { ...gameState.ascensionHolders } : {};
  base.pendingAscension = gameState.pendingAscension ? { ...gameState.pendingAscension } : null;
  base.pendingHitAndRun = gameState.pendingHitAndRun ? { ...gameState.pendingHitAndRun } : null;
  base.selectedPiece = gameState.selectedPiece?.id !== null && gameState.selectedPiece?.id !== undefined ? (pieceMap.get(gameState.selectedPiece.id) || null) : null;
  base.abilityContext = gameState.abilityContext
    ? {
        ...gameState.abilityContext,
        piece: gameState.abilityContext.piece?.id !== null && gameState.abilityContext.piece?.id !== undefined
          ? (pieceMap.get(gameState.abilityContext.piece.id) || null)
          : gameState.abilityContext.piece
      }
    : null;
  if (gameState.factionPassives) {
    base.factionPassives = {
      snow: {
        ascension: { ...(gameState.factionPassives.snow?.ascension || {}) },
        territory: { ...(gameState.factionPassives.snow?.territory || {}) }
      },
      ash: {
        ascension: { ...(gameState.factionPassives.ash?.ascension || {}) },
        territory: { ...(gameState.factionPassives.ash?.territory || {}) }
      }
    };
  }
  base.unstableGrounds = gameState.unstableGrounds?.length > 0 ? gameState.unstableGrounds.map(g => {
    const creatorId = (typeof g.creator === 'object' && g.creator !== null) ? g.creator.id : g.creator;
    return {
      ...g,
      creator: (creatorId !== null && creatorId !== undefined && pieceMap.has(creatorId)) ? pieceMap.get(creatorId) : g.creator
    };
  }) : [];
  base.temporaryBoosts = gameState.temporaryBoosts?.length > 0 ? gameState.temporaryBoosts.map(b => ({
    ...b,
    piece: b.pieceId !== null && b.pieceId !== undefined ? pieceMap.get(b.pieceId) : b.piece
  })) : [];
  base.debuffs = gameState.debuffs?.length > 0 ? gameState.debuffs.map(d => ({
    ...d,
    piece: d.pieceId !== null && d.pieceId !== undefined ? pieceMap.get(d.pieceId) : d.piece
  })) : [];
  base.markedPieces = gameState.markedPieces?.length > 0 ? gameState.markedPieces.map(m => ({
    ...m,
    target: m.targetId !== null && m.targetId !== undefined ? pieceMap.get(m.targetId) : m.target
  })) : [];
  base.shields = gameState.shields?.length > 0 ? gameState.shields.map(s => ({
    ...s,
    piece: s.pieceId !== null && s.pieceId !== undefined ? pieceMap.get(s.pieceId) : s.piece
  })) : [];

  return base;
}
