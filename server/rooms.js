// SECTION: IMPORTS
import { createHash, randomInt } from 'node:crypto';
import { isBattleFormat } from '../shared/modes/battleConfig.js';
import {
  ROOM_WORDS,
  INVITE_ALPHABET,
  VALID_CODE,
  VALID_INVITE_CODE,
  INACTIVITY_TIMEOUT_MS,
  LOBBY_WAIT_TIMEOUT_MS
} from '../shared/roomConfig.js';
import * as Logic from '../shared/logic.js';
import { parseGameState, serializeGameState } from './gameState.js';
import { HttpsError, getDb, roomTtl } from './db.js';

// SECTION: ROOM CONFIG
const VALID_FACTIONS = new Set(['snow', 'ash']);

// SECTION: VALIDATION HELPERS
export function normalizeCode(value, pattern = VALID_CODE) {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!pattern.test(code)) {
    throw new HttpsError('invalid-argument', 'Invalid realm code.');
  }
  return code;
}

function normalizePlayerId(value, uid) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{3,100}$/.test(value)) {
    return `p_${uid}`;
  }
  return value;
}

function uniquePlayerId(existingPlayers, playerId, uid) {
  const taken = new Set((existingPlayers || []).map((player) => player.id));
  if (!taken.has(playerId)) return playerId;
  const hash = createHash('sha256').update(uid).digest('hex');
  const candidate = `${playerId.slice(0, 93)}_${hash.slice(0, 6)}`;
  return taken.has(candidate) ? `p_${hash.slice(0, 16)}` : candidate;
}

// SECTION: ROOM CODE GENERATION
function generateRoomCode() {
  const suffix = Array.from(
    { length: 8 },
    () => INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)]
  ).join('');
  return `${ROOM_WORDS[randomInt(ROOM_WORDS.length)]}-${suffix.slice(0, 4)}-${suffix.slice(4)}`;
}

// SECTION: INITIAL STATE
function requestedFormat({ battleFormat = 'quick' }) {
  if (!isBattleFormat(battleFormat)) {
    throw new HttpsError('invalid-argument', 'Choose Quick or Classic.');
  }
  return battleFormat;
}

function createInitialState(battleFormat) {
  const state = {};
  Logic.initGameState(state);
  Logic.initGame(state, battleFormat);
  state.gameStarted = false;
  state.timers = { snow: 600, ash: 600 };
  return state;
}

export function playableState(room) {
  const state = parseGameState(room.gameState);
  if (!isBattleFormat(room.battleFormat) || state?.battleFormat !== room.battleFormat) {
    throw new HttpsError('failed-precondition', 'This realm is unavailable. Start a new battle.');
  }
  return state;
}

// SECTION: PLAYER HELPERS
export function playerForUid(room, uid) {
  return (room.players || []).find((player) => player.uid === uid) || null;
}

export function assertParticipant(room, uid) {
  const player = playerForUid(room, uid);
  if (!player) throw new HttpsError('permission-denied', 'You are not a participant in this realm.');
  return player;
}

// SECTION: PUBLIC SUMMARY & SANITIZED ROOM
export function publicSummary(room) {
  const host = (room.players || []).find((player) => player.uid === room.hostUid) || room.players?.[0];
  return {
    id: room.id,
    status: room.status,
    isPublic: room.isPublic !== false,
    playerCount: room.players?.length || 0,
    battleFormat: room.battleFormat,
    hostFaction: host?.team || null,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt
  };
}

export function writeSummary(transaction, room) {
  const ref = getDb().collection('roomSummaries').doc(room.id);
  if (isBattleFormat(room.battleFormat) && room.status === 'WAITING' && room.isPublic !== false && room.players?.length === 1) {
    transaction.set(ref, publicSummary(room));
  } else {
    transaction.delete(ref);
  }
}

export function clientRoom(room) {
  if (!room) return room;
  const { hostUid: _hostUid, playerUids: _playerUids, players, lastAction, ...rest } = room;
  const sanitizedPlayers = Array.isArray(players)
    ? players.map(({ uid: _uid, ...player }) => player)
    : players;
  const result = {
    ...rest,
    players: sanitizedPlayers,
    expireAt: room.expireAt?.toMillis?.() || null
  };
  if (lastAction && typeof lastAction === 'object') {
    const { senderUid: _senderUid, ...actionRest } = lastAction;
    result.lastAction = actionRest;
  } else if (lastAction !== undefined) {
    result.lastAction = lastAction;
  }
  return result;
}

