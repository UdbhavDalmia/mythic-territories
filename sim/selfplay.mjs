/**
 * sim/selfplay.mjs
 *
 * Self-play harness for baseline bots using real rules (testMode: false).
 * CLI: --botA=path --botB=path --games=N --seed=S --maxTurns=200 --workers=K --timeMs=T
 */

import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import * as C from '../shared/constants.js';
import * as Logic from '../shared/logic.js';
import { legalActions, applyAction, isTerminal } from '../shared/ai/engine.js';
import { actionSig } from '../shared/ai/candidates.js';
import { seededRng } from '../shared/ai/helpers.js';
import { parseCliArgs, intArg } from './lib/args.mjs';
import { runWorkerPool } from './lib/workers.mjs';
import { boardSig } from './lib/positions.mjs';
import { eloDiff } from './lib/stats.mjs';

const __filename = fileURLToPath(import.meta.url);

function wilson95(wins, n) {
  if (n === 0) return [0, 0];
  const z = 1.96;
  const p = wins / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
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
  const abilityCasts = { snow: 0, ash: 0 };
  const ascensions = { snow: { PathA: 0, PathB: 0 }, ash: { PathA: 0, PathB: 0 } };
  let notInLegal = 0;
  let threw = 0;
  let noEffect = 0;
  let late = 0;
  let stuck = 0;
  let maxMs = 0;
  let sumMs = 0;
  let moves = 0;
  let leaderKillTurn = -1;

  for (let ply = 0; ply < maxTurns * 2; ply++) {
    const term = isTerminal(gs);
    if (term.over) {
      leaderKillTurn = gs.turnCount ?? Math.floor(ply / 2);
      const winnerBot = term.winner === 'snow' ? (snowIsA ? 'A' : 'B') : term.winner === 'ash' ? (snowIsA ? 'B' : 'A') : 'draw';
      return { seed: gameSeed, snowBot: snowIsA ? 'A' : 'B', winner: term.winner || 'draw', winnerBot, turns: gs.turnCount ?? Math.floor(ply / 2), leaderKillTurn, attacks, abilities, abilityCasts, ascensions, notInLegal, threw, noEffect, late, stuck, maxMs, meanMs: moves > 0 ? sumMs / moves : 0 };
    }

    const acts = legalActions(gs);
    if (!acts || acts.length === 0) break;
    const legalSigs = new Set(acts.map((a) => actionSig(a)));

    const isSnow = gs.currentTurn === 'snow';
    const bot = (isSnow === snowIsA) ? modA : modB;
    const side = gs.currentTurn;

    const t0 = process.hrtime.bigint();
    let pick = null;
    try {
      const res = bot.chooseAction(gs, {
        level: 'normal',
        personality: 'balanced',
        timeMs,
        seed: (gameSeed * 10007 + ply) >>> 0,
        rng
      });
      pick = res && typeof res === 'object' && 'action' in res ? res.action : res;
    } catch {
      threw++;
      pick = null;
    }
    const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6;
    if (elapsedMs > timeMs) late++;
    if (elapsedMs > maxMs) maxMs = elapsedMs;
    sumMs += elapsedMs;
    moves++;

    const beforeSig = boardSig(gs);
    let applied = false;
    let isAttack = false;
    let chosen = pick;

    if (pick && legalSigs.has(actionSig(pick))) {
      isAttack = pick.type === 'MOVE' && Boolean(C.getPieceAt(pick.data?.r, pick.data?.c, gs.pieces)?.team && C.getPieceAt(pick.data.r, pick.data.c, gs.pieces).team !== side);
      try {
        Logic.withGameState(gs, () => applyAction(gs, pick));
        if (boardSig(gs) !== beforeSig) applied = true;
        else noEffect++;
      } catch {
        threw++;
      }
    } else if (pick) {
      notInLegal++;
    }

    // Retry up to 10 random legal actions if failed or noEffect
    if (!applied) {
      let retries = 0;
      while (!applied && retries < 10) {
        retries++;
        const fb = acts[Math.floor(rng() * acts.length)];
        const fbAtk = fb.type === 'MOVE' && Boolean(C.getPieceAt(fb.data?.r, fb.data?.c, gs.pieces)?.team && C.getPieceAt(fb.data.r, fb.data.c, gs.pieces).team !== side);
        try {
          Logic.withGameState(gs, () => applyAction(gs, fb));
          if (boardSig(gs) !== beforeSig) {
            applied = true;
            chosen = fb;
            isAttack = fbAtk;
          }
        } catch {
          // continue retrying
        }
      }
      if (!applied) {
        stuck++;
        return { seed: gameSeed, snowBot: snowIsA ? 'A' : 'B', winner: 'draw', winnerBot: 'draw', turns: gs.turnCount ?? Math.floor(ply / 2), leaderKillTurn, attacks, abilities, abilityCasts, ascensions, notInLegal, threw, noEffect, late, stuck, maxMs, meanMs: moves > 0 ? sumMs / moves : 0 };
      }
    }

    if (isAttack) attacks++;
    else if (chosen && (chosen.type === 'ABILITY' || chosen.type === 'COMPOSITE')) {
      abilities++;
      if (side === 'snow' || side === 'ash') abilityCasts[side]++;
    } else if (chosen && chosen.type === 'ASCENSION_CHOICE' && (side === 'snow' || side === 'ash')) {
      const ch = chosen.data?.choice;
      if (ch === 'PathA' || ch === 'PathB') ascensions[side][ch]++;
    }
  }

  return { seed: gameSeed, snowBot: snowIsA ? 'A' : 'B', winner: 'draw', winnerBot: 'draw', turns: gs.turnCount ?? maxTurns, leaderKillTurn, attacks, abilities, abilityCasts, ascensions, notInLegal, threw, noEffect, late, stuck, maxMs, meanMs: moves > 0 ? sumMs / moves : 0 };
}

