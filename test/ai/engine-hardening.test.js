import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '../../shared/logic.js';
import { generatePositions } from '../../sim/lib/positions.mjs';
import { search } from '../../shared/ai/mcts.js';
import { positionalKey } from '../../shared/ai/helpers.js';
import { getStateCache, ensureSpatialGrid } from '../../shared/stateCache.js';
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
    // The small window of recent leaf boards is local to this search.
    const stack = [...tree.root.children];
    while (stack.length) {
      const node = stack.pop();
      if (!node.children.length && node.parent !== tree.root) assert.equal(node.state, null);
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
