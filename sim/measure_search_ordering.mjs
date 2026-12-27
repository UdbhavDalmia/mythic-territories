/**
 * Paired, fixed-iteration MCTS comparison on the held-out tactical reference.
 * Run: node --import ./test/helpers/registerHooks.js sim/measure_search_ordering.mjs
 */
import { readFileSync } from 'node:fs';
import { actionSig } from '../shared/ai/candidates.js';
import { applyAction, legalActions } from '../shared/ai/engine.js';
import { search } from '../shared/ai/mcts.js';
import { baseState } from './lib/positions.mjs';
import { mean, summarizeMs } from './lib/stats.mjs';

const reference = new URL('../docs/ai/reference/phase2_reference_test.json', import.meta.url);
const { positions } = JSON.parse(readFileSync(reference));
const variants = [
  { name: 'baseline', contextPriors: false, moveOrdering: false },
  { name: 'context priors', contextPriors: true, moveOrdering: false },
  { name: 'context priors + ordering', contextPriors: true, moveOrdering: true }
];
const budgets = [96, 384];
const sample = positions.filter((_, index) => index % 4 === 0);

function measure(maxIterations) {
  const results = variants.map(() => []);
  for (const [index, pos] of sample.entries()) {
    const state = baseState();
    for (const action of pos.replay) applyAction(state, action);
    const signatures = legalActions(state).map(actionSig).sort();
    if (state.currentTurn !== pos.side ||
        JSON.stringify(signatures) !== JSON.stringify(Object.keys(pos.values).sort())) {
      throw new Error(`Reference mismatch at seed ${pos.seed}, turn ${pos.turn}`);
    }

    // Rotate run order so each variant gets a share of cold and warm runs.
    for (let offset = 0; offset < variants.length; offset++) {
      const variantIndex = (index + offset) % variants.length;
      const start = performance.now();
      const { action, stats } = search(state, {
        ...variants[variantIndex], seed: pos.seed, maxIterations, timeMs: Infinity
      });
      const ms = performance.now() - start;
      const value = pos.values[actionSig(action)];
      if (!Number.isFinite(value)) throw new Error('Search returned an unscored action');
      const loss = Math.max(0, pos.bestValue - value);
      const regret = pos.spread > 0 ? loss / pos.spread : Number(loss > 0);
      results[variantIndex].push({ ms, regret, stats, signature: actionSig(action) });
    }
  }

  console.log('%d held-out positions, up to %d iterations per search', sample.length, maxIterations);
  for (const [index, rows] of results.entries()) {
    console.log(variants[index].name, {
      nearBest: rows.filter(row => row.regret <= 0.05).length,
      meanNormalizedRegret: mean(rows.map(row => row.regret)),
      changedFromBaseline: rows.filter((row, i) => row.signature !== results[0][i].signature).length,
      meanIterations: mean(rows.map(row => row.stats.iterations)),
      meanDepth: mean(rows.map(row => row.stats.depthAvg)),
      promotions: rows.reduce((sum, row) => sum + (row.stats.orderingPromotions ?? 0), 0),
      ...summarizeMs(rows.map(row => row.ms))
    });
  }
}

for (const budget of budgets) measure(budget);
