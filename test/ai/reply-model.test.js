import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReplyHistory, replyFactors } from '../../shared/ai/replyModel.js';
import { openingCounts } from '../../shared/ai/openingCounts.js';
import { legalActions } from '../../shared/ai/engine.js';
import { search } from '../../shared/ai/mcts.js';
import { initGame } from '../../shared/logic.js';

const move = { type: 'MOVE', data: { pieceId: 2 } };
const factors = history => replyFactors(openingCounts, history, 'quick', 'snow', move);

test('opening counts predict only through the eighth action', () => {
  const history = { opponent: 'ash', ply: 0, recent: [] };
  assert.ok(factors(history).size);
  assert.equal(factors({ ...history, ply: 7 }).size, 0);
  assert.ok(Object.keys(openingCounts).every(key => Number(key.split('/')[2]) < 8));
  assert.ok(Object.values(openingCounts).every(row => Object.keys(row).every(k => /^[MA]\d+$/.test(k))));
});

test('opponent observations decay and reset without carrying opening data into resumed games', () => {
  const tracker = createReplyHistory();
  tracker.reset('ash', true);
  const human = { currentTurn: 'ash', abilityContext: { piece: { id: 9 } } };
  tracker.record({ currentTurn: 'snow' }, 'MOVE', move.data, 'ash');
  assert.deepEqual(tracker.snapshot('ash').recent, []);
  tracker.record(human, 'MOVE', { pieceId: 10 }, 'ash');
  tracker.record(human, 'HANDLE_CLICK', {}, 'ash');
  assert.equal(factors(tracker.snapshot('ash')).size, 0);
  tracker.record(human, 'MOVE', { pieceId: 11 }, 'ash');
  const weights = factors(tracker.snapshot('ash'));
  assert.ok(weights.get('M11') > weights.get('A9') && weights.get('A9') > weights.get('M10'));
  for (let i = 0; i < 15; i++) tracker.record(human, 'MOVE', { pieceId: 10 }, 'ash');
  assert.equal(tracker.snapshot('ash').recent.length, 12);
  assert.ok(factors(tracker.snapshot('ash')).get('M10') <= 0.24);
  assert.deepEqual(tracker.snapshot('snow').recent, []);
  tracker.reset('ash');
  assert.deepEqual(tracker.snapshot('ash').recent, []);
  assert.equal(tracker.snapshot('ash').ply, 0);
});

test('reply adaptation retains legal root choices and fixed work in both formats', () => {
  for (const format of ['quick','classic9']) {
    const gs = initGame({ quiet: true }, format);
    gs.gameStarted = true;
    gs.currentTurn = 'snow';
    const legal = legalActions(gs);
    const replyHistory = { opponent: 'ash', ply: 0, recent: [] };
    const result = search(gs, { replyHistory, seed: 1, maxIterations: 128, timeMs: 1000 });
    assert.equal(result.stats.iterations, 128);
    assert.ok(legal.some(a => JSON.stringify(a) === JSON.stringify(result.action)));
    assert.equal(result.tree.root.children.length > 1, true);
  }
});
