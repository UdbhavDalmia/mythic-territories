import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '../../shared/logic.js';
import { getValidMoves } from '../../shared/utils.js';
import { applyGameAction } from '../../shared/actions.js';

function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function legacyApply(state, type, data = {}) {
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
      if (mp) turnEnded = Logic.movePiece(mp, Number(data.r), Number(data.c), Boolean(data.isHighway), state);
      break;
    }
    case 'ABILITY': {
      const cp = find(data.pieceId);
      if (cp) {
        if (data.target) turnEnded = Logic.executeAbility(cp, data.target, data.abilityKey, state, Boolean(data.isAiTurn));
        else turnEnded = Logic.activateAbility(cp, data.abilityKey || data.unleashCostOrKey || 0, state);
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
    if (!ascensionPending) Logic.switchTurn(state);
  } else if (state.pendingAscension) {
    ascensionPending = true;
  }
  return { turnEnded: Boolean(turnEnded), ascensionPending, gameOver: Boolean(state.gameOver) };
}

function stateSnapshot(gs) {
  return {
    currentTurn: gs.currentTurn,
    turnCount: gs.turnCount,
    currentState: gs.currentState,
    gameOver: Boolean(gs.gameOver),
    winner: gs.winner || null,
    selectedPieceId: gs.selectedPiece?.id ?? null,
    shrineChargeLevel: gs.shrineChargeLevel,
    shrineIsOverloaded: Boolean(gs.shrineIsOverloaded),
    trappedPiece: gs.trappedPiece ?? null,
    pendingAscension: gs.pendingAscension || null,
    pendingHitAndRun: gs.pendingHitAndRun || null,
    pieces: (gs.pieces || [])
      .map((p) => ({
        id: p.id,
        key: p.key,
        team: p.team,
        row: Number(p.row.toFixed(6)),
        col: Number(p.col.toFixed(6)),
        currentHp: p.currentHp,
        def: p.def,
        strength: p.strength,
        agility: p.agility,
        isTrapped: Boolean(p.isTrapped),
        isRooted: Boolean(p.isRooted),
        cooldown: p.ability?.cooldown ?? 0
      }))
      .sort((a, b) => a.id - b.id),
    snowTerritory: [...(gs.snowTerritory || [])].sort(),
    ashTerritory: [...(gs.ashTerritory || [])].sort()
  };
}

