// Paired, seeded opening variations for low-budget board comparisons.
import { parseArgs } from 'node:util';
import { intArg } from './lib/args.mjs';
import { initGame, updateVoronoiState } from '../shared/logic.js';
import { applyAction, cloneForSearch, isTerminal, legalActions } from '../shared/ai/engine.js';
import { candidates, actionSig } from '../shared/ai/candidates.js';
import { seededRng, positionalKey } from '../shared/ai/helpers.js';
import { search } from '../shared/ai/mcts.js';
import { LEVELS } from '../shared/ai/levels.js';
import { SHAPES } from '../shared/constants.js';
import { insideBoard, shrineTiles } from '../shared/modes/battleConfig.js';

const { values } = parseArgs({ options: {
  format: { type: 'string', default: 'quick' },
  forward: { type: 'boolean', default: false },
  pairs: { type: 'string' }, seed: { type: 'string' }, iters: { type: 'string' },
  cap: { type: 'string' }, json: { type: 'boolean' }
} });
const read = (name, fallback, max) => intArg(values[name], fallback, { min: 1, max, name });
const format = values.format;
if (!['classic9', 'classic', 'quick'].includes(format)) throw Error('Unknown format');
if (values.forward && format !== 'classic9') throw Error('--forward requires --format=classic9');
const pairs = read('pairs', 12, 500);
const seed = read('seed', 42000, 1000000000);
const maxIterations = read('iters', 24, 5000);
const cap = read('cap', 300, 1000);
function play(first, seed) {
  const initial = initGame({ quiet: true }, format);
  if (values.forward) {
    // Test mirrored ranged deployment without touching shared layouts.
    for (const [ranged, caster] of [['snowFrostArcher','snowGlacialMage'], ['ashScorchPriest','ashMagmaShaper']]) {
      const a = initial.pieces.find(p => p.key === ranged);
      const b = initial.pieces.find(p => p.key === caster);
      [a.row, a.col, b.row, b.col] = [b.row, b.col, a.row, a.col];
    }
    updateVoronoiState(initial, true);
  }
  const gs = cloneForSearch(initial);
  gs.currentTurn = first;
  const rng = seededRng(seed);
  const seen = new Set(), history = [], last = [], opening = [];
  let repeats = 0, ply = 0, lastDamage = 0, prevTree;
  let charges = 0, overloads = 0, releases = 0, ascensions = 0, firstShrine = null;
  const shrine = shrineTiles(gs, SHAPES.shrineArea);
  const hp = () => gs.pieces.reduce((n,p) => n + p.currentHp, 0);
  while (!isTerminal(gs).over && ply < cap) {
    const side = gs.currentTurn;
    const sig = positionalKey(gs);
    if (seen.has(sig)) repeats++;
    seen.add(sig);
    history.push(sig);
    let action;
    if (ply < 4) {
      const pool = candidates(gs, legalActions(gs)).slice(0, 5);
      action = pool[Math.floor(rng() * pool.length)].action;
      opening.push(actionSig(action));
    } else {
      const result = search(gs, { ...LEVELS.hard, timeMs: 200, maxIterations, prevTree, history, earlyStop: false, dynamicTime: false });
      action = result.action;
      prevTree = result.tree;
    }
    const before = hp();
    const charge = gs.shrineChargeLevel;
    const overloaded = gs.shrineIsOverloaded;
    const pending = gs.pendingAscension?.team;
    if (!action || !applyAction(gs, action).applied || gs.pieces.some(p => !insideBoard(gs, p.row,p.col))) {
      throw Error(JSON.stringify({ seed, first, ply, action }));
    }
    if (gs.shrineChargeLevel > charge) charges++;
    if (!overloaded && gs.shrineIsOverloaded) overloads++;
    if (action.type === 'RELEASE') releases++;
    if (pending && !gs.pendingAscension && gs.factionPassives[pending].ascension.isChosen) ascensions++;
    if (firstShrine === null && gs.pieces.some(p => shrine.some(([r,c]) => Math.hypot(p.row-r, p.col-c) <= 0.5))) firstShrine = ply + 1;
    if (hp() < before) lastDamage = ply + 1;
    last.push([side,actionSig(action)]);
    if (last.length > 8) last.shift();
    ply++;
  }
  const end = isTerminal(gs);
  return { first, seed, opening, ply, winner: end.over ? end.winner || 'draw' : 'cap',
    charges, overloads, releases, ascensions, firstShrine, repeats, quietTail: ply - lastDamage,
    survivors: gs.pieces.map(p => p.key), last: end.over ? undefined : last };
}
const games = [];
for (let i = 0; i < pairs; i++) for (const side of ['snow','ash']) games.push(play(side,seed+i));
function summarize(rows) {
  const n = rows.length;
  const lengths = rows.map(g => g.ply).sort((a,b) => a-b);
  const counts = Object.fromEntries(['snow','ash','draw','cap'].map(w => [w,rows.filter(g => g.winner === w).length]));
  return { ...counts, median: (lengths[Math.floor((n-1)/2)] + lengths[Math.floor(n/2)]) / 2,
    p90: lengths[Math.ceil(n*0.9)-1], over120: lengths.filter(x => x>120).length,
    openerWins: rows.filter(g => g.winner === g.first).length,
    over220: lengths.filter(x => x > 220).length,
    visited: rows.filter(g => g.firstShrine !== null).length,
    charged: rows.filter(g => g.charges > 0).length,
    overloaded: rows.filter(g => g.overloads > 0).length,
    ascended: rows.filter(g => g.ascensions > 0).length,
    repeats: rows.reduce((n,g) => n+g.repeats,0) };
}
const summary = { all: summarize(games), snowFirst: summarize(games.filter(g => g.first === 'snow')),
  ashFirst: summarize(games.filter(g => g.first === 'ash')) };
if (values.json) console.log(JSON.stringify({ format, forward: values.forward, seed, pairs, maxIterations, cap, summary, games }));
else console.table(summary);
