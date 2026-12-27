/**
 * sim/eval_validate.mjs
 *
 * Validates shared/ai/evaluate.js against 16-rollout Monte Carlo labels on
 * 600 contact positions (approach vs approach, approach vs greedy1ply,
 * random vs random). Uses worker_threads across CPU cores.
 *
 * Run:
 *   node --import ./test/helpers/registerHooks.js sim/eval_validate.mjs
 *   node --import ./test/helpers/registerHooks.js sim/eval_validate.mjs --adaptive
 */

import os from 'node:os';
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { getEffectiveDefense } from '../shared/utils.js';
import { cloneForSearch, legalActions, applyAction, isTerminal } from '../shared/ai/engine.js';
import { evaluate, explain } from '../shared/ai/evaluate.js';
import { PROFILES as EVAL_PROFILES } from '../shared/ai/profiles.js';
import { buildCtx } from '../shared/ai/ctx.js';
import { alive, isLeader, seededRng } from '../shared/ai/helpers.js';
import { runWorkerPool } from './lib/workers.mjs';
import { baseState } from './lib/positions.mjs';
import { spearman } from './lib/stats.mjs';
import { approachAction } from './lib/approach.mjs';

const __filename = fileURLToPath(import.meta.url);
const NUM_WORKERS = Math.max(1, Math.min(Number(process.env.EVAL_WORKERS || os.cpus().length - 1 || 2), 8));
const ROLLOUTS_PER_POS = 16;
const MAX_ROLLOUT_PLIES = 240;
const PROFILES = ['balanced', 'aggressor', 'turtle'];
const FROZEN_BALANCED = { ...EVAL_PROFILES.balanced, adaptive: false };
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

function simpleMaterial(gs, team) {
  const term = isTerminal(gs);
  if (term.over) return term.winner === team ? 1e9 : (term.winner ? -1e9 : 0);
  let our = 0, opp = 0, ourL = 0, oppL = 0;
  for (const p of gs.pieces || []) {
    if (!alive(p)) continue;
    const hp = typeof p.currentHp === 'number' ? p.currentHp : (p.maxHp ?? 0);
    const def = getEffectiveDefense(p, gs);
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

function generateAdaptivePositions() {
  const positions = [];
  // Rotate the advantaged opening policy and also sample equal-policy games.
  for (const [group, favored] of ['snow', 'ash', null].entries()) {
    for (let game = 0; game < 12; game++) {
      const seed = 41000 + group * 1000 + game;
      const rand = seededRng(seed);
      const gs = baseState();
      const replay = [];
      for (let ply = 1; ply <= 144 && !gs.gameOver; ply++) {
        const acts = legalActions(gs);
        if (!acts.length) break;
        const action = favored && gs.currentTurn !== favored
          ? acts[Math.floor(rand() * acts.length)]
          : approachAction(gs, acts, rand);
        applyAction(gs, action);
        replay.push(action);
        if (ply % 12 === 0 && !isTerminal(gs).over &&
            !gs.pendingAscension && !gs.pendingHitAndRun) {
          positions.push({ seed, turn: ply, replay: replay.slice(), frozenComparison: true });
        }
      }
    }
  }
  return positions;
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

  if (pos.frozenComparison) {
    evalScores.frozen = evaluate(cloneForSearch(gs), 'snow', FROZEN_BALANCED);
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

function reportAdaptiveComparison(results) {
  const targets = results.map(row => row.snowShare);
  const snow = results.filter(row => row.snowShare >= 0.75);
  const ash = results.filter(row => row.snowShare <= 0.25);
  if (!snow.length || !ash.length) throw new Error('Expected decisive labels for both factions');
  console.log('Decisive positions: Snow=%d, Ash=%d', snow.length, ash.length);
  for (const profile of ['frozen', 'balanced']) {
    const rho = spearman(results.map(row => row.evalScores[profile]), targets);
    const snowHits = snow.filter(row => row.evalScores[profile] >= 0).length;
    const ashHits = ash.filter(row => row.evalScores[profile] < 0).length;
    const accuracy = (snowHits + ashHits) / (snow.length + ash.length);
    const balancedAccuracy = (snowHits / snow.length + ashHits / ash.length) / 2;
    console.log('%s: spearman=%s accuracy=%s%% balancedAccuracy=%s%% snow=%d/%d ash=%d/%d',
      profile, rho.toFixed(4), (accuracy * 100).toFixed(1), (balancedAccuracy * 100).toFixed(1),
      snowHits, snow.length, ashHits, ash.length);
  }
}

function reportValidation(results, t0) {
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

if (!isMainThread) {
  const res = workerData.positions.map(evalWorkerItem);
  parentPort.postMessage(res);
} else {
  const t0 = Date.now();
  const adaptive = process.argv.includes('--adaptive');
  const positions = adaptive ? generateAdaptivePositions() : generatePositions();
  console.log(`Generated ${positions.length} positions. Running ${ROLLOUTS_PER_POS} rollouts/pos with ${NUM_WORKERS} workers...`);
  const chunks = Array.from({ length: NUM_WORKERS }, () => []);
  positions.forEach((p, i) => chunks[i % NUM_WORKERS].push(p));
  const results = (await runWorkerPool(__filename, chunks, (chunk) => ({ positions: chunk }))).flat();

  if (adaptive) reportAdaptiveComparison(results);
  else reportValidation(results, t0);
}
