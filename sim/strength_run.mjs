/** Resumable fixed-seed strength runs. State is a JSON array, rewritten after each game. */
import fs from 'node:fs';
import path from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as Logic from '../shared/logic.js';
import { legalActions, applyAction, isTerminal } from '../shared/ai/engine.js';
import { actionSig } from '../shared/ai/candidates.js';
import { alive, isLeader, positionalKey, seededRng } from '../shared/ai/helpers.js';
import { parseCliArgs, intArg } from './lib/args.mjs';
import { eloDiff } from './lib/stats.mjs';

const __filename = fileURLToPath(import.meta.url);
const HERE = path.dirname(__filename);
const REGISTER_HOOKS_PATH = fileURLToPath(new URL('../test/helpers/registerHooks.js', import.meta.url));
const mirrorPair = (level) => Array.from({ length: 2 }, () => ({ kind: 'ai', level, personality: 'balanced' }));
const mirrors = {
  'normal-vs-normal': mirrorPair('normal'),
  'hard-vs-hard': mirrorPair('hard')
};
export const PAIRS = {
  ...mirrors,
  'normal-vs-greedy1ply': [{ kind: 'ai', level: 'normal', personality: 'balanced' }, { kind: 'module', file: 'bots/greedy1ply.mjs' }],
  'hard-vs-normal': [{ kind: 'ai', level: 'hard', personality: 'balanced' }, { kind: 'ai', level: 'normal', personality: 'balanced' }],
  'normal-vs-approach': [{ kind: 'ai', level: 'normal', personality: 'balanced' }, { kind: 'module', file: 'bots/approach.mjs' }],
  'balanced-vs-aggressor': [{ kind: 'ai', level: 'normal', personality: 'balanced' }, { kind: 'ai', level: 'normal', personality: 'aggressor' }],
  'balanced-vs-turtle': [{ kind: 'ai', level: 'normal', personality: 'balanced' }, { kind: 'ai', level: 'normal', personality: 'turtle' }]
};
export const BUDGET = { normal: 1500, hard: 3000, module: 1000 };
export const DEFAULT_MAX_PLIES = 200;
const THRESHOLDS = [75, 50, 25];
const MIN_DECISIVE_GAMES = 30;
const MAX_DRAW_RATE = 0.30;
const rngFor = seededRng;

const round2 = (n) => Math.round(n * 100) / 100;

export function computeTeamHp(gs) {
  const total = { snow: 0, ash: 0 };
  const leader = { snow: 0, ash: 0 };
  const pieces = gs?.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!alive(p)) continue;
    const team = p.team === 'ash' ? 'ash' : (p.team === 'snow' ? 'snow' : null);
    if (!team) continue;
    const hp = typeof p.currentHp === 'number' ? Math.max(0, p.currentHp) : (p.maxHp ?? 0);
    total[team] += hp;
    if (isLeader(p)) leader[team] += hp;
  }
  return {
    total: { snow: round2(total.snow), ash: round2(total.ash) },
    leader: { snow: round2(leader.snow), ash: round2(leader.ash) }
  };
}

