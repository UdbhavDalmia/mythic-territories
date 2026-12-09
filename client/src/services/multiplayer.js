let firestoreDepsPromise = null;
let cachedTimestamp = null;

export async function getFirestoreDeps() {
  if (!firestoreDepsPromise) {
    firestoreDepsPromise = (async () => {
      const [firestore, { getDb, getAuthUser }] = await Promise.all([
        import('firebase/firestore'),
        import('./firebase.js')
      ]);
      const db = await getDb();
      cachedTimestamp = firestore.Timestamp;
      return {
        db,
        getAuthUser,
        ...firestore
      };
    })();
  }
  return firestoreDepsPromise;
}
import * as Logic from '@shared/logic.js';
import * as C from '@shared/constants.js';
import * as E from '@shared/utils.js';
import {
  REALM_WORDS,
  INACTIVITY_TIMEOUT_MS,
  LOBBY_WAIT_TIMEOUT_MS,
  generateRoomCode,
  formatRoomCodeInput,
  isValidRoomCode,
  getOrCreatePlayerId,
  getPlayerId,
  saveActiveSession,
  getActiveSession,
  clearActiveSession
} from './roomCode.js';
export {
  REALM_WORDS,
  INACTIVITY_TIMEOUT_MS,
  LOBBY_WAIT_TIMEOUT_MS,
  generateRoomCode,
  formatRoomCodeInput,
  isValidRoomCode,
  getOrCreatePlayerId,
  getPlayerId,
  saveActiveSession,
  getActiveSession,
  clearActiveSession
};

// Automated TTL (Time-To-Live) generator for native Cloud Firestore retention policies
export const getRoomTtl = (status = 'WAITING') => {
  const now = Date.now();
  const ts = cachedTimestamp;
  if (ts) {
    if (status === 'DISBANDED') return ts.fromMillis(now + 60 * 60 * 1000); // 1 hour for disbanded rooms
    if (status === 'FINISHED') return ts.fromMillis(now + 2 * 60 * 60 * 1000); // 2 hours for finished games
    if (status === 'PLAYING') return ts.fromMillis(now + 6 * 60 * 60 * 1000); // 6 hours for active games
    return ts.fromMillis(now + 24 * 60 * 60 * 1000); // 24 hours for waiting rooms
  }
  if (status === 'DISBANDED') return new Date(now + 60 * 60 * 1000);
  if (status === 'FINISHED') return new Date(now + 2 * 60 * 60 * 1000);
  if (status === 'PLAYING') return new Date(now + 6 * 60 * 60 * 1000);
  return new Date(now + 24 * 60 * 60 * 1000);
};

// Serialize GameState to JSON string for Firestore (bypassing Firestore nested-array restrictions)
export const serializeGameState = (gs) => {
  if (!gs) return null;
  const { images, boardImgs, ...rest } = gs;
  return JSON.stringify(rest, (key, value) => {
    if (value instanceof Set) return Array.from(value);
    return value;
  });
};

// Serialize only mutable gameplay delta to JSON string for Firestore turn sync
export const serializeDelta = (gs) => {
  if (!gs) return null;
  const trimmedPieces = (gs.pieces || []).map(p => {
    if (!p) return p;
    const { name, description, lore, ...rest } = p;
    if (p.ability) {
      const { description: _abDesc, ...abRest } = p.ability;
      rest.ability = abRest;
    }
    return rest;
  });
  const delta = {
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
    markedPieces: (gs.markedPieces || []).map(m => (m.target ? { ...m, target: undefined } : m)),
    unstableGrounds: (gs.unstableGrounds || []).filter(Boolean).map(g => ({
      ...g,
      creator: (typeof g.creator === 'object' && g.creator !== null) ? g.creator.id : g.creator
    })),
    specialTerrains: gs.specialTerrains || [],
    shields: (gs.shields || []).map(s => (s.piece ? { ...s, piece: undefined } : s)),
    temporaryBoosts: (gs.temporaryBoosts || []).map(b => (b.piece ? { ...b, piece: undefined } : b)),
    debuffs: (gs.debuffs || []).map(d => (d.piece ? { ...d, piece: undefined } : d)),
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
  };
  return JSON.stringify(delta);
};

