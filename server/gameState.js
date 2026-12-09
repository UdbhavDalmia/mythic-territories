import * as C from '../shared/constants.js';

export function serializeGameState(gs) {
  if (!gs) return null;
  const trimmedPieces = (gs.pieces || []).map((piece) => {
    if (!piece) return piece;
    const { name, description, lore, ...rest } = piece;
    if (piece.ability) {
      const { description: abilityDescription, ...ability } = piece.ability;
      rest.ability = ability;
    }
    return rest;
  });

  return JSON.stringify({
    pieces: trimmedPieces,
    pieceIdCounter: gs.pieceIdCounter,
    turnCount: gs.turnCount,
    currentTurn: gs.currentTurn,
    currentState: gs.currentState,
    events: (gs.events || []).slice(-20),
    selectedPiece: gs.selectedPiece?.id != null ? { id: gs.selectedPiece.id } : null,
    snowTerritory: Array.from(gs.snowTerritory || []),
    ashTerritory: Array.from(gs.ashTerritory || []),
    territoryTrails: gs.territoryTrails || [],
    territoryCaptureTurn: gs.territoryCaptureTurn || {},
    voidSquares: gs.voidSquares || [],
    elementalCores: gs.elementalCores || [],
    fateLinks: gs.fateLinks || [],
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
      item.target ? { ...item, target: undefined } : item
    )),
    unstableGrounds: (gs.unstableGrounds || []).filter(Boolean).map((ground) => ({
      ...ground,
      creator: typeof ground.creator === 'object' && ground.creator !== null
        ? ground.creator.id
        : ground.creator
    })),
    specialTerrains: gs.specialTerrains || [],
    shields: (gs.shields || []).map((shield) => (
      shield.piece ? { ...shield, piece: undefined } : shield
    )),
    temporaryBoosts: (gs.temporaryBoosts || []).map((boost) => (
      boost.piece ? { ...boost, piece: undefined } : boost
    )),
    debuffs: (gs.debuffs || []).map((debuff) => (
      debuff.piece ? { ...debuff, piece: undefined } : debuff
    )),
    abilityContext: gs.abilityContext || null,
    factionPassives: gs.factionPassives || null,
    ascensionHolders: gs.ascensionHolders || null,
    rngCounter: gs.rngCounter || 0,
    pendingAscension: gs.pendingAscension || null,
    voidScarSquares: gs.voidScarSquares || [],
    deathMeteors: gs.deathMeteors || [],
    trappedPiece: gs.trappedPiece || null,
    gameStarted: gs.gameStarted !== undefined ? gs.gameStarted : true,
    battleStartTime: gs.battleStartTime || null
  });
}

export function parseGameState(raw) {
  if (!raw) return null;
  const state = typeof raw === 'string' ? JSON.parse(raw) : raw;
  state.pieces = state.pieces || [];
  state.events = state.events || [];

  const arrayFields = [
    'territoryTrails', 'voidSquares', 'elementalCores', 'fateLinks',
    'TheReapersTolls', 'reignOfFires', 'frostfallBlessings',
    'glacialFractureZones', 'blizzardStorms', 'spikeRains', 'wallPoints',
    'pendingCaptures', 'glacialWalls', 'markedPieces', 'unstableGrounds',
    'specialTerrains', 'shields', 'temporaryBoosts', 'debuffs',
    'voidScarSquares', 'deathMeteors'
  ];
  for (const field of arrayFields) state[field] = state[field] || [];
  state.territoryCaptureTurn = state.territoryCaptureTurn || {};
  state.ascensionHolders = state.ascensionHolders || {};
  state.rngCounter = state.rngCounter || 0;
  state.snowTerritory = new Set(state.snowTerritory || []);
  state.ashTerritory = new Set(state.ashTerritory || []);

  const pieces = new Map(state.pieces.filter(Boolean).map((piece) => [piece.id, piece]));
  if (state.selectedPiece?.id != null) {
    state.selectedPiece = pieces.get(state.selectedPiece.id) || null;
  }
  if (state.abilityContext?.piece?.id != null) {
    state.abilityContext.piece = pieces.get(state.abilityContext.piece.id) || null;
  }

  for (const piece of state.pieces) {
    if (!piece?.key) continue;
    const definition = C.PIECE_TYPES[piece.key] || {};
    piece.name = definition.name || piece.key;
    if (piece.ability && definition.ability) {
      const abilityKey = piece.ability.key || definition.ability.key || definition.ability.name;
      piece.ability = {
        ...(C.ABILITIES[abilityKey] || {}),
        ...definition.ability,
        ...piece.ability
      };
    }
    if (piece.veteranAbility && definition.veteranAbility) {
      piece.veteranAbility = { ...definition.veteranAbility, ...piece.veteranAbility };
    }
  }

  const relink = (items, idField, objectField) => {
    for (const item of items) {
      if (item?.[idField] != null) item[objectField] = pieces.get(item[idField]);
    }
  };
  relink(state.shields, 'pieceId', 'piece');
  relink(state.temporaryBoosts, 'pieceId', 'piece');
  relink(state.debuffs, 'pieceId', 'piece');
  relink(state.markedPieces, 'targetId', 'target');
  for (const ground of state.unstableGrounds) {
    const creatorId = typeof ground?.creator === 'object' ? ground.creator.id : ground?.creator;
    if (creatorId != null) ground.creator = pieces.get(creatorId) || creatorId;
  }

  return state;
}
