import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '../../shared/logic.js';
import { generatePositions } from '../../sim/lib/positions.mjs';
import { search } from '../../shared/ai/mcts.js';
import { positionalKey } from '../../shared/ai/helpers.js';
import { getStateCache, ensureSpatialGrid, releaseSearchCache } from '../../shared/stateCache.js';
import { canFastPlainMove, cloneForSearch, legalActions, applyAction, isTerminal } from '../../shared/ai/engine.js';

describe('AI engine action invariants', () => {
  it('allocates private spatial buffers only on first use', () => {
    const gs = { testMode: false, quiet: true };
    Logic.initGame(gs);
    const c = cloneForSearch(gs);
    assert.equal(getStateCache(c).occGrid, null);
    const grid = ensureSpatialGrid(c);
    assert.ok(grid.occGrid instanceof Uint32Array);
    assert.equal(grid.occGrid.buffer, grid.blockerGrid.buffer);
    assert.ok(Array.isArray(ensureSpatialGrid(gs).occGrid));
    const first = c.pieces[0];
    assert.equal(grid.occGrid[first.row * 10 + first.col], 1);
    assert.notEqual(grid.occGrid, ensureSpatialGrid(gs).occGrid);
    assert.equal(grid.occGrid, ensureSpatialGrid(c).occGrid);
    assert.deepEqual(legalActions(c), legalActions(gs));
  });

  it('keeps parent turn effects intact after exploring plain moves', () => {
    const [{ gs }] = generatePositions({ count: 1, seedStart: 50000, minTurn: 8, sampleEvery: 4 });
    const { tree } = search(gs, {
      timeMs: 5000, maxIterations: 256, seed: 1, cPuct: 1.2,
      widening: { w0: 3, k: 1, alpha: 0.45 }
    });
    // Only root replies retain snapshots between searches.
    const stack = [...tree.root.children];
    while (stack.length) {
      const node = stack.pop();
      if (node.parent !== tree.root) assert.equal(node.state, null);
      stack.push(...node.children);
    }
    let checked = 0;
    for (const parent of tree.root.children) {
      const replay = cloneForSearch(tree.root.state);
      applyAction(replay, parent.action);
      assert.equal(parent.posSig, positionalKey(replay));
      if (!parent.children.some(child => canFastPlainMove(replay, child.action))) continue;
      checked++;
      for (const key of ['pieces', 'debuffs', 'factionPassives', 'movePulses', 'snowTerritory', 'ashTerritory']) {
        assert.deepEqual(parent.state[key], replay[key], key);
      }
    }
    assert.ok(checked > 0);
  });

  for (const format of ['classic9', 'quick']) {
    it(format + ' restores an evicted board two plies later without losing visits', () => {
      const [{ gs }] = generatePositions({ format, count: 1, seedStart: 50000, minTurn: 8 });
      const opts = { timeMs: 10000, maxIterations: 512, seed: 1 };
      const { tree } = search(gs, opts);
      const reply = tree.root.children.flatMap(n => n.children)
        .filter(n => !n.terminal && n.children.length)
        .sort((a, b) => b.visits - a.visits)[0];
      assert.ok(reply);
      assert.equal(reply.state, null);
      const board = cloneForSearch(gs);
      applyAction(board, reply.parent.action);
      applyAction(board, reply.action);
      const visits = reply.visits;
      const next = search(board, { ...opts, prevTree: tree });
      assert.equal(next.stats.reusedVisits, visits);
      assert.equal(next.tree.root.visits, visits + next.stats.iterations);
      assert.equal(positionalKey(next.tree.root.state), positionalKey(board));
      for (const child of next.tree.root.children) {
        assert.ok(child.state);
        assert.ok(child.children.every(node => node.state === null));
      }
    });
  }

  it('cloneForSearch isolates mutations from original state', () => {
    const gs = { testMode: false, quiet: true };
    Logic.initGame(gs);
    const origHp = gs.pieces[0].currentHp;
    const origTurn = gs.currentTurn;
    const c = cloneForSearch(gs);
    c.pieces[0].currentHp = 0;
    c.currentTurn = origTurn === 'snow' ? 'ash' : 'snow';
    assert.equal(gs.pieces[0].currentHp, origHp);
    assert.equal(gs.currentTurn, origTurn);
  });

  it('applyAction returns applied:true on effective action and applied:false on null', () => {
    const gs = { testMode: false, quiet: true };
    Logic.initGame(gs);
    const nullRes = applyAction(gs, null);
    assert.equal(nullRes.applied, false);

    const acts = legalActions(gs);
    const move = acts.find((a) => a.type === 'MOVE');
    const c = cloneForSearch(gs);
    const res = applyAction(c, move);
    assert.equal(res.applied, true);
  });

  it('isTerminal handles gameOver and leader presence', () => {
    const gs = { testMode: false, quiet: true };
    Logic.initGame(gs);
    assert.deepEqual(isTerminal(gs), { over: false, winner: null });

    const c = cloneForSearch(gs);
    const snowLeader = c.pieces.find((p) => p.team === 'snow' && p.key.includes('Lord'));
    snowLeader.currentHp = 0;
    assert.deepEqual(isTerminal(c), { over: true, winner: 'ash' });
  });
});

