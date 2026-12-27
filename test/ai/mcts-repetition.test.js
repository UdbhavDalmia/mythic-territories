import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '../../shared/logic.js';
import { cloneForSearch, applyAction } from '../../shared/ai/engine.js';
import { search, boardSig } from '../../shared/ai/mcts.js';
import { positionalKey } from '../../shared/ai/helpers.js';
import { actionSig } from '../../shared/ai/candidates.js';

function baseState() {
  const gs = { testMode: false };
  Logic.initGame(gs);
  gs.gameStarted = true;
  gs.quiet = true;
  gs.searchMode = true;
  return gs;
}

describe('MCTS repetition penalty', () => {
  it('records repetition penalties while retaining visit count as the primary ranking', () => {
    const gs = baseState();
    // First search with no history
    const baseRes = search(gs, { team: 'snow', profile: 'balanced', timeMs: 5000, maxIterations: 32, seed: 42, leafMode: 'static' });
    assert.ok(baseRes.action);

    // Repeat the chosen child's resulting board in history.
    const c = cloneForSearch(gs);
    Logic.withGameState(c, () => applyAction(c, baseRes.action));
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
      Logic.withGameState(cc, () => applyAction(cc, t.action));
      return boardSig(cc) === repeatSig;
    });
    assert.ok(repEntry, 'repeated child should remain in the top results');
    assert.equal(repEntry.repetitionPenalty, 0.3);
    assert.ok(penRes.stats.top.some(entry => entry.visits <= repEntry.visits && entry.repetitionPenalty === 0));
    const maxVisits = Math.max(...penRes.stats.top.map(entry => entry.visits));
    assert.equal(penRes.stats.top[0].visits, maxVisits, 'higher visit count remains the primary ranking');
    if (actionSig(penRes.action) !== actionSig(baseRes.action)) {
      assert.ok(penRes.stats.top[0].visits >= repEntry.visits, 'winner must have at least as many visits as repeated child');
      if (penRes.stats.top[0].visits === repEntry.visits) {
        assert.ok(
          (penRes.stats.top[0].value - penRes.stats.top[0].repetitionPenalty) > (repEntry.value - repEntry.repetitionPenalty),
          'tie-break winner should have higher penalized value'
        );
      }
    }
  });

  it('caps repetition penalty at 0.3 even with many repeats in history', () => {
    const gs = baseState();
    const baseRes = search(gs, { team: 'snow', profile: 'balanced', timeMs: 5000, maxIterations: 24, seed: 7, leafMode: 'static' });
    const c = cloneForSearch(gs);
    Logic.withGameState(c, () => applyAction(c, baseRes.action));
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

  it('matches client positionalKey history against child nodes', () => {
    const gs = baseState();
    const baseRes = search(gs, { team: 'snow', profile: 'balanced', timeMs: 5000, maxIterations: 24, seed: 7, leafMode: 'static' });
    const c = cloneForSearch(gs);
    Logic.withGameState(c, () => applyAction(c, baseRes.action));
    const posKey = positionalKey(c);

    const penRes = search(gs, {
      team: 'snow',
      profile: 'balanced',
      timeMs: 5000,
      maxIterations: 24,
      seed: 7,
      leafMode: 'static',
      history: [posKey, posKey]
    });
    const matched = penRes.stats.top.some((entry) => entry.repetitionPenalty > 0);
    assert.ok(matched, 'expected positionalKey history to trigger a repetitionPenalty > 0');
  });
});