// SECTION: CREATE ROOM
export async function createRoom(uid, input) {
  const battleFormat = requestedFormat(input);
  const playerId = normalizePlayerId(input.playerId, uid);
  const preferredFaction = VALID_FACTIONS.has(input.preferredFaction) ? input.preferredFaction : null;
  const customCode = input.customCode ? normalizeCode(input.customCode, VALID_INVITE_CODE) : null;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const roomId = customCode || generateRoomCode();
    const roomRef = getDb().collection('rooms').doc(roomId);
    try {
      const room = await getDb().runTransaction(async (transaction) => {
        const snapshot = await transaction.get(roomRef);
        if (snapshot.exists) {
          if (customCode) throw new HttpsError('already-exists', 'That realm code is already in use.');
          throw new Error('ROOM_COLLISION');
        }
        const now = Date.now();
        const state = createInitialState(battleFormat);
        const nextRoom = {
          id: roomId,
          battleFormat,
          status: 'WAITING',
          isPublic: input.isPublic !== false,
          hostId: playerId,
          hostUid: uid,
          createdAt: now,
          updatedAt: now,
          expireAt: roomTtl('WAITING'),
          moveIndex: 0,
          playerIds: [playerId],
          playerUids: [uid],
          players: [{ id: playerId, uid, team: preferredFaction, lastSeen: now }],
          gameState: serializeGameState(state),
          turnStartedAt: null
        };
        transaction.create(roomRef, nextRoom);
        writeSummary(transaction, nextRoom);
        return nextRoom;
      });
      return { success: true, roomId, room: clientRoom(room), team: preferredFaction, isNew: true };
    } catch (error) {
      if (error.message === 'ROOM_COLLISION' && !customCode) continue;
      throw error;
    }
  }
  throw new HttpsError('resource-exhausted', 'Could not allocate a realm code. Try again.');
}

// SECTION: JOIN ROOM
async function joinRoomInternal(uid, input, matchFormat = null) {
  const roomId = normalizeCode(input.roomId);
  const requestedPlayerId = normalizePlayerId(input.playerId, uid);
  const roomRef = getDb().collection('rooms').doc(roomId);
  return getDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(roomRef);
    if (!snapshot.exists) throw new HttpsError('not-found', 'Realm not found.');
    const room = snapshot.data();
    playableState(room);
    if (matchFormat && (room.battleFormat !== matchFormat || room.isPublic !== true ||
        room.status !== 'WAITING' || room.players?.length !== 1)) {
      throw new HttpsError('failed-precondition', 'Room no longer matches this search.');
    }
    if (room.status === 'DISBANDED' || room.status === 'FINISHED') {
      throw new HttpsError('failed-precondition', 'This realm is no longer active.');
    }

    const existing = playerForUid(room, uid);
    const now = Date.now();
    if (existing) {
      const players = room.players.map((player) => (
        player.uid === uid ? { ...player, lastSeen: now } : player
      ));
      const nextRoom = { ...room, players, updatedAt: now };
      transaction.update(roomRef, { players, updatedAt: now });
      writeSummary(transaction, nextRoom);
      return {
        isHost: room.hostUid === uid,
        response: { success: true, room: clientRoom(nextRoom), team: existing.team, isNew: false }
      };
    }

    if (room.status !== 'WAITING' || room.players?.length !== 1) {
      throw new HttpsError('resource-exhausted', 'Realm is already full.');
    }

    const playerId = uniquePlayerId(room.players, requestedPlayerId, uid);
    const players = [...room.players, { id: playerId, uid, team: null, lastSeen: now }];
    const nextRoom = {
      ...room,
      players,
      playerIds: players.map((player) => player.id),
      playerUids: players.map((player) => player.uid),
      updatedAt: now
    };
    transaction.update(roomRef, {
      players: nextRoom.players,
      playerIds: nextRoom.playerIds,
      playerUids: nextRoom.playerUids,
      updatedAt: now
    });
    writeSummary(transaction, nextRoom);
    return {
      isHost: false,
      response: { success: true, room: clientRoom(nextRoom), team: null, isNew: false }
    };
  });
}

export async function joinRoom(uid, input, matchFormat = null) {
  const { response } = await joinRoomInternal(uid, input, matchFormat);
  return response;
}

