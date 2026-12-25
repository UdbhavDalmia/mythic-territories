/**
 * sim/measure_extra.mjs
 *
 * Extended diagnostics for candidates() on docs/ref/phase2_reference.json:
 *   1. Negative controls (random-20 x20 seeds, first-20, oracle top-20)
 *   2. Tie analysis (actions within 0.001 of bestValue)
 *   3. Recall-at-K curve (K = 8, 10, 12, 14, 16, 20, 24, 30)
 *   4. Attack rank distribution for hits where reference best is an attack
 *   5. Duplicate ability count in kept list (same pieceId + abilityKey)
 *
 * Run:
 *   node --import ./test/helpers/registerHooks.js sim/measure_extra.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as Logic from '../shared/logic.js';
import * as C from '../shared/constants.js';
import { legalActions, applyAction } from '../shared/ai/engine.js';
import { candidates, actionSig } from '../shared/ai/candidates.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const SET_ARG = (process.argv.find((a) => a.startsWith('--set=')) || '--set=design').split('=')[1];
const REF_FILE = path.join(ROOT, 'docs', 'ref', SET_ARG === 'test' ? 'phase2_reference_test.json' : 'phase2_reference.json');

const FLAT_THRESHOLD = 0.2;
const K_VALUES = [8, 10, 12, 14, 16, 20, 24, 30];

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

function actionTypeOf(sig) {
  return sig ? sig.split('|')[0] : 'UNKNOWN';
}

function evalSelector(pos, keptSigs) {
  const top1 = keptSigs.has(pos.bestSig) ? 1 : 0;
  let bestKeptVal = -Infinity;
  for (const sig of keptSigs) {
    const v = pos.values[sig];
    if (typeof v === 'number' && v > bestKeptVal) bestKeptVal = v;
  }
  const regret = pos.spread === 0
    ? (bestKeptVal >= pos.bestValue ? 0 : 1)
    : Math.max(0, (pos.bestValue - bestKeptVal) / pos.spread);
  const rHit = regret <= 0.05 ? 1 : 0;
  const ranked = pos._ranked;
  const top3 = ranked.slice(0, Math.min(3, ranked.length));
  let t3 = 0;
  for (const [sig] of top3) if (keptSigs.has(sig)) t3++;
  return { top1, rHit, t3, t3Den: top3.length };
}

function parseMoveSig(sig) {
  const parts = sig.split('|');
  const pieceId = Number(parts[1]);
  const [rStr, cStr] = (parts[2] || '').split(',');
  return { pieceId, r: Number(rStr), c: Number(cStr) };
}

function tieBucket(c) {
  if (c <= 1) return '1';
  if (c <= 3) return '2-3';
  if (c <= 9) return '4-9';
  return '10+';
}

function rankBucket(r) {
  if (r <= 5) return '1-5';
  if (r <= 10) return '6-10';
  if (r <= 15) return '11-15';
  if (r <= 20) return '16-20';
  return '21+';
}

const data = JSON.parse(fs.readFileSync(REF_FILE, 'utf8'));
const positions = data.positions || [];
const n = positions.length;
const MANIFEST_FILE = path.join(ROOT, 'docs', 'ref', 'MANIFEST.json');
const SET_KEY = SET_ARG === 'test' ? 'test' : 'design';

// Precompute ranked values per position and validate action sets
const mismatchPositions = [];
const hashLines = [];
const replayed = [];
for (let i = 0; i < n; i++) {
  const pos = positions[i];
  pos._ranked = Object.entries(pos.values).sort((a, b) => b[1] - a[1]);
  const gs = baseState();
  for (const a of pos.replay) {
    Logic.withGameState(gs, () => { applyAction(gs, a); });
  }
  const actions = legalActions(gs);
  const currentSigs = actions.map((a) => actionSig(a)).sort();
  const storedSigs = Object.keys(pos.values || {}).sort();
  const same =
    currentSigs.length === storedSigs.length &&
    currentSigs.every((s, j) => s === storedSigs[j]);
  if (!same) {
    mismatchPositions.push(`idx=${i} seed=${pos.seed} turn=${pos.turn} stored=${storedSigs.length} current=${currentSigs.length}`);
  }
  hashLines.push(`${pos.seed}:${pos.turn}:${currentSigs.join(',')}`);
  replayed.push({ pos, gs, actions });
}

if (fs.existsSync(MANIFEST_FILE)) {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8'));
  const expectedHash = manifest?.sets?.[SET_KEY]?.actionSetHash;
  const currentHash = crypto.createHash('sha256').update(hashLines.join('\n')).digest('hex');
  if (expectedHash && expectedHash !== currentHash) {
    console.warn(`WARNING: MANIFEST actionSetHash mismatch for ${SET_KEY}: manifest=${expectedHash.slice(0, 12)} current=${currentHash.slice(0, 12)}`);
  }
}

if (mismatchPositions.length > 0) {
  console.error(`ERROR: ${mismatchPositions.length}/${n} positions have mismatched action sets:`);
  for (const msg of mismatchPositions.slice(0, 20)) console.error(`  ${msg}`);
  process.exit(1);
}

// 1. Negative controls
const first20 = { top1: 0, rHit: 0, t3: 0, t3Den: 0 };
const oracle20 = { top1: 0, rHit: 0, t3: 0, t3Den: 0 };
const rand20 = { top1: 0, rHit: 0, t3: 0, t3Den: 0 };
const RAND_SEEDS = 20;

// 2. Tie analysis
const tieStats = { '1': [0, 0], '2-3': [0, 0], '4-9': [0, 0], '10+': [0, 0] };

// 3. Recall-at-K curve
const kStats = Object.fromEntries(
  K_VALUES.map((k) => [k, { all: 0, nAll: 0, nonFlat: 0, nNonFlat: 0, move: 0, nMove: 0, abil: 0, nAbil: 0 }])
);

// 4. Attack rank distribution (for hits where ref best is an attack)
const atkRanks = { '1-5': 0, '6-10': 0, '11-15': 0, '16-20': 0, '21+': 0 };
let atkHitCount = 0;

// 5. Duplicate abilities in kept list
let totalDupAbilities = 0;

for (let i = 0; i < n; i++) {
  const { pos, gs, actions } = replayed[i];
  const allSigs = actions.map((a) => actionSig(a));

  // Negative controls
  const fRes = evalSelector(pos, new Set(allSigs.slice(0, 20)));
  first20.top1 += fRes.top1; first20.rHit += fRes.rHit; first20.t3 += fRes.t3; first20.t3Den += fRes.t3Den;

  const oRes = evalSelector(pos, new Set(pos._ranked.slice(0, 20).map(([s]) => s)));
  oracle20.top1 += oRes.top1; oracle20.rHit += oRes.rHit; oracle20.t3 += oRes.t3; oracle20.t3Den += oRes.t3Den;

  for (let s = 0; s < RAND_SEEDS; s++) {
    const rng = seededRng(10000 + s * 997 + i);
    const idxs = allSigs.slice();
    for (let j = idxs.length - 1; j > 0; j--) {
      const k = Math.floor(rng() * (j + 1));
      const tmp = idxs[j]; idxs[j] = idxs[k]; idxs[k] = tmp;
    }
    const rRes = evalSelector(pos, new Set(idxs.slice(0, 20)));
    rand20.top1 += rRes.top1; rand20.rHit += rRes.rHit; rand20.t3 += rRes.t3; rand20.t3Den += rRes.t3Den;
  }

  // Real kept list (MAX_KEEP=20)
  const kept = candidates(gs, actions);
  const keptSigs = new Set(kept.map((o) => actionSig(o.action)));
  const realRes = evalSelector(pos, keptSigs);

  // Tie count within 0.001 of bestValue
  let ties = 0;
  for (const [, v] of pos._ranked) if (pos.bestValue - v <= 0.001) ties++;
  const tb = tieBucket(ties);
  tieStats[tb][0] += 1;
  tieStats[tb][1] += realRes.rHit;

  // Duplicate abilities in kept list (same pieceId + abilityKey)
  const abSeen = new Set();
  for (const o of kept) {
    if (o.action?.type !== 'ABILITY') continue;
    const key = `${o.action.data?.pieceId}|${o.action.data?.abilityKey}`;
    if (abSeen.has(key)) totalDupAbilities++;
    else abSeen.add(key);
  }

  // Full ranked list from candidates() for recall-at-K and attack rank distribution
  const fullScored = candidates(gs, actions, { maxKeep: actions.length, minKeep: actions.length });
  const fullRanked = fullScored
    .map((o) => ({ sig: actionSig(o.action), prior: o.prior }))
    .sort((a, b) => b.prior - a.prior);
  const bestType = actionTypeOf(pos.bestSig);
  const isNonFlat = pos.spread >= FLAT_THRESHOLD;

  for (const K of K_VALUES) {
    const kSigs = new Set(fullRanked.slice(0, K).map((x) => x.sig));
    const kr = evalSelector(pos, kSigs);
    const st = kStats[K];
    st.all += kr.rHit; st.nAll++;
    if (isNonFlat) { st.nonFlat += kr.rHit; st.nNonFlat++; }
    if (bestType === 'MOVE') { st.move += kr.rHit; st.nMove++; }
    if (bestType === 'ABILITY') { st.abil += kr.rHit; st.nAbil++; }
  }

  if (bestType === 'MOVE' && realRes.rHit) {
    const mv = parseMoveSig(pos.bestSig);
    const def = C.getPieceAt(mv.r, mv.c, gs.pieces || []);
    const isAtk = Boolean(def && def.team !== gs.currentTurn && (typeof def.currentHp !== 'number' || def.currentHp > 0));
    if (isAtk) {
      atkHitCount++;
      const rIdx = fullRanked.findIndex((x) => x.sig === pos.bestSig);
      if (rIdx >= 0) atkRanks[rankBucket(rIdx + 1)]++;
    }
  }
}

const pct = (a, b) => (b ? (100 * a / b).toFixed(1) : '0.0');

console.log(`\n=== 1. NEGATIVE CONTROLS (n=${n}) ===`);
const rHitPct = 100 * rand20.rHit / (n * RAND_SEEDS);
console.log(`  random-20 (${RAND_SEEDS} seeds): regretHit=${rHitPct.toFixed(1)}%  top1=${pct(rand20.top1, n * RAND_SEEDS)}%  top3Recall=${pct(rand20.t3, rand20.t3Den)}%`);
if (rHitPct > 60) console.log(`  WARNING: random-20 regretHit > 60% — metric may be too easy!`);
console.log(`  first-20 (list order): regretHit=${pct(first20.rHit, n)}%  top1=${pct(first20.top1, n)}%  top3Recall=${pct(first20.t3, first20.t3Den)}%`);
console.log(`  oracle-20 (ref top20): regretHit=${pct(oracle20.rHit, n)}%  top1=${pct(oracle20.top1, n)}%  top3Recall=${pct(oracle20.t3, oracle20.t3Den)}%`);

console.log(`\n=== 2. TIE ANALYSIS (within 0.001 of bestValue) ===`);
for (const b of ['1', '2-3', '4-9', '10+']) {
  const [cnt, hits] = tieStats[b];
  console.log(`  ties=${b.padEnd(4)} positions=${String(cnt).padStart(3)} (${pct(cnt, n)}%)  regretHit=${pct(hits, cnt)}%`);
}

console.log(`\n=== 3. RECALL-AT-K CURVE (regret <= 0.05) ===`);
console.log(`  K   | overall | non-flat | MOVE   | ABILITY`);
for (const K of K_VALUES) {
  const st = kStats[K];
  console.log(`  ${String(K).padEnd(3)} | ${pct(st.all, st.nAll).padStart(6)}% | ${pct(st.nonFlat, st.nNonFlat).padStart(7)}% | ${pct(st.move, st.nMove).padStart(5)}% | ${pct(st.abil, st.nAbil).padStart(6)}%`);
}

console.log(`\n=== 4. ATTACK RANK DISTRIBUTION (ref best = attack AND hit, n=${atkHitCount}) ===`);
for (const b of ['1-5', '6-10', '11-15', '16-20', '21+']) {
  console.log(`  rank ${b.padEnd(5)}: ${String(atkRanks[b]).padStart(3)} (${pct(atkRanks[b], atkHitCount)}%)`);
}

console.log(`\n=== 5. DUPLICATE ABILITIES IN KEPT LIST ===`);
console.log(`  avg duplicate (same pieceId + abilityKey) per position: ${(totalDupAbilities / n).toFixed(3)} (total=${totalDupAbilities})`);
