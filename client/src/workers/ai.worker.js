/**
 * client/src/workers/ai.worker.js
 *
 * Web Worker wrapper around shared/ai/bot.js.
 * Protocol:
 *   in:  { requestId, gameState, aiConfig: { level, personality, timeMs, seed } }
 *   out: { requestId, bestAction, info }
 */

import { chooseAction, resetBotCache } from '../../../shared/ai/bot.js';
import { legalActions } from '../../../shared/ai/engine.js';

if (typeof self !== 'undefined') {
  self.onmessage = (event) => {
    // Dedicated Web Workers receive same-thread messages with origin === ''.
    // Reject any message carrying an unexpected non-empty or opaque origin.
    const selfOrigin = self.location?.origin;
    if (!event || (event.origin !== '' && (!selfOrigin || selfOrigin === 'null' || event.origin !== selfOrigin))) {
      return;
    }
    const { type, requestId, gameState, aiConfig } = event.data || {};
    if (type === 'RESET') {
      if (typeof resetBotCache === 'function') resetBotCache();
      self.postMessage({ requestId, ok: true });
      return;
    }
    if (type === 'PONDER') {
      // Low-duty background warm-up slice during the human's turn (strictly capped <= 400 ms).
      if (gameState && Array.isArray(gameState.pieces)) {
        const cfg = aiConfig || {};
        const sliceMs = Math.min(400, Math.max(8, typeof cfg.timeMs === 'number' ? cfg.timeMs : 250));
        try {
          chooseAction(gameState, {
            level: cfg.level || 'normal',
            personality: cfg.personality || 'balanced',
            timeMs: sliceMs,
            strictBudget: true,
            seed: typeof cfg.seed === 'number' ? cfg.seed : (requestId || 1),
            history: Array.isArray(cfg.history) ? cfg.history : undefined,
            reuseTree: true
          });
        } catch {
          // Ponder errors are non-fatal and must never interrupt play.
        }
      }
      self.postMessage({ type: 'PONDER_DONE', requestId, ok: true });
      return;
    }
    if (!gameState || !Array.isArray(gameState.pieces)) {
      self.postMessage({
        requestId,
        bestAction: null,
        info: { ms: 0, iterations: 0, note: 'invalid-state' }
      });
      return;
    }
    const cfg = aiConfig || {};
    try {
      const { action, info } = chooseAction(gameState, {
        level: cfg.level || 'normal',
        personality: cfg.personality || 'balanced',
        strictBudget: true,
        replyHistory: cfg.replyHistory,
        timeMs: typeof cfg.timeMs === 'number' && Number.isFinite(cfg.timeMs)
          ? Math.min(60_000, Math.max(1, cfg.timeMs))
          : undefined,
        seed: typeof cfg.seed === 'number' ? cfg.seed : (requestId || 1),
        history: Array.isArray(cfg.history) ? cfg.history : undefined,
        reuseTree: Boolean(cfg.reuseTree)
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
      try {
        self.postMessage({
          requestId,
          bestAction: fallback,
          info: { ms: 0, iterations: 0, note: `error-fallback: ${err?.message || 'unknown'}` }
        });
      } catch {
        self.postMessage({
          requestId,
          bestAction: null,
          info: { ms: 0, iterations: 0, note: 'error-fallback-uncloneable' }
        });
      }
    }
  };
}
