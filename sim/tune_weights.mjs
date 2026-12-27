/**
 * Offline Texel-style fit on decisive self-play games.
 *   node --import ./test/helpers/registerHooks.js sim/tune_weights.mjs fit
 *   node --import ./test/helpers/registerHooks.js sim/tune_weights.mjs validate
 * Freeze the fit output in profiles.js before running validate.
 */
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { evaluate, explain } from '../shared/ai/evaluate.js';
import { PROFILES } from '../shared/ai/profiles.js';
import { applyAction, isTerminal, legalActions } from '../shared/ai/engine.js';
import { seededRng } from '../shared/ai/helpers.js';
import { approachAction } from './lib/approach.mjs';
import { baseState } from './lib/positions.mjs';
import { spearman } from './lib/stats.mjs';
import { runWorkerPool } from './lib/workers.mjs';

const SPLITS = {
  fit: { seedStart: 61000, games: 180 },
  validate: { seedStart: 71000, games: 90 }
};
const MAX_PLIES = 240;
const SAMPLE_INTERVAL = 12;
const RIDGE = 0.02;
const baseline = PROFILES.balanced;
const terms = Object.keys(baseline.weights);
const basisProfile = {
  ...baseline,
  weights: Object.fromEntries(terms.map(term => [term, 1]))
};

function playGame({ seed, favored }, tunedProfile) {
  const state = baseState();
  const rand = seededRng(seed);
  const rows = [];
  for (let ply = 0; ply <= MAX_PLIES; ply++) {
    const { over, winner } = isTerminal(state);
    if (over) return { winner, rows: winner ? rows : [] };
    if (ply === MAX_PLIES) break;
    const actions = legalActions(state);
    if (!actions.length) break;
    if (ply > 0 && ply % SAMPLE_INTERVAL === 0 &&
        !state.pendingAscension && !state.pendingHitAndRun) {
      if (tunedProfile) {
        rows.push({
          baseline: evaluate(state, 'snow', baseline),
          tuned: evaluate(state, 'snow', tunedProfile)
        });
      } else {
        const { terms: explanation } = explain(state, 'snow', basisProfile);
        // The unit-weight contribution includes the production phase multiplier.
        // tanh(raw / scale) maps to a win probability of sigmoid(2 * raw / scale).
        rows.push(terms.map(term => 2 * explanation[term].contribution / baseline.scale));
      }
    }
    const action = favored && state.currentTurn !== favored
      ? actions[Math.floor(rand() * actions.length)]
      : approachAction(state, actions, rand);
    applyAction(state, action);
  }
  return { winner: null, rows: [] };
}

function fitWeights(games) {
  const snowGames = games.filter(game => game.winner === 'snow').length;
  const ashGames = games.length - snowGames;
  const examples = games.flatMap(({ winner, rows }) => {
    const snow = winner === 'snow';
    const mass = 0.5 / (snow ? snowGames : ashGames) / rows.length;
    return rows.map(features => ({ features, target: Number(snow), mass }));
  });
  const initial = terms.map(term => baseline.weights[term]);
  let weights = [...initial];
  // Upper bound on the curvature of the ridge-regularized logistic loss.
  const curvature = examples.reduce((sum, { features, mass }) =>
    sum + 0.25 * mass * features.reduce((s, value) => s + value ** 2, 0), RIDGE);
  for (let step = 0; step < 1500; step++) {
    const gradient = weights.map((weight, i) => RIDGE * (weight - initial[i]));
    for (const { features, target, mass } of examples) {
      const logit = features.reduce((sum, feature, i) => sum + feature * weights[i], 0);
      const error = mass * (1 / (1 + Math.exp(-logit)) - target);
      for (let i = 0; i < gradient.length; i++) gradient[i] += error * features[i];
    }
    weights = weights.map((weight, i) => Math.max(0, weight - gradient[i] / curvature));
  }
  return Object.fromEntries(terms.map((term, i) => [term, Number(weights[i].toFixed(6))]));
}

function report(games) {
  const rows = games.flatMap(game => game.rows.map(row => ({ ...row, snow: game.winner === 'snow' })));
  const targets = rows.map(row => Number(row.snow));
  const snowCount = targets.reduce((sum, target) => sum + target, 0);
  const ashCount = rows.length - snowCount;
  for (const name of ['baseline', 'tuned']) {
    const scores = rows.map(row => row[name]);
    const snowHits = rows.filter(row => row.snow && row[name] >= 0).length;
    const ashHits = rows.filter(row => !row.snow && row[name] < 0).length;
    console.log(name, {
      spearman: spearman(scores, targets),
      accuracy: (snowHits + ashHits) / rows.length,
      balancedAccuracy: (snowHits / snowCount + ashHits / ashCount) / 2,
      snow: [snowHits, snowCount],
      ash: [ashHits, ashCount]
    });
  }
}

if (!isMainThread) {
  const { jobs, tunedProfile } = workerData;
  parentPort.postMessage(jobs.map(job => playGame(job, tunedProfile)));
} else {
  const mode = process.argv[2];
  if (mode !== 'fit' && mode !== 'validate') throw new Error('Expected fit or validate');
  const { seedStart, games: count } = SPLITS[mode];
  const tunedProfile = mode === 'validate'
    ? (await import('../shared/ai/profiles.js')).TUNED_BALANCED
    : null;
  if (mode === 'validate' && !tunedProfile) throw new Error('Freeze the fitted profile first');
  const workers = Math.min(8, Math.max(1, os.availableParallelism() - 1));
  const chunks = Array.from({ length: workers }, () => []);
  for (let i = 0; i < count; i++) {
    // Alternate the stronger policy and include equal-policy games.
    const favored = ['snow', 'ash', null][i % 3];
    chunks[i % workers].push({ seed: seedStart + i, favored });
  }
  console.log('%s seeds %d–%d across %d workers', mode, seedStart, seedStart + count - 1, workers);
  const games = (await runWorkerPool(fileURLToPath(import.meta.url), chunks,
    jobs => ({ jobs, tunedProfile }))).flat();
  const decisive = games.filter(game => game.winner && game.rows.length);
  const snow = decisive.filter(game => game.winner === 'snow').length;
  const ash = decisive.length - snow;
  if (!snow || !ash) throw new Error('Need sampled decisive games for both factions');
  console.log({
    snow, ash, drawsOrUnsampled: count - decisive.length,
    positions: decisive.reduce((sum, game) => sum + game.rows.length, 0)
  });
  if (mode === 'fit') console.log(JSON.stringify(fitWeights(decisive), null, 2));
  else report(decisive);
}
