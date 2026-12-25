/**
 * sim/bots/mcts.mjs
 * Simulator wrapper around shared/ai/bot.js chooseAction().
 * Implements BOT INTERFACE:
 *   chooseAction(gs, opts) -> { action, info: { ms, iterations, note? } }
 */

import { chooseAction as botChooseAction } from '../../shared/ai/bot.js';

export function chooseAction(gs, opts = {}) {
  return botChooseAction(gs, opts);
}
