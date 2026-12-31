import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import { actionSig } from '../../shared/ai/candidates.js';
import { legalActions } from '../../shared/ai/engine.js';
import * as Logic from '../../shared/logic.js';

async function openWorker(t) {
  // Bridge Node's message port to the Web Worker API used by the production entry point.
  const worker = new Worker(`
    const { parentPort, workerData } = require('node:worker_threads');
    globalThis.self = { postMessage: (message) => parentPort.postMessage(message) };
    import(workerData).then(() => {
      parentPort.on('message', (data) => {
        if (data && data.__rawEvent) self.onmessage(data.__rawEvent);
        else self.onmessage({ data, origin: '' });
      });
    });
  `, {
    eval: true,
    execArgv: [],
    workerData: new URL('../../client/src/workers/ai.worker.js', import.meta.url).href
  });
  t.after(() => worker.terminate());
  return {
    send: async (message) => {
      const reply = once(worker, 'message');
      worker.postMessage(message);
      return (await reply)[0];
    },
    post: (message) => worker.postMessage(message)
  };
}

test('AI worker returns correlated reset and invalid-state replies and keeps accepting messages', { timeout: 5000 }, async (t) => {
  const { send, post } = await openWorker(t);
  assert.deepEqual(await send({ type: 'RESET', requestId: 10 }), { requestId: 10, ok: true });
  post({ __rawEvent: { origin: 'https://evil.example', data: { type: 'RESET', requestId: 99 } } });
  assert.deepEqual(await send({ requestId: 11, gameState: { pieces: null } }), {
    requestId: 11,
    bestAction: null,
    info: { ms: 0, iterations: 0, note: 'invalid-state' }
  });
  assert.deepEqual(await send({ type: 'RESET', requestId: 12 }), { requestId: 12, ok: true });
});

test('AI worker replies with a legal action for a live match and no action after game over', { timeout: 5000 }, async (t) => {
  const { send } = await openWorker(t);
  const initial = { testMode: false };
  Logic.initGame(initial);
  initial.gameStarted = true;
  // The worker receives plain ability data, without the engine's effect callbacks.
  const gameState = JSON.parse(JSON.stringify(initial), (key, value) => (
    key === 'snowTerritory' || key === 'ashTerritory' ? new Set(initial[key]) : value
  ));
  const aiConfig = { level: 'easy', personality: 'balanced', timeMs: 25, seed: 42, reuseTree: true };

  aiConfig.replyHistory = {
    opponent: gameState.currentTurn === 'snow' ? 'ash' : 'snow', ply: 0, recent: []
  };
  const reply = await send({ requestId: 20, gameState, aiConfig });
  assert.equal(reply.requestId, 20);
  assert.ok(reply.bestAction);
  assert.notEqual(reply.bestAction.type, 'SWITCH_TURN');
  assert.ok(legalActions(gameState).some((action) => actionSig(action) === actionSig(reply.bestAction)),
    'worker action should be legal on the submitted board');
  assert.match(reply.info.note, /^mcts-/);
  assert.ok(Number.isFinite(reply.info.ms));
  assert.ok(Number.isInteger(reply.info.iterations));

  assert.deepEqual(await send({ type: 'RESET', requestId: 21 }), { requestId: 21, ok: true });
  const finished = await send({ requestId: 22, gameState: { ...gameState, gameOver: true, winner: 'snow' }, aiConfig });
  assert.equal(finished.requestId, 22);
  assert.equal(finished.bestAction, null);
  assert.equal(finished.info.note, 'no-legal-actions');
});
