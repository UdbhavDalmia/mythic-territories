/**
 * sim/calibrate_scores.mjs
 *
 * Compares the production candidate scorer against oracleEhpDelta() on
 * 300 random (position, ability or attack action) pairs from the Phase 2
 * reference, reporting Spearman rank correlation, mean error, sample count,
 * and legal vs scored/kept targets per ability.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as C from '../shared/constants.js';
import * as Logic from '../shared/logic.js';
import { legalActions, applyAction } from '../shared/ai/engine.js';
import { candidates, actionSig } from '../shared/ai/candidates.js';
import { oracleEhpDelta } from '../test/helpers/oracleScore.js';

function baseState() {
  const gs = { testMode: false, quiet: true };
  Logic.initGame(gs);
  return gs;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const REF_FILE = path.join(ROOT, 'docs', 'ref', 'phase2_reference.json');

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

function spearman(xs, ys) {
  const n = xs.length;
  if (n < 2) return NaN;
  const rank = (arr) => {
    const idx = arr.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
    const out = new Float64Array(n);
    for (let i = 0; i < n; ) {
      let j = i;
      while (j + 1 < n && idx[j + 1].v === idx[i].v) j++;
      const r = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) out[idx[k].i] = r;
      i = j + 1;
    }
    return out;
  };
  const rx = rank(xs);
  const ry = rank(ys);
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
  if (dx2 === 0 || dy2 === 0) return 0;
  return num / Math.sqrt(dx2 * dy2);
}

const data = JSON.parse(fs.readFileSync(REF_FILE, 'utf8'));
const positions = data.positions || [];
const rng = seededRng(2026);

const pairsByKey = new Map();
const legalVsKept = new Map(); // abilityKey -> { legalSum, keptSum, positions }

// Collect 300 random (position, ability or attack action) pairs
let collected = 0;
const maxSamples = 300;
const seen = new Set();

for (let attempt = 0; attempt < 2000 && collected < maxSamples; attempt++) {
  const pIdx = Math.floor(rng() * positions.length);
  const pos = positions[pIdx];
  const gs = baseState();
  for (const a of pos.replay) {
    Logic.withGameState(gs, () => { applyAction(gs, a); });
  }
  const acts = legalActions(gs);
  const eligible = acts.filter((a) => {
    if (a.type === 'ABILITY') return true;
    if (a.type === 'COMPOSITE') return true;
    if (a.type === 'MOVE') {
      const def = C.getPieceAt(a.data.r, a.data.c, gs.pieces);
      return Boolean(def && def.team !== gs.currentTurn && (typeof def.currentHp !== 'number' || def.currentHp > 0));
    }
    return false;
  });
  if (eligible.length === 0) continue;

  const act = eligible[Math.floor(rng() * eligible.length)];
  const sig = `${pIdx}|${actionSig(act)}`;
  if (seen.has(sig)) continue;
  seen.add(sig);

  const kept = candidates(gs, acts);
  const keptMap = new Map(kept.map((o) => [actionSig(o.action), o.prior]));

  // Track legal vs kept counts per abilityKey
  const byAb = new Map();
  for (const a of acts) {
    if (a.type === 'ABILITY') {
      const k = a.data?.abilityKey || 'UNKNOWN';
      const e = byAb.get(k) || { legal: 0, kept: 0 };
      e.legal++;
      if (keptMap.has(actionSig(a))) e.kept++;
      byAb.set(k, e);
    }
  }
  for (const [k, v] of byAb.entries()) {
    const acc = legalVsKept.get(k) || { legalSum: 0, keptSum: 0, positions: 0 };
    acc.legalSum += v.legal;
    acc.keptSum += v.kept;
    acc.positions++;
    legalVsKept.set(k, acc);
  }

  const ora = oracleEhpDelta(gs, act);
  if (!ora.ok) continue;

  const key = act.type === 'ABILITY'
    ? (act.data?.abilityKey || 'UNKNOWN')
    : act.type === 'COMPOSITE'
      ? 'GlacialWall'
      : 'ATTACK_MOVE';
  const prod = keptMap.get(actionSig(act)) ?? 0;

  const bucket = pairsByKey.get(key) || { prod: [], oracle: [] };
  bucket.prod.push(prod);
  bucket.oracle.push(ora.delta);
  pairsByKey.set(key, bucket);
  collected++;
}

function stdDev(arr) {
  const n = arr.length;
  if (n < 2) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += arr[i];
  const m = sum / n;
  let v = 0;
  for (let i = 0; i < n; i++) {
    const d = arr[i] - m;
    v += d * d;
  }
  return Math.sqrt(v / n);
}

console.log(`=== CALIBRATION: PRODUCTION PRIOR vs ORACLE EHP DELTA (n=${collected}) ===`);
console.log('Key'.padEnd(22), 'N'.padStart(4), 'OracleStd'.padStart(10), 'Spearman'.padStart(10), 'MeanErr'.padStart(10), 'Note');
for (const [k, b] of [...pairsByKey.entries()].sort((a, b) => b[1].prod.length - a[1].prod.length)) {
  const sd = stdDev(b.oracle);
  let errSum = 0;
  for (let i = 0; i < b.prod.length; i++) errSum += Math.abs(b.prod[i] - b.oracle[i]);
  const meanErr = errSum / b.prod.length;
  if (sd < 1e-9) {
    console.log(k.padEnd(22), String(b.prod.length).padStart(4), sd.toFixed(3).padStart(10), '—'.padStart(10), meanErr.toFixed(3).padStart(10), 'EHP-neutral: cannot be calibrated here');
  } else {
    const r = spearman(b.prod, b.oracle);
    console.log(k.padEnd(22), String(b.prod.length).padStart(4), sd.toFixed(3).padStart(10), (Number.isNaN(r) ? 'n/a' : r.toFixed(3)).padStart(10), meanErr.toFixed(3).padStart(10));
  }
}

console.log('\n=== LEGAL vs KEPT TARGETS PER ABILITY ===');
console.log('Ability'.padEnd(22), 'Pos'.padStart(4), 'AvgLegal'.padStart(10), 'AvgKept'.padStart(10), 'Kept%'.padStart(8));
for (const [k, v] of [...legalVsKept.entries()].sort((a, b) => b[1].legalSum - a[1].legalSum)) {
  const keptPct = v.positions > 0 ? (v.keptSum > 0 ? Math.min(100, (v.keptSum / v.positions) * 100) : 0) : 0;
  console.log(
    k.padEnd(22),
    String(v.positions).padStart(4),
    (v.legalSum / v.positions).toFixed(2).padStart(10),
    (v.keptSum / v.positions).toFixed(2).padStart(10),
    `${keptPct.toFixed(1)}%`.padStart(8)
  );
}

// === WITHIN-GROUP RANKING FROM STORED REFERENCE VALUES (no oracle needed) ===
const groupStats = new Map(); // abilityKey -> { groups, top1, top3 }
for (let i = 0; i < positions.length; i++) {
  const pos = positions[i];
  const gs = baseState();
  for (const a of pos.replay) {
    Logic.withGameState(gs, () => { applyAction(gs, a); });
  }
  const acts = legalActions(gs);
  const kept = candidates(gs, acts, { maxKeep: 9999, minKeep: 9999 });
  const priorBySig = new Map(kept.map((o) => [actionSig(o.action), o.prior]));

  const groups = new Map(); // `${pieceId}:${abilityKey}` -> [{ sig, refVal, prior }]
  for (const a of acts) {
    if (a.type !== 'ABILITY') continue;
    const pId = a.data?.pieceId;
    const abKey = a.data?.abilityKey;
    const sig = actionSig(a);
    const refVal = pos.values[sig];
    if (refVal == null) continue;
    const gk = `${pId}:${abKey}`;
    let g = groups.get(gk);
    if (!g) { g = { abKey, items: [] }; groups.set(gk, g); }
    g.items.push({ sig, refVal, prior: priorBySig.get(sig) ?? -Infinity });
  }

  for (const { abKey, items } of groups.values()) {
    if (items.length < 4) continue;
    let bestRef = -Infinity, worstRef = Infinity;
    for (const it of items) {
      if (it.refVal > bestRef) bestRef = it.refVal;
      if (it.refVal < worstRef) worstRef = it.refVal;
    }
    const spread = bestRef - worstRef;
    if (spread < 1e-9) continue;

    items.sort((a, b) => b.prior - a.prior);
    const isHit = (it) => (bestRef - it.refVal) <= 0.05 * spread;
    const hit1 = isHit(items[0]);
    const hit3 = items.slice(0, 3).some(isHit);

    const st = groupStats.get(abKey) || { groups: 0, top1: 0, top3: 0 };
    st.groups++;
    if (hit1) st.top1++;
    if (hit3) st.top3++;
    groupStats.set(abKey, st);
  }
}

console.log('\n=== WITHIN-GROUP TARGET RANKING (stored ref, >=4 targets, non-flat) ===');
console.log('Ability'.padEnd(22), 'Groups'.padStart(7), 'Top-1%'.padStart(9), 'Top-3%'.padStart(9));
for (const [k, st] of [...groupStats.entries()].sort((a, b) => b[1].groups - a[1].groups)) {
  console.log(
    k.padEnd(22),
    String(st.groups).padStart(7),
    `${((st.top1 / st.groups) * 100).toFixed(1)}%`.padStart(9),
    `${((st.top3 / st.groups) * 100).toFixed(1)}%`.padStart(9)
  );
}
