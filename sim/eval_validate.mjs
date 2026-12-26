/**
 * sim/eval_validate.mjs
 *
 * Validates shared/ai/evaluate.js against 16-rollout Monte Carlo labels on
 * 600 contact positions (approach vs approach, approach vs greedy1ply,
 * random vs random). Uses worker_threads across CPU cores.
 *
 * Run:
 *   node --import ./test/helpers/registerHooks.js sim/eval_validate.mjs
 */

import os from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import * as Logic from '../shared/logic.js';
import * as C from '../shared/constants.js';
import { cloneForSearch, legalActions, applyAction, isTerminal } from '../shared/ai/engine.js';
import { evaluate, explain } from '../shared/ai/evaluate.js';
import { buildCtx } from '../shared/ai/ctx.js';

const __filename = fileURLToPath(import.meta.url);
const NUM_WORKERS = Math.max(1, Math.min(Number(process.env.EVAL_WORKERS || os.cpus().length - 1 || 2), 8));
const ROLLOUTS_PER_POS = 16;
const MAX_ROLLOUT_PLIES = 240;
const PROFILES = ['balanced', 'aggressor', 'turtle'];
const TERMS = [
  'leaderPressure',
  'leaderDanger',
  'materialEHP',
  'abilityReadiness',
  'territory',
  'shrineAscension',
  'exposure',
  'formation'
];

const alive = (p) => p && (typeof p.currentHp !== 'number' || p.currentHp > 0);
const isLeader = (p) =>
  Boolean(p && (p.isLeader === true || (typeof p.key === 'string' && (p.key.includes('Lord') || p.key.includes('Tyrant')))));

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

function baseState() {
  const gs = { testMode: false };
  Logic.initGame(gs);
  gs.gameStarted = true;
  gs.quiet = true;
  gs.searchMode = true;
  return gs;
}

function hasContact(gs) {
  const ctx = buildCtx(gs);
  for (let i = 0; i < ctx.units.length; i++) {
    if (ctx.units[i].hp < ctx.units[i].maxHp) return true;
  }
  const snow = ctx.byTeam.snow || [];
  const ash = ctx.byTeam.ash || [];
  for (let i = 0; i < snow.length; i++) {
    const u = ctx.units[snow[i]];
    for (let j = 0; j < ash.length; j++) {
      const e = ctx.units[ash[j]];
      const d = ctx.dist(snow[i], ash[j]);
      if (d <= u.reach || d <= e.reach) return true;
    }
  }
  return false;
}

function approachAction(gs, acts, rand) {
  if (acts.length === 0) return null;
  const side = gs.currentTurn;
  const pieces = gs.pieces || [];
  const attacks = [];
  const moves = [];
  for (let i = 0; i < acts.length; i++) {
    const a = acts[i];
    if (a.type === 'MOVE') {
      moves.push(a);
      const t = C.getPieceAt(a.data.r, a.data.c, pieces);
      if (t && t.team !== side && alive(t)) attacks.push(a);
    }
  }
  if (attacks.length > 0 && rand() < 0.75) {
    return attacks[Math.floor(rand() * attacks.length)];
  }
  if (moves.length > 0) {
    const enemies = pieces.filter((p) => alive(p) && p.team !== side);
    if (enemies.length > 0) {
      let best = moves[0];
      let bd = Infinity;
      for (let i = 0; i < moves.length; i++) {
        const m = moves[i];
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          const d = Math.hypot(m.data.r - e.row, m.data.c - e.col);
          if (d < bd) { bd = d; best = m; }
        }
      }
      if (rand() < 0.85) return best;
      return moves[Math.floor(rand() * moves.length)];
    }
  }
  return acts[Math.floor(rand() * acts.length)];
}

