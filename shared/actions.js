// SECTION: IMPORTS
import * as Logic from './logic.js';

// SECTION: APPLY GAME ACTION
export function applyGameAction(state, type, data = {}, hooks = {}) {
  if (!state) {
    return { turnEnded: false, ascensionPending: false, gameOver: false };
  }

  if (typeof hooks.before === 'function') {
    hooks.before(state, type, data);
  }

  const find = (id) => (state.pieces || []).find((x) => x && x.id === id);
  let turnEnded = false;

  // SECTION: ACTION DISPATCH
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
      const r = Number(data.r);
      const c = Number(data.c);
      if (mp && Number.isFinite(r) && Number.isFinite(c) && !state.pendingAscension) {
        turnEnded = Logic.movePiece(mp, r, c, Boolean(data.isHighway), state);
      }
      break;
    }

    case 'ABILITY': {
      const cp = find(data.pieceId);
      if (cp && !state.pendingAscension) {
        if (data.target) {
          turnEnded = Logic.executeAbility(cp, data.target, data.abilityKey, state, Boolean(data.isAiTurn));
        } else {
          turnEnded = Logic.activateAbility(cp, data.abilityKey || data.unleashCostOrKey || 0, state);
        }
      }
      break;
    }

    case 'HANDLE_CLICK': {
      const r = Number(data.r);
      const c = Number(data.c);
      if (Number.isFinite(r) && Number.isFinite(c) && !state.pendingAscension) {
        turnEnded = Logic.handleAbilityClick(r, c, state);
      }
      break;
    }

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

    case 'DESPAWN': {
      const target = find(data.pieceId);
      if (target && target.key === 'snowIceWisp') {
        Logic.despawnPiece(target, state);
        turnEnded = true;
      }
      break;
    }

    case 'TIMEOUT':
      Logic.endGame(data.team === 'snow' ? 'ash' : 'snow', state);
      break;

    default:
      break;
  }

  // SECTION: POST-ACTION TURN RESOLUTION
  let ascensionPending = false;
  if (turnEnded && !state.gameOver) {
    ascensionPending = Boolean(Logic.checkAscensionReady(state));
    if (!ascensionPending) {
      if (typeof hooks.beforeSwitchTurn === 'function') hooks.beforeSwitchTurn(state);
      Logic.switchTurn(state);
    }
  } else if (state.pendingAscension) {
    ascensionPending = true;
  }

  const result = {
    turnEnded,
    ascensionPending,
    gameOver: Boolean(state.gameOver)
  };

  if (typeof hooks.after === 'function') {
    hooks.after(state, type, data, result);
  }

  return result;
}
