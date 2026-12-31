import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { applyShieldAbsorption } from '../../shared/combatHelpers.js';
import {
  DEFAULT_MAX_PLIES,
  strengthJobs,
  play,
  evaluateStrengthGate,
  summarizeRows,
  wilson95,
  computeTeamHp,
  pillarTracker
} from '../../sim/strength_run.mjs';

describe('Strength runner metrics and gates', () => {
  it('counts absorbed Pillar damage once and excludes expired or active HP', () => {
    const tracker = pillarTracker();
    const frost = pillarTracker('FrostShield');
    const target = { id: 0, row: 1, col: 1 };
    const shield = { pieceId: 0, name: 'ObsidianPillarShield', hp: 2, maxHp: 2 };
    const gs = { shields: [{ ...shield }] };
    tracker.observe(gs);
    tracker.observe(gs);
    applyShieldAbsorption(target, 0.5, gs);
    gs.shields = [{ ...shield }]; // replacement discards 1.5 remaining HP
    tracker.observe(gs);
    applyShieldAbsorption(target, 3, gs);
    gs.shields = [{ ...shield }, { ...shield, name: 'FrostShield' }];
    tracker.observe(gs);
    frost.observe(gs);
    assert.equal(frost.summary(gs).shields, 1);
    assert.deepEqual(tracker.summary(gs), {
      shields: 3, issued: 6, absorbed: 2.5, hit: 2, broken: 1, active: 1
    });
  });

  it('reports threshold conversion and limits shield totals to tracked games', () => {
    const rows = [
      { result: 'A', winningFaction: 'ash', plies: 80, hpThresholds: { snow: {25: 50}, ash: {25: null} },
        pillar: { hit: 1, shields: 3, absorbed: 1.5, issued: 6 } },
      { result: 'draw', winningFaction: 'draw', plies: 100, hpThresholds: { snow: {25: 65}, ash: {25: 70} } },
      { result: 'draw', winningFaction: 'draw', plies: 100, hpThresholds: { snow: {25: 20}, ash: {25: 20} } }
    ];
    const summary = summarizeRows(rows, { pairName: 'hard-vs-hard', requestedGames: 3, maxPlies: 100 });
    assert.match(summary, /ash wins after reducing opponent below 25% HP first \| 1 \/ 2/);
    assert.match(summary, /ash mean plies to finish those wins \| 30.0/);
    assert.match(summary, /Pillar HP absorbed \/ issued \| 1.5 \/ 6.0/);
  });

  it('defaults maxPlies to 200', () => {
    assert.equal(DEFAULT_MAX_PLIES, 200);
  });

  it('computes team total and leader HP accurately, excluding dead pieces', () => {
    const snap = computeTeamHp({
      pieces: [
        { id: 1, key: 'snowFrostLord', team: 'snow', currentHp: 8, maxHp: 10 },
        { id: 2, key: 'snowYeti', team: 'snow', currentHp: 4.5, maxHp: 6 },
        { id: 3, key: 'snowFrostArcher', team: 'snow', currentHp: 0, maxHp: 5 },
        { id: 4, key: 'ashAshTyrant', team: 'ash', currentHp: 6.2, maxHp: 10 }
      ]
    });
    assert.deepEqual(snap.total, { snow: 12.5, ash: 6.2 });
    assert.deepEqual(snap.leader, { snow: 8, ash: 6.2 });
  });

  it('returns INCONCLUSIVE when decisive < 30 or drawRate > 30% (never PASS)', () => {
    // Reproduces the 200-game 5/195/0 run: 5 decisive, 97.5% draws
    const lowDecisive = evaluateStrengthGate({
      pairName: 'hard-vs-normal',
      wins: 5,
      draws: 195,
      losses: 0
    });
    assert.equal(lowDecisive.decisive, 5);
    assert.equal(lowDecisive.score, (5 + 0.5 * 195) / 200);
    assert.equal(lowDecisive.drawRate, 195 / 200);
    assert.equal(lowDecisive.status, 'INCONCLUSIVE: too few decisive games');

    // Even with >= 30 decisive games, draw rate > 30% must remain INCONCLUSIVE
    const highDraw = evaluateStrengthGate({
      pairName: 'hard-vs-normal',
      wins: 30,
      draws: 31,
      losses: 10
    });
    assert.equal(highDraw.decisive, 40);
    assert.ok(highDraw.drawRate > 0.30);
    assert.equal(highDraw.status, 'INCONCLUSIVE: too few decisive games');
  });

  it('returns PASS or FAIL only when decisive >= 30 AND drawRate <= 30%', () => {
    const pass = evaluateStrengthGate({
      pairName: 'hard-vs-normal',
      wins: 28,
      draws: 15,
      losses: 12
    });
    assert.equal(pass.decisive, 40);
    assert.ok(pass.drawRate <= 0.30);
    assert.equal(pass.status, 'PASS');

    const fail = evaluateStrengthGate({
      pairName: 'hard-vs-normal',
      wins: 20,
      draws: 10,
      losses: 20
    });
    assert.equal(fail.status, 'FAIL');
  });

  it('bounds Wilson 95% intervals cleanly within [0, 1]', () => {
    assert.deepEqual(wilson95(0, 0), [0, 0]);
    const [lo, hi] = wilson95(0.5125, 200);
    assert.ok(lo > 0.4 && lo < 0.5125);
    assert.ok(hi > 0.5125 && hi < 0.6);
  });

  it('prints score, Wilson 95% CI, draw rate, decisive count, metrics, and over-cap details', () => {
    const rows = [
      {
        pair: 'hard-vs-normal',
        seed: 42000,
        snowIsA: true,
        maxPlies: 200,
        result: 'A',
        winningFaction: 'snow',
        plies: 120,
        firstDamagePly: 8,
        stagnationPly: 118,
        repeatedPositions: 2,
        finalHp: { snow: 15, ash: 4 },
        finalLeaderHp: { snow: 7, ash: 0 },
        ms: { hard: { ms: 1000, moves: 60 }, normal: { ms: 500, moves: 60 } },
        illegal: 0,
        overCap: 1,
        overCapMoves: [{ ply: 42, ms: 3610.5, level: 'hard' }],
        emptyPool: 0
      },
      {
        pair: 'hard-vs-normal',
        seed: 42001,
        snowIsA: false,
        maxPlies: 200,
        result: 'draw',
        winningFaction: 'draw',
        plies: 200,
        firstDamagePly: 12,
        stagnationPly: 140,
        repeatedPositions: 14,
        finalHp: { snow: 20, ash: 21 },
        finalLeaderHp: { snow: 8, ash: 9 },
        ms: { hard: { ms: 2000, moves: 100 }, normal: { ms: 900, moves: 100 } },
        illegal: 0,
        overCap: 0,
        overCapMoves: [],
        emptyPool: 0
      }
    ];
    const out = summarizeRows(rows, { pairName: 'hard-vs-normal', requestedGames: 2, maxPlies: 200 });
    assert.match(out, /W \/ D \/ L \(Elo\):?\s*\|\s*1 \/ 1 \/ 0/);
    assert.match(out, /Bot A score \(W \+ 0\.5\*D\)\/N \(Wilson 95%\)/);
    assert.match(out, /Draw rate \| 50\.0% \(1\/2\)/);
    assert.match(out, /Decisive games \| 1/);
    assert.match(out, /INCONCLUSIVE: too few decisive games/);
    assert.match(out, /Avg first damage ply \| 10\.0/);
    assert.match(out, /Avg stagnation ply \| 129\.0/);
    assert.match(out, /Avg repeated positions \| 8\.0/);
    assert.match(out, /seed=42000 ply=42 level=hard ms=3610\.5/);
  });
});

