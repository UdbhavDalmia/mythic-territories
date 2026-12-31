import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '../../shared/logic.js';
import * as C from '../../shared/constants.js';
import { cloneForSearch, legalActions, applyAction, isTerminal } from '../../shared/ai/engine.js';
import { candidates, actionSig } from '../../shared/ai/candidates.js';

const nowMs = () => Number(process.hrtime.bigint()) / 1e6;

function cloneSnapshot(gs, seen = new WeakMap()) {
  if (gs === null || typeof gs !== 'object') return gs;
  if (seen.has(gs)) return seen.get(gs);
  if (Array.isArray(gs)) { const out = gs.map((v) => cloneSnapshot(v, seen)); seen.set(gs, out); return out; }
  if (gs instanceof Set) { const out = new Set(); seen.set(gs, out); for (const v of gs) out.add(cloneSnapshot(v, seen)); return out; }
  const out = {};
  seen.set(gs, out);
  for (const [k, v] of Object.entries(gs)) {
    if (typeof v === 'function') continue;
    out[k] = cloneSnapshot(v, seen);
  }
  return out;
}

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

// A minimal playable state: both Leaders present, no terminal, quiet.
function baseState() {
  const gs = { testMode: false };
  Logic.initGame(gs);
  gs.gameStarted = true;
  gs.quiet = true;
  return gs;
}

function piece(id, key, team, r, c, hp, overrides = {}) {
  return {
    id,
    key,
    team,
    row: r,
    col: c,
    name: key,
    maxHp: hp,
    currentHp: hp,
    def: overrides.def ?? 1,
    strength: overrides.strength ?? 2,
    range: overrides.range ?? 1,
    agility: overrides.agility ?? 2,
    control: overrides.control ?? 0.1,
    ability: overrides.ability ?? { key: undefined, cooldown: 0 },
    isVeteran: overrides.isVeteran ?? false,
    ignoreDefAmount: overrides.ignoreDefAmount ?? 0,
    shrineBoost: 0,
    anchorBoost: 0,
    isTrapped: false,
    isRooted: false,
    rootedFor: 0,
    stuck: 0,
    ...overrides
  };
}

function leaderOf(gs, team) {
  return (gs.pieces || []).find((p) => alive(p) && p.team === team && (p.key.includes('Lord') || p.key.includes('Tyrant')));
}