// Rehydrate GameState when loaded from Firestore (re-linking Sets and ability functions)
export function rehydrateGameState(state) {
  if (!state) return state;

  state.pieces = state.pieces || [];
  state.events = state.events || [];
  state.territoryTrails = state.territoryTrails || [];
  state.territoryCaptureTurn = state.territoryCaptureTurn || {};
  state.voidSquares = state.voidSquares || [];
  state.elementalCores = state.elementalCores || [];
  state.fateLinks = state.fateLinks || [];
  state.TheReapersTolls = state.TheReapersTolls || [];
  state.reignOfFires = state.reignOfFires || [];
  state.frostfallBlessings = state.frostfallBlessings || [];
  state.glacialFractureZones = state.glacialFractureZones || [];
  state.blizzardStorms = state.blizzardStorms || [];
  state.spikeRains = state.spikeRains || [];
  state.wallPoints = state.wallPoints || [];
  state.pendingCaptures = state.pendingCaptures || [];
  state.glacialWalls = state.glacialWalls || [];
  state.markedPieces = state.markedPieces || [];
  state.unstableGrounds = state.unstableGrounds || [];
  state.specialTerrains = state.specialTerrains || [];
  state.shields = state.shields || [];
  state.temporaryBoosts = state.temporaryBoosts || [];
  state.debuffs = state.debuffs || [];
  state.voidScarSquares = state.voidScarSquares || [];
  state.deathMeteors = state.deathMeteors || [];
  state.ascensionHolders = state.ascensionHolders || {};
  state.rngCounter = state.rngCounter || 0;

  if (Array.isArray(state.snowTerritory)) state.snowTerritory = new Set(state.snowTerritory);
  else if (!state.snowTerritory) state.snowTerritory = new Set();

  if (Array.isArray(state.ashTerritory)) state.ashTerritory = new Set(state.ashTerritory);
  else if (!state.ashTerritory) state.ashTerritory = new Set();

  const pieceMap = new Map((state.pieces || []).filter(Boolean).map(p => [p.id, p]));
  if (state.pieceIdCounter === undefined) {
    let maxId = -1;
    pieceMap.forEach((_, id) => {
      if (typeof id === 'number' && id > maxId) maxId = id;
    });
    state.pieceIdCounter = maxId + 1;
  }

  if (state.selectedPiece && state.selectedPiece.id != null && pieceMap.has(state.selectedPiece.id)) {
    state.selectedPiece = pieceMap.get(state.selectedPiece.id);
  }
  if (state.abilityContext?.piece && state.abilityContext.piece.id != null && pieceMap.has(state.abilityContext.piece.id)) {
    state.abilityContext.piece = pieceMap.get(state.abilityContext.piece.id);
  }
  if (Array.isArray(state.shields)) {
    state.shields.forEach(s => {
      if (s && s.pieceId != null && pieceMap.has(s.pieceId)) s.piece = pieceMap.get(s.pieceId);
    });
  }
  if (Array.isArray(state.temporaryBoosts)) {
    state.temporaryBoosts.forEach(b => {
      if (b && b.pieceId != null && pieceMap.has(b.pieceId)) b.piece = pieceMap.get(b.pieceId);
    });
  }
  if (Array.isArray(state.debuffs)) {
    state.debuffs.forEach(d => {
      if (d && d.pieceId != null && pieceMap.has(d.pieceId)) d.piece = pieceMap.get(d.pieceId);
    });
  }
  if (Array.isArray(state.markedPieces)) {
    state.markedPieces.forEach(m => {
      if (m && m.targetId != null && pieceMap.has(m.targetId)) m.target = pieceMap.get(m.targetId);
    });
  }
  if (Array.isArray(state.unstableGrounds)) {
    state.unstableGrounds.forEach(g => {
      const creatorId = (typeof g.creator === 'object' && g.creator !== null) ? g.creator.id : g.creator;
      if (creatorId != null && pieceMap.has(creatorId)) {
        g.creator = pieceMap.get(creatorId);
      }
    });
  }

  if (Array.isArray(state.pieces)) {
    for (const piece of state.pieces) {
      if (!piece || !piece.key) continue;
      const properties = C.PIECE_TYPES[piece.key] || {};
      if (!piece.name) piece.name = properties.name || piece.key;
      if (piece.ability && properties.ability) {
        const abilityKey = piece.ability.key || properties.ability.key || properties.ability.name;
        const baseAbility = C.ABILITIES[abilityKey] || {};
        piece.ability = {
          ...baseAbility,
          ...properties.ability,
          ...piece.ability
        };
      }
      if (piece.veteranAbility && properties.veteranAbility) {
        piece.veteranAbility = {
          ...properties.veteranAbility,
          ...piece.veteranAbility
        };
      }
    }
  }
  return state;
}