describe('Faction self-play', () => {
  for (const level of ['normal', 'hard']) {
    it(`pairs ${level} openings by seed and reports faction results`, () => {
      const pairName = `${level}-vs-${level}`;
      const jobs = strengthJobs(pairName, 3, 600);
      assert.deepEqual(jobs.map(j => [j.seed, j.snowIsA]), [[42000, true], [42000, false], [42001, true]]);
      assert.deepEqual(jobs[0].spec, [0, 1].map(() => ({ kind: 'ai', level, personality: 'balanced' })));
      const rows = [
        { firstFaction: 'snow', winningFaction: 'ash', result: 'B' },
        { firstFaction: 'ash', winningFaction: 'snow', result: 'B' }
      ];
      const summary = summarizeRows(rows, { pairName, requestedGames: 2, maxPlies: 600 });
      assert.match(summary, /snow opens .*0 \/ 0 \/ 1/);
      assert.match(summary, /ash opens .*1 \/ 0 \/ 0/);
      assert.doesNotMatch(summary, /strength gate/);
    });
  }

  it('preserves distinct seeds for difficulty comparisons', () => {
    assert.deepEqual(strengthJobs('hard-vs-normal', 2, 600).map(j => j.seed), [42000, 42001]);
  });
});

it('reverses only the opener in the paired difficulty diagnostic', async () => {
  const jobs = pair => strengthJobs(pair, 2, 1, false, 50001, 'quick');
  const reversed = jobs('hard-vs-normal-ash-first');
  assert.deepEqual(reversed.map(({ seed, snowIsA, spec }) => [seed, snowIsA, spec]),
    jobs('hard-vs-normal').map(({ seed, snowIsA, spec }) => [seed, snowIsA, spec]));
  // Use a lightweight fixture bot so this test does not consume a Hard budget.
  const spec = jobs('normal-vs-greedy1ply')[0].spec;
  const row = await play({ ...reversed[0], spec });
  assert.equal(row.illegal, 0);
  assert.equal(row.firstFaction, 'ash');
  assert.equal(row.opening[0][0], 'ash');
  assert.equal(row.endgame, null);
});