describe('Unit: shared/actions.js applyGameAction', () => {
  test('supports optional before/after hooks and returns { turnEnded, ascensionPending, gameOver }', () => {
    const gs = { testMode: false };
    Logic.initGame(gs);
    gs.gameStarted = true;
    const calls = [];
    const res = applyGameAction(gs, 'SWITCH_TURN', {}, {
      before: (_s, type) => calls.push(`before:${type}`),
      after: (_s, type, _d, out) => calls.push(`after:${type}:${out.turnEnded}`)
    });
    assert.deepEqual(res, { turnEnded: true, ascensionPending: false, gameOver: false });
    assert.deepEqual(calls, ['before:SWITCH_TURN', 'after:SWITCH_TURN:true']);
  });

  test('matches legacy direct Logic.* path for every action type', () => {
    const cases = [
      (gs, fn) => {
        const p = gs.pieces.find((x) => x.team === 'snow');
        return fn(gs, 'SELECT_PIECE', { pieceId: p.id });
      },
      (gs, fn) => fn(gs, 'CANCEL_TARGETING', {}),
      (gs, fn) => {
        const p = gs.pieces.find((x) => x.team === 'snow');
        gs.pendingHitAndRun = { team: 'snow', pieceId: p.id, maxDist: 1.05 };
        return fn(gs, 'CANCEL_HIT_AND_RUN', {});
      },
      (gs, fn) => {
        const p = gs.pieces.find((x) => x.team === 'snow' && getValidMoves(x, gs).length > 0);
        const m = getValidMoves(p, gs)[0];
        fn(gs, 'SELECT_PIECE', { pieceId: p.id });
        return fn(gs, 'MOVE', { pieceId: p.id, r: m.row, c: m.col, isHighway: false });
      },
      (gs, fn) => fn(gs, 'SWITCH_TURN', {}),
      (gs, fn) => {
        const p = gs.pieces.find((x) => x.team === 'snow' && !x.key.includes('Lord'));
        p.isTrapped = true;
        gs.trappedPiece = p.id;
        gs.shrineIsOverloaded = true;
        return fn(gs, 'SACRIFICE', { pieceId: p.id });
      },
      (gs, fn) => {
        const p = gs.pieces.find((x) => x.team === 'snow' && !x.key.includes('Lord'));
        p.isTrapped = true;
        gs.trappedPiece = p.id;
        gs.shrineIsOverloaded = true;
        fn(gs, 'SACRIFICE', { pieceId: p.id });
        return fn(gs, 'CANCEL_ASCENSION', {});
      },
      (gs, fn) => {
        const p = gs.pieces.find((x) => x.team === 'snow' && !x.key.includes('Lord'));
        p.isTrapped = true;
        gs.trappedPiece = p.id;
        gs.shrineIsOverloaded = true;
        fn(gs, 'SACRIFICE', { pieceId: p.id });
        return fn(gs, 'ASCENSION_CHOICE', { choice: 'PathA' });
      },
      (gs, fn) => {
        const p = gs.pieces.find((x) => x.team === 'snow' && !x.key.includes('Lord'));
        p.isTrapped = true;
        gs.trappedPiece = p.id;
        gs.shrineIsOverloaded = true;
        return fn(gs, 'RELEASE', { pieceId: p.id });
      },
      (gs, fn) => {
        const wisp = Logic.createPiece(4, 4, 'snowIceWisp', 'snow', gs);
        gs.pieces.push(wisp);
        return fn(gs, 'DESPAWN', { pieceId: wisp.id });
      },
      (gs, fn) => fn(gs, 'TIMEOUT', { team: 'snow' }),
      (gs, fn) => {
        const p = gs.pieces.find((x) => x.team === 'snow' && x.ability?.key);
        fn(gs, 'SELECT_PIECE', { pieceId: p.id });
        return fn(gs, 'ABILITY', { pieceId: p.id, abilityKey: p.ability.key });
      },
      (gs, fn) => {
        const p = gs.pieces.find((x) => x.team === 'snow' && x.ability?.key);
        fn(gs, 'SELECT_PIECE', { pieceId: p.id });
        fn(gs, 'ABILITY', { pieceId: p.id, abilityKey: p.ability.key });
        return fn(gs, 'HANDLE_CLICK', { r: 5.5, c: 5.5 });
      }
    ];

    for (let i = 0; i < cases.length; i++) {
      const a = { testMode: false };
      const b = { testMode: false };
      Logic.initGame(a);
      Logic.initGame(b);
      a.gameStarted = true;
      b.gameStarted = true;

      const resA = Logic.withGameState(a, () => cases[i](a, applyGameAction));
      const resB = Logic.withGameState(b, () => cases[i](b, legacyApply));
      assert.deepEqual(resA, resB, `result mismatch on action case ${i}`);
      assert.deepEqual(stateSnapshot(a), stateSnapshot(b), `state mismatch on action case ${i}`);
    }
  });

  test('matches legacy direct Logic.* path across 20 recorded seeded games', () => {
    for (let g = 0; g < 20; g++) {
      const rand = seededRng(1000 + g);
      const a = { testMode: true };
      const b = { testMode: true };
      Logic.initGame(a);
      Logic.initGame(b);
      a.gameStarted = true;
      b.gameStarted = true;

      for (let turn = 0; turn < 30 && !a.gameOver && !b.gameOver; turn++) {
        const mine = a.pieces.filter((p) => p.team === a.currentTurn && (p.currentHp === undefined || p.currentHp > 0));
        if (!mine.length) break;
        const p = mine[Math.floor(rand() * mine.length)];
        const moves = getValidMoves(p, a);
        if (!moves.length) {
          const rA = Logic.withGameState(a, () => applyGameAction(a, 'SWITCH_TURN', {}));
          const rB = Logic.withGameState(b, () => legacyApply(b, 'SWITCH_TURN', {}));
          assert.deepEqual(rA, rB, `game ${g} turn ${turn} switch result mismatch`);
          continue;
        }
        const m = moves[Math.floor(rand() * moves.length)];
        const rA = Logic.withGameState(a, () => {
          applyGameAction(a, 'SELECT_PIECE', { pieceId: p.id });
          return applyGameAction(a, 'MOVE', { pieceId: p.id, r: m.row, c: m.col, isHighway: Boolean(m.isIcyHighway) });
        });
        const rB = Logic.withGameState(b, () => {
          legacyApply(b, 'SELECT_PIECE', { pieceId: p.id });
          return legacyApply(b, 'MOVE', { pieceId: p.id, r: m.row, c: m.col, isHighway: Boolean(m.isIcyHighway) });
        });
        assert.deepEqual(rA, rB, `game ${g} turn ${turn} move result mismatch`);
        assert.deepEqual(stateSnapshot(a), stateSnapshot(b), `game ${g} turn ${turn} state mismatch`);
      }
    }
  });
});
