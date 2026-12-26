/**
 * sim/diagnose_draws.mjs
 *
 * A2 diagnostic: replays normal-vs-normal games (maxIterations=100, maxPlies=400)
 * using seeds from the CI strength range (42000+) until 12 draw games are collected.
 * Reports Leader snapshots at plies 100/200/300/400, game classification
 * (STATIC / ATTRITION / CONVERTING), explain() comparisons for 20 late-stage
 * positions, and the last 30 moves of 2 STATIC games.
 *
 * Usage:
 *   node sim/diagnose_draws.mjs [--targetDraws=12] [--maxSeeds=24] [--workers=6] [--out=/tmp/a2.json]
 */

import fs from 'node:fs';
import os from 'node:os';
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import * as Logic from '../shared/logic.js';
import { getValidMoves } from '../shared/utils.js';
import { chooseAction, resetBotCache } from '../shared/ai/bot.js';
import { cloneForSearch, legalActions, applyAction, isTerminal } from '../shared/ai/engine.js';
import { buildCtx } from '../shared/ai/ctx.js';
import { explain } from '../shared/ai/evaluate.js';
import { actionSig } from '../shared/ai/candidates.js';
import { alive, isLeader, seededRng } from '../shared/ai/helpers.js';
import { parseCliArgs, intArg } from './lib/args.mjs';
import { runWorkerPool } from './lib/workers.mjs';
import { baseState } from './lib/positions.mjs';

const __filename = fileURLToPath(import.meta.url);
const SNAPSHOT_PLIES = [100, 200, 300, 400];
const TERMS = [
  'leaderPressure',
  'leaderDanger',
  'materialEHP',
  'abilityReadiness',
  'territory',
  'shrineAscension',
  'exposure',
  'formation'
];

const round2 = (n) => Math.round(n * 100) / 100;
const round4 = (n) => Math.round(n * 10000) / 10000;

function totalHpOf(gs) {
  const out = { snow: 0, ash: 0 };
  for (const p of gs.pieces || []) {
    if (!alive(p)) continue;
    const hp = typeof p.currentHp === 'number' ? Math.max(0, p.currentHp) : (p.maxHp ?? 0);
    if (p.team === 'snow' || p.team === 'ash') out[p.team] += hp;
  }
  return { snow: round2(out.snow), ash: round2(out.ash) };
}

function aliveUnitCount(gs) {
  let count = 0;
  for (const p of gs.pieces || []) if (alive(p)) count++;
  return count;
}

function leaderSnapshot(gs, ply) {
  const ctx = buildCtx(gs);
  const out = { ply };
  for (const team of ['snow', 'ash']) {
    const opp = team === 'snow' ? 'ash' : 'snow';
    const lIdx = ctx.leaders[team];
    const lPiece = (gs.pieces || []).find((p) => alive(p) && p.team === team && isLeader(p));
    if (lIdx < 0 || !lPiece) {
      out[team] = { alive: false, hp: 0, row: null, col: null, nearest3DistMinusReach: [], attackersNextTurn: 0, safeLeaderTiles: 0 };
      continue;
    }
    const lu = ctx.units[lIdx];
    const enemies = (ctx.byTeam[opp] || []).map((idx) => ctx.units[idx]);
    const dists = enemies
      .map((e) => ({
        key: e.key,
        dist: Math.hypot(e.row - lu.row, e.col - lu.col),
        reach: e.reach,
        margin: Math.hypot(e.row - lu.row, e.col - lu.col) - e.reach
      }))
      .sort((a, b) => a.margin - b.margin);

    const attackersNextTurn = dists.filter((d) => d.margin <= 0.05).length;
    const moves = getValidMoves(lPiece, gs) || [];
    let safeLeaderTiles = 0;
    for (const m of moves) {
      const mr = m.row ?? m.r;
      const mc = m.col ?? m.c;
      const occ = (gs.pieces || []).some((p) => alive(p) && p.team === opp && Math.hypot(p.row - mr, p.col - mc) < 0.7);
      if (occ) continue;
      const threatened = enemies.some((e) => Math.hypot(e.row - mr, e.col - mc) <= e.reach + 0.05);
      if (!threatened) safeLeaderTiles++;
    }

    out[team] = {
      alive: true,
      hp: round2(lu.hp),
      row: round2(lu.row),
      col: round2(lu.col),
      nearest3DistMinusReach: dists.slice(0, 3).map((d) => ({ key: d.key, margin: round2(d.margin) })),
      attackersNextTurn,
      safeLeaderTiles
    };
  }
  return out;
}

function summarizeAction(gs, action) {
  const piece = (gs.pieces || []).find((p) => p && p.id === action?.data?.pieceId);
  const key = piece?.key || `id:${action?.data?.pieceId ?? '?'}`;
  let detail = '';
  if (action.type === 'MOVE') detail = `-> (${round2(action.data.r)},${round2(action.data.c)})`;
  else if (action.type === 'ABILITY') detail = `${action.data.abilityKey}${action.data.target ? ` @(${round2(action.data.target.r)},${round2(action.data.target.c)})` : ''}`;
  else if (action.type === 'COMPOSITE') detail = `COMPOSITE(${action.steps?.length || 0})`;
  else if (action.data?.choice) detail = action.data.choice;
  return { team: gs.currentTurn, pieceKey: key, type: action.type, detail };
}

