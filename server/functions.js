import { insideBoard, isBattleFormat } from '../shared/modes/battleConfig.js';
// SECTION: IMPORTS
import { randomInt } from 'node:crypto';
import { initializeApp, getApps, getApp, cert } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

class HttpsError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

import * as Logic from '../shared/logic.js';
import * as C from '../shared/constants.js';
import * as E from '../shared/utils.js';
import { applyGameAction } from '../shared/actions.js';
import { parseGameState, serializeGameState } from './gameState.js';

// SECTION: FIRESTORE SINGLETON
let dbInstance = null;

function getDb() {
  if (!dbInstance) {
    if (!getApps().length) {
      if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
        throw new Error('FIREBASE_SERVICE_ACCOUNT env var is not set');
      }
      const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
      initializeApp({ credential: cert(serviceAccount) });
    } else {
      getApp();
    }
    dbInstance = getFirestore();
  }
  return dbInstance;
}

if (process.env.FIREBASE_SERVICE_ACCOUNT && !getApps().length) {
  try {
    getDb();
  } catch {
    // Defer initialization error to request handler so module import never crashes
  }
}

// SECTION: ROOM CONFIG
const ROOM_WORDS = ['FROST', 'EMBER'];
const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const VALID_CODE = /^(FROST|EMBER)-(?:\d{3}|[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4})$/;
const VALID_FACTIONS = new Set(['snow', 'ash']);
const ALLOWED_ACTIONS = new Set([
  'MOVE', 'ABILITY', 'HANDLE_CLICK', 'CANCEL_TARGETING', 'CANCEL_HIT_AND_RUN',
  'ASCENSION_CHOICE', 'CANCEL_ASCENSION', 'SACRIFICE', 'RELEASE',
  'DESPAWN', 'TIMEOUT'
]);
const INACTIVITY_TIMEOUT_MS = 90_000;
const LOBBY_WAIT_TIMEOUT_MS = 180_000;

// SECTION: AUTH & VALIDATION
export function requireAuth(request) {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  return request.auth.uid;
}

function normalizeCode(value) {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!VALID_CODE.test(code)) {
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

// SECTION: ROOM CODE GENERATION
function generateRoomCode() {
  const suffix = Array.from(
    { length: 8 },
    () => INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)]
  ).join('');
  return `${ROOM_WORDS[randomInt(ROOM_WORDS.length)]}-${suffix.slice(0, 4)}-${suffix.slice(4)}`;
}

function roomTtl(status) {
  const hours = status === 'DISBANDED' ? 1 : status === 'FINISHED' ? 2 : status === 'PLAYING' ? 6 : 24;
  return Timestamp.fromMillis(Date.now() + hours * 60 * 60 * 1000);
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

function playableState(room) {
  const state = parseGameState(room.gameState);
  if (!isBattleFormat(room.battleFormat) || state?.battleFormat !== room.battleFormat) {
    throw new HttpsError('failed-precondition', 'This realm is unavailable. Start a new battle.');
  }
  return state;
}

// SECTION: PLAYER HELPERS
function playerForUid(room, uid) {
  return (room.players || []).find((player) => player.uid === uid) || null;
}

function assertParticipant(room, uid) {
  const player = playerForUid(room, uid);
  if (!player) throw new HttpsError('permission-denied', 'You are not a participant in this realm.');
  return player;
}

// SECTION: PUBLIC SUMMARY
function publicSummary(room) {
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

function writeSummary(transaction, room) {
  const ref = getDb().collection('roomSummaries').doc(room.id);
  if (isBattleFormat(room.battleFormat) && room.status === 'WAITING' && room.isPublic !== false && room.players?.length === 1) {
    transaction.set(ref, publicSummary(room));
  } else {
    transaction.delete(ref);
  }
}

function clientRoom(room) {
  return {
    ...room,
    expireAt: room.expireAt?.toMillis?.() || null
  };
}

// SECTION: CREATE ROOM
async function createRoom(uid, input) {
  const battleFormat = requestedFormat(input);
  const playerId = normalizePlayerId(input.playerId, uid);
  const preferredFaction = VALID_FACTIONS.has(input.preferredFaction) ? input.preferredFaction : null;
  const customCode = input.customCode ? normalizeCode(input.customCode) : null;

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
async function joinRoom(uid, input, matchFormat = null) {
  const roomId = normalizeCode(input.roomId);
  const playerId = normalizePlayerId(input.playerId, uid);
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
      return { success: true, room: clientRoom(nextRoom), team: existing.team, isNew: false };
    }

    if (room.status !== 'WAITING' || room.players?.length !== 1) {
      throw new HttpsError('resource-exhausted', 'Realm is already full.');
    }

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
    return { success: true, room: clientRoom(nextRoom), team: null, isNew: false };
  });
}

