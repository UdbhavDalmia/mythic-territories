/**
 * client/src/workers/ai.worker.js
 *
 * Web Worker wrapper around shared/ai/bot.js.
 * Protocol:
 *   in:  { requestId, gameState, aiConfig: { level, personality, timeMs, seed } }
 *   out: { requestId, bestAction, info }
 */

import { chooseAction } from '../../../shared/ai/bot.js';
import { legalActions } from '../../../shared/ai/engine.js';

if (typeof self !== 'undefined') {
  self.onmessage = (event) => {
    const { requestId, gameState, aiConfig } = event.data || {};
    const cfg = aiConfig || {};
    try {
      const { action, info } = chooseAction(gameState, {
        level: cfg.level || 'normal',
        personality: cfg.personality || 'balanced',
        timeMs: typeof cfg.timeMs === 'number' ? cfg.timeMs : 1500,
        seed: typeof cfg.seed === 'number' ? cfg.seed : (requestId || 1),
        history: Array.isArray(cfg.history) ? cfg.history : undefined,
        reuseTree: true
      });
      self.postMessage({ requestId, bestAction: action, info });
    } catch (err) {
      let fallback = null;
      try {
        const acts = legalActions(gameState);
        const nonSwitch = acts.filter((a) => a.type !== 'SWITCH_TURN');
        fallback = nonSwitch[0] || acts[0] || null;
      } catch {
        fallback = null;
      }
      self.postMessage({
        requestId,
        bestAction: fallback,
        info: { ms: 0, iterations: 0, note: `error-fallback: ${err?.message || 'unknown'}` }
      });
    }
  };
}