function simpleMaterial(gs, team) {
  const term = isTerminal(gs);
  if (term.over) return term.winner === team ? 1e9 : (term.winner ? -1e9 : 0);
  let our = 0, opp = 0, ourL = 0, oppL = 0;
  for (const p of gs.pieces || []) {
    if (!alive(p)) continue;
    const hp = typeof p.currentHp === 'number' ? p.currentHp : (p.maxHp ?? 0);
    const def = typeof p.def === 'number' ? p.def : 0;
    const val = hp * (def + 6) / 6;
    if (p.team === team) { our += val; if (isLeader(p)) ourL += hp; }
    else { opp += val; if (isLeader(p)) oppL += hp; }
  }
  return (our - opp) + (ourL - oppL);
}

function greedy1plyAction(gs, acts, rand) {
  const side = gs.currentTurn;
  let best = acts[0];
  let bestVal = -Infinity;
  const sample = acts.length <= 24 ? acts : acts.filter((_, i) => i % Math.ceil(acts.length / 24) === 0);
  for (const a of sample) {
    const c = cloneForSearch(gs);
    applyAction(c, a);
    const v = simpleMaterial(c, side) + (rand() - 0.5) * 0.01;
    if (v > bestVal) { bestVal = v; best = a; }
  }
  return best;
}

function generatePositions() {
  const configs = [
    { name: 'approach_vs_approach', target: 250, seedBase: 30000, maxGames: 120 },
    { name: 'approach_vs_greedy1ply', target: 100, seedBase: 31000, maxGames: 60 },
    { name: 'random_vs_random', target: 250, seedBase: 32000, maxGames: 120 }
  ];
  const out = [];
  for (const cfg of configs) {
    let added = 0;
    for (let g = 0; g < cfg.maxGames && added < cfg.target; g++) {
      const seed = cfg.seedBase + g;
      const rand = seededRng(seed);
      const gs = baseState();
      const replay = [];
      for (let turn = 0; turn < 50 && !gs.gameOver && added < cfg.target; turn++) {
        const acts = legalActions(gs);
        if (acts.length === 0) break;
        let a;
        if (cfg.name === 'approach_vs_approach') {
          a = approachAction(gs, acts, rand);
        } else if (cfg.name === 'approach_vs_greedy1ply') {
          a = gs.currentTurn === 'snow' ? approachAction(gs, acts, rand) : greedy1plyAction(gs, acts, rand);
        } else {
          a = acts[Math.floor(rand() * acts.length)];
        }
        applyAction(gs, a);
        replay.push(a);
        if (gs.gameOver || gs.pendingAscension || gs.pendingHitAndRun) continue;
        if (turn >= 4 && turn % 3 === 0 && hasContact(gs)) {
          out.push({ seed, turn: turn + 1, mode: cfg.name, replay: replay.slice() });
          added++;
        }
      }
    }
  }
  return out;
}

function evalWorkerItem(pos) {
  const gs = baseState();
  for (const a of pos.replay) applyAction(gs, a);

  // Measure cold evaluate cost (fresh cloneForSearch per profile)
  const evalScores = {};
  const evalUs = {};
  let balancedExplain = null;
  for (const prof of PROFILES) {
    const c = cloneForSearch(gs);
    const t0 = Number(process.hrtime.bigint());
    evalScores[prof] = evaluate(c, 'snow', prof);
    evalUs[prof] = (Number(process.hrtime.bigint()) - t0) / 1000;
    if (prof === 'balanced') {
      balancedExplain = explain(c, 'snow', 'balanced');
    }
  }

  // 16 seeded rollouts (approach policy both sides, MAX_ROLLOUT_PLIES max)
  let snowWins = 0;
  let terminalRollouts = 0;
  let snowWinsTiebreak = 0;
  for (let r = 0; r < ROLLOUTS_PER_POS; r++) {
    const rand = seededRng(pos.seed * 1009 + pos.turn * 97 + r * 31);
    const sim = cloneForSearch(gs);
    let winner = null;
    for (let ply = 0; ply < MAX_ROLLOUT_PLIES; ply++) {
      const term = isTerminal(sim);
      if (term.over) { winner = term.winner; terminalRollouts++; break; }
      const acts = legalActions(sim);
      if (acts.length === 0) break;
      const a = approachAction(sim, acts, rand);
      applyAction(sim, a);
    }
    if (winner === 'snow') { snowWins += 1; snowWinsTiebreak += 1; }
    else if (winner === 'ash') { /* 0 */ }
    else {
      snowWins += 0.5;
      const mDiff = simpleMaterial(sim, 'snow');
      snowWinsTiebreak += mDiff > 0.5 ? 1 : (mDiff < -0.5 ? 0 : 0.5);
    }
  }
  const snowShare = snowWins / ROLLOUTS_PER_POS;
  const snowShareTb = snowWinsTiebreak / ROLLOUTS_PER_POS;

  const termContribs = {};
  const termZero = {};
  for (const t of TERMS) {
    const td = balancedExplain?.terms?.[t];
    termContribs[t] = td ? td.contribution : 0;
    termZero[t] = td ? (td.diff === 0 ? 1 : 0) : 1;
  }

  return {
    mode: pos.mode,
    snowShare,
    snowShareTb,
    terminalRollouts,
    evalScores,
    evalUs,
    raw: balancedExplain?.raw ?? 0,
    scale: balancedExplain?.scale ?? 2,
    termContribs,
    termZero
  };
}

