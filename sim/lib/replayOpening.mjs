import { initGame } from '../../shared/logic.js';
import { actionSig } from '../../shared/ai/candidates.js';
import { legalActions, applyAction } from '../../shared/ai/engine.js';

export function replayOpening({ format, seed, steps }, count = steps.length) {
  if (!Number.isInteger(count) || count < 0 || count > steps.length) throw Error('Invalid replay length');
  const gs = initGame({ quiet: true, testMode: false }, format);
  gs.currentTurn = steps[0][0];
  gs.gameStarted = true;
  for (let i = 0; i < count; i++) {
    const [side, signature] = steps[i];
    const action = legalActions(gs).find(a => actionSig(a) === signature);
    if (gs.currentTurn !== side || !action || !applyAction(gs, action).applied) {
      throw Error(`Replay mismatch at seed ${seed}, ply ${i + 1}, ${side} ${signature}`);
    }
  }
  return gs;
}
