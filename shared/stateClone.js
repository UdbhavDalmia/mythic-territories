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
  if (!(arr?.length > 0)) return [];
  const out = new Array(arr.length);
  for (let i = 0; i < arr.length; i++) out[i] = { ...arr[i] };
  return out;
}

// SECTION: SIMULATION CLONE (lightweight, no render state, quiet mode)
// Most effects reference only one or two units. Scan the short cloned
// roster backwards to preserve Map's last-ID-wins behavior without building it.
function clonedPiece(pieces, id) {
  for (let i = pieces.length - 1; i >= 0; i--) {
    if (pieces[i] && pieces[i].id === id) return pieces[i];
  }
}

export function cloneStateForSimulation(gameState, { cloneAll = true } = {}) {
  if (!gameState) return gameState;

  const srcPieces = gameState.pieces;
  const pLen = srcPieces ? srcPieces.length : 0;
  const pieces = new Array(pLen);
  for (let i = 0; i < pLen; i++) {
    const p = srcPieces[i];
    pieces[i] = p ? {
      ...p,
      ability: p.ability ? { ...p.ability } : undefined
    } : p;
    if (p?.overloadBoost && typeof p.overloadBoost === 'object') {
      pieces[i].overloadBoost = { ...p.overloadBoost };
    }
  }
  if (!cloneAll) return finishSimulationClone(gameState, { pieces, quiet: true, events: [] });

  let glacialWalls = [];
  if (gameState.glacialWalls?.length > 0) {
    const gwSrc = gameState.glacialWalls;
    const gwOut = new Array(gwSrc.length);
    for (let i = 0; i < gwSrc.length; i++) {
      const w = gwSrc[i];
      gwOut[i] = w && Array.isArray(w.points) ? { ...w, points: cloneObjArr(w.points) } : { ...w };
    }
    glacialWalls = gwOut;
  }

  // Build the common simulation fields together rather than copying each
  // mutable reference from the parent and then replacing it.
  const base = {
    pieces, quiet: true, events: [], glacialWalls,
    snowTerritory: gameState.snowTerritory ? new Set(gameState.snowTerritory) : new Set(),
    ashTerritory: gameState.ashTerritory ? new Set(gameState.ashTerritory) : new Set(),
    specialTerrains: cloneObjArr(gameState.specialTerrains),
    fateLinks: cloneObjArr(gameState.fateLinks),
    moltenTethers: cloneObjArr(gameState.moltenTethers),
    TheReapersTolls: cloneObjArr(gameState.TheReapersTolls),
    reignOfFires: cloneObjArr(gameState.reignOfFires),
    frostfallBlessings: cloneObjArr(gameState.frostfallBlessings),
    glacialFractureZones: cloneObjArr(gameState.glacialFractureZones),
    blizzardStorms: cloneObjArr(gameState.blizzardStorms),
    spikeRains: cloneObjArr(gameState.spikeRains),
    voidSquares: cloneObjArr(gameState.voidSquares),
    voidScarSquares: cloneObjArr(gameState.voidScarSquares),
    deathMeteors: cloneObjArr(gameState.deathMeteors),
    shatterstrikeSteals: cloneObjArr(gameState.shatterstrikeSteals),
    counterStances: cloneObjArr(gameState.counterStances),
    pendingCaptures: cloneObjArr(gameState.pendingCaptures),
    wallPoints: cloneObjArr(gameState.wallPoints),
    elementalCores: cloneObjArr(gameState.elementalCores),
    territoryTrails: [],
    territoryCaptureTurn: gameState.territoryCaptureTurn ? { ...gameState.territoryCaptureTurn } : {},
    ascensionHolders: gameState.ascensionHolders ? { ...gameState.ascensionHolders } : {},
    pendingAscension: gameState.pendingAscension ? { ...gameState.pendingAscension } : null,
    pendingHitAndRun: gameState.pendingHitAndRun ? { ...gameState.pendingHitAndRun } : null,
    selectedPiece: gameState.selectedPiece?.id !== null && gameState.selectedPiece?.id !== undefined ? (clonedPiece(pieces, gameState.selectedPiece.id) || null) : null,
    abilityContext: gameState.abilityContext
      ? {
          ...gameState.abilityContext,
          piece: gameState.abilityContext.piece?.id !== null && gameState.abilityContext.piece?.id !== undefined
            ? (clonedPiece(pieces, gameState.abilityContext.piece.id) || null)
            : gameState.abilityContext.piece
        }
      : null,
    unstableGrounds: gameState.unstableGrounds?.length > 0 ? gameState.unstableGrounds.map(g => {
      const creatorId = (typeof g.creator === 'object' && g.creator !== null) ? g.creator.id : g.creator;
      return {
        ...g,
        creator: (creatorId !== null && creatorId !== undefined) ? (clonedPiece(pieces, creatorId) ?? g.creator) : g.creator
      };
    }) : [],
    temporaryBoosts: gameState.temporaryBoosts?.length > 0 ? gameState.temporaryBoosts.map(b => ({
      ...b,
      piece: b.pieceId !== null && b.pieceId !== undefined ? clonedPiece(pieces, b.pieceId) : b.piece
    })) : [],
    debuffs: gameState.debuffs?.length > 0 ? gameState.debuffs.map(d => ({
      ...d,
      piece: d.pieceId !== null && d.pieceId !== undefined ? clonedPiece(pieces, d.pieceId) : d.piece
    })) : [],
    markedPieces: gameState.markedPieces?.length > 0 ? gameState.markedPieces.map(m => ({
      ...m,
      target: m.targetId !== null && m.targetId !== undefined ? clonedPiece(pieces, m.targetId) : m.target
    })) : [],
    shields: gameState.shields?.length > 0 ? gameState.shields.map(s => ({
      ...s,
      piece: s.pieceId !== null && s.pieceId !== undefined ? clonedPiece(pieces, s.pieceId) : s.piece
    })) : []
  };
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
  return finishSimulationClone(gameState, base);
}

function finishSimulationClone(gameState, base) {
  // Preserve custom rule fields, but omit derived geometry and rendering data.
  for (const key in gameState) {
    if (!Object.hasOwn(gameState, key)) continue;
    if (Object.hasOwn(base, key) || isRenderStateKey(key)) continue;
    if (key === 'voronoiData' || key === '_voronoiKey' || key === '_piecesKey') continue;
    base[key] = gameState[key];
  }
  inheritMoveCache(gameState, base);
  return base;
}
