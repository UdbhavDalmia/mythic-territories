/**
 * sim/build_reference.mjs
 *
 * Generates 500 reproducible seeded mid-game positions (stored as seed +
 * action list to replay, NOT state snapshots) and evaluates EVERY legal
 * action via full 2-ply worst-case reply with NO time cap.
 *
 * Run:
 *   node --import ./test/helpers/registerHooks.js sim/build_reference.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import * as Logic from '../shared/logic.js';
import * as C from '../shared/constants.js';
import { cloneForSearch, legalActions, applyAction, isTerminal } from '../shared/ai/engine.js';
import { actionSig } from '../shared/ai/candidates.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const SEED_BASE_ARG = process.argv.find((a) => a.startsWith('--seedBase='));
const OUT_ARG = process.argv.find((a) => a.startsWith('--out='));
const SEED_BASE = SEED_BASE_ARG ? Number(SEED_BASE_ARG.split('=')[1]) : 1000;
const OUT_FILE = OUT_ARG
  ? path.resolve(ROOT, OUT_ARG.split('=')[1])
  : path.join(ROOT, 'docs', 'ref', 'phase2_reference.json');

const TOTAL_POSITIONS = Number(process.env.REF_POSITIONS || 500);
const NUM_WORKERS = Math.max(1, Math.min(Number(process.env.REF_WORKERS || os.cpus().length - 1 || 2), 8));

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

const alive = (p) => p && (typeof p.currentHp !== 'number' || p.currentHp > 0);
const isLeader = (p) =>
  Boolean(p && (p.isLeader === true || (typeof p.key === 'string' && (p.key.includes('Lord') || p.key.includes('Tyrant')))));

export function staticEval(gs, ourTeam) {
  const term = isTerminal(gs);
  if (term.over) {
    if (term.winner === ourTeam) return 1e9;
    if (term.winner === null) return 0;
    return -1e9;
  }
  let ourSum = 0;
  let enemySum = 0;
  let ourLeaderHp = 0;
  let enemyLeaderHp = 0;
  const pieces = gs.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!alive(p)) continue;
    const hp = typeof p.currentHp === 'number' ? p.currentHp : (p.maxHp ?? 0);
    const def = typeof p.def === 'number' ? p.def : 0;
    const val = hp * (def + 6) / 6;
    if (p.team === ourTeam) {
      ourSum += val;
      if (isLeader(p)) ourLeaderHp += hp;
    } else {
      enemySum += val;
      if (isLeader(p)) enemyLeaderHp += hp;
    }
  }
  if (ourLeaderHp <= 0) return -1e9;
  if (enemyLeaderHp <= 0) return 1e9;
  return (ourSum - enemySum) + (ourLeaderHp - enemyLeaderHp);
}

function baseState() {
  const gs = { testMode: false };
  Logic.initGame(gs);
  gs.gameStarted = true;
  gs.quiet = true;
  gs.searchMode = true;
  return gs;
}

function policyAction(gs, rand) {
  const actions = legalActions(gs);
  if (actions.length === 0) return null;
  const side = gs.currentTurn;
  const pieces = gs.pieces || [];
  const attacks = actions.filter((a) => {
    if (a.type !== 'MOVE') return false;
    const t = C.getPieceAt(a.data.r, a.data.c, pieces);
    return t && t.team !== side && alive(t);
  });
  const abilities = actions.filter((a) => a.type === 'ABILITY');
  if (attacks.length > 0 && rand() < 0.7) return attacks[Math.floor(rand() * attacks.length)];
  if (abilities.length > 0 && rand() < 0.3) return abilities[Math.floor(rand() * abilities.length)];
  const enemies = pieces.filter((p) => alive(p) && p.team !== side);
  if (enemies.length > 0) {
    let best = actions[0];
    let bestD = Infinity;
    for (const a of actions) {
      if (a.type !== 'MOVE') continue;
      for (const e of enemies) {
        const d = Math.hypot(a.data.r - e.row, a.data.c - e.col);
        if (d < bestD) { bestD = d; best = a; }
      }
    }
    return best;
  }
  return actions[Math.floor(rand() * actions.length)];
}

function generatePositions(targetCount) {
  const positions = [];
  for (let seed = SEED_BASE; positions.length < targetCount && seed < SEED_BASE + 400; seed++) {
    const rand = seededRng(seed);
    const gs = baseState();
    const replay = [];
    for (let turn = 0; turn < 32 && !gs.gameOver && positions.length < targetCount; turn++) {
      const a = policyAction(gs, rand);
      if (!a) break;
      try {
        Logic.withGameState(gs, () => { applyAction(gs, a); });
      } catch {
        break;
      }
      replay.push(a);
      if (gs.gameOver) break;
      if (turn >= 3 && !gs.pendingAscension && !gs.pendingHitAndRun) {
        const acts = legalActions(gs);
        if (acts.length >= 2) {
          positions.push({
            seed,
            turn: turn + 1,
            side: gs.currentTurn,
            replay: replay.slice()
          });
        }
      }
    }
  }
  return positions;
}

function medianOf(arr) {
  if (arr.length === 0) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function evaluatePosition(pos) {
  const gs = baseState();
  for (const a of pos.replay) {
    Logic.withGameState(gs, () => { applyAction(gs, a); });
  }
  const ourTeam = gs.currentTurn;
  const actions = legalActions(gs);
  const values = {};
  const valueList = [];
  let bestSig = null;
  let bestValue = -Infinity;

  for (const a of actions) {
    const sig = actionSig(a);
    const c = cloneForSearch(gs);
    let ok = true;
    try {
      Logic.withGameState(c, () => { applyAction(c, a); });
    } catch {
      ok = false;
    }
    let val;
    if (!ok) {
      val = -1e9;
    } else {
      const term = isTerminal(c);
      if (term.over) {
        val = staticEval(c, ourTeam);
      } else {
        const replies = legalActions(c);
        if (replies.length === 0) {
          val = staticEval(c, ourTeam);
        } else {
          let worst = Infinity;
          for (let j = 0; j < replies.length; j++) {
            const e = replies[j];
            const c2 = cloneForSearch(c);
            try {
              Logic.withGameState(c2, () => { applyAction(c2, e); });
            } catch {
              continue;
            }
            const v2 = staticEval(c2, ourTeam);
            if (v2 < worst) worst = v2;
          }
          val = Number.isFinite(worst) ? worst : staticEval(c, ourTeam);
        }
      }
    }
    values[sig] = val;
    valueList.push(val);
    if (val > bestValue) {
      bestValue = val;
      bestSig = sig;
    }
  }

  const medVal = medianOf(valueList);
  return {
    seed: pos.seed,
    turn: pos.turn,
    side: ourTeam,
    replay: pos.replay,
    legalCount: actions.length,
    evaluatedCount: valueList.length,
    bestSig,
    bestValue,
    medianValue: medVal,
    spread: bestValue - medVal,
    values
  };
}

if (!isMainThread) {
  const results = workerData.positions.map((pos) => evaluatePosition(pos));
  parentPort.postMessage(results);
} else {
  const t0 = Date.now();
  const positions = generatePositions(TOTAL_POSITIONS);
  console.log(`Generated ${positions.length} reproducible mid-game positions. Evaluating with ${NUM_WORKERS} workers (full 2-ply, no time cap)...`);

  const chunks = Array.from({ length: NUM_WORKERS }, () => []);
  positions.forEach((p, i) => chunks[i % NUM_WORKERS].push(p));

  const results = await Promise.all(
    chunks
      .filter((c) => c.length > 0)
      .map(
        (chunk) =>
          new Promise((resolve, reject) => {
            const w = new Worker(__filename, {
              workerData: { positions: chunk },
              execArgv: ['--import', './test/helpers/registerHooks.js']
            });
            w.on('message', resolve);
            w.on('error', reject);
            w.on('exit', (code) => {
              if (code !== 0) reject(new Error(`Worker exited with code ${code}`));
            });
          })
      )
  );

  const flat = results.flat();
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(
    OUT_FILE,
    JSON.stringify({
      version: 1,
      createdAt: new Date().toISOString(),
      evalFormula: 'sum(hp*(def+6)/6) diff + leader hp diff (+/-1e9 dead leader)',
      count: flat.length,
      positions: flat
    })
  );

  const legalCounts = flat.map((p) => p.legalCount);
  const spreads = flat.map((p) => p.spread);
  const avg = (a) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
  console.log(`Saved ${flat.length} positions to ${OUT_FILE} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  console.log(`Legal actions per position: min=${Math.min(...legalCounts)} avg=${avg(legalCounts).toFixed(2)} max=${Math.max(...legalCounts)}`);
  console.log(`Value spread (best-median): min=${Math.min(...spreads).toFixed(3)} median=${medianOf(spreads).toFixed(3)} avg=${avg(spreads).toFixed(3)} max=${Math.max(...spreads).toFixed(3)}`);
}
