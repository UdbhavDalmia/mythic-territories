// One synchronous search at a time. Sampling inside MCTS avoids blocked timers.
import { parseArgs } from 'node:util';
import { PerformanceObserver, performance } from 'node:perf_hooks';
import { setImmediate, setTimeout } from 'node:timers/promises';
import { cpus } from 'node:os';
import { intArg } from '../sim/lib/args.mjs';
import { generatePositions, boardSig } from '../sim/lib/positions.mjs';
import { cloneForSearch, applyAction } from '../shared/ai/engine.js';
import { search, ttStorage } from '../shared/ai/mcts.js';
import { LEVELS, resolveBudget } from '../shared/ai/levels.js';
import { moveCacheStats, resetMoveCacheStats } from '../shared/utils.js';

const { values } = parseArgs({ options: {
  format: { type: 'string', default: 'classic9' },
  level: { type: 'string', default: 'hard' },
  iterations: { type: 'string' }, timeMs: { type: 'string' }, cooldownMs: { type: 'string' },
  json: { type: 'boolean' }, fresh: { type: 'boolean' }
} });
if (!Object.hasOwn(LEVELS, values.level)) throw Error('Unknown level');
if (!global.gc) throw Error('Use npm run bench:resources to enable GC probes');
const level = LEVELS[values.level];
const timeMs = intArg(values.timeMs, resolveBudget(values.level, { battleFormat: values.format }), { min: 10, max: 10000, name: 'timeMs' });
const cooldownMs = intArg(values.cooldownMs, 5000, { min: 0, max: 60000, name: 'cooldownMs' });
const iterations = intArg(values.iterations, null, { min: 1, max: 1000000, name: 'iterations' });
const options = { ...level, seed: 1, timeMs, strictBudget: true, useTT: true,
  earlyStop: iterations === null, dynamicTime: iterations === null, maxIterations: iterations ?? Infinity };
const mib = 1024 ** 2;
function memory() {
  const { rss, heapUsed, external, arrayBuffers } = process.memoryUsage();
  return { rss, heapUsed, external, arrayBuffers };
}
function collect() {
  global.gc();
  return memory();
}

// Prepare once so a time-dependent decision cannot change later blocks.
function fixtures() {
  const [{ gs }] = generatePositions({ format: values.format, count: 1, seedStart: 50000, minTurn: 8 });
  const line = [];
  for (let i = 0; i < 5; i++) {
    line.push(cloneForSearch(gs));
    if (i === 4) break;
    const { action } = search(gs, { ...options, maxIterations: 64, timeMs: 3000 });
    if (!action) throw Error('Fixture ended early');
    applyAction(gs, action);
  }
  return line;
}

const positions = fixtures();
const rows = [];
const events = [];
const observer = new PerformanceObserver(list => {
  for (const e of list.getEntries()) events.push([e.startTime, e.duration]);
});
const phases = ['warmup', 'baseline', 'sustained', 'sustained', 'sustained', 'final'];
const baseline = collect();
observer.observe({ entryTypes: ['gc'] });
let tree = null;
function lookup(position, block) {
  const gs = cloneForSearch(positions[position]);
  if (!position || values.fresh) tree = null;
  resetMoveCacheStats();
  const before = memory();
  const peak = { ...before };
  function sample() {
    const current = memory();
    for (const key in peak) peak[key] = Math.max(peak[key], current[key]);
  }
  const cpu = process.cpuUsage();
  const start = performance.now();
  const result = search(gs, { ...options, prevTree: tree, resourceSample: sample });
  const end = performance.now();
  const used = process.cpuUsage(cpu);
  const s = result.stats;
  if (iterations !== null && s.iterations !== iterations) {
    throw Error(`Position ${position} completed ${s.iterations}/${iterations} iterations (${s.exitReason}). Fixed-work comparison aborted.`);
  }
  tree = result.tree ?? null;
  sample();
  rows.push({
    phase: phases[block], block, position, start, end, elapsedMs: end - start,
    cpuMs: (used.user + used.system) / 1000, searchMs: s.searchMs ?? null,
    stop: s.exitReason ?? 'tactical or terminal', iterations: s.iterations,
    inherited: s.reusedVisits ?? 0, visits: tree?.root.visits ?? 0,
    depth: s.depthAvg, ttRestored: s.ttRestored ?? 0, ttHits: s.ttHits ?? 0,
    cacheHits: moveCacheStats.hits, cacheMisses: moveCacheStats.misses,
    before, peak, after: memory()
  });
}

