import { isRenderStateKey } from './stateCache.js';

// Performs a high-performance deep clone of the game state for safe simulation using structuredClone.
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

    // Ensure territory sets are valid Set instances
    if (newState.snowTerritory) newState.snowTerritory = new Set(newState.snowTerritory);
    if (newState.ashTerritory) newState.ashTerritory = new Set(newState.ashTerritory);

    // Re-link pieces by ID post-cloning
    const pieceMap = new Map((newState.pieces || []).filter(Boolean).map(p => [p.id, p]));

    if (Array.isArray(newState.temporaryBoosts)) {
        newState.temporaryBoosts.forEach(b => {
            if (b.pieceId != null && pieceMap.has(b.pieceId)) b.piece = pieceMap.get(b.pieceId);
        });
    }
    if (Array.isArray(newState.debuffs)) {
        newState.debuffs.forEach(d => {
            if (d.pieceId != null && pieceMap.has(d.pieceId)) d.piece = pieceMap.get(d.pieceId);
        });
    }
    if (Array.isArray(newState.markedPieces)) {
        newState.markedPieces.forEach(m => {
            if (m.targetId != null && pieceMap.has(m.targetId)) m.target = pieceMap.get(m.targetId);
        });
    }
    if (Array.isArray(newState.shields)) {
        newState.shields.forEach(s => {
            if (s.pieceId != null && pieceMap.has(s.pieceId)) s.piece = pieceMap.get(s.pieceId);
        });
    }
    if (Array.isArray(newState.unstableGrounds)) {
        newState.unstableGrounds.forEach(g => {
            const creatorId = (typeof g.creator === 'object' && g.creator !== null) ? g.creator.id : g.creator;
            if (creatorId != null && pieceMap.has(creatorId)) {
                g.creator = pieceMap.get(creatorId);
            }
        });
    }

    return newState;
}

// High-speed lightweight state cloner specifically for search simulations (avoids structuredClone overhead)
// Never copies UI-only render state keys and enables quiet mode so emit/flash are skipped.
export function cloneStateForSimulation(gameState, { cloneAll = true } = {}) {
    if (!gameState) return gameState;
    const base = {};
    for (const key in gameState) {
        if (!Object.prototype.hasOwnProperty.call(gameState, key)) continue;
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

    if (!cloneAll) {
        return base;
    }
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
