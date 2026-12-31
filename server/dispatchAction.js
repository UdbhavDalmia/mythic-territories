// SECTION: IMPORTS
import { insideBoard } from '../shared/modes/battleConfig.js';
import * as Logic from '../shared/logic.js';
import * as C from '../shared/constants.js';
import * as E from '../shared/utils.js';
import { applyGameAction } from '../shared/actions.js';
import { serializeGameState } from './gameState.js';
import { HttpsError, getDb, roomTtl } from './db.js';
import { normalizeCode, assertParticipant, playableState, writeSummary } from './rooms.js';

// SECTION: ACTION ALLOWLIST & HELPERS
export const ALLOWED_ACTIONS = new Set([
  'MOVE', 'ABILITY', 'HANDLE_CLICK', 'CANCEL_TARGETING', 'CANCEL_HIT_AND_RUN',
  'ASCENSION_CHOICE', 'CANCEL_ASCENSION', 'SACRIFICE', 'RELEASE',
  'DESPAWN', 'TIMEOUT'
]);

const TARGETING_STATES = new Set([
  Logic.GameState.ABILITY_TARGETING,
  Logic.GameState.WALL_PLACEMENT_FIRST,
  Logic.GameState.WALL_PLACEMENT_SECOND,
  Logic.GameState.WALL_PLACEMENT_THIRD
]);

const isStrictNumber = (value) => (typeof value === 'number'
  ? Number.isFinite(value)
  : (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))));

const isStrictInteger = (value) => isStrictNumber(value) && Number.isInteger(Number(value));

