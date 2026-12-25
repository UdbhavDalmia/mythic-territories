/**
 * sim/measure_candidates.mjs
 *
 * Loads docs/ref/phase2_reference.json and measures candidates() against the
 * full, uncapped 2-ply reference.
 *
 * Independence: does NOT import or reuse any hit logic from bench/ or test/.
 * Only imports shared/logic.js, shared/constants.js, shared/ai/engine.js, and
 * shared/ai/candidates.js.
 *
 * Regret definition:
 *   regret = (bestValue - bestKeptValue) / spread
 *   When spread === 0 (bestValue === medianValue): if bestKeptValue >= bestValue
 *   regret is 0, else 1. (In practice with spread === 0, all top actions are tied
 *   at bestValue, and any kept action with that value yields regret = 0.)
 *   A "hit" is regret <= 0.05.
 *
 * Run:
 *   node --import ./test/helpers/registerHooks.js sim/measure_candidates.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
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

const nowMs = () => Number(process.hrtime.bigint()) / 1e6;
const FLAT_THRESHOLD = 0.2;
const BOOTSTRAP_RESAMPLES = 2000;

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

function bootstrapCI(hitsArray, resamples = BOOTSTRAP_RESAMPLES, seed = 42) {
  const n = hitsArray.length;
  if (n === 0) return [0, 0];
  const rand = seededRng(seed);
  const means = new Float64Array(resamples);
  for (let b = 0; b < resamples; b++) {
    let s = 0;
    for (let i = 0; i < n; i++) {
      s += hitsArray[Math.floor(rand() * n)];
    }
    means[b] = s / n;
  }
  means.sort();
  const lo = means[Math.floor(0.025 * resamples)];
  const hi = means[Math.min(resamples - 1, Math.floor(0.975 * resamples))];
  return [lo, hi];
}

function baseState() {
  const gs = { testMode: false };
  Logic.initGame(gs);
  gs.gameStarted = true;
  gs.quiet = true;
  gs.searchMode = true;
  return gs;
}

function percentile(arr, p) {
  if (arr.length === 0) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1));
  return s[idx];
}

function actionTypeOf(sig) {
  if (!sig) return 'UNKNOWN';
  return sig.split('|')[0];
}

function turnBucket(turn) {
  if (turn <= 8) return 'turn 4-8';
  if (turn <= 16) return 'turn 9-16';
  if (turn <= 24) return 'turn 17-24';
  return 'turn 25+';
}

function parseMoveSig(sig) {
  // MOVE|pieceId|r,c|...
  const parts = sig.split('|');
  const pieceId = Number(parts[1]);
  const [rStr, cStr] = (parts[2] || '').split(',');
  return { pieceId, r: Number(rStr), c: Number(cStr) };
}

const data = JSON.parse(fs.readFileSync(REF_FILE, 'utf8'));
const positions = data.positions || [];
const MANIFEST_FILE = path.join(ROOT, 'docs', 'ref', 'MANIFEST.json');
const SET_KEY = SET_ARG === 'test' ? 'test' : 'design';

let top1Hits = 0;
let totalTop3 = 0;
let keptTop3 = 0;
let totalKept = 0;
let totalRegret = 0;
const candMs = [];

const allRegretHits = [];
const flatHits = [];
const nonFlatHits = [];
const moveMisses = [];
const samplePositions = [];
const mismatchPositions = [];
const hashLines = [];

const byType = new Map();
const byBucket = new Map();
const bump = (map, key, hit) => {
  const arr = map.get(key) || [];
  arr.push(hit ? 1 : 0);
  map.set(key, arr);
};

// First pass: validate every position's stored action set equals legalActions(replay)
const replayedStates = [];
for (let idx = 0; idx < positions.length; idx++) {
  const pos = positions[idx];
  const gs = baseState();
  for (const a of pos.replay) {
    Logic.withGameState(gs, () => { applyAction(gs, a); });
  }
  const actions = legalActions(gs);
  const currentSigs = actions.map((a) => actionSig(a)).sort();
  const storedSigs = Object.keys(pos.values || {}).sort();
  const same =
    currentSigs.length === storedSigs.length &&
    currentSigs.every((s, i) => s === storedSigs[i]);
  if (!same) {
    mismatchPositions.push(`idx=${idx} seed=${pos.seed} turn=${pos.turn} stored=${storedSigs.length} current=${currentSigs.length}`);
  }
  hashLines.push(`${pos.seed}:${pos.turn}:${currentSigs.join(',')}`);
  replayedStates.push({ pos, gs, actions });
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
  console.error(`ERROR: ${mismatchPositions.length}/${positions.length} positions have mismatched action sets:`);
  for (const msg of mismatchPositions.slice(0, 20)) console.error(`  ${msg}`);
  process.exit(1);
}

for (let idx = 0; idx < replayedStates.length; idx++) {
  const { pos, gs, actions } = replayedStates[idx];

  const t0 = nowMs();
  const kept = candidates(gs, actions);
  candMs.push(nowMs() - t0);
  totalKept += kept.length;

  const keptSigs = new Set(kept.map((o) => actionSig(o.action)));
  const top1Hit = keptSigs.has(pos.bestSig);
  if (top1Hit) top1Hits++;

  // Compute regret (see header comment for spread === 0 handling)
  let bestKeptVal = -Infinity;
  for (const sig of keptSigs) {
    const v = pos.values[sig];
    if (typeof v === 'number' && v > bestKeptVal) bestKeptVal = v;
  }
  let regret;
  if (pos.spread === 0) {
    regret = bestKeptVal >= pos.bestValue ? 0 : 1;
  } else {
    regret = Math.max(0, (pos.bestValue - bestKeptVal) / pos.spread);
  }
  const rHit = regret <= 0.05;
  allRegretHits.push(rHit ? 1 : 0);
  totalRegret += regret;

  if (pos.spread < FLAT_THRESHOLD) flatHits.push(rHit ? 1 : 0);
  else nonFlatHits.push(rHit ? 1 : 0);

  // Top-3 recall
  const ranked = Object.entries(pos.values).sort((a, b) => b[1] - a[1]);
  const top3 = ranked.slice(0, Math.min(3, ranked.length));
  totalTop3 += top3.length;
  for (const [sig] of top3) {
    if (keptSigs.has(sig)) keptTop3++;
  }

  // Record 3 sample positions (top 5 reference actions + kept status)
  if (samplePositions.length < 3) {
    samplePositions.push({
      seed: pos.seed,
      turn: pos.turn,
      side: pos.side,
      spread: pos.spread,
      top5: ranked.slice(0, 5).map(([sig, val]) => ({ sig, val, kept: keptSigs.has(sig) }))
    });
  }

  const bestType = actionTypeOf(pos.bestSig);
  bump(byType, bestType, rHit);
  bump(byBucket, turnBucket(pos.turn), rHit);

  // Inspect MOVE misses
  if (bestType === 'MOVE' && !rHit) {
    const mv = parseMoveSig(pos.bestSig);
    const piece = (gs.pieces || []).find((p) => p && p.id === mv.pieceId);
    const defender = C.getPieceAt(mv.r, mv.c, gs.pieces || []);
    const isAttack = Boolean(defender && defender.team !== gs.currentTurn && (typeof defender.currentHp !== 'number' || defender.currentHp > 0));

    let minDist = Infinity;
    for (const o of kept) {
      if (o.action?.type !== 'MOVE') continue;
      if (o.action.data?.pieceId !== mv.pieceId) continue;
      const d = Math.hypot((o.action.data?.r ?? 0) - mv.r, (o.action.data?.c ?? 0) - mv.c);
      if (d < minDist) minDist = d;
    }

    // Rank our scorer gave the missed move among ALL legal actions
    const allScored = candidates(gs, actions, { maxKeep: actions.length, minKeep: actions.length });
    const allRanked = allScored
      .map((o) => ({ sig: actionSig(o.action), prior: o.prior }))
      .sort((a, b) => b.prior - a.prior);
    const rankIdx = allRanked.findIndex((x) => x.sig === pos.bestSig);

    moveMisses.push({
      seed: pos.seed,
      turn: pos.turn,
      pieceKey: piece?.key ?? `id:${mv.pieceId}`,
      minDist,
      isAttack,
      rank: rankIdx >= 0 ? rankIdx + 1 : null,
      legalCount: actions.length
    });
  }
}

const n = positions.length;
const rate = (arr) => (arr.length ? (100 * arr.reduce((s, x) => s + x, 0)) / arr.length : 0);
const fmtCI = (arr) => {
  const [lo, hi] = bootstrapCI(arr);
  return `[${(100 * lo).toFixed(1)}%, ${(100 * hi).toFixed(1)}%]`;
};

console.log(`\n=== MEASURE CANDIDATES vs PHASE 2 REFERENCE (n=${n}) ===`);
console.log(`top1 (exact actionSig):  ${(100 * top1Hits / n).toFixed(1)}% (${top1Hits}/${n})`);
console.log(`regret <= 0.05 hit:      ${rate(allRegretHits).toFixed(1)}% (${allRegretHits.reduce((s, x) => s + x, 0)}/${n})  95% CI ${fmtCI(allRegretHits)}  avgRegret=${(totalRegret / n).toFixed(4)}`);
console.log(`top3 recall:             ${(100 * keptTop3 / Math.max(1, totalTop3)).toFixed(1)}% (${keptTop3}/${totalTop3})`);
console.log(`avgKept:                 ${(totalKept / n).toFixed(2)}`);
console.log(`candidates() ms:         median=${percentile(candMs, 50).toFixed(3)}  p95=${percentile(candMs, 95).toFixed(3)}`);

console.log(`\n=== SPREAD HANDLING (flat = spread < ${FLAT_THRESHOLD}) ===`);
console.log(`flat positions:          ${flatHits.length}/${n}  regret hit=${rate(flatHits).toFixed(1)}%  95% CI ${fmtCI(flatHits)}`);
console.log(`non-flat positions:      ${nonFlatHits.length}/${n}  regret hit=${rate(nonFlatHits).toFixed(1)}%  95% CI ${fmtCI(nonFlatHits)}`);

console.log('\n=== SAMPLE POSITIONS (top 5 reference actions) ===');
for (const sp of samplePositions) {
  console.log(`seed=${sp.seed} turn=${sp.turn} side=${sp.side} spread=${sp.spread.toFixed(3)}`);
  for (let i = 0; i < sp.top5.length; i++) {
    const t = sp.top5[i];
    console.log(`  #${i + 1} ${t.val.toFixed(3).padStart(8)}  ${t.kept ? 'KEPT  ' : 'MISSED'}  ${t.sig}`);
  }
}

console.log('\n=== RECALL BY REFERENCE BEST ACTION TYPE (regret <= 0.05) ===');
for (const [k, arr] of [...byType.entries()].sort()) {
  const hits = arr.reduce((s, x) => s + x, 0);
  console.log(`  ${k.padEnd(12)} ${rate(arr).toFixed(1).padStart(5)}% (${hits}/${arr.length})  95% CI ${fmtCI(arr)}`);
}

console.log('\n=== RECALL BY TURN BUCKET (regret <= 0.05) ===');
for (const [k, arr] of [...byBucket.entries()].sort()) {
  const hits = arr.reduce((s, x) => s + x, 0);
  console.log(`  ${k.padEnd(12)} ${rate(arr).toFixed(1).padStart(5)}% (${hits}/${arr.length})  95% CI ${fmtCI(arr)}`);
}

const within1 = moveMisses.filter((m) => m.minDist <= 1.0001).length;
const further = moveMisses.filter((m) => Number.isFinite(m.minDist) && m.minDist > 1.0001).length;
const noSamePiece = moveMisses.filter((m) => !Number.isFinite(m.minDist)).length;

console.log(`\n=== MOVE MISSES (n=${moveMisses.length}) ===`);
console.log(`Summary: within 1 tile of kept move (same piece)=${within1}, further=${further}, no kept move of same piece=${noSamePiece}`);
for (const m of moveMisses) {
  const dStr = Number.isFinite(m.minDist) ? m.minDist.toFixed(2) : 'none';
  console.log(`  seed=${m.seed} turn=${String(m.turn).padStart(2)} ${m.pieceKey.padEnd(18)} dist=${dStr.padStart(4)} attack=${m.isAttack ? 'yes' : 'no '} rank=${m.rank ?? '?'}/${m.legalCount}`);
}
