// SECTION: IMPORTS
import * as C from './constants.js';

// SECTION: SERIALIZABLE ARRAY FIELDS
const ARRAY_FIELDS = [
  'territoryTrails', 'voidSquares', 'elementalCores', 'fateLinks', 'moltenTethers',
  'TheReapersTolls', 'reignOfFires', 'frostfallBlessings',
  'glacialFractureZones', 'blizzardStorms', 'spikeRains', 'wallPoints',
  'pendingCaptures', 'glacialWalls', 'markedPieces', 'unstableGrounds',
  'specialTerrains', 'shields', 'temporaryBoosts', 'debuffs',
  'voidScarSquares', 'deathMeteors', 'shatterstrikeSteals', 'counterStances'
];

// SECTION: SERIALIZE
export function serializeGameStatePayload(gs, { maxEvents = 20 } = {}) {
  if (!gs) return null;

  const trimmedPieces = (gs.pieces || []).map((piece) => {
    if (!piece) return piece;
    const { name: _name, description: _description, lore: _lore, ...rest } = piece;
    if (piece.ability) {
      const { description: _abilityDescription, ...ability } = piece.ability;
      rest.ability = ability;
    }
    return rest;
  });

  let abilityContext = null;
  if (gs.abilityContext) {
    const { piece, ...restCtx } = gs.abilityContext;
    abilityContext = {
      ...restCtx,
      piece: piece?.id !== null && piece?.id !== undefined ? { id: piece.id } : null
    };
  }

  return JSON.stringify({
    battleFormat: gs.battleFormat,
    pieces: trimmedPieces,
    pieceIdCounter: gs.pieceIdCounter,
    turnCount: gs.turnCount,
    currentTurn: gs.currentTurn,
    currentState: gs.currentState,
    events: (gs.events || []).slice(-maxEvents),
    selectedPiece: gs.selectedPiece?.id !== null && gs.selectedPiece?.id !== undefined ? { id: gs.selectedPiece.id } : null,
    snowTerritory: Array.from(gs.snowTerritory || []),
    ashTerritory: Array.from(gs.ashTerritory || []),
    territoryTrails: gs.territoryTrails || [],
    territoryCaptureTurn: gs.territoryCaptureTurn || {},
    voidSquares: gs.voidSquares || [],
    elementalCores: gs.elementalCores || [],
    fateLinks: gs.fateLinks || [],
    moltenTethers: gs.moltenTethers || [],
    TheReapersTolls: gs.TheReapersTolls || [],
    reignOfFires: gs.reignOfFires || [],
    frostfallBlessings: gs.frostfallBlessings || [],
    glacialFractureZones: gs.glacialFractureZones || [],
    blizzardStorms: gs.blizzardStorms || [],
    spikeRains: gs.spikeRains || [],
    wallPoints: gs.wallPoints || [],
    pendingCaptures: gs.pendingCaptures || [],
    timers: gs.timers || { snow: 600, ash: 600 },
    gameOver: !!gs.gameOver,
    winner: gs.winner || null,
    shrineChargeLevel: gs.shrineChargeLevel || 0,
    shrineIsOverloaded: !!gs.shrineIsOverloaded,
    glacialWalls: gs.glacialWalls || [],
    markedPieces: (gs.markedPieces || []).map((item) => (
      item?.target ? { ...item, target: undefined } : item
    )),
    unstableGrounds: (gs.unstableGrounds || []).filter(Boolean).map((ground) => ({
      ...ground,
      creator: typeof ground.creator === 'object' && ground.creator !== null
        ? ground.creator.id
        : ground.creator
    })),
    specialTerrains: gs.specialTerrains || [],
    shields: (gs.shields || []).map((shield) => (
      shield?.piece ? { ...shield, piece: undefined } : shield
    )),
    temporaryBoosts: (gs.temporaryBoosts || []).map((boost) => (
      boost?.piece ? { ...boost, piece: undefined } : boost
    )),
    debuffs: (gs.debuffs || []).map((debuff) => (
      debuff?.piece ? { ...debuff, piece: undefined } : debuff
    )),
    abilityContext,
    factionPassives: gs.factionPassives || null,
    ascensionHolders: gs.ascensionHolders || null,
    rngCounter: gs.rngCounter || 0,
    pendingAscension: gs.pendingAscension || null,
    voidScarSquares: gs.voidScarSquares || [],
    deathMeteors: gs.deathMeteors || [],
    shatterstrikeSteals: gs.shatterstrikeSteals || [],
    counterStances: gs.counterStances || [],
    pendingHitAndRun: gs.pendingHitAndRun || null,
    trappedPiece: gs.trappedPiece ?? null,
    gameStarted: gs.gameStarted !== undefined ? gs.gameStarted : true,
    battleStartTime: gs.battleStartTime || null
  });
}