function sanitizePieceId(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value)) return value;
  return null;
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
export async function dispatchAction(uid, input) {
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
    if (state.gameOver) throw new HttpsError('failed-precondition', 'Match is already over.');

    const now = Date.now();
    if (state.battleStartTime && now < state.battleStartTime && actionType !== 'TIMEOUT') {
      throw new HttpsError('failed-precondition', 'Battle countdown is still active.');
    }
    applyServerClock(room, state, now);

    let lastActionIsHighway = false;
    let sanitizedTarget = null;
    let isNoOp = false;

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

      const coordsOk = (value) => value && isStrictNumber(value.r) && isStrictNumber(value.c)
        && insideBoard(state, Math.floor(Number(value.r)), Math.floor(Number(value.c)));
      const intCoordsOk = (value) => value && isStrictInteger(value.r) && isStrictInteger(value.c)
        && insideBoard(state, Number(value.r), Number(value.c));
      const piece = state.pieces.find((candidate) => candidate.id === data.pieceId);
      const isPieceAlive = (candidate) => candidate && (typeof candidate.currentHp !== 'number' || candidate.currentHp > 0);

      let matchedMove = null;
      if (actionType === 'MOVE') {
        if (!coordsOk(data) || !isPieceAlive(piece) || piece.team !== player.team) {
          throw new HttpsError('invalid-argument', 'Invalid move.');
        }
        const targetR = Number(data.r);
        const targetC = Number(data.c);
        matchedMove = E.getValidMoves(piece, state).find((move) => {
          const row = Number(move.row ?? move.r);
          const col = Number(move.col ?? move.c);
          return Math.abs(row - targetR) < 1e-6 && Math.abs(col - targetC) < 1e-6;
        }) || null;
        if (!matchedMove) throw new HttpsError('permission-denied', 'Illegal move.');
      }
      if (actionType === 'HANDLE_CLICK' && !coordsOk(data)) {
        throw new HttpsError('invalid-argument', 'Invalid target.');
      }
      if (actionType === 'ABILITY' && data.target && !intCoordsOk(data.target)) {
        throw new HttpsError('invalid-argument', 'Invalid ability target.');
      }

      // Skip committing no-op commands so moveIndex and clock stay untouched.
      if (actionType === 'CANCEL_TARGETING' &&
          !state.selectedPiece &&
          !state.abilityContext &&
          !state.invalidAbilityAttempts &&
          state.currentState === Logic.GameState.AWAITING_PIECE_SELECTION) {
        return { success: true, moveIndex: room.moveIndex || 0, status: room.status, noOp: true };
      }
      if (actionType === 'CANCEL_ASCENSION' &&
          !state.pendingAscension &&
          state.currentState !== Logic.GameState.ASCENSION_CHOICE) {
        return { success: true, moveIndex: room.moveIndex || 0, status: room.status, noOp: true };
      }
      if (actionType === 'HANDLE_CLICK' && !state.pendingHitAndRun && !TARGETING_STATES.has(state.currentState)) {
        return { success: true, moveIndex: room.moveIndex || 0, status: room.status, noOp: true };
      }

      Logic.withGameState(state, () => {
        state.events = [];
        switch (actionType) {
          case 'CANCEL_TARGETING': {
            applyGameAction(state, 'CANCEL_TARGETING', data);
            break;
          }
          case 'MOVE': {
            const moveR = Number(matchedMove.row ?? matchedMove.r);
            const moveC = Number(matchedMove.col ?? matchedMove.c);
            lastActionIsHighway = Boolean(matchedMove.isIcyHighway);
            const res = applyGameAction(state, 'MOVE', {
              pieceId: data.pieceId,
              r: moveR,
              c: moveC,
              isHighway: lastActionIsHighway
            });
            if (!res.turnEnded && state.gameOver !== true && !state.pendingAscension && !state.pendingHitAndRun) {
              throw new HttpsError('failed-precondition', 'Move could not be executed.');
            }
            break;
          }
          case 'CANCEL_HIT_AND_RUN': {
            applyGameAction(state, 'CANCEL_HIT_AND_RUN', data);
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
            // Match shared/logic.js: secondaryAbilityKey uses secondaryAbilityCooldown; others use piece.ability.cooldown.
            const secondary = ownedSecondary && requestedKey === ownedSecondary;
            const cooldown = secondary
              ? (piece.secondaryAbilityCooldown || 0)
              : (piece.ability?.cooldown || 0);
            if (cooldown > 0) throw new HttpsError('failed-precondition', 'Ability is on cooldown.');

            if (data.target) {
              const abilityDef = C.ABILITIES[requestedKey];
              if (!abilityDef.requiresTargeting) {
                applyGameAction(state, 'ABILITY', { pieceId: piece.id, abilityKey: requestedKey, target: null });
              } else if (requestedKey === 'FateLink' || requestedKey === 'GlacialWall') {
                throw new HttpsError('invalid-argument', 'Multi-step abilities must use interactive targeting.');
              } else {
                const targetR = Number(data.target.r);
                const targetC = Number(data.target.c);
                const activated = Logic.activateAbility(piece, requestedKey, state);
                if (activated) {
                  if (!state.gameOver && !Logic.checkAscensionReady(state)) Logic.switchTurn(state);
                } else if (
                  state.currentState !== Logic.GameState.ABILITY_TARGETING ||
                  state.abilityContext?.piece?.id !== piece.id ||
                  state.abilityContext?.abilityKey !== requestedKey
                ) {
                  throw new HttpsError('failed-precondition', 'Ability could not be activated.');
                } else {
                  const res = applyGameAction(state, 'HANDLE_CLICK', { r: targetR + 0.5, c: targetC + 0.5 });
                  if (!res.turnEnded) {
                    throw new HttpsError('permission-denied', 'Invalid or blocked ability target.');
                  }
                }
                sanitizedTarget = { r: targetR, c: targetC };
              }
            } else {
              const prevState = state.currentState;
              const res = applyGameAction(state, 'ABILITY', { pieceId: piece.id, abilityKey: requestedKey });
              if (!res.turnEnded && state.currentState === prevState) {
                throw new HttpsError('failed-precondition', 'Ability could not be activated.');
              }
            }
            break;
          }
          case 'HANDLE_CLICK': {
            if (state.pendingHitAndRun) {
              throw new HttpsError('failed-precondition', 'Complete or cancel Hit and Run reposition first.');
            }
            const beforeState = serializeGameState(state);
            const res = applyGameAction(state, 'HANDLE_CLICK', { r: Number(data.r), c: Number(data.c) });
            if (!res.turnEnded && serializeGameState(state) === beforeState) {
              isNoOp = true;
            }
            break;
          }
          case 'ASCENSION_CHOICE': {
            const res = applyGameAction(state, 'ASCENSION_CHOICE', { choice: data.choice });
            if (!res.turnEnded) throw new HttpsError('invalid-argument', 'Invalid ascension choice.');
            break;
          }
          case 'CANCEL_ASCENSION': {
            applyGameAction(state, 'CANCEL_ASCENSION', data);
            break;
          }
          case 'SACRIFICE': {
            if (!isPieceAlive(piece) || piece.team !== player.team) {
              throw new HttpsError('permission-denied', 'Invalid sacrifice target.');
            }
            const res = applyGameAction(state, 'SACRIFICE', { pieceId: piece.id });
            if (!res.turnEnded) throw new HttpsError('failed-precondition', 'Unit cannot be sacrificed.');
            break;
          }
          case 'RELEASE': {
            if (!isPieceAlive(piece) || piece.team !== player.team) {
              throw new HttpsError('permission-denied', 'Invalid release target.');
            }
            const res = applyGameAction(state, 'RELEASE', { pieceId: piece.id });
            if (!res.turnEnded) throw new HttpsError('failed-precondition', 'Unit cannot be released.');
            break;
          }
          case 'DESPAWN': {
            if (!isPieceAlive(piece) || piece.team !== player.team || piece.key !== 'snowIceWisp') {
              throw new HttpsError('permission-denied', 'Invalid despawn target.');
            }
            const res = applyGameAction(state, 'DESPAWN', { pieceId: piece.id });
            if (!res.turnEnded) throw new HttpsError('failed-precondition', 'Unit cannot be despawned.');
            break;
          }
          default:
            break;
        }
      });
    }

    if (isNoOp) {
      return { success: true, moveIndex: room.moveIndex || 0, status: room.status, noOp: true };
    }

    const status = state.gameOver ? 'FINISHED' : room.status;
    const moveIndex = (room.moveIndex || 0) + 1;
    const lastAction = {
      type: actionType,
      pieceId: sanitizePieceId(data.pieceId),
      r: isStrictNumber(data.r) ? Number(data.r) : null,
      c: isStrictNumber(data.c) ? Number(data.c) : null,
      isHighway: actionType === 'MOVE' ? lastActionIsHighway : false,
      target: sanitizedTarget,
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
