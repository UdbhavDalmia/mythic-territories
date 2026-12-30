import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '../../shared/logic.js';
import { territoryThreshold } from '../../shared/modes/battleConfig.js';
import * as C from '../../shared/constants.js';
import { getPieceAttackRadius, boardFormationBonuses, getFormationSynergyBonuses, getFormationSynergy, getEffectiveStrength, getEffectiveDefense, getEffectiveControl } from '../../shared/utils.js';
import { legalActions, applyAction } from '../../shared/ai/engine.js';
import { buildCtx } from '../../shared/ai/ctx.js';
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

function snapBoard(gs) {
  return {
    turn: gs.currentTurn,
    pieces: (gs.pieces || []).map((p) => [p.id, p.row, p.col, p.currentHp])
  };
}

function collectRealPositions(count, seed = 42) {
  const rng = seededRng(seed);
  const positions = [];
  let gameIdx = 0;
  while (positions.length < count) {
    const gs = { testMode: false, quiet: true };
    Logic.initGame(gs);
    gameIdx++;
    for (let ply = 0; ply < 40 && positions.length < count; ply++) {
      positions.push(gs);
      const acts = legalActions(gs);
      if (!acts || acts.length === 0) break;
      const pick = acts[Math.floor(rng() * acts.length)];
      const before = JSON.stringify(snapBoard(gs));
      const res = applyAction(gs, pick);
      if (!res) break;
      if (ply < 39 && positions.length < count) {
        const after = JSON.stringify(snapBoard(gs));
        if (before === after && !res.turnEnded) break;
      }
      if (res.gameOver || gs.gameOver) break;
    }
    if (gameIdx > 200) break;
  }
  return positions.slice(0, count);
}

describe('EvalCtx (buildCtx) and PROFILES', () => {
  const positions = collectRealPositions(200, 1337);

  it('matches single-piece formation bonuses across movement, casualties and summons', () => {
    const pieces = ['snowYeti', 'snowFrostLord', 'snowGlacierMonk', 'snowGlacierMonk',
      'snowIceWisp', 'ashAshblade', 'snowYeti'].map((key, id) => ({
      key, id, team: key.startsWith('snow') ? 'snow' : 'ash',
      row: 2 + (id % 3), col: 2 + Math.floor(id / 3), currentHp: 5
    }));
    const check = () => assert.deepEqual(boardFormationBonuses(pieces),
      pieces.map(p => getFormationSynergyBonuses(p, { pieces })));
    check();
    pieces[1].col = 4.5;
    check();
    pieces.reverse();
    check();
    pieces[2].currentHp = 0;
    check();
    pieces.push(null);
    check();
  });

  it('validates PROFILES shape and weights', () => {
    for (const key of ['balanced', 'aggressor', 'turtle']) {
      const p = PROFILES[key];
      assert.equal(p.name, key);
      assert.equal(typeof p.scale, 'number');
      assert.equal(p.noise, 0);
      for (const w of ['leaderPressure', 'materialEHP', 'abilityReadiness', 'territory', 'shrineAscension', 'exposure', 'formation']) {
        assert.equal(typeof p.weights[w], 'number');
      }
    }
    assert.equal(PROFILES.aggressor.weights.leaderPressure, PROFILES.balanced.weights.leaderPressure * 2);
    assert.equal(PROFILES.aggressor.weights.exposure, PROFILES.balanced.weights.exposure * 0.6);
    assert.equal(PROFILES.turtle.weights.exposure, PROFILES.balanced.weights.exposure * 1.8);
    assert.equal(PROFILES.turtle.weights.territory, PROFILES.balanced.weights.territory * 1.5);
    assert.equal(PROFILES.turtle.weights.leaderPressure, PROFILES.balanced.weights.leaderPressure * 0.7);
  });

  it('validates ctx contract on 200 real positions (alive-only, indices, ranges, purity, determinism)', () => {
    assert.ok(positions.length >= 200);
    for (let pi = 0; pi < positions.length; pi++) {
      const gs = positions[pi];
      const before = JSON.stringify(snapBoard(gs));
      const c1 = buildCtx(gs);
      const c2 = buildCtx(gs);
      const after = JSON.stringify(snapBoard(gs));

      // No mutation
      assert.equal(before, after, `buildCtx mutated gs on pos ${pi}`);

      // Determinism
      assert.deepEqual(c1.units, c2.units);
      assert.deepEqual(c1.byTeam, c2.byTeam);
      assert.deepEqual(c1.leaders, c2.leaders);
      assert.deepEqual(c1.territory, c2.territory);
      assert.deepEqual(c1.shrine, c2.shrine);
      assert.deepEqual(c1.ascensionChosen, c2.ascensionChosen);
      assert.equal(c1.turn, c2.turn);
      assert.equal(c1.side, c2.side);

      // Alive-only & indices consistent
      const seen = new Set();
      for (let i = 0; i < c1.units.length; i++) {
        const u = c1.units[i];
        assert.ok(u.hp > 0);
        assert.ok(u.team === 'snow' || u.team === 'ash');
        assert.ok(u.ehp >= 0);
        assert.ok(u.str >= 0 && u.def >= 0 && u.agi >= 0 && u.rng >= 0);
        assert.equal(u.reach, getPieceAttackRadius(gs.pieces.find(p => p.id === u.id), gs));
        assert.ok(c1.byTeam[u.team].includes(i));
        seen.add(i);
      }
      assert.equal(c1.byTeam.snow.length + c1.byTeam.ash.length, c1.units.length);
      assert.equal(seen.size, c1.units.length);

      for (const team of ['snow', 'ash']) {
        const li = c1.leaders[team];
        assert.ok(li === -1 || (li >= 0 && li < c1.units.length && c1.units[li].isLeader && c1.units[li].team === team));
      }

      // dist and dmgFrac lazy caching & bounds
      if (c1.units.length >= 2) {
        const d01 = c1.dist(0, 1);
        const d10 = c1.dist(1, 0);
        assert.equal(d01, d10);
        assert.equal(c1.dist(0, 0), 0);
        const f01 = c1.dmgFrac(0, 1);
        assert.ok(f01 >= 0 && f01 <= 1);
        assert.equal(c1.dmgFrac(0, 1), f01);
      }

      // territory & threshold
      assert.equal(c1.territory.threshold, territoryThreshold(gs, C.TERRITORY_UNLOCK_THRESHOLD));
      assert.equal(typeof c1.territory.exact, 'boolean');
    }
  });

  it('matches independently computed formation and stats on real positions', () => {
    for (let pi = 0; pi < positions.length; pi++) {
      const gs = positions[pi];
      const ctx = buildCtx(gs);
      for (let i = 0; i < ctx.units.length; i++) {
        const u = ctx.units[i];
        const p = gs.pieces.find((x) => x.id === u.id);
        const syn = getFormationSynergy(p, gs);
        assert.equal(u.str, getEffectiveStrength(p, gs));
        assert.equal(u.def, getEffectiveDefense(p, gs));
        assert.equal(getEffectiveControl(p, gs, syn), getEffectiveControl(p, gs));
        assert.equal(getEffectiveStrength(p, gs, null, syn), u.str);
        const expected = Boolean(syn && (syn.strBonus > 0 || syn.defBonus > 0 || syn.ctrlBonus > 0));
        assert.equal(u.synergyActive, expected, `synergy mismatch for ${u.key} on pos ${pi}`);
      }
    }
  });
});
