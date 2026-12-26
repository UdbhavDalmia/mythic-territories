import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MAX_PLIES,
  evaluateStrengthGate,
  summarizeRows,
  wilson95,
  computeTeamHp
} from '../../sim/strength_run.mjs';

describe('A1: strength harness caps, metrics, and honest gates', () => {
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
