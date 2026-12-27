import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '../../shared/logic.js';
import { legalActions, applyAction } from '../../shared/ai/engine.js';
import { buildCtx } from '../../shared/ai/ctx.js';
import { term as leaderPressure } from '../../shared/ai/terms/leaderPressure.js';
import { term as leaderDanger } from '../../shared/ai/terms/leaderDanger.js';
import { bumpBoardVersion, invalidateStatCache, markVoronoiDirty } from '../../shared/stateCache.js';

function baseState() {
  const gs = { testMode: false };
  Logic.initGame(gs);
  gs.gameStarted = true;
  gs.quiet = true;
  gs.searchMode = true;
  return gs;
}

function invalidate(gs) {
  bumpBoardVersion(gs);
  invalidateStatCache(gs);
  markVoronoiDirty(gs);
}

describe('Evaluation terms: leader pressure and danger', () => {
  it('leaderPressure rises smoothly when moving closer to enemy Leader and when enemy Leader loses HP', () => {
    const gs = baseState();
    const snowUnit = gs.pieces.find((p) => p && p.team === 'snow' && !p.key?.includes('Lord'));
    const ashLeader = gs.pieces.find((p) => p && p.team === 'ash' && p.key?.includes('Tyrant'));
    assert.ok(snowUnit && ashLeader);

    // Far away
    snowUnit.row = 9;
    snowUnit.col = 0;
    ashLeader.row = 0;
    ashLeader.col = 9;
    invalidate(gs);
    const farScore = leaderPressure(buildCtx(gs)).snow;

    // Move closer (still before contact)
    snowUnit.row = 4;
    snowUnit.col = 5;
    invalidate(gs);
    const closerScore = leaderPressure(buildCtx(gs)).snow;
    assert.ok(closerScore > farScore, `expected closer (${closerScore}) > far (${farScore})`);

    // Damage enemy Leader
    ashLeader.currentHp = Math.max(1, (ashLeader.maxHp || 12) - 4);
    invalidate(gs);
    const damagedScore = leaderPressure(buildCtx(gs)).snow;
    assert.ok(damagedScore > closerScore, `expected damaged (${damagedScore}) > closer (${closerScore})`);
  });

  it('leaderDanger drops when enemy enters agi+reach of our Leader and when no escape tile exists', () => {
    const gs = baseState();
    const snowLeader = gs.pieces.find((p) => p && p.team === 'snow' && p.key?.includes('Lord'));
    const ashUnits = gs.pieces.filter((p) => p && p.team === 'ash' && !p.key?.includes('Tyrant'));
    assert.ok(snowLeader && ashUnits.length >= 2);

    snowLeader.row = 9;
    snowLeader.col = 0;
    for (const p of ashUnits) { p.row = 0; p.col = 9; }
    invalidate(gs);
    const safeScore = leaderDanger(buildCtx(gs)).snow;

    // Bring one enemy inside agi+reach
    ashUnits[0].row = 6;
    ashUnits[0].col = 0;
    invalidate(gs);
    const threatenedScore = leaderDanger(buildCtx(gs)).snow;
    assert.ok(threatenedScore < safeScore, `expected threatened (${threatenedScore}) < safe (${safeScore})`);

    // Corner-trap Leader with enemies covering adjacent tiles
    ashUnits[0].row = 8;
    ashUnits[0].col = 0;
    ashUnits[1].row = 9;
    ashUnits[1].col = 1;
    invalidate(gs);
    const trappedScore = leaderDanger(buildCtx(gs)).snow;
    assert.ok(trappedScore <= threatenedScore, `expected trapped (${trappedScore}) <= threatened (${threatenedScore})`);
  });

  it('both terms are nonzero on >= 60% of sampled contact positions', () => {
    let total = 0;
    let lpNonZero = 0;
    let ldNonZero = 0;
    for (let seed = 41000; seed < 41020; seed++) {
      let a = seed >>> 0;
      const rand = () => {
        a |= 0; a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const gs = baseState();
      for (let turn = 0; turn < 40 && !gs.gameOver; turn++) {
        const acts = legalActions(gs);
        if (!acts.length) break;
        applyAction(gs, acts[Math.floor(rand() * acts.length)]);
        if (turn >= 6 && turn % 4 === 0 && !gs.gameOver) {
          const ctx = buildCtx(gs);
          const lp = leaderPressure(ctx);
          const ld = leaderDanger(ctx);
          total++;
          if (lp.snow !== lp.ash) lpNonZero++;
          if (ld.snow !== ld.ash) ldNonZero++;
          assert.ok(lp.snow >= 0 && lp.snow <= 1 && lp.ash >= 0 && lp.ash <= 1);
          assert.ok(ld.snow >= 0 && ld.snow <= 1 && ld.ash >= 0 && ld.ash <= 1);
        }
      }
    }
    assert.ok(total >= 50, `expected >= 50 positions, got ${total}`);
    assert.ok(lpNonZero / total >= 0.6, `leaderPressure nonzero rate ${(100 * lpNonZero / total).toFixed(1)}% < 60%`);
    assert.ok(ldNonZero / total >= 0.6, `leaderDanger nonzero rate ${(100 * ldNonZero / total).toFixed(1)}% < 60%`);
  });
});
