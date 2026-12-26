import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '../../shared/logic.js';
import * as C from '../../shared/constants.js';
import { legalActions, applyAction, isTerminal } from '../../shared/ai/engine.js';
import { candidates } from '../../shared/ai/candidates.js';
import { search } from '../../shared/ai/mcts.js';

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

const alive = (p) => p && (typeof p.currentHp !== 'number' || p.currentHp > 0);

function baseState() {
  const gs = { testMode: false };
  Logic.initGame(gs);
  gs.gameStarted = true;
  gs.quiet = true;
  gs.searchMode = true;
  return gs;
}

function approachAction(gs, acts, rand) {
  const side = gs.currentTurn;
  const pieces = gs.pieces || [];
  const attacks = [];
  const moves = [];
  for (let i = 0; i < acts.length; i++) {
    const a = acts[i];
    if (a.type === 'MOVE') {
      moves.push(a);
      const t = C.getPieceAt(a.data.r, a.data.c, pieces);
      if (t && alive(t) && t.team !== side) attacks.push(a);
    }
  }
  if (attacks.length > 0 && rand() < 0.7) return attacks[Math.floor(rand() * attacks.length)];
  if (moves.length > 0) {
    const enemies = pieces.filter((p) => alive(p) && p.team !== side);
    if (enemies.length > 0) {
      let best = moves[0];
      let bd = Infinity;
      for (let i = 0; i < moves.length; i++) {
        const m = moves[i];
        for (let j = 0; j < enemies.length; j++) {
          const d = Math.hypot(m.data.r - enemies[j].row, m.data.c - enemies[j].col);
          if (d < bd) { bd = d; best = m; }
        }
      }
      return best;
    }
  }
  return acts[Math.floor(rand() * acts.length)];
}

function phaseOf(turn) {
  if (turn < 10) return 'early (0-9)';
  if (turn < 25) return 'mid (10-24)';
  return 'late (25+)';
}

function runSuite({ approachVsRandom, randomVsRandom, mctsVsApproach, maxPlies = 80 }) {
  let emptyPools = 0;
  let totalTurns = 0;
  let below6Total = 0;
  const byPhase = {
    'early (0-9)': { turns: 0, below6: 0 },
    'mid (10-24)': { turns: 0, below6: 0 },
    'late (25+)': { turns: 0, below6: 0 }
  };

  const modes = [
    { name: 'approach_vs_random', count: approachVsRandom, seedBase: 100000 },
    { name: 'random_vs_random', count: randomVsRandom, seedBase: 200000 },
    { name: 'mcts40_vs_approach', count: mctsVsApproach, seedBase: 300000 }
  ];

  for (const mode of modes) {
    for (let g = 0; g < mode.count; g++) {
      const rand = seededRng(mode.seedBase + g);
      const gs = baseState();
      for (let ply = 0; ply < maxPlies && !isTerminal(gs).over; ply++) {
        const acts = legalActions(gs);
        if (acts.length === 0) break;

        const pool = candidates(gs, acts);
        totalTurns++;
        const ph = phaseOf(ply);
        byPhase[ph].turns++;
        if (pool.length === 0) emptyPools++;
        if (pool.stats && typeof pool.stats.preFallbackCount === 'number' && pool.stats.preFallbackCount < 6) {
          below6Total++;
          byPhase[ph].below6++;
        }

        let chosen;
        if (mode.name === 'approach_vs_random') {
          chosen = gs.currentTurn === 'snow' ? approachAction(gs, acts, rand) : acts[Math.floor(rand() * acts.length)];
        } else if (mode.name === 'random_vs_random') {
          chosen = acts[Math.floor(rand() * acts.length)];
        } else {
          if (gs.currentTurn === 'snow') {
            const res = search(gs, {
              team: 'snow',
              profile: 'balanced',
              timeMs: 5000,
              maxIterations: 40,
              seed: mode.seedBase + g * 1009 + ply,
              leafMode: 'static'
            });
            chosen = res.action || acts[0];
          } else {
            chosen = approachAction(gs, acts, rand);
          }
        }
        applyAction(gs, chosen);
      }
    }
  }
  return { emptyPools, totalTurns, below6Total, byPhase };
}

describe('Q1: candidates() never returns empty pool when legalActions is non-empty', () => {
  it('keeps fallback pool non-empty across real games (approach vs random, random vs random, MCTS-40 vs approach)', () => {
    const res = runSuite({
      approachVsRandom: 60,
      randomVsRandom: 60,
      mctsVsApproach: 10,
      maxPlies: 60
    });
    assert.ok(res.totalTurns > 0);
    assert.equal(res.emptyPools, 0, `expected 0 empty pools, saw ${res.emptyPools}/${res.totalTurns}`);
  });
});
