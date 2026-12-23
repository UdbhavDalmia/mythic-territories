import * as Logic from './logic.js';

/**
 * Shared rules-engine action dispatcher used by client (Game.jsx), server
 * (server/functions.js), and AI engine (shared/ai/engine.js).
 *
 * Keeps animation flags, auth/permission checks, HttpsError throwing, and
 * TOGGLE_TEST_MODE image handling out of the shared layer.
 *
 * @param {Object} state - Mutable rules game state.
 * @param {string} type - Action type string (MOVE, ABILITY, HANDLE_CLICK, etc.).
 * @param {Object} [data={}] - Action payload.
 * @param {Object} [hooks={}] - Optional `{ before, after }` callbacks.
 * @returns {{ turnEnded: boolean, ascensionPending: boolean, gameOver: boolean }}
 */
export function applyGameAction(state, type, data = {}, hooks = {}) {
  if (!state) {
    return { turnEnded: false, ascensionPending: false, gameOver: false };
  }

  if (typeof hooks.before === 'function') {
    hooks.before(state, type, data);
  }

  const find = (id) => (state.pieces || []).find((x) => x && x.id === id);
  let turnEnded = false;

  switch (type) {
    case 'SELECT_PIECE': {
      if (state.pendingHitAndRun) break;
      const p = find(data.pieceId);
      if (p) Logic.selectPiece(p, state);
      else Logic.deselectPiece(state);
      break;
    }

    case 'CANCEL_TARGETING':
      Logic.deselectPiece(state);
      break;

    case 'CANCEL_HIT_AND_RUN':
      if (Logic.cancelHitAndRun(state)) turnEnded = true;
      break;

    case 'MOVE': {
      const mp = find(data.pieceId);
      if (mp) {
        turnEnded = Logic.movePiece(mp, Number(data.r), Number(data.c), Boolean(data.isHighway), state);
      }
      break;
    }

    case 'ABILITY': {
      const cp = find(data.pieceId);
      if (cp) {
        if (data.target) {
          turnEnded = Logic.executeAbility(cp, data.target, data.abilityKey, state, Boolean(data.isAiTurn));
        } else {
          turnEnded = Logic.activateAbility(cp, data.abilityKey || data.unleashCostOrKey || 0, state);
        }
      }
      break;
    }

    case 'HANDLE_CLICK':
      turnEnded = Logic.handleAbilityClick(Number(data.r), Number(data.c), state);
      break;

    case 'SWITCH_TURN':
      turnEnded = true;
      break;

    case 'ASCENSION_CHOICE':
      turnEnded = Logic.executeAscensionChoice(data.choice, state);
      break;

    case 'CANCEL_ASCENSION':
      Logic.cancelAscensionChoice(state);
      break;

    case 'SACRIFICE':
      turnEnded = Logic.executeSacrifice(find(data.pieceId), state);
      break;

    case 'RELEASE':
      turnEnded = Logic.executeRelease(find(data.pieceId), state);
      break;

    case 'DESPAWN':
      Logic.despawnPiece(find(data.pieceId), state);
      turnEnded = true;
      break;

    case 'TIMEOUT':
      Logic.endGame(data.team === 'snow' ? 'ash' : 'snow', state);
      break;

    default:
      break;
  }

  let ascensionPending = false;
  if (turnEnded && !state.gameOver) {
    ascensionPending = Boolean(Logic.checkAscensionReady(state));
    if (!ascensionPending) {
      Logic.switchTurn(state);
    }
  } else if (state.pendingAscension) {
    ascensionPending = true;
  }

  const result = {
    turnEnded: Boolean(turnEnded),
    ascensionPending,
    gameOver: Boolean(state.gameOver)
  };

  if (typeof hooks.after === 'function') {
    hooks.after(state, type, data, result);
  }

  return result;
}