function isLeaderAttackAction(gs, action, opp) {
  const oppLeader = (gs.pieces || []).find((p) => alive(p) && p.team === opp && isLeader(p));
  if (!oppLeader) return false;
  if (action.type === 'MOVE') {
    return Math.hypot(oppLeader.row - action.data.r, oppLeader.col - action.data.c) < 0.7;
  }
  if (action.type === 'ABILITY' && action.data?.target) {
    return Math.hypot(oppLeader.row - action.data.target.r, oppLeader.col - action.data.target.c) <= 1.6;
  }
  return false;
}

function extractExplainDiff(exChosen, exAttack) {
  const favorWait = [];
  const favorAttack = [];
  const perTerm = {};
  for (const t of TERMS) {
    const dc = exChosen.terms?.[t]?.contribution ?? 0;
    const da = exAttack ? (exAttack.terms?.[t]?.contribution ?? 0) : 0;
    const delta = round4(dc - da);
    perTerm[t] = { chosen: round4(dc), attack: round4(da), delta };
    if (exAttack) {
      if (delta > 0.001) favorWait.push({ term: t, delta });
      else if (delta < -0.001) favorAttack.push({ term: t, delta });
    }
  }
  return {
    chosenTotal: round4(exChosen.total),
    attackTotal: exAttack ? round4(exAttack.total) : null,
    deltaTotal: exAttack ? round4(exChosen.total - exAttack.total) : null,
    favorWait,
    favorAttack,
    perTerm
  };
}

function runGame(seed, maxIterations, maxPlies) {
  resetBotCache();
  const rng = seededRng(seed);
  const gs = baseState();
  const startAlive = aliveUnitCount(gs);
  const startHp = totalHpOf(gs);
  let prevHp = startHp;
  let firstDamagePly = null;
  let curNoHpChange = 0;
  let maxNoHpChange = 0;
  const snapshots = [];
  const moveHistory = [];
  const lateSamples = [];

  for (let ply = 0; ply < maxPlies; ply++) {
    const term = isTerminal(gs);
    if (term.over) {
      return {
        seed,
        winner: term.winner || 'draw',
        plies: ply,
        startHp,
        finalHp: totalHpOf(gs),
        deaths: startAlive - aliveUnitCount(gs),
        firstDamagePly,
        maxNoHpChange,
        classification: 'CONVERTING',
        snapshots,
        last30Moves: moveHistory.slice(-30),
        lateSamples
      };
    }

    const acts = legalActions(gs);
    if (!acts.length) break;
    const side = gs.currentTurn;
    const opp = side === 'snow' ? 'ash' : 'snow';

    const res = chooseAction(gs, {
      level: 'normal',
      personality: 'balanced',
      timeMs: 30000,
      maxIterations,
      seed: (seed * 10007 + ply) >>> 0,
      rng
    });
    const pick = res?.action || acts[0];
    const plyNum = ply + 1;

    // Sample up to 3 late-stage positions per game where a leader-attacking move exists
    if (plyNum >= 180 && lateSamples.length < 3) {
      const leaderAtks = acts.filter((a) => isLeaderAttackAction(gs, a, opp));
      if (leaderAtks.length > 0) {
        const chosenClone = cloneForSearch(gs);
        Logic.withGameState(chosenClone, () => applyAction(chosenClone, pick));
        const exChosen = explain(chosenClone, side, 'balanced');

        let bestAtk = null;
        let bestExAtk = null;
        for (const a of leaderAtks.slice(0, 6)) {
          const ac = cloneForSearch(gs);
          try {
            Logic.withGameState(ac, () => applyAction(ac, a));
          } catch {
            continue;
          }
          const exA = explain(ac, side, 'balanced');
          if (!bestExAtk || exA.total > bestExAtk.total) {
            bestExAtk = exA;
            bestAtk = a;
          }
        }
        if (bestAtk && actionSig(bestAtk) !== actionSig(pick)) {
          lateSamples.push({
            seed,
            ply: plyNum,
            side,
            chosenMove: summarizeAction(gs, pick),
            attackMove: summarizeAction(gs, bestAtk),
            ...extractExplainDiff(exChosen, bestExAtk)
          });
        }
      }
    }

    moveHistory.push({ ply: plyNum, ...summarizeAction(gs, pick) });
    Logic.withGameState(gs, () => applyAction(gs, pick));

    const curHp = totalHpOf(gs);
    if (curHp.snow !== prevHp.snow || curHp.ash !== prevHp.ash) {
      if (firstDamagePly === null && (curHp.snow < prevHp.snow || curHp.ash < prevHp.ash)) {
        firstDamagePly = plyNum;
      }
      curNoHpChange = 0;
      prevHp = curHp;
    } else {
      curNoHpChange++;
      if (curNoHpChange > maxNoHpChange) maxNoHpChange = curNoHpChange;
    }

    if (SNAPSHOT_PLIES.includes(plyNum)) {
      snapshots.push(leaderSnapshot(gs, plyNum));
    }
  }

  const finalTerm = isTerminal(gs);
  const deaths = startAlive - aliveUnitCount(gs);
  const winner = finalTerm.over ? (finalTerm.winner || 'draw') : 'draw';
  let classification;
  if (finalTerm.over) classification = 'CONVERTING';
  else if (maxNoHpChange >= 60) classification = 'STATIC';
  else if (deaths > 0) classification = 'ATTRITION';
  else classification = 'CONVERTING';

  return {
    seed,
    winner,
    plies: maxPlies,
    startHp,
    finalHp: totalHpOf(gs),
    deaths,
    firstDamagePly,
    maxNoHpChange,
    classification,
    snapshots,
    last30Moves: moveHistory.slice(-30),
    lateSamples
  };
}

