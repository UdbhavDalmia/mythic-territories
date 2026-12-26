/**
 * sim/measure_select.mjs
 *
 * Sweeps (A, B_ab, R) category budgets for shared/ai/select.js on the design
 * set (and reports the best 2 on the test set if it exists).
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as Logic from '../shared/logic.js';
import { legalActions, applyAction } from '../shared/ai/engine.js';
import { candidates, actionSig } from '../shared/ai/candidates.js';
import { selectCandidates } from '../shared/ai/select.js';
import { baseState } from './lib/positions.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ALLOW_STALE = process.argv.includes('--allow-stale');
const DESIGN_FILE = path.join(ROOT, 'docs', 'ai', 'reference', 'phase2_reference.json');
const TEST_FILE = path.join(ROOT, 'docs', 'ai', 'reference', 'phase2_reference_test.json');

const CONFIGS = [
  { A: 6, B_ab: 6, R: 4 },
  { A: 5, B_ab: 5, R: 4 },
  { A: 5, B_ab: 4, R: 3 },
  { A: 4, B_ab: 4, R: 3 },
  { A: 4, B_ab: 3, R: 3 },
  { A: 3, B_ab: 3, R: 2 }
];

const MANIFEST_FILE = path.join(ROOT, 'docs', 'ai', 'reference', 'MANIFEST.json');

function loadPositions(file, setKey) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const positions = data.positions || [];
  const mismatchPositions = [];
  const hashLines = [];
  const items = positions.map((pos, idx) => {
    const gs = baseState();
    for (const a of pos.replay) {
      Logic.withGameState(gs, () => { applyAction(gs, a); });
    }
    const acts = legalActions(gs);
    const currentSigs = acts.map((a) => actionSig(a)).sort();
    const storedSigs = Object.keys(pos.values || {}).sort();
    const same =
      currentSigs.length === storedSigs.length &&
      currentSigs.every((s, j) => s === storedSigs[j]);
    if (!same) {
      mismatchPositions.push(`idx=${idx} seed=${pos.seed} turn=${pos.turn} stored=${storedSigs.length} current=${currentSigs.length}`);
    }
    hashLines.push(`${pos.seed}:${pos.turn}:${currentSigs.join(',')}`);
    const pool = candidates(gs, acts, { raw: true });
    return { pos, gs, pool };
  });

  if (fs.existsSync(MANIFEST_FILE)) {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8'));
    const expectedHash = manifest?.sets?.[setKey]?.actionSetHash;
    const currentHash = crypto.createHash('sha256').update(hashLines.join('\n')).digest('hex');
    if (expectedHash && expectedHash !== currentHash) {
      const msg = `MANIFEST actionSetHash mismatch for ${setKey}: manifest=${expectedHash.slice(0, 12)} current=${currentHash.slice(0, 12)} (rebuild docs/ai/reference or pass --allow-stale)`;
      if (ALLOW_STALE) console.warn(`WARNING: ${msg}`);
      else { console.error(`ERROR: ${msg}`); process.exit(1); }
    }
  }

  if (mismatchPositions.length > 0) {
    console.error(`ERROR: ${mismatchPositions.length}/${positions.length} positions in ${setKey} have mismatched action sets:`);
    for (const msg of mismatchPositions.slice(0, 20)) console.error(`  ${msg}`);
    process.exit(1);
  }
  return items;
}

function evalConfig(items, cfg) {
  let keptTotal = 0;
  let keptOutside = 0;
  let alwaysTotal = 0;
  let hits = 0;
  let nonFlatHits = 0;
  let nonFlatCount = 0;
  let moveTotal = 0, moveHit = 0;
  let abTotal = 0, abHit = 0;
  let despawnTotal = 0, despawnHit = 0;

  for (const { pos, gs, pool } of items) {
    const out = selectCandidates(pool, { ...cfg, gs });
    keptTotal += out.length;
    keptOutside += out.meta.keptOutsideAlways;
    alwaysTotal += out.meta.alwaysCount;

    const keptSigs = new Set(out.map((o) => actionSig(o.action)));
    let bestKeptVal = -Infinity;
    for (const s of keptSigs) {
      const v = pos.values[s];
      if (v !== null && v !== undefined && v > bestKeptVal) bestKeptVal = v;
    }
    const regret = pos.spread === 0 ? (bestKeptVal >= pos.bestValue ? 0 : 1) : (pos.bestValue - bestKeptVal) / pos.spread;
    const hit = regret <= 0.05;
    if (hit) hits++;
    if (pos.spread >= 0.2) {
      nonFlatCount++;
      if (hit) nonFlatHits++;
    }
    const bestType = (pos.bestSig || '').split('|')[0];
    if (bestType === 'MOVE') { moveTotal++; if (hit) moveHit++; }
    else if (bestType === 'ABILITY') { abTotal++; if (hit) abHit++; }
    else if (bestType === 'DESPAWN') { despawnTotal++; if (hit) despawnHit++; }
  }

  const n = items.length;
  return {
    cfg,
    avgKept: keptTotal / n,
    avgOutside: keptOutside / n,
    avgAlways: alwaysTotal / n,
    overall: (hits / n) * 100,
    nonFlat: nonFlatCount > 0 ? (nonFlatHits / nonFlatCount) * 100 : 100,
    moveRecall: moveTotal > 0 ? (moveHit / moveTotal) * 100 : 100,
    abRecall: abTotal > 0 ? (abHit / abTotal) * 100 : 100,
    despawn: `${despawnHit}/${despawnTotal}`
  };
}

function printTable(title, items) {
  console.log(`\n=== ${title} (n=${items.length}) ===`);
  console.log('Config'.padEnd(11), 'Kept'.padStart(6), 'OutAlw'.padStart(7), 'Always'.padStart(7), 'All%'.padStart(7), 'NF%'.padStart(7), 'MOVE%'.padStart(7), 'AB%'.padStart(7), 'DESP'.padStart(6));
  const results = CONFIGS.map((cfg) => evalConfig(items, cfg));
  for (const r of results) {
    const label = `(${r.cfg.A},${r.cfg.B_ab},${r.cfg.R})`;
    console.log(
      label.padEnd(11),
      r.avgKept.toFixed(2).padStart(6),
      r.avgOutside.toFixed(2).padStart(7),
      r.avgAlways.toFixed(2).padStart(7),
      `${r.overall.toFixed(1)}%`.padStart(7),
      `${r.nonFlat.toFixed(1)}%`.padStart(7),
      `${r.moveRecall.toFixed(1)}%`.padStart(7),
      `${r.abRecall.toFixed(1)}%`.padStart(7),
      r.despawn.padStart(6)
    );
  }
}

console.log('Loading design set...');
const designItems = loadPositions(DESIGN_FILE, 'design');
printTable('SELECT SWEEP ON DESIGN SET', designItems);

if (fs.existsSync(TEST_FILE)) {
  console.log('\nLoading test set...');
  const testItems = loadPositions(TEST_FILE, 'test');
  printTable('SELECT SWEEP ON TEST SET', testItems);
} else {
  console.log('\nTest set (docs/ai/reference/phase2_reference_test.json) does not exist yet.');
}