const start = performance.now();
for (let block = 0; block < phases.length; block++) {
  for (let i = 0; i < positions.length; i++) {
    lookup(i, block);
    await setImmediate();
  }
}
const elapsedMs = performance.now() - start;
const afterRun = memory();
await setImmediate();
await setImmediate();
observer.disconnect();
for (const row of rows) {
  const gc = events.filter(([t]) => t >= row.start && t < row.end);
  row.gcCount = gc.length;
  row.gcMs = gc.reduce((n, [, duration]) => n + duration, 0);
}
// Walk only once, outside the timed blocks. Never retain references to
// individual nodes through the final released-heap probe.
function treeFootprint(root) {
  const stack = root ? [root] : [];
  let nodes = 0, boards = 0;
  while (stack.length) {
    const node = stack.pop();
    nodes++;
    if (node.state) boards++;
    for (const child of node.children) stack.push(child);
  }
  return { nodes, boards, replies: root?.children.length ?? 0 };
}
const retainedTree = treeFootprint(tree?.root);
const withTree = collect();
const retainedVisits = tree?.root.visits ?? 0;
tree = null;
await setImmediate();
const released = collect();
await setTimeout(cooldownMs);
const cooldown = collect();

function summary(group) {
  const sum = key => group.reduce((n, r) => n + r[key], 0);
  const seconds = sum('elapsedMs') / 1000;
  const peakMiB = Math.max(...group.map(r => r.peak.rss)) / mib;
  const iterations = sum('iterations');
  return {
    lookups: group.length, avgMs: seconds * 1000 / group.length,
    avgIterations: iterations / group.length, avgInherited: sum('inherited') / group.length,
    avgVisits: sum('visits') / group.length, itersPerSec: iterations / seconds,
    cpuMs: sum('cpuMs'), cpuPct: sum('cpuMs') / (10 * seconds),
    itersPerCpuSec: iterations * 1000 / (sum('cpuMs') || 1),
    peakMiB, peakHeapMiB: Math.max(...group.map(r => r.peak.heapUsed)) / mib,
    avgItersPerPeakMiB: iterations / group.length / peakMiB,
    gcCount: sum('gcCount'), gcMs: sum('gcMs'), ttRestored: sum('ttRestored'),
    earlyStops: group.filter(r => ['lead', 'obvious'].includes(r.stop)).length
  };
}
const stages = Object.fromEntries([...new Set(phases)].map(p => [p, summary(rows.filter(r => r.phase === p))]));
const report = {
  config: { format: values.format, level: values.level, iterations, timeMs, cooldownMs, reuse: !values.fresh,
    node: process.version, platform: process.platform, cpu: cpus()[0]?.model,
    positions: positions.map(boardSig) },
  elapsedMs, stages, measured: summary(rows.slice(5)),
  throughputChangePct: 100 * (stages.final.itersPerSec / stages.baseline.itersPerSec - 1),
  memoryBytes: { baseline, afterRun, withTree, released, cooldown,
    processLifetimePeakRss: process.resourceUsage().maxRSS * 1024,
    estimatedTreeHeap: withTree.heapUsed - released.heapUsed,
    retainedHeapDelta: cooldown.heapUsed - baseline.heapUsed },
  retainedVisits, retainedTree, ttStorage, rows
};
if (values.json) console.log(JSON.stringify(report));
else {
  const round = obj => Object.fromEntries(Object.entries(obj).map(([k,v]) => [k, +v.toFixed(2)]));
  console.table(rows.map(r => ({ phase: r.phase, stop: r.stop, ...round({
    ms: r.elapsedMs, cpuMs: r.cpuMs, iters: r.iterations, inherited: r.inherited,
    visits: r.visits, depth: r.depth, peakMiB: r.peak.rss / mib, gcMs: r.gcMs, restored: r.ttRestored
  }) })));
  console.table(Object.fromEntries(Object.entries({ ...stages, measured: report.measured }).map(([k,v]) => [k, round(v)])));
  console.log('Final search tree', retainedTree);
  console.log('Memory in MiB', round({ baselineRSS: baseline.rss / mib, afterRSS: afterRun.rss / mib,
    cooldownRSS: cooldown.rss / mib, estimatedTreeHeap: report.memoryBytes.estimatedTreeHeap / mib,
    retainedHeapDelta: report.memoryBytes.retainedHeapDelta / mib, ttTyped: ttStorage.typedBytes / mib }));
  console.log('Final vs baseline throughput change (%)', report.throughputChangePct.toFixed(2));
  console.log('Throughput changes alone cannot establish thermal throttling.');
}