export function wilson95(proportion, n) {
  if (!n || n <= 0) return [0, 0];
  const z = 1.96;
  const p = Math.max(0, Math.min(1, proportion));
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

export function evaluateStrengthGate({ pairName, wins, draws, losses }) {
  const total = wins + draws + losses;
  const decisive = wins + losses;
  const drawRate = total > 0 ? draws / total : 0;
  const score = total > 0 ? (wins + 0.5 * draws) / total : 0;
  const scoreCI = wilson95(score, total);
  const sufficient = decisive >= MIN_DECISIVE_GAMES && drawRate <= MAX_DRAW_RATE;

  let gateLabel = null;
  let target = null;
  if (pairName === 'normal-vs-greedy1ply') {
    gateLabel = 'normal strength gate (>=75% decisive, decisive>=30, draws<=30%)';
    target = 0.75;
  } else if (pairName === 'hard-vs-normal') {
    gateLabel = 'hard strength gate (>=60% decisive, decisive>=30, draws<=30%)';
    target = 0.60;
  }

  let status = 'NOT APPLICABLE';
  if (target !== null) {
    if (!sufficient) status = 'INCONCLUSIVE: too few decisive games';
    else status = (wins / decisive) >= target ? 'PASS' : 'FAIL';
  }

  return { total, decisive, drawRate, score, scoreCI, sufficient, gateLabel, target, status };
}

export function summarizeRows(selected, { pairName, requestedGames, maxPlies }) {
  const wins = selected.filter((r) => r.result === 'A').length;
  const losses = selected.filter((r) => r.result === 'B').length;
  const draws = selected.filter((r) => r.result === 'draw').length;
  const gate = evaluateStrengthGate({ pairName, wins, draws, losses });
  const complete = selected.length === requestedGames;

  const avgField = (getter) => {
    const vals = selected.map(getter).filter((v) => typeof v === 'number' && Number.isFinite(v));
    return vals.length > 0 ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
  };
  const fmtAvg = (v) => (v === null ? 'n/a' : v.toFixed(1));

  const lines = [];
  lines.push('| Metric | Value |');
  lines.push('|---|---|');
  if (Object.hasOwn(mirrors, pairName)) {
    lines.push(`| ${pairName} (maxPlies=${maxPlies}) opener wins / draws / losses | ${wins} / ${draws} / ${losses} |`);
  } else {
    lines.push(`| ${pairName} (maxPlies=${maxPlies}) W / D / L (Elo) | ${wins} / ${draws} / ${losses} (${eloDiff(wins, losses, draws) >= 0 ? '+' : ''}${eloDiff(wins, losses, draws)}) |`);
    lines.push(`| Bot A score (W + 0.5*D)/N (Wilson 95%) | ${(gate.score * 100).toFixed(1)}% [${(gate.scoreCI[0] * 100).toFixed(1)}%, ${(gate.scoreCI[1] * 100).toFixed(1)}%] |`);
  }
  lines.push(`| Draw rate | ${(gate.drawRate * 100).toFixed(1)}% (${draws}/${gate.total}) |`);
  lines.push(`| Decisive games | ${gate.decisive} |`);
  for (const faction of ['snow', 'ash']) {
    const n = selected.length;
    const w = selected.filter((r) => r.winningFaction === faction).length;
    lines.push(`| ${faction} faction win rate | ${(100 * w / Math.max(1, n)).toFixed(1)}% (${w}/${n}) |`);
  }
  if (Object.hasOwn(mirrors, pairName)) {
    for (const opener of ['snow', 'ash']) {
      const games = selected.filter(r => r.firstFaction === opener);
      const count = faction => games.filter(r => r.winningFaction === faction).length;
      lines.push(`| ${opener} opens (Snow wins / draws / Ash wins) | ${count('snow')} / ${count('draw')} / ${count('ash')} |`);
    }
  }
  const levels = {};
  for (const r of selected) {
    for (const [k, v] of Object.entries(r.ms || {})) {
      levels[k] ||= { ms: 0, moves: 0 };
      levels[k].ms += v.ms;
      levels[k].moves += v.moves;
    }
  }
  for (const [k, v] of Object.entries(levels)) {
    lines.push(`| ${k} ms per move | ${(v.ms / Math.max(1, v.moves)).toFixed(2)} |`);
  }

  // Extended pacing & HP metrics
  const avgFirstDmg = avgField((r) => r.firstDamagePly);
  const avgStag = avgField((r) => r.stagnationPly);
  const avgRepeats = avgField((r) => r.repeatedPositions);
  const avgFinalSnowHp = avgField((r) => r.finalHp?.snow);
  const avgFinalAshHp = avgField((r) => r.finalHp?.ash);
  const avgFinalSnowLeader = avgField((r) => r.finalLeaderHp?.snow);
  const avgFinalAshLeader = avgField((r) => r.finalLeaderHp?.ash);
  lines.push(`| Avg first damage ply | ${fmtAvg(avgFirstDmg)} |`);
  lines.push(`| Avg stagnation ply | ${fmtAvg(avgStag)} |`);
  lines.push(`| Avg repeated positions | ${fmtAvg(avgRepeats)} |`);
  lines.push(`| Avg final total HP (snow / ash) | ${fmtAvg(avgFinalSnowHp)} / ${fmtAvg(avgFinalAshHp)} |`);
  lines.push(`| Avg final leader HP (snow / ash) | ${fmtAvg(avgFinalSnowLeader)} / ${fmtAvg(avgFinalAshLeader)} |`);

  const illegal = selected.reduce((s, r) => s + (r.illegal || 0), 0);
  const over = selected.reduce((s, r) => s + (r.overCap || 0), 0);
  const empty = selected.reduce((s, r) => s + (r.emptyPool || 0), 0);

  if (gate.gateLabel) {
    lines.push(`${gate.gateLabel}: ${complete ? gate.status : 'NOT MEASURED'}`);
  }
  lines.push(`0 illegal: ${complete ? (illegal === 0 ? 'PASS' : 'FAIL') : 'NOT MEASURED'} (${illegal})`);
  lines.push(`0 moves over cap by >15%: ${complete ? (over === 0 ? 'PASS' : 'FAIL') : 'NOT MEASURED'} (${over})`);
  lines.push(`0 empty pools: ${complete ? (empty === 0 ? 'PASS' : 'FAIL') : 'NOT MEASURED'} (${empty})`);

  const overCapSamples = [];
  for (const r of selected) {
    for (const m of r.overCapMoves || []) {
      if (overCapSamples.length < 15) {
        overCapSamples.push(`seed=${r.seed} ply=${m.ply} level=${m.level} ms=${Number(m.ms).toFixed(1)}`);
      }
    }
  }
  if (overCapSamples.length > 0) {
    lines.push(`over-cap moves (first ${overCapSamples.length}): ${overCapSamples.join('; ')}`);
  }

  return lines.join('\n');
}

export async function play(job) {
  const [a, b] = job.spec;
  const maxPlies = Number.isInteger(job.maxPlies) && job.maxPlies >= 1 ? job.maxPlies : DEFAULT_MAX_PLIES;
  const modules = await Promise.all([a, b].map(async (s) => s.kind === 'module' ? import(pathToFileURL(path.join(HERE, s.file)).href) : null));
  const gs = { testMode: false, quiet: true };
  Logic.initGame(gs);
  // In self-play bot A opens both games of each seed, switching factions.
  if (Object.hasOwn(mirrors, job.pair) && !job.snowIsA) gs.currentTurn = 'ash';
  const firstFaction = gs.currentTurn;
  gs.gameStarted = true;
  const totals = {};
  for (const s of [a, b]) {
    const k = s.level || 'module';
    totals[k] ||= { ms: 0, moves: 0 };
  }

  const startSnapshot = computeTeamHp(gs);
  const startHp = startSnapshot.total;
  let prevHp = startSnapshot.total;
  const hpThresholds = {
    snow: { 75: null, 50: null, 25: null },
    ash: { 75: null, 50: null, 25: null }
  };
  let firstDamagePly = null;
  let stagnationPly = 0;
  let repeatedPositions = 0;
  const seenPositions = new Set([positionalKey(gs)]);
  const overCapMoves = [];

  let illegal = 0;
  let overCap = 0;
  let emptyPool = 0;
  let plies = 0;
  const rand = rngFor(job.seed);
  const posHistory = [];

  for (; plies < maxPlies; plies++) {
    const term = isTerminal(gs);
    if (term.over) return result(term.winner, plies);
    const actions = legalActions(gs);
    if (!actions?.length) {
      emptyPool++;
      return result('draw', plies);
    }
    const snow = gs.currentTurn === 'snow';
    const botIndex = (snow === job.snowIsA) ? 0 : 1;
    const spec = job.spec[botIndex];
    const level = spec.level || 'module';
    const budget = BUDGET[level] || 1000;
    const start = process.hrtime.bigint();
    const recentHistory = posHistory.slice(-24);
    let picked;
    try {
      const out = spec.kind === 'module'
        ? modules[botIndex].chooseAction(gs, { timeMs: budget, seed: (job.seed * 10007 + plies) >>> 0, rng: rand, history: recentHistory })
        : await (await import('../shared/ai/bot.js')).chooseAction(gs, { level: spec.level, personality: spec.personality, timeMs: budget, seed: (job.seed * 10007 + plies) >>> 0, rng: rand, history: recentHistory });
      picked = out?.action ?? out;
    } catch {
      picked = null;
    }
    const elapsed = Number(process.hrtime.bigint() - start) / 1e6;
    totals[level].ms += elapsed;
    totals[level].moves++;
    const plyNum = plies + 1;
    if (elapsed > budget * 1.15) {
      overCap++;
      overCapMoves.push({ ply: plyNum, ms: round2(elapsed), level });
    }
    const valid = picked && actions.some((x) => actionSig(x) === actionSig(picked));
    if (!valid) {
      illegal++;
      picked = actions[Math.floor(rand() * actions.length)];
    }
    try {
      Logic.withGameState(gs, () => applyAction(gs, picked));
    } catch {
      illegal++;
      const fallback = actions[0];
      try {
        Logic.withGameState(gs, () => applyAction(gs, fallback));
      } catch {
        emptyPool++;
        return result('draw', plyNum);
      }
    }

    // Track HP thresholds, damage/stagnation plies, and repeated board+turn positions
    const curHp = computeTeamHp(gs).total;
    if (curHp.snow !== prevHp.snow || curHp.ash !== prevHp.ash) {
      stagnationPly = plyNum;
      if (firstDamagePly === null && (curHp.snow < prevHp.snow || curHp.ash < prevHp.ash)) {
        firstDamagePly = plyNum;
      }
      prevHp = curHp;
    }
    for (const team of ['snow', 'ash']) {
      if (startHp[team] <= 0) continue;
      for (const pct of THRESHOLDS) {
        if (hpThresholds[team][pct] === null && curHp[team] < startHp[team] * (pct / 100)) {
          hpThresholds[team][pct] = plyNum;
        }
      }
    }
    const posKey = positionalKey(gs);
    posHistory.push(posKey);
    if (seenPositions.has(posKey)) repeatedPositions++;
    else seenPositions.add(posKey);
  }
  const final = isTerminal(gs);
  return result(final.over ? final.winner : 'draw', maxPlies);

  function result(winner, count) {
    const winningBot = winner === 'draw' || winner === null ? 'draw' : ((winner === 'snow') === job.snowIsA ? 'A' : 'B');
    const finalSnap = computeTeamHp(gs);
    return {
      pair: job.pair,
      seed: job.seed,
      snowIsA: job.snowIsA,
      firstFaction,
      maxPlies,
      result: winningBot,
      winningFaction: winner || 'draw',
      plies: count,
      startHp,
      finalHp: finalSnap.total,
      finalLeaderHp: finalSnap.leader,
      firstDamagePly,
      hpThresholds,
      stagnationPly,
      repeatedPositions,
      ms: totals,
      illegal,
      overCap,
      overCapMoves,
      emptyPool
    };
  }
}

export function strengthJobs(pairName, games, maxPlies) {
  return Array.from({ length: games }, (_, i) => ({
    pair: pairName,
    seed: 42000 + (Object.hasOwn(mirrors, pairName) ? Math.floor(i / 2) : i),
    snowIsA: i % 2 === 0,
    maxPlies,
    spec: PAIRS[pairName]
  }));
}

const isDirectRun = isMainThread && process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (!isMainThread) {
  const r = await play(workerData);
  parentPort.postMessage(r);
} else if (isDirectRun) {
  const { values: cli } = parseCliArgs({
    pair: { type: 'string' },
    games: { type: 'string' },
    workers: { type: 'string' },
    state: { type: 'string' },
    maxPlies: { type: 'string' }
  });
  const pairName = cli.pair;
  const games = intArg(cli.games, NaN, { min: 1, name: 'games' });
  const workers = intArg(cli.workers, 1, { min: 1, name: 'workers' });
  const maxPlies = intArg(cli.maxPlies, DEFAULT_MAX_PLIES, { min: 1, name: 'maxPlies' });
  const statePath = path.resolve(cli.state || 'strength-state.json');
  if (!PAIRS[pairName] || !Number.isInteger(games) || games < 1) {
    throw new Error('Use --pair=<supported pair> --games=N [--maxPlies=200] [--workers=K] --state=path.json');
  }
  const rows = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : [];
  if (!Array.isArray(rows)) throw new Error('State file must contain a JSON array');
  const rowMaxPlies = (r) => r.maxPlies ?? DEFAULT_MAX_PLIES;
  const existing = new Set(rows.filter((r) => r.pair === pairName && rowMaxPlies(r) === maxPlies).map((r) => `${r.seed}:${r.snowIsA}`));
  const jobs = strengthJobs(pairName, games, maxPlies);
  const requested = new Set(jobs.map(j => `${j.seed}:${j.snowIsA}`));
  const pending = jobs.filter(j => !existing.has(`${j.seed}:${j.snowIsA}`));
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  const saveState = () => {
    const tmp = `${statePath}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(rows, null, 2)}\n`);
    fs.renameSync(tmp, statePath);
  };
  let next = 0;
  let active = 0;
  await new Promise((resolve, reject) => {
    const launch = () => {
      while (active < workers && next < pending.length) {
        const j = pending[next++];
        active++;
        const w = new Worker(__filename, { workerData: j, execArgv: ['--import', REGISTER_HOOKS_PATH] });
        w.once('message', (r) => {
          rows.push(r);
          try {
            saveState();
          } catch (e) {
            reject(e);
            return;
          }
          active--;
          launch();
          if (!active && next >= pending.length) resolve();
        });
        w.once('error', reject);
        w.once('exit', (c) => {
          if (c !== 0) reject(new Error(`worker exited ${c}`));
        });
      }
      if (!active && next >= pending.length) resolve();
    };
    launch();
  });
  const selected = rows
    .filter((r) => r.pair === pairName && rowMaxPlies(r) === maxPlies && requested.has(`${r.seed}:${r.snowIsA}`))
    .sort((x, y) => x.seed - y.seed);
  console.log(summarizeRows(selected, { pairName, requestedGames: games, maxPlies }));
}
