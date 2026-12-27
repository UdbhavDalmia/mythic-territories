/**
 * Paired fixed-budget MCTS matches. Each seeded opening is replayed with
 * both faction assignments, at both budgets, for each variant.
 * Run: node --import ./test/helpers/registerHooks.js sim/benchmark_search_selfplay.mjs
 * Add --baseline-only for current search versus itself.
 * Add --ash-first to give Ash the initial turn, including during the opening.
 * Add --trace=path.json to record positions before each move and at game end.
 * Add --quick for a paired screen on four seeds at 96 iterations.
 */
import os from 'node:os';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { actionSig } from '../shared/ai/candidates.js';
import { applyAction, isTerminal, legalActions } from '../shared/ai/engine.js';
import { explain } from '../shared/ai/evaluate.js';
import { alive, isLeader, seededRng } from '../shared/ai/helpers.js';
import { boardSig, search } from '../shared/ai/mcts.js';
import { approachAction } from './lib/approach.mjs';
import { baseState } from './lib/positions.mjs';
import { runWorkerPool } from './lib/workers.mjs';
import { mean } from './lib/stats.mjs';

const SEED_START = 81000;
const SEED_COUNT = 8;
const OPENING_PLIES = 24;
const MAX_PLIES = 240;
const BUDGETS = [96, 384];
const FACTIONS = ['snow', 'ash'];
const ORDERING_MODES = [false, true];

function tracePosition(state, ply) {
  const snow = { units: 0, hp: 0, leaderHp: 0 };
  const ash = { units: 0, hp: 0, leaderHp: 0 };
  for (const piece of state.pieces) {
    if (!alive(piece)) continue;
    const team = piece.team === 'snow' ? snow : ash;
    team.units++;
    team.hp += piece.currentHp;
    if (isLeader(piece)) team.leaderHp = piece.currentHp;
  }
  const { total, terms } = explain(state, 'snow');
  return {
    ply, turn: state.currentTurn, snow, ash, evaluator: total,
    materialEhpDiff: terms.materialEHP?.diff ?? null
  };
}

function runGame({ seed, variantFaction, moveOrdering, maxIterations, firstFaction, recordTrace }) {
  const state = baseState();
  state.currentTurn = firstFaction;
  const rand = seededRng(seed);
  const history = [];
  const trace = recordTrace ? [] : null;
  for (let ply = 0; ply <= MAX_PLIES; ply++) {
    const { over, winner } = isTerminal(state);
    if (trace) trace.push(tracePosition(state, ply));
    if (over || ply === MAX_PLIES) {
      if (ply <= OPENING_PLIES) throw new Error(`Opening ended early for seed ${seed}`);
      const final = trace ? trace[trace.length - 1] : tracePosition(state, ply);
      return { seed, firstFaction, winner, ply, variantFaction, moveOrdering, maxIterations, final, trace };
    }

    const legal = legalActions(state);
    const isVariant = state.currentTurn === variantFaction;
    const action = ply < OPENING_PLIES
      ? (rand() < 0.25 ? legal[Math.floor(rand() * legal.length)] : approachAction(state, legal, rand))
      : search(state, {
          maxIterations,
          timeMs: Infinity,
          contextPriors: isVariant,
          moveOrdering: isVariant && moveOrdering,
          history
        }).action;
    if (!action || !legal.some(candidate => actionSig(candidate) === actionSig(action))) {
      throw new Error(`Illegal action for seed ${seed}, ply ${ply}`);
    }
    const result = applyAction(state, action);
    if (!result || result.corrupt ||
        (!result.applied && !result.turnEnded && !result.ascensionPending && !result.gameOver)) {
      throw new Error(`Ineffective action for seed ${seed}, ply ${ply}`);
    }
    history.push(boardSig(state));
    if (history.length > 12) history.shift();
  }
}

function tally(rows) {
  const wins = rows.filter(row => row.winner === row.variantFaction).length;
  const draws = rows.filter(row => !row.winner).length;
  return { wins, losses: rows.length - wins - draws, draws, score: (wins + 0.5 * draws) / rows.length };
}