export function parseAndRehydrateGameState(rawOrStr) {
  if (!rawOrStr) return null;
  try {
    const state = typeof rawOrStr === 'string' ? JSON.parse(rawOrStr) : rawOrStr;
    return rehydrateGameState(state);
  } catch (err) {
    console.error('Failed to parse game state:', err);
    return null;
  }
}

// ── Trusted multiplayer commands ─────────────────────────────────────────────
async function command(payload) {
  const { callRoomCommand } = await import('./firebase.js');
  try {
    return await callRoomCommand(payload);
  } catch (error) {
    const message = error?.message?.replace(/^FirebaseError:\s*/, '') || 'Multiplayer request failed.';
    throw new Error(message, { cause: error });
  }
}

function hydrateRoomResult(result) {
  if (result?.room?.gameState) {
    result.room.gameState = parseAndRehydrateGameState(result.room.gameState);
  }
  if (result?.room) result.playerCount = result.room.players?.length || 0;
  return result;
}

export async function createRoom(playerId, options = {}) {
  return hydrateRoomResult(await command({
    command: 'CREATE',
    playerId,
    isPublic: options.isPublic !== false,
    customCode: options.customCode || null,
    preferredFaction: options.preferredFaction || null
  }));
}

export async function quickMatch(playerId) {
  return hydrateRoomResult(await command({ command: 'QUICK_MATCH', playerId }));
}

export const findQuickMatch = quickMatch;

export async function createCustomRoom(code, isPublic, playerId) {
  return createRoom(playerId, { customCode: code, isPublic });
}

export function subscribeToOpenRooms(callback, onError) {
  let unsubscribe = null;
  let cancelled = false;

  getFirestoreDeps().then(({ collection, query, where, limit, onSnapshot, db }) => {
    if (cancelled) return;
    const openRooms = query(
      collection(db, 'roomSummaries'),
      where('status', '==', 'WAITING'),
      where('isPublic', '==', true),
      limit(30)
    );
    unsubscribe = onSnapshot(openRooms, (snapshot) => {
      const rooms = snapshot.docs
        .map((document) => ({ id: document.id, ...document.data() }))
        .filter((room) => room.playerCount === 1)
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      callback?.(rooms);
    }, onError);
  }).catch((error) => {
    if (!cancelled) onError?.(error);
  });

  return () => {
    cancelled = true;
    unsubscribe?.();
  };
}

export async function joinOrCreateRoom(roomId, playerId) {
  return hydrateRoomResult(await command({ command: 'JOIN', roomId, playerId }));
}

export async function selectFaction(roomId, playerId, faction) {
  return command({ command: 'SELECT_FACTION', roomId, playerId, faction });
}

export function subscribeToRoom(roomId, onUpdate, onError) {
  let unsubscribe = null;
  let cancelled = false;

  getFirestoreDeps().then(({ doc, db, onSnapshot }) => {
    if (cancelled) return;
    const normalizedId = roomId.trim().toUpperCase();
    unsubscribe = onSnapshot(doc(db, 'rooms', normalizedId), (snapshot) => {
      if (!snapshot.exists()) {
        onError?.(new Error('Room does not exist.'));
        return;
      }
      const room = snapshot.data();
      if (room.gameState) room.gameState = parseAndRehydrateGameState(room.gameState);
      onUpdate?.(room);
    }, onError);
  }).catch((error) => {
    if (!cancelled) onError?.(error);
  });

  return () => {
    cancelled = true;
    unsubscribe?.();
  };
}

