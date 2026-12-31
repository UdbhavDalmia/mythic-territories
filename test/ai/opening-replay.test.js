import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyze } from '../../sim/analyze_strength.mjs';
import { replayOpening } from '../../sim/lib/replayOpening.mjs';
import { actionSig, candidates } from '../../shared/ai/candidates.js';
import { legalActions } from '../../shared/ai/engine.js';
import { getForcingMoves } from '../../shared/ai/tacticalSearch.js';

const fixtures = JSON.parse(readFileSync(new URL('./fixtures/openings.json', import.meta.url)));
const advance = fixtures.find(f => f.seed === 140001 && f.format === 'quick' && f.steps[0][0] === 'snow');
const reposition = fixtures.find(f => f.seed === 140003 && f.format === 'quick' && f.steps[0][0] === 'snow');
const archerHp = gs => gs.pieces.find(p => p.id === 2).currentHp;

test('Hard mirrors replay from either opener and flag the first divergence', () => {
  assert.equal(fixtures.length, 17);
  assert.equal(fixtures.reduce((n, f) => n + f.games, 0), 420);
  for (const f of fixtures) replayOpening(f);
  const bad = structuredClone(advance);
  bad.steps[1][1] = 'invalid';
  assert.throws(() => replayOpening(bad), /ply 2/);
  bad.steps[1] = ['snow', advance.steps[1][1]];
  assert.throws(() => replayOpening(bad), /ply 2/);
});

test('report prefixes merge openings, reject conflicts and count each game once', () => {
  const row = f => ({
    revision: f.revision, format: f.format, opening: f.steps, seed: f.seed,
    firstFaction: 'snow', pair: 'hard-vs-hard', snowIsA: true, maxPlies: 200, winningFaction: 'ash'
  });
  const a = row(advance);
  const rows = [a, a, row(reposition)];
  assert.equal(analyze(rows, 2)[0].lines[0].games, 2);
  assert.equal(analyze(rows, 3)[0].lines.length, 2);
  assert.throws(() => analyze([a, { ...a, winningFaction: 'snow' }]), /Conflicting/);
  assert.throws(() => analyze([{ ...a, firstFaction: 'ash' }]), /Invalid/);
});

test('Quick discounts the isolated Archer advance that permits an immediate hit', () => {
  assert.deepEqual(advance.steps.slice(0, 2), reposition.steps.slice(0, 2));
  const gs = replayOpening(advance, 2);
  const scores = candidates(gs, legalActions(gs), { raw: true });
  const score = sig => scores.find(m => actionSig(m.action) === sig).score;
  assert.ok(score(advance.steps[2][1]) < 0);
  assert.ok(score('MOVE|2|6,5||') > score(advance.steps[2][1]));
  assert.equal(archerHp(gs) - archerHp(replayOpening(advance, 4)), 2.5);
  const alternative = structuredClone(reposition);
  alternative.steps[3] = advance.steps[3];
  assert.equal(archerHp(replayOpening(alternative, 4)), archerHp(gs));
});

test('bounded probes include the direct hit and damaging spells from both sides', () => {
  for (const i of [3, 4, 5, 7]) {
    const gs = replayOpening(advance, i);
    const before = JSON.stringify(gs);
    const moves = getForcingMoves(gs, gs.currentTurn);
    assert.ok(moves.some(m => actionSig(m.action) === advance.steps[i][1]), 'ply ' + (i + 1));
    assert.equal(JSON.stringify(gs), before);
  }
});

test('proof-only search skips broad defenses without changing the MCTS shortlist', async () => {
  const { runTacticalSearch } = await import('../../shared/ai/tacticalSearch.js');
  const gs = replayOpening(advance, 4);
  const replies = getForcingMoves(gs, gs.currentTurn);
  assert.ok(replies.length && replies.every(m => legalActions(m.state).length > 6));
  const result = runTacticalSearch(gs, { winsOnly: true });
  assert.equal(result.stats.tacticalNodes, 0);
  assert.equal(result.forcedWin, null);
  for (const fixture of fixtures) {
    const board = replayOpening(fixture, 4);
    const actions = legalActions(board);
    const opts = { minKeep: 6, maxKeep: 12 };
    const full = candidates(board, actions, opts);
    const lean = candidates(board, actions, { ...opts, skipStats: true });
    assert.deepEqual([...lean], [...full]);
  }
});