describe('Unit: shared/ai/candidates.js', () => {
  test('returns priors in 0..1 that sum to 1 on the opening position', () => {
    const gs = baseState();
    const actions = legalActions(gs);
    assert.ok(actions.length > 0);
    const out = candidates(gs, actions);
    assert.ok(out.length > 0);
    for (const o of out) {
      assert.ok(o.action && typeof o.prior === 'number');
      assert.ok(o.prior >= 0 && o.prior <= 1, `prior out of range: ${o.prior}`);
    }
    const sum = out.reduce((s, o) => s + o.prior, 0);
    assert.ok(Math.abs(sum - 1) < 1e-6, `priors sum to ${sum}`);
  });

  test('keeps about 12-16 actions per position (or all when fewer exist)', () => {
    const gs = baseState();
    const actions = legalActions(gs);
    const out = candidates(gs, actions);
    if (actions.length <= 16) assert.equal(out.length, actions.length);
    else {
      assert.ok(out.length >= 12, `kept ${out.length} < 12`);
      assert.ok(out.length <= 20, `kept ${out.length} > 20 (allow small overage for forced keeps)`);
    }
  });

  test('is deterministic', () => {
    const gs = baseState();
    const actions = legalActions(gs);
    const a1 = candidates(gs, actions);
    const a2 = candidates(gs, actions);
    assert.equal(a1.length, a2.length);
    for (let i = 0; i < a1.length; i++) {
      assert.equal(actionSig(a1[i].action), actionSig(a2[i].action));
      assert.equal(a1[i].prior, a2[i].prior);
    }
  });

  test('does not mutate gs', () => {
    const gs = baseState();
    const snap = JSON.stringify(gs.pieces.map((p) => [p.id, p.row, p.col, p.currentHp, p.ability?.cooldown]));
    const actions = legalActions(gs);
    candidates(gs, actions);
    candidates(gs, actions);
    assert.equal(JSON.stringify(gs.pieces.map((p) => [p.id, p.row, p.col, p.currentHp, p.ability?.cooldown])), snap);
  });

  test('a position with a kill keeps the kill', () => {
    const gs = baseState();
    gs.pieces = [];
    gs.currentTurn = 'snow';
    gs.pieces.push(piece(1, 'snowFrostLord', 'snow', 9, 0, 9));
    gs.pieces.push(piece(2, 'snowYeti', 'snow', 5, 5, 6, { strength: 2 }));
    gs.pieces.push(piece(3, 'ashBloodWing', 'ash', 5, 6, 1)); // 2 damage kills it
    gs.pieces.push(piece(4, 'ashAshTyrant', 'ash', 0, 9, 9));
    assert.equal(isTerminal(gs).over, false);

    const actions = legalActions(gs);
    const kill = actions.find((a) => a.type === 'MOVE' && a.data.pieceId === 2 && a.data.r === 5 && a.data.c === 6);
    assert.ok(kill, 'kill move should be legal');
    const out = candidates(gs, actions);
    const kept = out.find((o) => actionSig(o.action) === actionSig(kill));
    assert.ok(kept, 'kill move must be kept');
    assert.ok(kept.prior > 0.05, `kill prior too low: ${kept.prior}`);
  });

  test('a position where the enemy threatens our Leader keeps a defense', () => {
    const gs = baseState();
    gs.pieces = [];
    gs.currentTurn = 'snow';
    // Ash Mage adjacent to our Lord, able to kill it next turn (enemy win-in-one).
    gs.pieces.push(piece(1, 'snowFrostLord', 'snow', 5, 5, 2, { def: 1 }));
    gs.pieces.push(piece(2, 'ashMagmaShaper', 'ash', 5, 6, 2, { strength: 3 })); // kills Lord next turn
    gs.pieces.push(piece(3, 'snowIcebladeDuelist', 'snow', 4, 6, 4, { strength: 2 })); // can kill the Mage
    gs.pieces.push(piece(4, 'ashAshTyrant', 'ash', 0, 9, 9));
    assert.equal(isTerminal(gs).over, false);

    const actions = legalActions(gs);
    const defense = actions.find((a) => a.type === 'MOVE' && a.data.pieceId === 3 && a.data.r === 5 && a.data.c === 6);
    assert.ok(defense, 'defensive kill should be legal');
    const out = candidates(gs, actions);
    const kept = out.find((o) => actionSig(o.action) === actionSig(defense));
    assert.ok(kept, 'defense against Leader threat must be kept');
  });

  test('pendingAscension keeps both choices and logs them', () => {
    const gs = baseState();
    gs.currentTurn = 'snow';
    gs.pendingAscension = { team: 'snow', sacrificedPieceId: 7, sacrificedPieceKey: 'snowSoulLinker' };
    const actions = legalActions(gs);
    assert.equal(actions.length, 2);
    assert.ok(actions.every((a) => a.type === 'ASCENSION_CHOICE'));
    const log = [];
    const out = candidates(gs, actions, { log });
    assert.equal(out.length, 2);
    const sum = out.reduce((s, o) => s + o.prior, 0);
    assert.ok(Math.abs(sum - 1) < 1e-6);
    assert.ok(log.some((e) => e.kind === 'ASCENSION_CHOICE'), 'ascension decisions must be logged');
  });

  test('pendingHitAndRun keeps moves and cancel, and logs them', () => {
    const gs = baseState();
    gs.currentTurn = 'ash';
    gs.pendingHitAndRun = { pieceId: 100, team: 'ash', maxDist: 1.5 };
    gs.pieces.push(piece(100, 'ashAshblade', 'ash', 5, 5, 6));
    gs.pieces.push(piece(2, 'snowFrostLord', 'snow', 9, 0, 9));
    const actions = legalActions(gs);
    assert.ok(actions.length >= 2);
    const log = [];
    const out = candidates(gs, actions, { log });
    const types = [...new Set(out.map((o) => o.action.type))];
    assert.ok(types.includes('MOVE'), 'HR moves must be kept');
    assert.ok(types.includes('CANCEL_HIT_AND_RUN'), 'CANCEL must be kept');
    assert.ok(log.some((e) => e.kind === 'HIT_AND_RUN' || e.kind === 'HIT_AND_RUN_CANCEL'), 'HR decisions must be logged');
  });

  test('shrine overload keeps SACRIFICE and RELEASE and logs them', () => {
    const gs = baseState();
    gs.currentTurn = 'snow';
    gs.shrineIsOverloaded = true;
    gs.trappedPiece = 50;
    gs.pieces.push(piece(50, 'ashBloodWing', 'snow', 4, 4, 3, { isTrapped: true, strength: 1 }));
    gs.pieces.push(piece(4, 'ashAshTyrant', 'ash', 0, 9, 9));
    const actions = legalActions(gs);
    assert.ok(actions.some((a) => a.type === 'SACRIFICE'));
    assert.ok(actions.some((a) => a.type === 'RELEASE'));
    const log = [];
    const out = candidates(gs, actions, { log });
    const types = [...new Set(out.map((o) => o.action.type))];
    assert.ok(types.includes('SACRIFICE'));
    assert.ok(types.includes('RELEASE'));
    assert.ok(log.some((e) => e.kind === 'SACRIFICE' || e.kind === 'RELEASE'));
  });
});