if (!isMainThread) {
  const { seeds, maxIterations, maxPlies } = workerData;
  const rows = seeds.map((seed) => runGame(seed, maxIterations, maxPlies));
  parentPort.postMessage(rows);
} else {
  const { values: cli } = parseCliArgs({
    targetDraws: { type: 'string' },
    maxSeeds: { type: 'string' },
    seedBase: { type: 'string' },
    maxIterations: { type: 'string' },
    maxPlies: { type: 'string' },
    workers: { type: 'string' },
    out: { type: 'string' }
  });
  const targetDraws = intArg(cli.targetDraws, 12, { min: 1, name: 'targetDraws' });
  const maxSeeds = intArg(cli.maxSeeds, 18, { min: 1, name: 'maxSeeds' });
  const seedBase = intArg(cli.seedBase, 42000, { min: 0, name: 'seedBase' });
  const maxIterations = intArg(cli.maxIterations, 100, { min: 1, name: 'maxIterations' });
  const maxPlies = intArg(cli.maxPlies, 400, { min: 1, name: 'maxPlies' });
  const workers = intArg(cli.workers, Math.max(1, Math.min(os.cpus().length || 2, 6)), { min: 1, max: 16, name: 'workers' });
  const outPath = cli.out || null;

  const seeds = Array.from({ length: maxSeeds }, (_, i) => seedBase + i);
  const chunks = Array.from({ length: Math.min(workers, seeds.length) }, () => []);
  seeds.forEach((s, i) => chunks[i % chunks.length].push(s));

  const t0 = Date.now();
  const allRows = (await runWorkerPool(__filename, chunks, (chunk) => ({
    seeds: chunk,
    maxIterations,
    maxPlies
  }))).flat().sort((a, b) => a.seed - b.seed);
  const elapsedSec = (Date.now() - t0) / 1000;

  const draws = allRows.filter((r) => r.winner === 'draw').slice(0, targetDraws);
  const counts = { STATIC: 0, ATTRITION: 0, CONVERTING: 0 };
  for (const r of draws) counts[r.classification]++;

  const latePositions = draws.flatMap((r) => r.lateSamples).slice(0, 20);
  const termWaitCounts = Object.fromEntries(TERMS.map((t) => [t, { count: 0, sumDelta: 0 }]));
  for (const lp of latePositions) {
    for (const fw of lp.favorWait) {
      termWaitCounts[fw.term].count++;
      termWaitCounts[fw.term].sumDelta += fw.delta;
    }
  }
  const staticGames = draws.filter((r) => r.classification === 'STATIC').slice(0, 2);

  const report = {
    meta: {
      elapsedSec: round2(elapsedSec),
      maxIterations,
      maxPlies,
      seedBase,
      totalPlayed: allRows.length,
      totalDecisive: allRows.filter((r) => r.winner !== 'draw').length,
      drawsAnalyzed: draws.length
    },
    counts,
    draws: draws.map((d) => ({
      seed: d.seed,
      winner: d.winner,
      plies: d.plies,
      startHp: d.startHp,
      finalHp: d.finalHp,
      deaths: d.deaths,
      firstDamagePly: d.firstDamagePly,
      maxNoHpChange: d.maxNoHpChange,
      classification: d.classification,
      snapshots: d.snapshots
    })),
    latePositions,
    termWaitCounts,
    staticGamesLast30: staticGames.map((g) => ({
      seed: g.seed,
      maxNoHpChange: g.maxNoHpChange,
      finalHp: g.finalHp,
      last30Moves: g.last30Moves
    }))
  };

  if (outPath) {
    fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  }
  console.log(`=== A2 DRAW DIAGNOSIS (${draws.length} draws from ${allRows.length} games in ${elapsedSec.toFixed(1)}s) ===`);
  console.log(`classification:`, counts);
  console.log(`latePositions with leader-attack option: ${latePositions.length}`);
  console.log(`terms favoring waiting:`, termWaitCounts);
  if (outPath) console.log(`wrote full JSON to ${outPath}`);
}