export async function dispatchGameAction(roomId, playerId, actionType, data = {}) {
  return command({ command: 'ACTION', roomId, playerId, actionType, data });
}

export async function leaveRoom(roomId, playerId) {
  if (!roomId) return;
  try {
    return await command({ command: 'LEAVE', roomId, playerId });
  } catch (error) {
    console.warn('Failed to leave room:', error);
  }
}

export async function disbandRoom(roomId, reason = 'INACTIVITY') {
  if (!roomId) return;
  try {
    return await command({ command: 'DISBAND', roomId, reason });
  } catch (error) {
    console.warn('Failed to disband room:', error);
  }
}

export async function updatePlayerHeartbeat(roomId, playerId) {
  if (!roomId || !playerId) return;
  try {
    return await command({ command: 'HEARTBEAT', roomId, playerId });
  } catch {
    // Heartbeats are best effort; room recovery handles a transient failure.
  }
}

export async function checkRoomStatus(roomId, playerId) {
  if (!roomId) return { exists: false, active: false };
  try {
    const result = hydrateRoomResult(await command({ command: 'CHECK_STATUS', roomId, playerId }));
    if (!result.active) return { ...result, reason: result.room?.disbandReason || result.status };
    return {
      ...result,
      gameStarted: !!result.room?.gameState?.gameStarted,
      isMember: true
    };
  } catch (error) {
    console.warn('Failed to check recoverable room status:', error);
    return { exists: false, active: false };
  }
}

// ── Peer Move Verification (Anti-Cheat) ───────────────────────────────────────
export function validatePeerAction(prevGameState, lastAction, reportedGameState) {
  if (!prevGameState || !lastAction || !reportedGameState) {
    return { valid: true };
  }

  const { type, pieceId, r, c, isHighway, target, abilityKey, senderId } = lastAction;

  // 1. Actions can only happen while match is active
  if (!prevGameState.gameStarted || prevGameState.gameOver) {
    return { valid: false, reason: 'Action dispatched while match was inactive' };
  }

  // 2. Turn validation: acting piece must match current turn in previous state
  const actingTeam = prevGameState.currentTurn;
  const findPiece = (state, id) => state.pieces?.find(p => p.id === id);
  const prevPiece = pieceId ? findPiece(prevGameState, pieceId) : null;

  if (prevPiece && prevPiece.team !== actingTeam) {
    return { valid: false, reason: `Action attempted on unit (${pieceId}) not owned by active team (${actingTeam})` };
  }

  // 3. Movement range and boundary validation
  if (type === 'MOVE') {
    if (!prevPiece) {
      return { valid: false, reason: 'Move targeted non-existent piece' };
    }
    if (!C.inBounds(r, c)) {
      return { valid: false, reason: 'Target coordinates out of arena bounds' };
    }
    const validMoves = E.getValidMoves ? E.getValidMoves(prevPiece, prevGameState) : [];
    const isLegalTarget = validMoves.some(m => {
      const mr = m.row !== undefined ? m.row : m.r;
      const mc = m.col !== undefined ? m.col : m.c;
      return Math.hypot(mr - r, mc - c) < 0.75;
    });
    if (!isLegalTarget) {
      return { valid: false, reason: `Illegal move: (${r}, ${c}) is outside unit's valid movement paths` };
    }
  }

  // 4. Ability readiness validation
  if (type === 'ABILITY') {
    const isSecondary = abilityKey && prevPiece?.secondaryAbilityKey === abilityKey;
    const prevCd = isSecondary ? (prevPiece?.secondaryAbilityCooldown || 0) : (prevPiece?.ability?.cooldown || 0);
    if (prevPiece && prevCd > 0) {
      return { valid: false, reason: 'Ability triggered while still on cooldown' };
    }
  }

  // 5. Piece Count Tampering (Opponent cannot arbitrarily eliminate pieces)
  const prevOpponentCount = prevGameState.pieces?.filter(p => p.team !== actingTeam).length || 0;
  const repOpponentCount = reportedGameState.pieces?.filter(p => p.team !== actingTeam).length || 0;

  if (prevOpponentCount - repOpponentCount > 2) {
    return { valid: false, reason: 'Abnormal elimination of multiple units in a single action' };
  }

  return { valid: true };
}
