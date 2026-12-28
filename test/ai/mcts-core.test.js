import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '../../shared/logic.js';
import { legalActions, applyAction, isTerminal } from '../../shared/ai/engine.js';
import { actionSig } from '../../shared/ai/candidates.js';
import { search } from '../../shared/ai/mcts.js';
import { bumpBoardVersion, invalidateStatCache, markVoronoiDirty } from '../../shared/stateCache.js';

function baseState() {
  const gs = { testMode: false };
  Logic.initGame(gs);
  gs.gameStarted = true;
  gs.quiet = true;
  gs.searchMode = true;
  return gs;
}

function invalidate(gs) {
  bumpBoardVersion(gs);
  invalidateStatCache(gs);
  markVoronoiDirty(gs);
}

describe('MCTS search core', () => {
  it('takes win-in-one immediately', () => {
    const gs = baseState();
    gs.currentTurn = 'snow';
    const snowLord = gs.pieces.find((p) => p && p.team === 'snow' && p.key?.includes('Lord'));
    const ashTyrant = gs.pieces.find((p) => p && p.team === 'ash' && p.key?.includes('Tyrant'));
    assert.ok(snowLord && ashTyrant);
    snowLord.row = 5;
    snowLord.col = 5;
    ashTyrant.row = 5;
    ashTyrant.col = 6;
    ashTyrant.currentHp = 1;
    ashTyrant.deathMeteorCooldown = 99;
    ashTyrant.hasDeathMeteorInvincibility = false;
    // Clear other pieces to isolate puzzle
    for (const p of gs.pieces) {
      if (p && p !== snowLord && p !== ashTyrant) {
        p.currentHp = 0;
        p.row = 0;
        p.col = 0;
      }
    }
    invalidate(gs);

    const res = search(gs, { team: 'snow', profile: 'balanced', timeMs: 500, maxIterations: 100, seed: 7 });
    assert.ok(res.action);
    assert.equal(res.stats.rootValue, 1);
    const c = structuredClone ? Logic.withGameState(gs, () => {
      const copy = baseState();
      copy.pieces = gs.pieces.map((p) => ({ ...p }));
      copy.currentTurn = gs.currentTurn;
      invalidate(copy);
      applyAction(copy, res.action);
      return copy;
    }) : null;
    const term = isTerminal(c);
    assert.equal(term.over, true);
    assert.equal(term.winner, 'snow');
  });

  it('finds forced defense against enemy win-in-one', () => {
    const gs = baseState();
    gs.currentTurn = 'snow';
    const snowLord = gs.pieces.find((p) => p && p.team === 'snow' && p.key?.includes('Lord'));
    const ashTyrant = gs.pieces.find((p) => p && p.team === 'ash' && p.key?.includes('Tyrant'));
    assert.ok(snowLord && ashTyrant);
    snowLord.row = 5;
    snowLord.col = 5;
    snowLord.currentHp = 1;
    ashTyrant.row = 5;
    ashTyrant.col = 6;
    ashTyrant.currentHp = 12;
    for (const p of gs.pieces) {
      if (p && p !== snowLord && p !== ashTyrant) {
        p.currentHp = 0;
        p.row = 0;
        p.col = 0;
      }
    }
    invalidate(gs);

    const res = search(gs, { team: 'snow', profile: 'balanced', timeMs: 500, maxIterations: 64, seed: 11 });
    assert.ok(res.action, 'should return a legal defensive action');
    const legalSigs = new Set(legalActions(gs).map((a) => actionSig(a)));
    assert.ok(legalSigs.has(actionSig(res.action)), 'returned action must be legal');
    assert.notEqual(res.action.type, 'SWITCH_TURN');
  });

  it('is deterministic for same seed and maxIterations', () => {
    const gs = baseState();
    const snapBefore = JSON.stringify(gs.pieces.map((p) => [p.id, p.row, p.col, p.currentHp]));
    const r1 = search(gs, { team: 'snow', profile: 'balanced', timeMs: 5000, maxIterations: 24, seed: 42, leafMode: 'static' });
    const r2 = search(gs, { team: 'snow', profile: 'balanced', timeMs: 5000, maxIterations: 24, seed: 42, leafMode: 'static' });
    const snapAfter = JSON.stringify(gs.pieces.map((p) => [p.id, p.row, p.col, p.currentHp]));

    assert.equal(snapAfter, snapBefore, 'search() must not mutate gs');
    assert.equal(actionSig(r1.action), actionSig(r2.action));
    assert.equal(r1.stats.iterations, r2.stats.iterations);
    assert.equal(r1.stats.nodes, r2.stats.nodes);
    assert.equal(r1.stats.rootValue, r2.stats.rootValue);
  });

  it('respects timeMs within 15% overhead and returns a legal non-switch action', () => {
    const gs = baseState();
    const timeMs = 300;
    const t0 = performance.now();
    const res = search(gs, { team: 'snow', profile: 'balanced', timeMs, maxIterations: 100000, seed: 99 });
    const elapsed = performance.now() - t0;

    assert.ok(res.action);
    const legalSigs = new Set(legalActions(gs).map((a) => actionSig(a)));
    assert.ok(legalSigs.has(actionSig(res.action)));
    assert.notEqual(res.action.type, 'SWITCH_TURN');
    assert.ok(elapsed <= timeMs * 1.15, `expected elapsed (${elapsed.toFixed(1)}ms) <= ${(timeMs * 1.15).toFixed(1)}ms`);
  });

  it('only reuses a tree with the same prior and ordering modes', () => {
    const gs = baseState();
    const opts = { timeMs: Infinity, maxIterations: 24 };
    const baseline = search(gs, opts);
    const experimental = { ...opts, contextPriors: true, moveOrdering: true };
    const fresh = search(gs, { ...experimental, prevTree: baseline.tree });
    assert.equal(fresh.stats.reused, false);
    assert.equal(search(gs, { ...experimental, prevTree: fresh.tree }).stats.reused, true);
  });
});

it('restores bounded TT values only for compatible reuse and counts inherited visits once', () => {
  const gs = baseState();
  const opts = { timeMs: 1000, maxIterations: 96, seed: 7, profile: 'balanced' };
  const first = search(gs, opts);
  const visits = first.tree.root.visits;
  const second = search(gs, { ...opts, prevTree: first.tree });
  assert.equal(second.stats.reusedVisits, visits);
  assert.equal(second.tree.root.visits, visits + second.stats.iterations);
  assert.ok(second.stats.ttRestored > 0 && second.stats.ttRestored <= 32768);
  const disabled = search(gs, { ...opts, prevTree: second.tree, reuseTT: false });
  assert.equal(disabled.stats.ttRestored, 0);
  assert.equal(disabled.stats.reused, true);
  const different = search(gs, { ...opts, prevTree: disabled.tree, profile: 'turtle' });
  assert.equal(different.stats.ttRestored, 0);
  assert.equal(different.stats.reused, false);
});