// SECTION: QUICK MATCH
async function quickMatch(uid, input) {
  const battleFormat = requestedFormat(input);
  // Only public, waiting rooms have summaries. Filter before the read limit.
  const summaries = await getDb().collection('roomSummaries')
    .where('battleFormat', '==', battleFormat)
    .limit(25)
    .get();
  const candidates = summaries.docs
    .map((doc) => doc.data())
    .filter((summary) => summary.playerCount === 1)
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

  let ownWaitingRoom = null;
  for (const candidate of candidates) {
    try {
      const joined = await joinRoom(uid, { ...input, roomId: candidate.id }, battleFormat);
      if (joined.room?.hostUid === uid && joined.isNew === false) {
        ownWaitingRoom = ownWaitingRoom || { ...joined, matched: false, isHost: true, roomId: candidate.id };
        continue;
      }
      return { ...joined, matched: true, roomId: candidate.id };
    } catch (error) {
      if (!['resource-exhausted', 'failed-precondition', 'not-found'].includes(error.code)) throw error;
    }
  }
  if (ownWaitingRoom) return ownWaitingRoom;
  const created = await createRoom(uid, { ...input, isPublic: true });
  return { ...created, matched: false, isHost: true };
}

// SECTION: SELECT FACTION
async function selectFaction(uid, input) {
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
    return { players, faction: input.faction, status, playerId: caller.id };
  });
}

// SECTION: SERVER CLOCK
function applyServerClock(room, state, now) {
  if (!state.gameStarted || state.gameOver || !room.turnStartedAt || now < room.turnStartedAt) return;
  const elapsed = Math.max(0, (now - room.turnStartedAt) / 1000);
  const team = state.currentTurn;
  state.timers = state.timers || { snow: 600, ash: 600 };
  state.timers[team] = Math.max(0, Math.round(((state.timers[team] || 0) - elapsed) * 1000) / 1000);
}

