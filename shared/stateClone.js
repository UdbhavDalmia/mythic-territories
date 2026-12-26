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
      const creatorId = (typeof g.creator === 'object' && g.creator !== null) ? g.creator.id : g.creator;
      if (creatorId !== null && creatorId !== undefined && pieceMap.has(creatorId)) {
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

  const pieces = (gameState.pieces || []).map(p => (p ? {
    ...p,
    ability: p.ability ? { ...p.ability } : undefined,
    veteranAbility: p.veteranAbility ? { ...p.veteranAbility } : undefined
  } : p));
  base.pieces = pieces;
  base.quiet = true;
  base.events = [];
  inheritMoveCache(gameState, base);

  if (!cloneAll) return base;

  const pieceMap = new Map(pieces.filter(Boolean).map(p => [p.id, p]));

  base.snowTerritory = gameState.snowTerritory ? new Set(gameState.snowTerritory) : new Set();
  base.ashTerritory = gameState.ashTerritory ? new Set(gameState.ashTerritory) : new Set();
  base.specialTerrains = gameState.specialTerrains ? gameState.specialTerrains.map(t => ({ ...t })) : [];
  base.glacialWalls = gameState.glacialWalls ? gameState.glacialWalls.map(w => (
    w && Array.isArray(w.points) ? { ...w, points: w.points.map(pt => ({ ...pt })) } : { ...w }
  )) : [];
  base.fateLinks = gameState.fateLinks ? gameState.fateLinks.map(f => ({ ...f })) : [];
  base.moltenTethers = gameState.moltenTethers ? gameState.moltenTethers.map(m => ({ ...m })) : [];
  base.TheReapersTolls = gameState.TheReapersTolls ? gameState.TheReapersTolls.map(r => ({ ...r })) : [];
  base.reignOfFires = gameState.reignOfFires ? gameState.reignOfFires.map(r => ({ ...r })) : [];
  base.frostfallBlessings = gameState.frostfallBlessings ? gameState.frostfallBlessings.map(b => ({ ...b })) : [];
  base.glacialFractureZones = gameState.glacialFractureZones ? gameState.glacialFractureZones.map(z => ({ ...z })) : [];
  base.blizzardStorms = gameState.blizzardStorms ? gameState.blizzardStorms.map(s => ({ ...s })) : [];
  base.spikeRains = gameState.spikeRains ? gameState.spikeRains.map(s => ({ ...s })) : [];
  base.voidSquares = gameState.voidSquares ? gameState.voidSquares.map(v => ({ ...v })) : [];
  base.voidScarSquares = gameState.voidScarSquares ? gameState.voidScarSquares.map(v => ({ ...v })) : [];
  base.deathMeteors = gameState.deathMeteors ? gameState.deathMeteors.map(m => ({ ...m })) : [];
  base.shatterstrikeSteals = gameState.shatterstrikeSteals ? gameState.shatterstrikeSteals.map(s => ({ ...s })) : [];
  base.counterStances = gameState.counterStances ? gameState.counterStances.map(c => ({ ...c })) : [];
  base.pendingCaptures = gameState.pendingCaptures ? gameState.pendingCaptures.map(c => ({ ...c })) : [];
  base.wallPoints = gameState.wallPoints ? gameState.wallPoints.map(pt => ({ ...pt })) : [];
  base.elementalCores = gameState.elementalCores ? gameState.elementalCores.map(e => ({ ...e })) : [];
  base.territoryTrails = gameState.territoryTrails ? gameState.territoryTrails.slice() : [];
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
  base.unstableGrounds = gameState.unstableGrounds ? gameState.unstableGrounds.map(g => {
    const creatorId = (typeof g.creator === 'object' && g.creator !== null) ? g.creator.id : g.creator;
    return {
      ...g,
      creator: (creatorId !== null && creatorId !== undefined && pieceMap.has(creatorId)) ? pieceMap.get(creatorId) : g.creator
    };
  }) : [];
  base.temporaryBoosts = gameState.temporaryBoosts ? gameState.temporaryBoosts.map(b => ({
    ...b,
    piece: b.pieceId !== null && b.pieceId !== undefined ? pieceMap.get(b.pieceId) : b.piece
  })) : [];
  base.debuffs = gameState.debuffs ? gameState.debuffs.map(d => ({
    ...d,
    piece: d.pieceId !== null && d.pieceId !== undefined ? pieceMap.get(d.pieceId) : d.piece
  })) : [];
  base.markedPieces = gameState.markedPieces ? gameState.markedPieces.map(m => ({
    ...m,
    target: m.targetId !== null && m.targetId !== undefined ? pieceMap.get(m.targetId) : m.target
  })) : [];
  base.shields = gameState.shields ? gameState.shields.map(s => ({
    ...s,
    piece: s.pieceId !== null && s.pieceId !== undefined ? pieceMap.get(s.pieceId) : s.piece
  })) : [];

  return base;
}
