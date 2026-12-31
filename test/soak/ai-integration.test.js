import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '../../shared/logic.js';
import { legalActions, applyAction, isTerminal } from '../../shared/ai/engine.js';
import { actionSig } from '../../shared/ai/candidates.js';
import { chooseAction } from '../../shared/ai/bot.js';
import { seededRng } from '../../shared/ai/helpers.js';

describe('Bot action selection and full-game legality', () => {
  it('returns deterministic legal action and info without mutating gs', () => {
    const gs = { testMode: false, quiet: true };
    Logic.initGame(gs);
    const before = JSON.stringify(gs.pieces.map((p) => [p.id, p.row, p.col, p.currentHp]));
    const r1 = chooseAction(gs, { level: 'normal', personality: 'balanced', timeMs: 5000, maxIterations: 24, seed: 7 });
    const r2 = chooseAction(gs, { level: 'normal', personality: 'balanced', timeMs: 5000, maxIterations: 24, seed: 7 });
    const after = JSON.stringify(gs.pieces.map((p) => [p.id, p.row, p.col, p.currentHp]));

    assert.equal(before, after);
    assert.equal(actionSig(r1.action), actionSig(r2.action));
    assert.equal(typeof r1.info.ms, 'number');
    assert.equal(typeof r1.info.iterations, 'number');
    const legal = new Set(legalActions(gs).map(actionSig));
    assert.ok(legal.has(actionSig(r1.action)));
    assert.notEqual(r1.action.type, 'SWITCH_TURN');
  });

  for (const level of ['easy', 'normal', 'hard']) {
    it(`plays 10 full bot-vs-script games on level=${level} with 0 illegal actions`, () => {
      for (let g = 0; g < 10; g++) {
        const gs = { testMode: false, quiet: true };
        Logic.initGame(gs);
        const rng = seededRng(5000 + g);
        for (let ply = 0; ply < 80; ply++) {
          if (isTerminal(gs).over) break;
          const acts = legalActions(gs);
          if (!acts.length) break;
          const legal = new Set(acts.map(actionSig));
          let pick;
          if (gs.currentTurn === 'snow') {
            pick = chooseAction(gs, { level, personality: 'balanced', timeMs: 200, maxIterations: 6, seed: g * 100 + ply }).action;
            assert.ok(pick && legal.has(actionSig(pick)));
          } else {
            pick = acts[Math.floor(rng() * acts.length)];
          }
          Logic.withGameState(gs, () => applyAction(gs, pick));
        }
      }
    });
  }
});
