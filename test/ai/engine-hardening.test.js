import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '../../shared/logic.js';
import { cloneForSearch, legalActions, applyAction, isTerminal } from '../../shared/ai/engine.js';

describe('AI engine action invariants', () => {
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