// SECTION: DISPATCH ACTION
async function dispatchAction(uid, input) {
  const roomId = normalizeCode(input.roomId);
  const actionType = input.actionType;
  const data = input.data && typeof input.data === 'object' ? input.data : {};
  if (!ALLOWED_ACTIONS.has(actionType)) {
    throw new HttpsError('invalid-argument', 'Unsupported game action.');
  }

  const roomRef = getDb().collection('rooms').doc(roomId);
  return getDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(roomRef);
    if (!snapshot.exists) throw new HttpsError('not-found', 'Realm not found.');
    const room = snapshot.data();
    const player = assertParticipant(room, uid);
    if (room.status !== 'PLAYING') throw new HttpsError('failed-precondition', 'Match is not active.');
    if (input.expectedMoveIndex !== null && input.expectedMoveIndex !== undefined) {
      const rawIdx = input.expectedMoveIndex;
      const isNum = typeof rawIdx === 'number' || (typeof rawIdx === 'string' && rawIdx.trim() !== '');
      const parsedIdx = Number(rawIdx);
      if (!isNum || !Number.isInteger(parsedIdx) || parsedIdx !== (room.moveIndex || 0)) {
        throw new HttpsError('aborted', 'Match state changed; please retry.');
      }
    }
    const state = playableState(room);
    if (!state) throw new HttpsError('data-loss', 'Game state is unavailable.');

    const now = Date.now();
    if (state.battleStartTime && now < state.battleStartTime && actionType !== 'TIMEOUT') {
      throw new HttpsError('failed-precondition', 'Battle countdown is still active.');
    }
    applyServerClock(room, state, now);

    let lastActionIsHighway = false;
    if (actionType === 'TIMEOUT') {
      const victim = state.currentTurn;
      if ((state.timers?.[victim] ?? 1) > 0) {
        throw new HttpsError('failed-precondition', 'The active clock has not expired.');
      }
      Logic.endGame(victim === 'snow' ? 'ash' : 'snow', state);
    } else {
      if (state.timers?.[state.currentTurn] <= 0) {
        throw new HttpsError('failed-precondition', 'The active clock has expired.');
      }
      if (state.currentTurn !== player.team) {
        throw new HttpsError('permission-denied', 'It is not your turn.');
      }
      if (state.pendingAscension && !['ASCENSION_CHOICE', 'CANCEL_ASCENSION'].includes(actionType)) {
        throw new HttpsError('failed-precondition', 'Resolve the pending ascension first.');
      }
      if (state.battleFormat === 'quick' && ['SACRIFICE', 'RELEASE', 'ASCENSION_CHOICE', 'CANCEL_ASCENSION'].includes(actionType)) {
        throw new HttpsError('failed-precondition', 'This action requires Classic.');
      }
      const isStrictNumber = (v) => typeof v === 'number'
        ? Number.isFinite(v)
        : (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)));
      const coordsOk = (value) => value && isStrictNumber(value.r) && isStrictNumber(value.c)
        && insideBoard(state, Math.floor(Number(value.r)), Math.floor(Number(value.c)));
      const piece = state.pieces.find((candidate) => candidate.id === data.pieceId);
      const isPieceAlive = (candidate) => candidate && (typeof candidate.currentHp !== 'number' || candidate.currentHp > 0);

      if (actionType === 'MOVE') {
        if (!coordsOk(data) || !isPieceAlive(piece) || piece.team !== player.team) {
          throw new HttpsError('invalid-argument', 'Invalid move.');
        }
        const legal = E.getValidMoves(piece, state).some((move) => {
          const row = move.row ?? move.r;
          const col = move.col ?? move.c;
          return Math.hypot(row - Number(data.r), col - Number(data.c)) < 0.75;
        });
        if (!legal) throw new HttpsError('permission-denied', 'Illegal move.');
      }
      if (actionType === 'HANDLE_CLICK' && !coordsOk(data)) {
        throw new HttpsError('invalid-argument', 'Invalid target.');
      }
      if (actionType === 'ABILITY' && data.target && !coordsOk(data.target)) {
        throw new HttpsError('invalid-argument', 'Invalid ability target.');
      }

      Logic.withGameState(state, () => {
        state.events = [];
        let turnEnded = false;
        let handledByShared = false;
        switch (actionType) {
          case 'CANCEL_TARGETING': {
            const res = applyGameAction(state, 'CANCEL_TARGETING', data);
            turnEnded = res.turnEnded;
            handledByShared = true;
            break;
          }
          case 'MOVE': {
            const matchedMove = E.getValidMoves(piece, state).find((move) => {
              const row = move.row ?? move.r;
              const col = move.col ?? move.c;
              return Math.hypot(row - Number(data.r), col - Number(data.c)) < 0.75;
            });
            lastActionIsHighway = Boolean(matchedMove?.isIcyHighway);
            const res = applyGameAction(state, 'MOVE', {
              pieceId: data.pieceId,
              r: Number(data.r),
              c: Number(data.c),
              isHighway: lastActionIsHighway
            });
            turnEnded = res.turnEnded;
            handledByShared = true;
            if (!turnEnded && state.gameOver !== true && !state.pendingAscension && !state.pendingHitAndRun) {
              throw new HttpsError('failed-precondition', 'Move could not be executed.');
            }
            break;
          }
          case 'CANCEL_HIT_AND_RUN': {
            const res = applyGameAction(state, 'CANCEL_HIT_AND_RUN', data);
            turnEnded = res.turnEnded;
            handledByShared = true;
            break;
          }
          case 'ABILITY': {
            if (state.pendingHitAndRun) {
              throw new HttpsError('failed-precondition', 'Complete or cancel Hit and Run reposition first.');
            }
            if (!isPieceAlive(piece) || piece.team !== player.team) {
              throw new HttpsError('permission-denied', 'Invalid caster.');
            }
            if ((piece.stuck || 0) > 0) {
              throw new HttpsError('failed-precondition', 'This unit cannot use abilities while stuck.');
            }
            if (piece.isTrapped) {
              throw new HttpsError('failed-precondition', 'Trapped units cannot use abilities.');
            }
            const ownedPrimary = piece.ability?.key || piece.ability?.name;
            const ownedSecondary = piece.secondaryAbilityKey || null;
            const ownedVeteran = piece.isVeteran ? (piece.veteranAbility?.key || null) : null;
            const requestedKey = data.abilityKey || ownedPrimary;
            const isOwned = requestedKey && (
              requestedKey === ownedPrimary ||
              requestedKey === ownedSecondary ||
              requestedKey === ownedVeteran ||
              (ownedVeteran === 'GlacialFortress' && requestedKey === 'GlacialWall')
            );
            if (!isOwned || !C.ABILITIES[requestedKey]) {
              throw new HttpsError('permission-denied', 'Unit does not own this ability.');
            }
            if ((piece.isRooted || (piece.rootedFor || 0) > 0) && requestedKey === 'AvalancheCharge') {
              throw new HttpsError('failed-precondition', 'Cannot use movement abilities while Rooted.');
            }
            const secondary = ownedSecondary && requestedKey === ownedSecondary;
            const cooldown = secondary
              ? (piece.secondaryAbilityCooldown || 0)
              : (ownedVeteran && requestedKey === ownedVeteran && piece.veteranAbility?.cooldown !== null && piece.veteranAbility?.cooldown !== undefined
                ? piece.veteranAbility.cooldown
                : (piece.ability?.cooldown || 0));
            if (cooldown > 0) throw new HttpsError('failed-precondition', 'Ability is on cooldown.');

            if (data.target) {
              const abilityDef = C.ABILITIES[requestedKey];
              if (!abilityDef.requiresTargeting) {
                const res = applyGameAction(state, 'ABILITY', { pieceId: piece.id, abilityKey: requestedKey, target: null });
                turnEnded = res.turnEnded;
                handledByShared = true;
              } else if (requestedKey === 'FateLink' || requestedKey === 'GlacialWall') {
                throw new HttpsError('invalid-argument', 'Multi-step abilities must use interactive targeting.');
              } else {
                Logic.activateAbility(piece, requestedKey, state);
                const res = applyGameAction(state, 'HANDLE_CLICK', { r: Number(data.target.r) + 0.5, c: Number(data.target.c) + 0.5 });
                turnEnded = res.turnEnded;
                handledByShared = true;
                if (!turnEnded) {
                  throw new HttpsError('permission-denied', 'Invalid or blocked ability target.');
                }
              }
            } else {
              const prevState = state.currentState;
              const res = applyGameAction(state, 'ABILITY', { pieceId: piece.id, abilityKey: requestedKey });
              turnEnded = res.turnEnded;
              handledByShared = true;
              if (!turnEnded && state.currentState === prevState) {
                throw new HttpsError('failed-precondition', 'Ability could not be activated.');
              }
            }
            break;
          }
          case 'HANDLE_CLICK': {
            if (state.pendingHitAndRun) {
              throw new HttpsError('failed-precondition', 'Complete or cancel Hit and Run reposition first.');
            }
            const res = applyGameAction(state, 'HANDLE_CLICK', { r: Number(data.r), c: Number(data.c) });
            turnEnded = res.turnEnded;
            handledByShared = true;
            break;
          }
          case 'ASCENSION_CHOICE': {
            const res = applyGameAction(state, 'ASCENSION_CHOICE', { choice: data.choice });
            turnEnded = res.turnEnded;
            handledByShared = true;
            if (!turnEnded) throw new HttpsError('invalid-argument', 'Invalid ascension choice.');
            break;
          }
          case 'CANCEL_ASCENSION': {
            applyGameAction(state, 'CANCEL_ASCENSION', data);
            handledByShared = true;
            break;
          }
          case 'SACRIFICE': {
            if (!isPieceAlive(piece) || piece.team !== player.team) {
              throw new HttpsError('permission-denied', 'Invalid sacrifice target.');
            }
            const res = applyGameAction(state, 'SACRIFICE', { pieceId: piece.id });
            turnEnded = res.turnEnded;
            handledByShared = true;
            if (!turnEnded) throw new HttpsError('failed-precondition', 'Unit cannot be sacrificed.');
            break;
          }
          case 'RELEASE': {
            if (!isPieceAlive(piece) || piece.team !== player.team) {
              throw new HttpsError('permission-denied', 'Invalid release target.');
            }
            const res = applyGameAction(state, 'RELEASE', { pieceId: piece.id });
            turnEnded = res.turnEnded;
            handledByShared = true;
            if (!turnEnded) throw new HttpsError('failed-precondition', 'Unit cannot be released.');
            break;
          }
          case 'DESPAWN': {
            if (!isPieceAlive(piece) || piece.team !== player.team || piece.key !== 'snowIceWisp') {
              throw new HttpsError('permission-denied', 'Invalid despawn target.');
            }
            const res = applyGameAction(state, 'DESPAWN', { pieceId: piece.id });
            turnEnded = res.turnEnded;
            handledByShared = true;
            if (!turnEnded) throw new HttpsError('failed-precondition', 'Unit cannot be despawned.');
            break;
          }
          default:
            break;
        }
        if (!handledByShared && turnEnded && !state.gameOver && !Logic.checkAscensionReady(state)) Logic.switchTurn(state);
      });
    }

    const status = state.gameOver ? 'FINISHED' : room.status;
    const moveIndex = (room.moveIndex || 0) + 1;
    const lastAction = {
      type: actionType,
      pieceId: data.pieceId ?? null,
      r: data.r ?? null,
      c: data.c ?? null,
      isHighway: actionType === 'MOVE' ? lastActionIsHighway : false,
      target: data.target || null,
      abilityKey: typeof data.abilityKey === 'string' ? data.abilityKey.slice(0, 64) : null,
      choice: typeof data.choice === 'string' ? data.choice.slice(0, 32) : null,
      senderUid: uid,
      senderId: player.id,
      moveIndex,
      timestamp: now
    };
    const nextRoom = {
      ...room,
      gameState: serializeGameState(state),
      status,
      moveIndex,
      lastAction,
      updatedAt: now,
      turnStartedAt: now,
      expireAt: roomTtl(status)
    };
    transaction.update(roomRef, {
      gameState: nextRoom.gameState,
      status,
      moveIndex,
      lastAction,
      updatedAt: now,
      turnStartedAt: now,
      expireAt: nextRoom.expireAt
    });
    writeSummary(transaction, nextRoom);
    return { success: true, moveIndex, status };
  });
}