// SECTION: REHYDRATE
export function rehydrateGameStateObject(state) {
  if (!state) return state;

  state.pieces = state.pieces || [];
  state.events = state.events || [];
  for (const field of ARRAY_FIELDS) {
    state[field] = state[field] || [];
  }
  state.territoryCaptureTurn = state.territoryCaptureTurn || {};
  state.ascensionHolders = state.ascensionHolders || {};
  state.timers = state.timers || { snow: 600, ash: 600 };
  const fp = state.factionPassives && typeof state.factionPassives === 'object' ? state.factionPassives : {};
  state.factionPassives = {
    snow: {
      ascension: { ...(fp.snow?.ascension || {}) },
      territory: { ...(fp.snow?.territory || {}) }
    },
    ash: {
      ascension: { ...(fp.ash?.ascension || {}) },
      territory: { ...(fp.ash?.territory || {}) }
    }
  };
  state.rngCounter = state.rngCounter || 0;

  if (Array.isArray(state.snowTerritory)) state.snowTerritory = new Set(state.snowTerritory);
  else if (!(state.snowTerritory instanceof Set)) state.snowTerritory = new Set();

  if (Array.isArray(state.ashTerritory)) state.ashTerritory = new Set(state.ashTerritory);
  else if (!(state.ashTerritory instanceof Set)) state.ashTerritory = new Set();

  const pieceMap = new Map(state.pieces.filter(Boolean).map((piece) => [piece.id, piece]));
  if (!Number.isFinite(state.pieceIdCounter)) {
    let maxId = -1;
    pieceMap.forEach((_, id) => {
      if (typeof id === 'number' && Number.isFinite(id) && id > maxId) maxId = id;
    });
    state.pieceIdCounter = maxId + 1;
  }

  if (state.selectedPiece) {
    state.selectedPiece = (state.selectedPiece.id !== null && state.selectedPiece.id !== undefined)
      ? (pieceMap.get(state.selectedPiece.id) || null)
      : null;
  }
  if (state.abilityContext?.piece) {
    state.abilityContext.piece = (state.abilityContext.piece.id !== null && state.abilityContext.piece.id !== undefined)
      ? (pieceMap.get(state.abilityContext.piece.id) || null)
      : null;
  }

  const relink = (items, idField, objectField) => {
    for (const item of items) {
      if (item?.[idField] !== null && item?.[idField] !== undefined && pieceMap.has(item[idField])) {
        item[objectField] = pieceMap.get(item[idField]);
      }
    }
  };
  relink(state.shields, 'pieceId', 'piece');
  relink(state.temporaryBoosts, 'pieceId', 'piece');
  relink(state.debuffs, 'pieceId', 'piece');
  relink(state.markedPieces, 'targetId', 'target');

  for (const ground of state.unstableGrounds) {
    if (!ground) continue;
    const creatorId = typeof ground.creator === 'object' && ground.creator !== null
      ? ground.creator.id
      : ground.creator;
    if (creatorId !== null && creatorId !== undefined && pieceMap.has(creatorId)) {
      ground.creator = pieceMap.get(creatorId);
    }
  }

  for (const piece of state.pieces) {
    if (!piece?.key) continue;
    const definition = C.PIECE_TYPES[piece.key] || {};
    if (!piece.name) piece.name = definition.name || piece.key;
    if (!piece.description && definition.description) piece.description = definition.description;
    if (!piece.lore && definition.lore) piece.lore = definition.lore;
    if (piece.ability && definition.ability) {
      const abilityKey = piece.ability.key || definition.ability.key || definition.ability.name;
      piece.ability = {
        ...(C.ABILITIES[abilityKey] || {}),
        ...definition.ability,
        ...piece.ability
      };
    }
    if (piece.veteranAbility && definition.veteranAbility) {
      piece.veteranAbility = {
        ...definition.veteranAbility,
        ...piece.veteranAbility
      };
    }
  }

  return state;
}

// SECTION: PARSE AND REHYDRATE
export function parseAndRehydrateState(rawOrStr, { logError = false } = {}) {
  if (!rawOrStr) return null;
  try {
    const parsed = typeof rawOrStr === 'string' ? JSON.parse(rawOrStr) : rawOrStr;
    return rehydrateGameStateObject(parsed);
  } catch (err) {
    if (logError) console.error('Failed to parse game state:', err);
    return null;
  }
}