function describeDraws(rows) {
  const draws = rows.filter(row => !row.winner);
  if (!draws.length) return null;
  const summarize = (key, sign) => {
    const scores = draws.filter(row => Number.isFinite(row.final[key]))
      .map(row => sign(row) * row.final[key]);
    return {
      ahead: scores.filter(score => score > 0).length,
      samples: scores.length,
      mean: scores.length ? +mean(scores).toFixed(4) : null
    };
  };
  const snow = () => 1;
  const variant = row => row.variantFaction === 'snow' ? 1 : -1;
  return {
    draws: draws.length,
    meanLeaderHp: {
      snow: +mean(draws.map(row => row.final.snow.leaderHp)).toFixed(2),
      ash: +mean(draws.map(row => row.final.ash.leaderHp)).toFixed(2)
    },
    snowMaterial: summarize('materialEhpDiff', snow),
    snowEvaluator: summarize('evaluator', snow),
    ...(rows[0].variantFaction ? {
      variantMaterial: summarize('materialEhpDiff', variant),
      variantEvaluator: summarize('evaluator', variant)
    } : {})
  };
}

function pairedOutcomes(rows) {
  const seeds = new Map();
  for (const { seed, variantFaction, winner } of rows) {
    const pair = seeds.get(seed) ?? {};
    pair[variantFaction] = !winner ? 'D' : winner === variantFaction ? 'W' : 'L';
    seeds.set(seed, pair);
  }
  return Object.fromEntries([...seeds].map(([seed, pair]) => [seed, pair.snow + '/' + pair.ash]));
}

if (!isMainThread) {
  parentPort.postMessage(workerData.map(runGame));
} else {
  const baselineOnly = process.argv.includes('--baseline-only');
  const quick = process.argv.includes('--quick');
  const seedCount = quick ? 4 : SEED_COUNT;
  const budgets = quick ? BUDGETS.slice(0, 1) : BUDGETS;
  const firstFaction = process.argv.includes('--ash-first') ? 'ash' : 'snow';
  const tracePath = process.argv.find(arg => arg.startsWith('--trace='))?.slice('--trace='.length);
  const recordTrace = Boolean(tracePath);
  const jobs = [];
  for (let seed = SEED_START; seed < SEED_START + seedCount; seed++) {
    for (const maxIterations of budgets) {
      if (baselineOnly) {
        jobs.push({ seed, variantFaction: null, moveOrdering: false, maxIterations, firstFaction, recordTrace });
        continue;
      }
      for (const moveOrdering of ORDERING_MODES) {
        for (const variantFaction of FACTIONS) {
          jobs.push({ seed, variantFaction, moveOrdering, maxIterations, firstFaction, recordTrace });
        }
      }
    }
  }
  const workers = Math.min(jobs.length, 8, Math.max(1, os.availableParallelism() - 1));
  const chunks = Array.from({ length: workers }, () => []);
  jobs.forEach((job, index) => chunks[index % workers].push(job));
  console.log('%d games, seeds %d–%d, %s first, %d opening plies, %d-ply cap, budgets %s',
    jobs.length, SEED_START, SEED_START + seedCount - 1, firstFaction,
    OPENING_PLIES, MAX_PLIES, budgets.join('/'));
  const started = performance.now();
  const rows = (await runWorkerPool(fileURLToPath(import.meta.url), chunks, chunk => chunk)).flat();
  console.log('Finished in %ds', Math.round((performance.now() - started) / 1000));
  if (tracePath) writeFileSync(tracePath, JSON.stringify({ openingPlies: OPENING_PLIES, maxPlies: MAX_PLIES, games: rows }));
  for (const maxIterations of budgets) {
    if (baselineOnly) {
      const matches = rows.filter(row => row.maxIterations === maxIterations);
      console.log({
        maxIterations,
        matchup: 'current search vs itself',
        snowWins: matches.filter(row => row.winner === 'snow').length,
        ashWins: matches.filter(row => row.winner === 'ash').length,
        draws: matches.filter(row => !row.winner).length,
        plyCap: matches.filter(row => row.ply === MAX_PLIES && !row.winner).length,
        drawDiagnostics: describeDraws(matches)
      });
      continue;
    }
    for (const moveOrdering of ORDERING_MODES) {
      const matches = rows.filter(row => row.maxIterations === maxIterations && row.moveOrdering === moveOrdering);
      console.log({
        maxIterations,
        variant: moveOrdering ? 'priors + ordering' : 'priors',
        overall: tally(matches),
        asSnow: tally(matches.filter(row => row.variantFaction === 'snow')),
        asAsh: tally(matches.filter(row => row.variantFaction === 'ash')),
        plyCap: matches.filter(row => row.ply === MAX_PLIES && !row.winner).length,
        pairedOutcomesSnowThenAsh: pairedOutcomes(matches),
        drawDiagnostics: describeDraws(matches)
      });
    }
  }
}