it('detaches the move cache when a branch writes or changes global flags', () => {
  const gs = Logic.initGame({ quiet: true }, 'quick');
  gs.gameStarted = true;
  const actions = legalActions(gs);
  const a = cloneForSearch(gs);
  const b = cloneForSearch(gs);
  const original = getStateCache(gs).moveCache;
  assert.ok(original.size > 0);
  assert.equal(getStateCache(a).moveCache, original);
  assert.equal(getStateCache(b).moveCache, original);
  a.pieces[0].agility += 1;
  legalActions(a);
  assert.notEqual(getStateCache(a).moveCache, original);
  b.factionPassives.ash.territory.ScorchedEarth = true;
  legalActions(b);
  assert.notEqual(getStateCache(b).moveCache, original);
  assert.equal(getStateCache(gs).moveCache, original);
  assert.deepEqual(legalActions(gs), actions);
});

it('releases discarded search caches without clearing live or sibling moves', () => {
  const gs = Logic.initGame({ quiet: true }, 'quick');
  gs.gameStarted = true;
  const expected = legalActions(gs);
  const live = getStateCache(gs);
  const discarded = cloneForSearch(gs, true);
  const sibling = cloneForSearch(gs, true);
  const stale = ensureSpatialGrid(discarded);
  assert.equal(stale.moveCache, live.moveCache);
  releaseSearchCache(discarded);
  releaseSearchCache(discarded);
  releaseSearchCache(gs);
  assert.notEqual(getStateCache(discarded), stale);
  assert.equal(getStateCache(discarded).occGrid, null);
  assert.equal(getStateCache(gs), live);
  assert.equal(getStateCache(sibling).moveCache, live.moveCache);
  assert.ok(live.moveCache.size);
  assert.deepEqual(legalActions(sibling), expected);
});

for (const format of ['quick', 'classic9']) {
  it(format + ' rebuilds a two-action reuse path without repopulating discarded parents', () => {
    const gs = Logic.initGame({ quiet: true }, format);
    gs.gameStarted = true;
    const options = { timeMs: 3000, maxIterations: 128, seed: 4, useTacticalSearch: false };
    const { tree } = search(gs, options);
    const parent = tree.root.children.find(c => c.children.length > 0);
    const target = parent.children[0];
    const original = JSON.stringify(tree.root.state);
    let expected = cloneForSearch(tree.root.state);
    assert.ok(applyAction(expected, parent.action).applied);
    expected = cloneForSearch(expected);
    assert.ok(applyAction(expected, target.action).applied);
    parent.state = null;
    target.state = null;
    const next = search(expected, { ...options, prevTree: tree, maxIterations: 8 });
    assert.ok(next.stats.reused);
    assert.equal(parent.state, null);
    assert.equal(JSON.stringify(tree.root.state), original);
    assert.equal(positionalKey(next.tree.root.state), positionalKey(expected));
    assert.deepEqual(next.tree.root.state.pieces, expected.pieces);
    assert.deepEqual(legalActions(next.tree.root.state), legalActions(expected));
  });
}
