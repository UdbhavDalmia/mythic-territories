/**
 * bench/ai_bench.mjs
 *
 * Unified AI benchmark harness measuring real throughput and counters:
 *   - cloneForSearch() latency
 *   - legalActions() latency
 *   - candidates() raw vs trimmed latency
 *   - evaluate() / buildCtx() latency
 *   - MCTS search() nodes/sec, ms/move and depth
 *   - moveCache hit rate
 *
 * Usage:
 *   node --import ./test/helpers/registerHooks.js bench/ai_bench.mjs [--positions=20] [--iters=200] [--json]
 *   node --import ./test/helpers/registerHooks.js bench/ai_bench.mjs --level=hard --timeMs=500 --positions=16
 */
import { performance } from 'node:perf_hooks';
import { cloneForSearch, legalActions } from '../shared/ai/engine.js';
import { candidates } from '../shared/ai/candidates.js';
import { evaluate } from '../shared/ai/evaluate.js';
import { LEVELS } from '../shared/ai/levels.js';
import { search } from '../shared/ai/mcts.js';
import { moveCacheStats, resetMoveCacheStats } from '../shared/utils.js';
import { parseCliArgs, intArg } from '../sim/lib/args.mjs';
import { generatePositions } from '../sim/lib/positions.mjs';
import { summarizeMs } from '../sim/lib/stats.mjs';

const { values } = parseCliArgs({
  positions: { type: 'string' },
  iters: { type: 'string' },
  timeMs: { type: 'string' },
  level: { type: 'string' },
  json: { type: 'boolean', default: false }
});

const posCount = intArg(values.positions, 12, { min: 1, max: 200, name: 'positions' });
const timeMs = intArg(values.timeMs, null, { min: 1, max: 60000, name: 'timeMs' });
if (timeMs && values.iters !== undefined) throw new Error('Choose either --iters or --timeMs');
if (values.level !== undefined && !Object.hasOwn(LEVELS, values.level)) throw new Error('Unknown AI level');
const preset = LEVELS[values.level];
const searchOptions = preset ? { cPuct: preset.cPuct, widening: preset.widening } : {};
const mctsIters = timeMs ? null : intArg(values.iters, 150, { min: 10, max: 5000, name: 'iters' });
const jsonMode = Boolean(values.json);

const positions = generatePositions({ count: posCount, seedStart: 50000, minTurn: 8, sampleEvery: 4 });
if (!jsonMode) console.log(`Benchmarking ${positions.length} mid-game positions (MCTS ${timeMs ? timeMs + ' ms' : mctsIters + ' iterations'})...`);

// Warmup
for (let i = 0; i < Math.min(3, positions.length); i++) {
  const gs = positions[i].gs;
  const acts = legalActions(cloneForSearch(gs));
  candidates(gs, acts);
  evaluate(gs, gs.currentTurn, 'balanced');
}

resetMoveCacheStats();

const cloneTimes = [];
const legalTimes = [];
const candRawTimes = [];
const candTrimTimes = [];
const evalTimes = [];
const mctsTimes = [];
let totalNodes = 0;
let totalIters = 0;
let totalDepth = 0;

for (let i = 0; i < positions.length; i++) {
  const gs = positions[i].gs;

  let t0 = performance.now();
  const c = cloneForSearch(gs);
  cloneTimes.push(performance.now() - t0);

  t0 = performance.now();
  const acts = legalActions(c);
  legalTimes.push(performance.now() - t0);

  t0 = performance.now();
  candidates(c, acts, { raw: true });
  candRawTimes.push(performance.now() - t0);

  t0 = performance.now();
  candidates(c, acts, { maxKeep: 20, minKeep: 12 });
  candTrimTimes.push(performance.now() - t0);

  t0 = performance.now();
  evaluate(c, c.currentTurn, 'balanced');
  evalTimes.push(performance.now() - t0);

  t0 = performance.now();
  const res = search(gs, {
    team: gs.currentTurn, profile: 'balanced', ...searchOptions,
    maxIterations: mctsIters ?? Infinity, timeMs: timeMs ?? 10000,
    // Use the same time window for each position in timed comparisons.
    ...(timeMs ? { earlyStop: false, dynamicTime: false } : {})
  });
  mctsTimes.push(performance.now() - t0);
  totalNodes += res.stats?.nodes || 0;
  totalIters += res.stats?.iterations || 0;
  totalDepth += res.stats?.depthAvg || 0;
}

const totalMctsMs = mctsTimes.reduce((s, x) => s + x, 0);
const cacheTotal = moveCacheStats.hits + moveCacheStats.misses;
const report = {
  positions: positions.length,
  mctsItersPerPos: mctsIters,
  timeMsPerPos: timeMs,
  level: values.level ?? null,
  cloneForSearch: summarizeMs(cloneTimes),
  legalActions: summarizeMs(legalTimes),
  candidatesRaw: summarizeMs(candRawTimes),
  candidatesTrimmed: summarizeMs(candTrimTimes),
  evaluate: summarizeMs(evalTimes),
  mcts: {
    ...summarizeMs(mctsTimes),
    depthAvg: positions.length ? totalDepth / positions.length : 0,
    totalNodes,
    totalIters,
    nodesPerSec: totalMctsMs > 0 ? Math.round((totalNodes * 1000) / totalMctsMs) : 0,
    itersPerSec: totalMctsMs > 0 ? Math.round((totalIters * 1000) / totalMctsMs) : 0
  },
  moveCache: {
    hits: moveCacheStats.hits,
    misses: moveCacheStats.misses,
    hitRatePct: cacheTotal > 0 ? +((moveCacheStats.hits / cacheTotal) * 100).toFixed(1) : 0
  }
};

if (jsonMode) {
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
} else {
  console.log(JSON.stringify(report, null, 2));
}
