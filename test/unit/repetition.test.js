import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '../../shared/logic.js';
import { cloneForSearch, applyAction } from '../../shared/ai/engine.js';
import { search, boardSig } from '../../shared/ai/mcts.js';
import { actionSig } from '../../shared/ai/candidates.js';

function baseState() {
  const gs = { testMode: false };
  Logic.initGame(gs);
  gs.gameStarted = true;
  gs.quiet = true;
  gs.searchMode = true;
  return gs;
}

describe('Q3: repetition control (shared/ai/mcts.js)', () => {
  it('penalizes repeated board states and prefers a non-repeating action', () => {
    const gs = baseState();
    // First search with no history
    const baseRes = search(gs, { team: 'snow', profile: 'balanced', timeMs: 5000, maxIterations: 32, seed: 42, leafMode: 'static' });
    assert.ok(baseRes.action);

    // Compute the resulting signature of baseRes.action and repeat it 6 times in history
    const c = cloneForSearch(gs);
    applyAction(c, baseRes.action);
    const repeatSig = boardSig(c);
    const history = Array(6).fill(repeatSig);

    const penRes = search(gs, {
      team: 'snow',
      profile: 'balanced',
      timeMs: 5000,
      maxIterations: 32,
      seed: 42,
      leafMode: 'static',
      history
    });
    assert.ok(penRes.action);
    // Check that the repeated child recorded the capped 0.3 penalty in stats.top
    const repEntry = penRes.stats.top.find((t) => {
      const cc = cloneForSearch(gs);
      applyAction(cc, t.action);
      return boardSig(cc) === repeatSig;
    });
    if (repEntry && repEntry.action.type !== 'MOVE') {
      // Non-attack abilities receive the 0.3 cap
      assert.equal(repEntry.repetitionPenalty, 0.3);
    }
    assert.notEqual(actionSig(penRes.action), actionSig(baseRes.action), 'should steer away from heavily repeated non-attack state');
  });

  it('caps repetition penalty at 0.3 even with many repeats in history', () => {
    const gs = baseState();
    const baseRes = search(gs, { team: 'snow', profile: 'balanced', timeMs: 5000, maxIterations: 24, seed: 7, leafMode: 'static' });
    const c = cloneForSearch(gs);
    applyAction(c, baseRes.action);
    const repeatSig = boardSig(c);
    const history = Array(12).fill(repeatSig);

    const penRes = search(gs, {
      team: 'snow',
      profile: 'balanced',
      timeMs: 5000,
      maxIterations: 24,
      seed: 7,
      leafMode: 'static',
      history
    });
    for (const entry of penRes.stats.top) {
      assert.ok(entry.repetitionPenalty <= 0.3, `penalty ${entry.repetitionPenalty} exceeded 0.3 cap`);
      assert.ok(entry.repetitionPenalty >= 0, `penalty ${entry.repetitionPenalty} was negative`);
    }
  });
});