// SECTION: QUICK MATCH
export async function quickMatch(uid, input) {
  const battleFormat = requestedFormat(input);
  // Only public, waiting rooms have summaries. Order by createdAt ascending
  // (backed by composite index in firestore.indexes.json) so oldest rooms match first.
  const summaries = await getDb().collection('roomSummaries')
    .where('battleFormat', '==', battleFormat)
    .orderBy('createdAt', 'asc')
    .limit(25)
    .get();
  const candidates = summaries.docs
    .map((doc) => doc.data())
    .filter((summary) => summary.playerCount === 1)
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

  let ownWaitingRoom = null;
  for (const candidate of candidates) {
    try {
      const { isHost, response } = await joinRoomInternal(uid, { ...input, roomId: candidate.id }, battleFormat);
      if (isHost && response.isNew === false) {
        ownWaitingRoom = ownWaitingRoom || { ...response, matched: false, isHost: true, roomId: candidate.id };
        continue;
      }
      return { ...response, matched: true, roomId: candidate.id };
    } catch (error) {
      if (!['resource-exhausted', 'failed-precondition', 'not-found'].includes(error.code)) throw error;
    }
  }
  if (ownWaitingRoom) return ownWaitingRoom;
  const created = await createRoom(uid, { ...input, isPublic: true });
  return { ...created, matched: false, isHost: true };
}

// SECTION: SELECT FACTION
export async function selectFaction(uid, input) {
  const roomId = normalizeCode(input.roomId);
  if (!VALID_FACTIONS.has(input.faction)) {
    throw new HttpsError('invalid-argument', 'Invalid faction.');
  }
  const roomRef = getDb().collection('rooms').doc(roomId);
  return getDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(roomRef);
    if (!snapshot.exists) throw new HttpsError('not-found', 'Realm not found.');
    const room = snapshot.data();
    const caller = assertParticipant(room, uid);
    if (room.status !== 'WAITING') throw new HttpsError('failed-precondition', 'Faction selection is closed.');
    if (room.players.some((player) => player.uid !== uid && player.team === input.faction)) {
      throw new HttpsError('already-exists', 'That faction is already occupied.');
    }
    const now = Date.now();
    const players = room.players.map((player) => (
      player.uid === uid ? { ...player, team: input.faction, lastSeen: now } : player
    ));
    const ready = players.length === 2 && players.some((player) => player.team === 'snow')
      && players.some((player) => player.team === 'ash');
    const state = playableState(room);
    let status = room.status;
    let turnStartedAt = room.turnStartedAt || null;
    if (ready) {
      state.gameStarted = true;
      state.timers = { snow: 600, ash: 600 };
      state.battleStartTime = now + 5000;
      status = 'PLAYING';
      turnStartedAt = state.battleStartTime;
    }
    const nextRoom = {
      ...room,
      players,
      status,
      gameState: serializeGameState(state),
      updatedAt: now,
      expireAt: roomTtl(status),
      turnStartedAt
    };
    transaction.update(roomRef, {
      players,
      status,
      gameState: nextRoom.gameState,
      updatedAt: now,
      expireAt: nextRoom.expireAt,
      turnStartedAt
    });
    writeSummary(transaction, nextRoom);
    return {
      players: players.map(({ uid: _uid, ...player }) => player),
      faction: input.faction,
      status,
      playerId: caller.id
    };
  });
}

