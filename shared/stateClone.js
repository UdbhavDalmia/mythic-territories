// SECTION: IMPORTS
import { isRenderStateKey } from './stateCache.js';

// SECTION: DEEP CLONE (structuredClone with JSON fallback)
export function deepClone(obj) {
  if (!obj) return obj;

  let newState;
  if (typeof structuredClone === 'function') {
    try {
      newState = structuredClone(obj);
    } catch (e) {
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
      if (id != null && pieceMap.has(id)) {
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
      const creatorId = (typeof g.creator === 'object' && g.creator !== null) ? g.creator.id : g.creator;
      if (creatorId != null && pieceMap.has(creatorId)) {
        g.creator = pieceMap.get(creatorId);
      }
    }
  }

  return newState;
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

  const pieces = (gameState.pieces || []).map(p => ({
    ...p,
    ability: p.ability ? { ...p.ability } : undefined
  }));
  base.pieces = pieces;
  base.quiet = true;
  base.events = [];

  if (!cloneAll) return base;

  const pieceMap = new Map(pieces.map(p => [p.id, p]));

  base.snowTerritory = gameState.snowTerritory ? new Set(gameState.snowTerritory) : new Set();
  base.ashTerritory = gameState.ashTerritory ? new Set(gameState.ashTerritory) : new Set();
  base.specialTerrains = gameState.specialTerrains ? gameState.specialTerrains.map(t => ({ ...t })) : [];
  base.glacialWalls = gameState.glacialWalls ? gameState.glacialWalls.map(w => ({ ...w })) : [];
  base.unstableGrounds = gameState.unstableGrounds ? gameState.unstableGrounds.map(g => {
    const creatorId = (typeof g.creator === 'object' && g.creator !== null) ? g.creator.id : g.creator;
    return {
      ...g,
      creator: (creatorId != null && pieceMap.has(creatorId)) ? pieceMap.get(creatorId) : g.creator
    };
  }) : [];
  base.temporaryBoosts = gameState.temporaryBoosts ? gameState.temporaryBoosts.map(b => ({
    ...b,
    piece: b.pieceId != null ? pieceMap.get(b.pieceId) : b.piece
  })) : [];
  base.debuffs = gameState.debuffs ? gameState.debuffs.map(d => ({
    ...d,
    piece: d.pieceId != null ? pieceMap.get(d.pieceId) : d.piece
  })) : [];
  base.markedPieces = gameState.markedPieces ? gameState.markedPieces.map(m => ({
    ...m,
    target: m.targetId != null ? pieceMap.get(m.targetId) : m.target
  })) : [];
  base.shields = gameState.shields ? gameState.shields.map(s => ({
    ...s,
    piece: s.pieceId != null ? pieceMap.get(s.pieceId) : s.piece
  })) : [];

  return base;
}
