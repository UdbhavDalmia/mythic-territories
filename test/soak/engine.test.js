import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '../../shared/logic.js';
import * as C from '../../shared/constants.js';
import { cloneForSearch, legalActions, applyAction, isTerminal } from '../../shared/ai/engine.js';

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

function pickApproachAction(gs, actions, rand) {
  if (!actions.length) return null;
  const side = gs.currentTurn;
  const enemies = gs.pieces.filter((p) => p && (p.currentHp === undefined || p.currentHp > 0) && p.team !== side);
  const attacks = actions.filter((a) => a.type === 'MOVE' && enemies.some((e) => Math.hypot(e.row - a.data.r, e.col - a.data.c) < 0.7));
  if (attacks.length && rand() < 0.7) return attacks[Math.floor(rand() * attacks.length)];
  const abilities = actions.filter((a) => a.type === 'ABILITY' || a.type === 'COMPOSITE');
  if (abilities.length && rand() < 0.3) return abilities[Math.floor(rand() * abilities.length)];
  const moves = actions.filter((a) => a.type === 'MOVE');
  if (moves.length && enemies.length) {
    const leader = enemies.find((e) => e.key?.includes('Lord') || e.key?.includes('Tyrant')) || enemies[0];
    let best = moves[0], bestD = Infinity;
    for (const m of moves) {
      const d = Math.hypot(leader.row - m.data.r, leader.col - m.data.c);
      if (d < bestD) { bestD = d; best = m; }
    }
    return best;
  }
  return actions[Math.floor(rand() * actions.length)];
}

describe('Unit: shared/ai/engine.js', () => {
  test('cloneForSearch + applyAction never mutates the original state', () => {
    const orig = { testMode: false };
    Logic.initGame(orig);
    orig.gameStarted = true;
    const snapBefore = JSON.stringify(orig.pieces.map((p) => [p.id, p.row, p.col, p.currentHp, p.ability?.cooldown ?? 0]));

    const cloned = cloneForSearch(orig);
    const actions = legalActions(cloned);
    assert.ok(actions.length > 0);
    applyAction(cloned, actions[0]);

    const snapAfter = JSON.stringify(orig.pieces.map((p) => [p.id, p.row, p.col, p.currentHp, p.ability?.cooldown ?? 0]));
    assert.equal(snapAfter, snapBefore);
    assert.equal(orig.turnCount, 1);
  });

  test('same seed + same actions produces identical final state (determinism)', () => {
    const run = () => {
      const rand = seededRng(1337);
      const gs = { testMode: false };
      Logic.initGame(gs);
      gs.gameStarted = true;
      gs.quiet = true;
      for (let t = 0; t < 25 && !isTerminal(gs).over; t++) {
        const actions = legalActions(gs);
        if (!actions.length) break;
        const a = pickApproachAction(gs, actions, rand);
        applyAction(gs, a);
      }
      return {
        turn: gs.turnCount,
        currentTurn: gs.currentTurn,
        pieces: gs.pieces.map((p) => [p.id, p.row, p.col, p.currentHp]).sort((x, y) => x[0] - y[0])
      };
    };
    assert.deepEqual(run(), run());
  });

  test('every legal action passes basic server validation rules', () => {
    const gs = { testMode: false };
    Logic.initGame(gs);
    gs.gameStarted = true;
    const actions = legalActions(gs);
    assert.ok(actions.length > 0);
    for (const a of actions) {
      if (a.type === 'MOVE') {
        assert.ok(a.data.r >= 0 && a.data.r < C.ROWS && a.data.c >= 0 && a.data.c < C.COLS);
        const p = gs.pieces.find((x) => x.id === a.data.pieceId);
        assert.equal(p?.team, gs.currentTurn);
      } else if (a.type === 'ABILITY') {
        const p = gs.pieces.find((x) => x.id === a.data.pieceId);
        assert.equal(p?.team, gs.currentTurn);
        assert.ok(C.ABILITIES[a.data.abilityKey]);
        assert.equal(p.ability?.cooldown || 0, 0);
      } else if (a.type === 'DESPAWN') {
        const p = gs.pieces.find((x) => x.id === a.data.pieceId);
        assert.equal(p?.key, 'snowIceWisp');
      } else if (a.type === 'SACRIFICE' || a.type === 'RELEASE') {
        const p = gs.pieces.find((x) => x.id === a.data.pieceId);
        assert.equal(p?.isTrapped, true);
      } else if (a.type === 'COMPOSITE') {
        assert.equal(a.abilityKey, 'GlacialWall');
        assert.equal(a.steps.length, 5);
        assert.equal(a.steps[0].type, 'SELECT_PIECE');
        assert.equal(a.steps[1].type, 'ABILITY');
      }
    }
  });

  test('5,000 approach games finish with 0 exceptions and no illegal states', () => {
    for (let g = 0; g < 5000; g++) {
      const rand = seededRng(5000 + g);
      const gs = { testMode: false };
      Logic.initGame(gs);
      gs.gameStarted = true;
      gs.quiet = true;

      for (let t = 0; t < 40 && !isTerminal(gs).over; t++) {
        const actions = legalActions(gs);
        if (!actions.length) break;
        const a = pickApproachAction(gs, actions, rand);
        applyAction(gs, a);

        for (const p of gs.pieces) {
          if (!p) continue;
          if (typeof p.currentHp === 'number') {
            assert.ok(p.currentHp >= 0, `negative HP in game ${g} turn ${t}: ${p.key} ${p.currentHp}`);
          }
          assert.ok(
            p.row >= -0.05 && p.row <= C.ROWS && p.col >= -0.05 && p.col <= C.COLS,
            `off-board piece in game ${g} turn ${t}: ${p.key} (${p.row},${p.col})`
          );
        }
      }
    }
  });
});