// SECTION: LEAVE ROOM
export async function leaveRoom(uid, input) {
  const roomId = normalizeCode(input.roomId);
  const roomRef = getDb().collection('rooms').doc(roomId);
  return getDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(roomRef);
    if (!snapshot.exists) return { success: true };
    const room = snapshot.data();
    const departing = assertParticipant(room, uid);
    if (room.status === 'FINISHED' || room.status === 'DISBANDED') {
      return { success: true };
    }
    const players = room.players.filter((player) => player.uid !== uid);
    const disband = players.length === 0 || (room.status === 'WAITING' && room.hostUid === uid);
    const forfeit = room.status === 'PLAYING' && players.length === 1 && players[0].team;
    const status = forfeit ? 'FINISHED' : disband ? 'DISBANDED' : room.status;
    let gameState = room.gameState;
    if (forfeit) {
      const state = parseGameState(room.gameState);
      if (state) {
        Logic.withGameState(state, () => Logic.endGame(players[0].team, state));
        gameState = serializeGameState(state);
      } else {
        console.warn('leaveRoom forfeit encountered null gameState:', { roomId });
      }
    }
    const preservedUids = status === 'FINISHED'
      ? (room.playerUids || room.players.map((player) => player.uid))
      : players.map((player) => player.uid);
    const nextRoom = {
      ...room,
      players,
      playerIds: players.map((player) => player.id),
      playerUids: preservedUids,
      status,
      gameState,
      disbandReason: forfeit
        ? `${departing.team?.toUpperCase() || 'PLAYER'}_FORFEIT`
        : disband ? (players.length ? 'HOST_LEFT' : 'EMPTY') : room.disbandReason,
      updatedAt: Date.now(),
      expireAt: roomTtl(status)
    };
    transaction.update(roomRef, {
      players: nextRoom.players,
      playerIds: nextRoom.playerIds,
      playerUids: nextRoom.playerUids,
      status,
      gameState,
      disbandReason: nextRoom.disbandReason || null,
      updatedAt: nextRoom.updatedAt,
      expireAt: nextRoom.expireAt
    });
    writeSummary(transaction, nextRoom);
    return { success: true };
  });
}

// SECTION: HEARTBEAT
export async function heartbeat(uid, input) {
  const roomId = normalizeCode(input.roomId);
  const roomRef = getDb().collection('rooms').doc(roomId);
  return getDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(roomRef);
    if (!snapshot.exists) return { success: false };
    const room = snapshot.data();
    assertParticipant(room, uid);
    if (room.status === 'FINISHED' || room.status === 'DISBANDED') return { success: true };
    const now = Date.now();
    const players = room.players.map((player) => (
      player.uid === uid ? { ...player, lastSeen: now } : player
    ));
    transaction.update(roomRef, { players, updatedAt: now });
    return { success: true };
  });
}

// SECTION: DISBAND ROOM
export async function disbandRoom(uid, input) {
  const roomId = normalizeCode(input.roomId);
  const roomRef = getDb().collection('rooms').doc(roomId);
  return getDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(roomRef);
    if (!snapshot.exists) return { success: true };
    const room = snapshot.data();
    assertParticipant(room, uid);
    if (room.status === 'FINISHED' || room.status === 'DISBANDED') return { success: true };
    const now = Date.now();
    const allPlayersStale = (room.players || []).every((player) => (
      now - (player.lastSeen || room.updatedAt || room.createdAt || 0) > INACTIVITY_TIMEOUT_MS
    ));
    const waitingExpired = room.status === 'WAITING'
      && now - (room.createdAt || 0) > LOBBY_WAIT_TIMEOUT_MS;
    const waitingHost = room.status === 'WAITING' && room.hostUid === uid;
    if (!waitingHost && !allPlayersStale && !waitingExpired) {
      throw new HttpsError('permission-denied', 'This realm can only be disbanded by its waiting host.');
    }
    const nextRoom = {
      ...room,
      status: 'DISBANDED',
      disbandReason: String(input.reason || 'INACTIVITY').slice(0, 50),
      updatedAt: Date.now(),
      expireAt: roomTtl('DISBANDED')
    };
    transaction.update(roomRef, {
      status: nextRoom.status,
      disbandReason: nextRoom.disbandReason,
      updatedAt: nextRoom.updatedAt,
      expireAt: nextRoom.expireAt
    });
    writeSummary(transaction, nextRoom);
    return { success: true };
  });
}

// SECTION: CHECK STATUS
export async function checkStatus(uid, input) {
  const roomId = normalizeCode(input.roomId);
  const snapshot = await getDb().collection('rooms').doc(roomId).get();
  if (!snapshot.exists) return { exists: false, active: false };
  const room = snapshot.data();
  const player = playerForUid(room, uid);
  // A forfeiting player retains read access to the result only.
  const finishedParticipant = room.status === 'FINISHED' && room.playerUids?.includes(uid);
  if (!player && !finishedParticipant) throw new HttpsError('permission-denied', 'You are not a participant in this realm.');
  if (!isBattleFormat(room.battleFormat)) return { exists: false, active: false };
  return {
    exists: true,
    active: !['DISBANDED', 'FINISHED'].includes(room.status),
    room: clientRoom(room),
    team: player?.team ?? null,
    status: room.status
  };
}