// SECTION: LEAVE ROOM
async function leaveRoom(uid, input) {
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
      Logic.withGameState(state, () => Logic.endGame(players[0].team, state));
      gameState = serializeGameState(state);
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
async function heartbeat(uid, input) {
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
async function disbandRoom(uid, input) {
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
async function checkStatus(uid, input) {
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

// SECTION: HANDLER
export async function handleRoomCommand(uid, input) {
  const data = input && typeof input === 'object' ? input : {};
  switch (data.command) {
    case 'CREATE': return createRoom(uid, data);
    case 'JOIN': return joinRoom(uid, data);
    case 'QUICK_MATCH': return quickMatch(uid, data);
    case 'SELECT_FACTION': return selectFaction(uid, data);
    case 'ACTION': return dispatchAction(uid, data);
    case 'LEAVE': return leaveRoom(uid, data);
    case 'HEARTBEAT': return heartbeat(uid, data);
    case 'DISBAND': return disbandRoom(uid, data);
    case 'CHECK_STATUS': return checkStatus(uid, data);
    default: throw new HttpsError('invalid-argument', 'Unknown room command.');
  }
}

// SECTION: CLEANUP STALE ROOMS
export async function runCleanupStaleRooms() {
  const firestore = getDb();
  const baseQuery = firestore.collection('rooms')
    .where('status', 'in', ['WAITING', 'PLAYING']);
  let lastDoc = null;
  const now = Date.now();

  for (let page = 0; page < 5; page += 1) {
    let queryRef = baseQuery.limit(100);
    if (lastDoc) queryRef = queryRef.startAfter(lastDoc);
    const snapshot = await queryRef.get();
    if (snapshot.empty) break;

    for (let i = 0; i < snapshot.docs.length; i += 10) {
      const chunk = snapshot.docs.slice(i, i + 10);
      await Promise.allSettled(chunk.map((document) => {
        const roomRef = document.ref;
        return firestore.runTransaction(async (transaction) => {
          const current = await transaction.get(roomRef);
          if (!current.exists) return;
          const room = current.data();
          if (!['WAITING', 'PLAYING'].includes(room.status)) return;
          const players = room.players || [];
          const active = players.filter((player) => (
            now - (player.lastSeen || room.updatedAt || room.createdAt || 0) <= INACTIVITY_TIMEOUT_MS
          ));
          const waitingExpired = room.status === 'WAITING'
            && now - (room.createdAt || 0) > LOBBY_WAIT_TIMEOUT_MS;
          const playingAbandoned = room.status === 'PLAYING' && active.length === 0;
          const disconnected = room.status === 'PLAYING' && players.length === 2 && active.length === 1;
          if (!waitingExpired && !playingAbandoned && !disconnected) return;

          let status = 'DISBANDED';
          let gameState = room.gameState;
          let disbandReason = waitingExpired ? 'WAIT_TIMEOUT' : 'INACTIVITY';
          if (disconnected && active[0]?.team) {
            const state = parseGameState(room.gameState);
            Logic.withGameState(state, () => Logic.endGame(active[0].team, state));
            gameState = serializeGameState(state);
            status = 'FINISHED';
            disbandReason = 'OPPONENT_DISCONNECTED';
          }
          const nextRoom = {
            ...room,
            status,
            gameState,
            disbandReason,
            updatedAt: now,
            expireAt: roomTtl(status)
          };
          transaction.update(roomRef, {
            status,
            gameState,
            disbandReason,
            updatedAt: now,
            expireAt: nextRoom.expireAt
          });
          writeSummary(transaction, nextRoom);
        });
      }));
    }

    lastDoc = snapshot.docs[snapshot.docs.length - 1];
    if (snapshot.docs.length < 100) break;
  }
}
