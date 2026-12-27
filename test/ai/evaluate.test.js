import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '../../shared/logic.js';
import { legalActions, applyAction, isTerminal } from '../../shared/ai/engine.js';
import { evaluate, explain } from '../../shared/ai/evaluate.js';
import { PROFILES } from '../../shared/ai/profiles.js';

function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Position evaluator', () => {
  it('returns exact +1 / -1 / 0 for terminal states and noise never flips a terminal', () => {
    const winSnow = { gameOver: true, winner: 'snow', pieces: [] };
    assert.equal(evaluate(winSnow, 'snow', 'balanced', { noise: 0.5, seed: 1 }), 1);
    assert.equal(evaluate(winSnow, 'ash', 'balanced', { noise: 0.5, seed: 1 }), -1);

    const winAsh = { gameOver: true, winner: 'ash', pieces: [] };
    assert.equal(evaluate(winAsh, 'ash', 'balanced', { noise: 0.9, seed: 7 }), 1);
    assert.equal(evaluate(winAsh, 'snow', 'balanced', { noise: 0.9, seed: 7 }), -1);

    const draw = { gameOver: true, winner: null, pieces: [] };
    assert.equal(evaluate(draw, 'snow', 'balanced', { noise: 0.5, seed: 3 }), 0);
    assert.equal(evaluate(draw, 'ash', 'balanced', { noise: 0.5, seed: 3 }), 0);
  });

  it('bounds scores to [-1, 1] and applies deterministic seeded noise', () => {
    const gs = { testMode: false, quiet: true };
    Logic.initGame(gs);
    gs.gameStarted = true;

    const base = evaluate(gs, 'snow', 'balanced');
    assert.ok(base >= -1 && base <= 1);

    const n1 = evaluate(gs, 'snow', 'balanced', { noise: 0.1, seed: 123 });
    const n2 = evaluate(gs, 'snow', 'balanced', { noise: 0.1, seed: 123 });
    const n3 = evaluate(gs, 'snow', 'balanced', { noise: 0.1, seed: 456 });
    assert.equal(n1, n2);
    assert.notEqual(n1, n3);
    assert.ok(n1 >= -1 && n1 <= 1);
  });

  it('explain() returns all eight terms and matches evaluate()', () => {
    const gs = { testMode: false, quiet: true };
    Logic.initGame(gs);
    gs.gameStarted = true;

    const ex = explain(gs, 'snow', 'balanced');
    const score = evaluate(gs, 'snow', 'balanced');
    assert.equal(ex.terminal, false);
    assert.equal(Object.keys(ex.terms).length, 8);
    assert.ok(Math.abs(ex.total - score) < 1e-12);
    const sumContrib = Object.values(ex.terms).reduce((s, t) => s + t.contribution, 0);
    assert.ok(Math.abs(sumContrib - ex.raw) < 1e-12);
  });

  it('fades board control and boosts leader pressure as material is depleted', () => {
    const gs = { testMode: false, quiet: true };
    Logic.initGame(gs);
    gs.gameStarted = true;
    const frozen = { ...PROFILES.balanced, adaptive: false };
    const opening = explain(gs, 'snow', 'balanced');
    assert.equal(opening.total, evaluate(gs, 'snow', frozen));

    const damaged = {
      ...gs,
      pieces: gs.pieces.map(piece => ({
        ...piece,
        currentHp: piece.maxHp / 2
      }))
    };
    const even = explain(damaged, 'snow', 'balanced');
    assert.ok(even.terms.territory.weight < opening.terms.territory.weight);
    assert.ok(even.terms.shrineAscension.weight < opening.terms.shrineAscension.weight);
    assert.ok(even.terms.leaderPressure.weight > opening.terms.leaderPressure.weight);

    const uneven = {
      ...damaged,
      pieces: damaged.pieces.map(piece => piece.team === 'snow'
        ? { ...piece, currentHp: piece.maxHp }
        : piece)
    };
    const late = explain(uneven, 'snow', 'balanced');
    assert.equal(late.terms.territory.weight, even.terms.territory.weight);
    assert.ok(late.terms.leaderPressure.weight > even.terms.leaderPressure.weight);
    assert.equal(late.total, evaluate(uneven, 'snow', 'balanced'));
    assert.equal(late.total, -evaluate(uneven, 'ash', 'balanced'));
  });

  it('is antisymmetric (snow + ash == 0 within 1e-9) across 200 real positions and all profiles', () => {
    const rand = seededRng(2026);
    const profileNames = Object.keys(PROFILES);
    let checked = 0;

    for (let g = 0; g < 20 && checked < 200; g++) {
      const gs = { testMode: false, quiet: true };
      Logic.initGame(gs);
      gs.gameStarted = true;
      for (let t = 0; t < 20 && checked < 200 && !isTerminal(gs).over; t++) {
        for (let p = 0; p < profileNames.length; p++) {
          const prof = profileNames[p];
          const s = evaluate(gs, 'snow', prof);
          const a = evaluate(gs, 'ash', prof);
          assert.ok(
            Math.abs(s + a) < 1e-9,
            `antisymmetry failed on g=${g} t=${t} profile=${prof}: snow=${s} ash=${a} sum=${s + a}`
          );
        }
        checked++;
        const acts = legalActions(gs);
        if (!acts || acts.length === 0) break;
        const move = acts[Math.floor(rand() * acts.length)];
        Logic.withGameState(gs, () => applyAction(gs, move));
      }
    }

    assert.equal(checked, 200);
  });
});