if (!isMainThread) {
  const { botA, botB, jobs, maxTurns, timeMs } = workerData;
  const results = [];
  for (const j of jobs) {
    results.push(await runGame(botA, botB, j.seed, j.snowIsA, maxTurns, timeMs));
  }
  parentPort.postMessage(results);
} else {
  const { values: cli } = parseCliArgs({
    botA: { type: 'string' },
    botB: { type: 'string' },
    games: { type: 'string' },
    seed: { type: 'string' },
    maxTurns: { type: 'string' },
    workers: { type: 'string' },
    timeMs: { type: 'string' }
  });
  const botA = cli.botA || 'sim/bots/approach.mjs';
  const botB = cli.botB || 'sim/bots/random.mjs';
  const games = intArg(cli.games, 20, { min: 1, name: 'games' });
  const seedBase = intArg(cli.seed, 1000, { min: 0, name: 'seed' });
  const maxTurns = intArg(cli.maxTurns, 200, { min: 1, name: 'maxTurns' });
  const workers = intArg(cli.workers, 4, { min: 1, max: 16, name: 'workers' });
  const timeMs = intArg(cli.timeMs, 500, { min: 1, name: 'timeMs' });

  const jobs = Array.from({ length: games }, (_, i) => ({
    seed: seedBase + i,
    snowIsA: i % 2 === 0
  }));
  const chunks = Array.from({ length: workers }, () => []);
  jobs.forEach((j, i) => chunks[i % workers].push(j));

  const t0 = Date.now();
  const res = await runWorkerPool(__filename, chunks, (chunk) => ({ botA, botB, jobs: chunk, maxTurns, timeMs }));
  const rows = res.flat();
  const elapsedMin = Math.max(1e-6, (Date.now() - t0) / 60000);

  let aWins = 0, bWins = 0, draws = 0, snowWins = 0, ashWins = 0, totalTurns = 0;
  let totalNotInLegal = 0, totalThrew = 0, totalNoEffect = 0, totalLate = 0, totalStuck = 0;
  let lkSum = 0, lkCount = 0;
  const totalAbCasts = { snow: 0, ash: 0 };
  const totalAsc = { snow: { PathA: 0, PathB: 0 }, ash: { PathA: 0, PathB: 0 } };
  const ascWins = { snow: { PathA: 0, PathB: 0 }, ash: { PathA: 0, PathB: 0 } };
  for (const r of rows) {
    if (r.winnerBot === 'A') aWins++;
    else if (r.winnerBot === 'B') bWins++;
    else draws++;
    if (r.winner === 'snow') snowWins++;
    else if (r.winner === 'ash') ashWins++;
    totalTurns += r.turns;
    if (r.leaderKillTurn >= 0) { lkSum += r.leaderKillTurn; lkCount++; }
    if (r.abilityCasts) {
      totalAbCasts.snow += r.abilityCasts.snow || 0;
      totalAbCasts.ash += r.abilityCasts.ash || 0;
    }
    if (r.ascensions) {
      for (const team of ['snow', 'ash']) {
        for (const pathKey of ['PathA', 'PathB']) {
          const picked = r.ascensions[team]?.[pathKey] || 0;
          totalAsc[team][pathKey] += picked;
          if (picked > 0 && r.winner === team) ascWins[team][pathKey] += 1;
        }
      }
    }
    totalNotInLegal += r.notInLegal;
    totalThrew += r.threw;
    totalNoEffect += r.noEffect;
    totalLate += r.late;
    totalStuck += r.stuck;
  }

  const aCI = wilson95(aWins, games);
  const bCI = wilson95(bWins, games);
  const sCI = wilson95(snowWins, games);
  const shCI = wilson95(ashWins, games);
  const abElo = eloDiff(aWins, bWins, draws);
  const factionElo = eloDiff(snowWins, ashWins, draws);

  console.log(`=== SELFPLAY SUMMARY (${games} games, ${((Date.now() - t0) / 1000).toFixed(1)}s, ${(games / elapsedMin).toFixed(1)} games/min) ===`);
  console.log(`botA (${botA}): ${aWins}/${games} (${((aWins / games) * 100).toFixed(1)}%) 95% CI [${(aCI[0]*100).toFixed(1)}%, ${(aCI[1]*100).toFixed(1)}%]  Elo(A-B)=${abElo >= 0 ? '+' : ''}${abElo}`);
  console.log(`botB (${botB}): ${bWins}/${games} (${((bWins / games) * 100).toFixed(1)}%) 95% CI [${(bCI[0]*100).toFixed(1)}%, ${(bCI[1]*100).toFixed(1)}%]`);
  console.log(`draws: ${draws}, snowWins: ${snowWins} [${(sCI[0]*100).toFixed(1)}%, ${(sCI[1]*100).toFixed(1)}%], ashWins: ${ashWins} [${(shCI[0]*100).toFixed(1)}%, ${(shCI[1]*100).toFixed(1)}%]  Elo(snow-ash)=${factionElo >= 0 ? '+' : ''}${factionElo}`);
  console.log(`abilityCasts/game: snow=${(totalAbCasts.snow / games).toFixed(2)}, ash=${(totalAbCasts.ash / games).toFixed(2)}`);
  console.log(`ascensions (picks/wins): snow PathA=${totalAsc.snow.PathA}/${ascWins.snow.PathA} PathB=${totalAsc.snow.PathB}/${ascWins.snow.PathB} | ash PathA=${totalAsc.ash.PathA}/${ascWins.ash.PathA} PathB=${totalAsc.ash.PathB}/${ascWins.ash.PathB}`);
  console.log(`avgTurns: ${(totalTurns / games).toFixed(1)}, avgLeaderKillTurn: ${lkCount > 0 ? (lkSum / lkCount).toFixed(1) : 'n/a'}, notInLegal: ${totalNotInLegal}, threw: ${totalThrew}, noEffect: ${totalNoEffect}, late: ${totalLate}, stuck: ${totalStuck}`);
}