function ranks(arr) {
  const idx = arr.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const r = new Float64Array(arr.length);
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1].v === idx[i].v) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) r[idx[k].i] = avg;
    i = j + 1;
  }
  return r;
}

function spearman(xs, ys) {
  const n = xs.length;
  if (n < 2) return 0;
  const rx = ranks(xs);
  const ry = ranks(ys);
  let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += rx[i]; my += ry[i]; }
  mx /= n; my /= n;
  let num = 0, dx2 = 0, dy2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = rx[i] - mx;
    const dy = ry[i] - my;
    num += dx * dy;
    dx2 += dx * dx;
    dy2 += dy * dy;
  }
  return dx2 > 0 && dy2 > 0 ? num / Math.sqrt(dx2 * dy2) : 0;
}

function bootstrapCI(hits, resamples = 2000, seed = 42) {
  const n = hits.length;
  if (n === 0) return [0, 0];
  const rand = seededRng(seed);
  const means = new Float64Array(resamples);
  for (let b = 0; b < resamples; b++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += hits[Math.floor(rand() * n)];
    means[b] = s / n;
  }
  means.sort();
  return [means[Math.floor(0.025 * resamples)], means[Math.min(resamples - 1, Math.floor(0.975 * resamples))]];
}

if (!isMainThread) {
  const res = workerData.positions.map(evalWorkerItem);
  parentPort.postMessage(res);
} else {
  const t0 = Date.now();
  const positions = generatePositions();
  console.log(`Generated ${positions.length} contact positions. Running ${ROLLOUTS_PER_POS} rollouts/pos with ${NUM_WORKERS} workers...`);
  const chunks = Array.from({ length: NUM_WORKERS }, () => []);
  positions.forEach((p, i) => chunks[i % NUM_WORKERS].push(p));
  const results = (await Promise.all(
    chunks.filter((c) => c.length > 0).map((chunk) => new Promise((resolve, reject) => {
      const w = new Worker(__filename, {
        workerData: { positions: chunk },
        execArgv: ['--import', './test/helpers/registerHooks.js']
      });
      w.on('message', resolve);
      w.on('error', reject);
      w.on('exit', (code) => { if (code !== 0) reject(new Error(`Worker exit ${code}`)); });
    }))
  )).flat();

  const allShares = results.map((r) => r.snowShare);
  const allSharesTb = results.map((r) => r.snowShareTb);
  const termRate = (100 * results.reduce((s, r) => s + r.terminalRollouts, 0)) / (results.length * ROLLOUTS_PER_POS);
  const decisive = results.filter((r) => r.snowShare <= 0.25 || r.snowShare >= 0.75);
  const decisiveTb = results.filter((r) => r.snowShareTb <= 0.25 || r.snowShareTb >= 0.75);
  console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(1)}s. Total=${results.length}, Decisive(terminal)=${decisive.length}, Decisive(tiebreak)=${decisiveTb.length}, TerminalRolloutRate=${termRate.toFixed(1)}%`);

  console.log('\n=== PROFILE RESULTS (PURE TERMINAL LABELS) ===');
  for (const prof of PROFILES) {
    const scores = results.map((r) => r.evalScores[prof]);
    const rho = spearman(scores, allShares);
    const hits = decisive.map((r) => {
      const label = r.snowShare >= 0.75 ? 1 : -1;
      const pred = r.evalScores[prof] >= 0 ? 1 : -1;
      return pred === label ? 1 : 0;
    });
    const acc = hits.length ? hits.reduce((s, x) => s + x, 0) / hits.length : 0;
    const [lo, hi] = bootstrapCI(hits);
    const avgUs = results.reduce((s, r) => s + r.evalUs[prof], 0) / results.length;
    console.log(`${prof.padEnd(10)} n=${results.length} dec=${decisive.length} acc=${(acc * 100).toFixed(1)}% [${(lo * 100).toFixed(1)}%, ${(hi * 100).toFixed(1)}%]  spearman=${rho.toFixed(4)}  avgUs=${avgUs.toFixed(1)}`);
  }

  console.log('\n=== PROFILE RESULTS (WITH MATERIAL TIEBREAK AT 240 PLIES) ===');
  for (const prof of PROFILES) {
    const scores = results.map((r) => r.evalScores[prof]);
    const rho = spearman(scores, allSharesTb);
    const hits = decisiveTb.map((r) => {
      const label = r.snowShareTb >= 0.75 ? 1 : -1;
      const pred = r.evalScores[prof] >= 0 ? 1 : -1;
      return pred === label ? 1 : 0;
    });
    const acc = hits.length ? hits.reduce((s, x) => s + x, 0) / hits.length : 0;
    const [lo, hi] = bootstrapCI(hits);
    console.log(`${prof.padEnd(10)} n=${results.length} dec=${decisiveTb.length} acc=${(acc * 100).toFixed(1)}% [${(lo * 100).toFixed(1)}%, ${(hi * 100).toFixed(1)}%]  spearman=${rho.toFixed(4)}`);
  }

  // Ablation on balanced
  const baseScores = results.map((r) => r.evalScores.balanced);
  const baseRho = spearman(baseScores, allShares);
  const baseAcc = decisive.reduce((s, r) => s + ((r.evalScores.balanced >= 0 ? 1 : -1) === (r.snowShare >= 0.75 ? 1 : -1) ? 1 : 0), 0) / decisive.length;
  console.log('\n=== ABLATION (balanced) ===');
  for (const t of TERMS) {
    const abScores = results.map((r) => Math.tanh((r.raw - r.termContribs[t]) / r.scale));
    const abRho = spearman(abScores, allShares);
    const abAcc = decisive.reduce((s, r) => {
      const s2 = Math.tanh((r.raw - r.termContribs[t]) / r.scale);
      return s + ((s2 >= 0 ? 1 : -1) === (r.snowShare >= 0.75 ? 1 : -1) ? 1 : 0);
    }, 0) / decisive.length;
    const dAcc = (abAcc - baseAcc) * 100;
    const dRho = abRho - baseRho;
    const zeroPct = (100 * results.reduce((s, r) => s + r.termZero[t], 0)) / results.length;
    const flag = (dAcc > 2.0 || dRho > 0.02) ? '  <-- FLAG (>2pt improvement)' : '';
    console.log(`-${t.padEnd(17)} acc=${(abAcc * 100).toFixed(1)}% (${dAcc >= 0 ? '+' : ''}${dAcc.toFixed(1)}pp)  spearman=${abRho.toFixed(4)} (${dRho >= 0 ? '+' : ''}${dRho.toFixed(4)})  zeroDiff=${zeroPct.toFixed(1)}%${flag}`);
  }
}