// ------------------------------------------------------------------
// Benchmark: 500 sampled mid-game positions vs a 2-ply reference search
// at 20x the candidates time budget.
// ------------------------------------------------------------------
describe('Benchmark: candidates vs 2-ply reference search', () => {
  function policyAction(gs, rand) {
    const actions = legalActions(gs);
    if (!actions.length) return null;
    const side = gs.currentTurn;
    const enemies = gs.pieces.filter((p) => alive(p) && p.team !== side);
    const attacks = actions.filter(
      (a) => a.type === 'MOVE' && enemies.some((e) => Math.hypot(e.row - (a.data.r ?? 0), e.col - (a.data.c ?? 0)) < 0.7)
    );
    if (attacks.length && rand() < 0.6) return attacks[Math.floor(rand() * attacks.length)];
    const abilities = actions.filter((a) => a.type === 'ABILITY' || a.type === 'COMPOSITE');
    if (abilities.length && rand() < 0.3) return abilities[Math.floor(rand() * abilities.length)];
    const leader = enemies.find((e) => e.key.includes('Lord') || e.key.includes('Tyrant')) || enemies[0];
    const moves = actions.filter((a) => a.type === 'MOVE');
    if (moves.length && leader) {
      let best = moves[0], bestD = Infinity;
      for (const m of moves) {
        const d = Math.hypot(leader.row - m.data.r, leader.col - m.data.c);
        if (d < bestD) { bestD = d; best = m; }
      }
      return best;
    }
    return actions[Math.floor(rand() * actions.length)];
  }

  const dist = (r1, c1, r2, c2) => Math.hypot(r1 - r2, c1 - c2);

  function collectPositions(n, maxGames) {
    const positions = [];
    for (let g = 0; g < maxGames && positions.length < n; g++) {
      const rand = seededRng(1000 + g);
      const gs = baseState();
      let failStreak = 0;
      for (let t = 0; t < 60 && !gs.gameOver && positions.length < n; t++) {
        const a = policyAction(gs, rand);
        if (!a) break;
        try {
          const res = applyAction(gs, a);
          if (!res.turnEnded) { failStreak++; if (failStreak > 2) break; continue; }
          failStreak = 0;
          if (gs.pendingAscension) {
            const choice = rand() < 0.5 ? 'PathA' : 'PathB';
            Logic.executeAscensionChoice(choice, gs);
            if (!gs.gameOver) Logic.switchTurn(gs);
          }
        } catch {
          break;
        }
        if (t < 6) continue;
        const lSnow = leaderOf(gs, 'snow');
        const lAsh = leaderOf(gs, 'ash');
        const aliveCount = gs.pieces.filter(alive).length;
        if (lSnow && lAsh && aliveCount >= 10) {
          positions.push({ seed: 1000 + g, turn: gs.turnCount, gs: cloneSnapshot(gs) });
        }
      }
    }
    return positions;
  }

  function staticEval(gs, ourTeam) {
    let score = 0;
    const ourLeader = leaderOf(gs, ourTeam);
    const theirTeam = ourTeam === 'snow' ? 'ash' : 'snow';
    const theirLeader = leaderOf(gs, theirTeam);
    for (const p of gs.pieces || []) {
      if (!alive(p)) continue;
      const v = C.PIECE_VALUES[p.key] ?? 5;
      const hpFrac = Math.min(1, p.currentHp / Math.max(p.maxHp ?? 5, 0.1));
      const term = p.team === ourTeam ? 1 : -1;
      score += term * (v * 0.6 + hpFrac * 4.0);
    }
    if (ourLeader && !ourLeader.currentHp) score -= 2000;
    if (theirLeader && !(theirLeader.currentHp > 0)) score += 2000;
    if (theirLeader && ourLeader) {
      for (const p of gs.pieces || []) {
        if (!alive(p) || p.team !== ourTeam) continue;
        score -= dist(p.row, p.col, theirLeader.row, theirLeader.col) * 0.05;
      }
    }
    return score;
  }

  function referenceBest(gs, ourTeam) {
    const start = nowMs();
    const actions = legalActions(gs).filter((a) => a.type !== 'SWITCH_TURN');
    // Deterministic 1-ply shortlist (no wall-clock truncation, so faster
    // candidates() never weakens the reference oracle).
    const onePly = [];
    for (const a of actions) {
      const c = cloneForSearch(gs);
      let ok = false;
      try {
        Logic.withGameState(c, () => {
          const r = applyAction(c, a);
          ok = Boolean(r?.turnEnded || r?.gameOver || r?.ascensionPending);
        });
      } catch {
        continue;
      }
      if (!ok) continue;
      const term = isTerminal(c);
      const v = term.over ? (term.winner === ourTeam ? 1e9 : term.winner === null ? 0 : -1e9) : staticEval(c, ourTeam);
      onePly.push({ a, c, v, term: term.over });
    }
    onePly.sort((x, y) => y.v - x.v);

    // Deterministic 2-ply worst-case reply check across the top 12 1-ply moves.
    let bestSig = null;
    let bestEval = -Infinity;
    const shortlist = onePly.slice(0, 12);
    for (const item of shortlist) {
      let evalv = item.v;
      if (!item.term) {
        const eaList = legalActions(item.c);
        let worst = Infinity;
        for (const ea of eaList) {
          const c2 = cloneForSearch(item.c);
          try { Logic.withGameState(c2, () => { applyAction(c2, ea); }); } catch { continue; }
          const t2 = isTerminal(c2);
          const e2 = t2.over ? (t2.winner === ourTeam ? 1e9 : t2.winner === null ? 0 : -1e9) : staticEval(c2, ourTeam);
          if (e2 < worst) worst = e2;
        }
        evalv = worst;
      }
      if (evalv > bestEval) { bestEval = evalv; bestSig = actionSig(item.a); }
    }
    return { bestSig, ms: nowMs() - start };
  }

  test('500 mid-game positions: reference best action kept >= 90%, report stats', async () => {
    const positions = collectPositions(500, 400);
    assert.ok(positions.length >= 100, `only ${positions.length} positions collected`);

    let totalKept = 0;
    let totalCandMs = 0;
    let totalRefMs = 0;
    let hits = 0;
    const misses = [];
    const n = Math.min(positions.length, 500);

    for (let i = 0; i < n; i++) {
      const { seed, turn, gs } = positions[i];
      const ourTeam = gs.currentTurn;
      const actions = legalActions(gs);

      const c0 = nowMs();
      const kept = candidates(gs, actions);
      const candMs = nowMs() - c0;

      const keptSigs = new Set(kept.map((o) => actionSig(o.action)));
      const keptAbKeys = new Set(
        kept
          .filter((o) => o.action.type === 'ABILITY' && o.action.data?.abilityKey)
          .map((o) => `${o.action.data.pieceId}|${o.action.data.abilityKey}`)
      );
      const ref = referenceBest(gs, ourTeam);

      totalKept += kept.length;
      totalCandMs += candMs;
      totalRefMs += ref.ms;

      const refAbMatch = ref.bestSig && ref.bestSig.startsWith('ABILITY|')
        ? (() => {
            const parts = ref.bestSig.split('|');
            return parts.length >= 4 && keptAbKeys.has(`${parts[1]}|${parts[3]}`);
          })()
        : false;
      if (ref.bestSig && (keptSigs.has(ref.bestSig) || refAbMatch)) hits++;
      else misses.push({ seed, turn, side: ourTeam, ref: ref.bestSig, kept: kept.length, keptSigs: [...keptSigs].slice(0, 6) });
    }

    const hitPct = (100 * hits) / n;
    console.log(
      `\nCANDIDATES BENCHMARK: n=${n} avgKept=${(totalKept / n).toFixed(2)} avgCandMs=${(totalCandMs / n).toFixed(3)} ` +
      `avgRefMs=${(totalRefMs / n).toFixed(3)} ref=top12-2ply hitPct=${hitPct.toFixed(1)}% misses=${misses.length}`
    );
    for (const m of misses.slice(0, 15)) {
      console.log(`MISS seed=${m.seed} turn=${m.turn} side=${m.side} ref=${m.ref} kept=${m.kept} kept=[${m.keptSigs.join(' | ')}]`);
    }

    assert.ok(hitPct >= 90, `reference best kept only ${hitPct.toFixed(1)}% of the time (< 90%), ${misses.length} misses`);
  });
});

test('destination scoring invalidates enemy reach across sibling positions', () => {
  const rank = (col, agility) => {
    const gs = baseState();
    gs.currentTurn = 'snow';
    gs.pieces = [
      piece(1, 'snowFrostLord', 'snow', 9, 0, 9),
      piece(2, 'snowYeti', 'snow', 5, 3, 6),
      piece(3, 'ashBloodWing', 'ash', 5, col, 5, { agility }),
      piece(4, 'ashAshTyrant', 'ash', 0, 9, 9)
    ];
    return candidates(gs, legalActions(gs));
  };
  const original = rank(7, 1);
  const extended = rank(7, 3);
  assert.notDeepEqual(original, extended);
  rank(8.5, 3);
  assert.deepEqual(rank(7, 3), extended);
  assert.deepEqual(rank(7, 1), original);
});
