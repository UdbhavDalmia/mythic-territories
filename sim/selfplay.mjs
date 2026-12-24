/**
 * sim/selfplay.mjs
 *
 * Self-play harness for baseline bots using real rules (testMode: false).
 * CLI: --botA=path --botB=path --games=N --seed=S --maxTurns=200 --workers=K --timeMs=T
 */

import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import * as Logic from '../shared/logic.js';
import { legalActions, applyAction, isTerminal } from '../shared/ai/engine.js';
import { actionSig } from '../shared/ai/candidates.js';

const __filename = fileURLToPath(import.meta.url);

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

function boardSig(gs) {
  const pieces = (gs.pieces || []).map((p) => `${p.id}:${p.row},${p.col},${p.currentHp}`).join(';');
  return `${gs.currentTurn}|${pieces}`;
}

async function runGame(botAPath, botBPath, gameSeed, snowIsA, maxTurns, timeMs) {
  const modA = await import(pathToFileURL(path.resolve(botAPath)).href);
  const modB = await import(pathToFileURL(path.resolve(botBPath)).href);
  const rng = seededRng(gameSeed);

  const gs = { testMode: false, quiet: true };
  Logic.initGame(gs);
  gs.gameStarted = true;

  let attacks = 0;
  let abilities = 0;
  let illegal = 0;
  let late = 0;
  let maxMs = 0;
  let sumMs = 0;
  let moves = 0;
  let leaderKillTurn = -1;

  for (let ply = 0; ply < maxTurns * 2; ply++) {
    const term = isTerminal(gs);
    if (term.over) {
      leaderKillTurn = gs.turnCount ?? Math.floor(ply / 2);
      const winnerBot = term.winner === 'snow' ? (snowIsA ? 'A' : 'B') : term.winner === 'ash' ? (snowIsA ? 'B' : 'A') : 'draw';
      return { seed: gameSeed, snowBot: snowIsA ? 'A' : 'B', winner: term.winner || 'draw', winnerBot, turns: gs.turnCount ?? Math.floor(ply / 2), leaderKillTurn, attacks, abilities, illegal, late, maxMs, meanMs: moves > 0 ? sumMs / moves : 0 };
    }

    const acts = legalActions(gs);
    if (!acts || acts.length === 0) break;
    const legalSigs = new Set(acts.map((a) => actionSig(a)));

    const isSnow = gs.currentTurn === 'snow';
    const bot = (isSnow === snowIsA) ? modA : modB;

    const t0 = process.hrtime.bigint();
    let pick = null;
    try {
      pick = bot.chooseAction(gs, acts, { rng, deadlineMs: timeMs });
    } catch {
      pick = null;
    }
    const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6;
    if (elapsedMs > timeMs) late++;
    if (elapsedMs > maxMs) maxMs = elapsedMs;
    sumMs += elapsedMs;
    moves++;

    const beforeSig = boardSig(gs);
    let valid = Boolean(pick && legalSigs.has(actionSig(pick)));
    if (valid) {
      try {
        Logic.withGameState(gs, () => applyAction(gs, pick));
      } catch {
        valid = false;
      }
      if (valid && boardSig(gs) === beforeSig) valid = false;
    }

    if (!valid) {
      illegal++;
      const fallback = acts[Math.floor(rng() * acts.length)];
      Logic.withGameState(gs, () => applyAction(gs, fallback));
      pick = fallback;
    }

    if (pick.type === 'MOVE') attacks++; // counted as move/attack
    else if (pick.type === 'ABILITY' || pick.type === 'COMPOSITE') abilities++;
  }

  return { seed: gameSeed, snowBot: snowIsA ? 'A' : 'B', winner: 'draw', winnerBot: 'draw', turns: gs.turnCount ?? maxTurns, leaderKillTurn, attacks, abilities, illegal, late, maxMs, meanMs: moves > 0 ? sumMs / moves : 0 };
}

if (!isMainThread) {
  const { botA, botB, jobs, maxTurns, timeMs } = workerData;
  const results = [];
  for (const j of jobs) {
    results.push(await runGame(botA, botB, j.seed, j.snowIsA, maxTurns, timeMs));
  }
  parentPort.postMessage(results);
} else {
  const args = Object.fromEntries(
    process.argv.slice(2).map((a) => {
      const [k, v] = a.replace(/^--/, '').split('=');
      return [k, v];
    })
  );
  const botA = args.botA || 'sim/bots/approach.mjs';
  const botB = args.botB || 'sim/bots/random.mjs';
  const games = Number(args.games || 20);
  const seedBase = Number(args.seed || 1000);
  const maxTurns = Number(args.maxTurns || 200);
  const workers = Math.max(1, Number(args.workers || 4));
  const timeMs = Number(args.timeMs || 500);

  const jobs = Array.from({ length: games }, (_, i) => ({
    seed: seedBase + i,
    snowIsA: i % 2 === 0
  }));
  const chunks = Array.from({ length: workers }, () => []);
  jobs.forEach((j, i) => chunks[i % workers].push(j));

  const t0 = Date.now();
  const res = await Promise.all(
    chunks.filter((c) => c.length > 0).map((chunk) => new Promise((resolve, reject) => {
      const w = new Worker(__filename, {
        workerData: { botA, botB, jobs: chunk, maxTurns, timeMs }
      });
      w.on('message', resolve);
      w.on('error', reject);
    }))
  );
  const rows = res.flat();
  const elapsedMin = (Date.now() - t0) / 60000;

  let aWins = 0, bWins = 0, draws = 0, snowWins = 0, ashWins = 0, totalTurns = 0, totalIllegal = 0, totalLate = 0;
  for (const r of rows) {
    if (r.winnerBot === 'A') aWins++;
    else if (r.winnerBot === 'B') bWins++;
    else draws++;
    if (r.winner === 'snow') snowWins++;
    else if (r.winner === 'ash') ashWins++;
    totalTurns += r.turns;
    totalIllegal += r.illegal;
    totalLate += r.late;
  }

  console.log(`=== SELFPLAY SUMMARY (${games} games, ${((Date.now() - t0) / 1000).toFixed(1)}s, ${(games / elapsedMin).toFixed(1)} games/min) ===`);
  console.log(`botA (${botA}): ${aWins}/${games} (${((aWins / games) * 100).toFixed(1)}%)`);
  console.log(`botB (${botB}): ${bWins}/${games} (${((bWins / games) * 100).toFixed(1)}%)`);
  console.log(`draws: ${draws}, snowWins: ${snowWins}, ashWins: ${ashWins}`);
  console.log(`avgTurns: ${(totalTurns / games).toFixed(1)}, illegal: ${totalIllegal}, late: ${totalLate}`);
}
