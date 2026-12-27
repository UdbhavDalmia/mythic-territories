/**
 * sim/soak.mjs
 *
 * Release-safety soak test harness (do NOT import from client/ or shared/).
 * Plays N bot games (default 1,000) across `easy` and `normal` at low iteration
 * budgets and asserts:
 *   - 0 stuck games
 *   - 0 illegal actions
 *   - 0 exceptions
 *   - 0 empty candidate pools
 *   - 0 moves over time cap by more than 25% (1.25x)
 *
 * Usage (NOT run by default):
 *   node --import ./test/helpers/registerHooks.js sim/soak.mjs --games=1000 --workers=4
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import * as Logic from '../shared/logic.js';
import { chooseAction, resetBotCache } from '../shared/ai/bot.js';
import { legalActions, applyAction, isTerminal } from '../shared/ai/engine.js';
import { candidates, actionSig } from '../shared/ai/candidates.js';
import { seededRng, nowMs } from '../shared/ai/helpers.js';
import { parseCliArgs, intArg, floatArg } from './lib/args.mjs';
import { runWorkerPool } from './lib/workers.mjs';
import { baseState, boardSig } from './lib/positions.mjs';

const __filename = fileURLToPath(import.meta.url);
const PROFILES = ['balanced', 'aggressor', 'turtle'];

function playSoakGame({ seed, level, personality, maxPlies, maxIterations, timeMs, capTolerance }) {
  resetBotCache();
  const rng = seededRng(seed);
  const gs = baseState();

  let illegal = 0;
  let exceptions = 0;
  let emptyPools = 0;
  let overCap = 0;
  let stuck = 0;
  let plies = 0;
  let maxMoveMs = 0;
  const failures = [];

  for (; plies < maxPlies; plies++) {
    const term = isTerminal(gs);
    if (term.over) {
      return { seed, level, winner: term.winner || 'draw', plies, illegal, exceptions, emptyPools, overCap, stuck, maxMoveMs, failures };
    }

    let acts;
    try {
      acts = legalActions(gs);
    } catch (err) {
      exceptions++;
      if (failures.length < 3) failures.push(`legalActions@ply${plies}: ${err?.message || err}`);
      stuck = 1;
      break;
    }

    if (!Array.isArray(acts) || acts.length === 0) {
      emptyPools++;
      stuck = 1;
      break;
    }

    let pool;
    try {
      pool = candidates(gs, acts);
    } catch (err) {
      exceptions++;
      if (failures.length < 3) failures.push(`candidates@ply${plies}: ${err?.message || err}`);
      pool = [];
    }
    if (!Array.isArray(pool) || pool.length === 0) {
      emptyPools++;
      if (failures.length < 3) failures.push(`emptyPool@ply${plies} legal=${acts.length}`);
    }

    const legalSigs = new Set(acts.map((a) => actionSig(a)));
    const t0 = nowMs();
    let res = null;
    try {
      res = chooseAction(gs, {
        level,
        personality,
        timeMs,
        maxIterations,
        seed: (seed * 10007 + plies) >>> 0,
        rng
      });
    } catch (err) {
      exceptions++;
      if (failures.length < 3) failures.push(`chooseAction@ply${plies}: ${err?.message || err}`);
    }
    const elapsedMs = nowMs() - t0;
    if (elapsedMs > maxMoveMs) maxMoveMs = elapsedMs;
    if (elapsedMs > timeMs * capTolerance) {
      overCap++;
      if (failures.length < 3) failures.push(`overCap@ply${plies}: ${elapsedMs.toFixed(1)}ms > ${(timeMs * capTolerance).toFixed(1)}ms`);
    }

    const pick = res?.action || null;
    if (!pick || !legalSigs.has(actionSig(pick))) {
      illegal++;
      if (failures.length < 3) failures.push(`illegal@ply${plies}: ${pick ? actionSig(pick) : 'null'}`);
      stuck = 1;
      break;
    }

    const beforeSig = boardSig(gs);
    try {
      Logic.withGameState(gs, () => applyAction(gs, pick));
    } catch (err) {
      exceptions++;
      if (failures.length < 3) failures.push(`applyAction@ply${plies}: ${err?.message || err}`);
      stuck = 1;
      break;
    }
    if (boardSig(gs) === beforeSig && !gs.gameOver) {
      stuck = 1;
      if (failures.length < 3) failures.push(`noEffect@ply${plies}: ${actionSig(pick)}`);
      break;
    }
  }

  const finalTerm = isTerminal(gs);
  return {
    seed,
    level,
    winner: finalTerm.over ? (finalTerm.winner || 'draw') : 'draw',
    plies,
    illegal,
    exceptions,
    emptyPools,
    overCap,
    stuck,
    maxMoveMs,
    failures
  };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (!isMainThread) {
  const { jobs, maxPlies, maxIterations, timeMs, capTolerance } = workerData;
  const rows = jobs.map((job) => playSoakGame({ ...job, maxPlies, maxIterations, timeMs, capTolerance }));
  parentPort.postMessage(rows);
} else if (isDirectRun) {
  const { values: cli } = parseCliArgs({
    games: { type: 'string' },
    workers: { type: 'string' },
    seed: { type: 'string' },
    maxPlies: { type: 'string' },
    maxIterations: { type: 'string' },
    timeMs: { type: 'string' },
    capTolerance: { type: 'string' },
    saveEvery: { type: 'string' },
    state: { type: 'string' }
  });

  const games = intArg(cli.games, 1000, { min: 1, name: 'games' });
  const workers = intArg(cli.workers, Math.max(1, Math.min(os.cpus().length - 1 || 2, 8)), { min: 1, max: 16, name: 'workers' });
  const seedBase = intArg(cli.seed, 90000, { min: 0, name: 'seed' });
  const maxPlies = intArg(cli.maxPlies, 120, { min: 1, name: 'maxPlies' });
  const maxIterations = intArg(cli.maxIterations, 16, { min: 1, name: 'maxIterations' });
  const timeMs = intArg(cli.timeMs, 500, { min: 10, name: 'timeMs' });
  const capTolerance = floatArg(cli.capTolerance, 1.25, { min: 1.0, name: 'capTolerance' });
  const saveEvery = intArg(cli.saveEvery, 50, { min: 1, name: 'saveEvery' });
  const statePath = cli.state ? path.resolve(cli.state) : null;

  const jobs = Array.from({ length: games }, (_, i) => ({
    seed: seedBase + i,
    level: i % 2 === 0 ? 'easy' : 'normal',
    personality: PROFILES[i % PROFILES.length]
  }));

  const existingRows = statePath && fs.existsSync(statePath)
    ? JSON.parse(fs.readFileSync(statePath, 'utf8'))
    : [];
  if (!Array.isArray(existingRows)) throw new Error('State file must contain a JSON array');
  const jobKey = (j) => `${j.seed}:${j.level}`;
  const doneKeys = new Set(existingRows.map(jobKey));
  const pending = jobs.filter((j) => !doneKeys.has(jobKey(j)));

  const saveState = () => {
    if (!statePath) return;
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    const tmp = `${statePath}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(existingRows, null, 2)}\n`);
    fs.renameSync(tmp, statePath);
  };

  const t0 = Date.now();
  let newlyCompleted = 0;
  for (let offset = 0; offset < pending.length; offset += saveEvery) {
    const wave = pending.slice(offset, offset + saveEvery);
    const chunks = Array.from({ length: Math.min(workers, wave.length) }, () => []);
    wave.forEach((j, i) => chunks[i % chunks.length].push(j));
    const waveRows = (await runWorkerPool(__filename, chunks, (chunk) => ({
      jobs: chunk,
      maxPlies,
      maxIterations,
      timeMs,
      capTolerance
    }))).flat();
    existingRows.push(...waveRows);
    newlyCompleted += waveRows.length;
    saveState();
  }
  const elapsedSec = (Date.now() - t0) / 1000;
  const elapsedMin = Math.max(1e-6, elapsedSec / 60);
  const gamesPerMin = newlyCompleted > 0 ? newlyCompleted / elapsedMin : 0;

  const requestedKeys = new Set(jobs.map(jobKey));
  const rows = existingRows.filter((r) => requestedKeys.has(jobKey(r)));

  let stuck = 0, illegal = 0, exceptions = 0, emptyPools = 0, overCap = 0;
  let totalPlies = 0, maxMoveMs = 0, snowWins = 0, ashWins = 0, draws = 0;
  const sampleFailures = [];
  for (const r of rows) {
    stuck += r.stuck || 0;
    illegal += r.illegal || 0;
    exceptions += r.exceptions || 0;
    emptyPools += r.emptyPools || 0;
    overCap += r.overCap || 0;
    totalPlies += r.plies || 0;
    if ((r.maxMoveMs || 0) > maxMoveMs) maxMoveMs = r.maxMoveMs;
    if (r.winner === 'snow') snowWins++;
    else if (r.winner === 'ash') ashWins++;
    else draws++;
    for (const f of r.failures || []) {
      if (sampleFailures.length < 10) sampleFailures.push(`seed=${r.seed} (${r.level}): ${f}`);
    }
  }

  const complete = rows.length === games;
  const allZero = stuck === 0 && illegal === 0 && exceptions === 0 && emptyPools === 0 && overCap === 0;
  const verdict = complete && allZero ? 'PASS' : 'FAIL';

  console.log(`=== SOAK SUMMARY (${rows.length}/${games} games, ${newlyCompleted} new in ${elapsedSec.toFixed(1)}s, ${gamesPerMin.toFixed(1)} games/min, workers=${workers}, maxIters=${maxIterations}, timeMs=${timeMs}) ===`);
  console.log('| Metric | Value |');
  console.log('|---|---|');
  console.log(`| Completed games | ${rows.length}/${games} (${newlyCompleted} new) |`);
  console.log(`| Games per minute | ${gamesPerMin.toFixed(1)} |`);
  console.log(`| Results (snow / ash / draws) | ${snowWins} / ${ashWins} / ${draws} |`);
  console.log(`| Avg plies / Max move ms | ${(totalPlies / Math.max(1, rows.length)).toFixed(1)} / ${maxMoveMs.toFixed(1)} ms |`);
  console.log(`| stuck | ${stuck} |`);
  console.log(`| illegal | ${illegal} |`);
  console.log(`| exceptions | ${exceptions} |`);
  console.log(`| emptyPools | ${emptyPools} |`);
  console.log(`| overCap (> ${capTolerance}x cap) | ${overCap} |`);
  console.log(`SOAK GATE: ${verdict}`);
  if (sampleFailures.length > 0) {
    console.log('sample failures:');
    for (const s of sampleFailures) console.log(`  - ${s}`);
  }
  if (verdict !== 'PASS') {
    process.exit(1);
  }
}
