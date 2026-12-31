/** Resumable fixed-seed strength runs. State is a JSON array, rewritten after each game. */
import fs from 'node:fs';
import path from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveBudget } from '../shared/ai/levels.js';
import * as Logic from '../shared/logic.js';
import { legalActions, applyAction, isTerminal } from '../shared/ai/engine.js';
import { saveReady } from '../shared/ai/tactics.js';
import { actionSig } from '../shared/ai/candidates.js';
import { alive, isLeader, positionalKey, seededRng } from '../shared/ai/helpers.js';
import { buildPolicySample, labelPolicySamples } from '../shared/ai/policyRecorder.js';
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
const difficultyPair = [{ kind: 'ai', level: 'hard', personality: 'balanced' }, { kind: 'ai', level: 'normal', personality: 'balanced' }];
export const PAIRS = {
  ...mirrors,
  'normal-vs-greedy1ply': [{ kind: 'ai', level: 'normal', personality: 'balanced' }, { kind: 'module', file: 'bots/greedy1ply.mjs' }],
  'hard-vs-normal': difficultyPair,
  'hard-vs-normal-ash-first': difficultyPair,
  'normal-vs-approach': [{ kind: 'ai', level: 'normal', personality: 'balanced' }, { kind: 'module', file: 'bots/approach.mjs' }],
  'balanced-vs-aggressor': [{ kind: 'ai', level: 'normal', personality: 'balanced' }, { kind: 'ai', level: 'normal', personality: 'aggressor' }],
  'balanced-vs-turtle': [{ kind: 'ai', level: 'normal', personality: 'balanced' }, { kind: 'ai', level: 'normal', personality: 'turtle' }]
};
export const DEFAULT_MAX_PLIES = 200;
export const DEFAULT_SEED_START = 42000;
export const SUPPORTED_FORMATS = new Set(['quick', 'classic9']);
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

function snapshotUnits(gs) {
  const units = new Map();
  const shields = new Map();
  const pieces = gs?.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!p || !alive(p)) continue;
    const team = p.team === 'ash' ? 'ash' : (p.team === 'snow' ? 'snow' : null);
    if (!team) continue;
    const hp = typeof p.currentHp === 'number' ? Math.max(0, p.currentHp) : (p.maxHp ?? 0);
    units.set(p.id, { team, hp });
  }
  const gsShields = gs?.shields || [];
  for (let i = 0; i < gsShields.length; i++) {
    const sh = gsShields[i];
    if (!sh || sh.pieceId === undefined || sh.pieceId === null) continue;
    const shHp = typeof sh.hp === 'number' ? Math.max(0, sh.hp) : 0;
    if (shHp <= 0) continue;
    shields.set(sh.pieceId, (shields.get(sh.pieceId) || 0) + shHp);
  }
  return { units, shields };
}

// Combat decrements the shield object before removal. Expiry, replacement
// and death remove it without consuming the remaining HP. Track actual
// shield instances on the played board only, never on search branches.
export function pillarTracker(name = 'ObsidianPillarShield') {
  const casts = new Set();
  return {
    observe(gs) {
      for (const shield of gs.shields || []) {
        if (shield?.name === name) casts.add(shield);
      }
    },
    summary(gs) {
      let issued = 0, absorbed = 0, hit = 0, broken = 0, active = 0;
      for (const shield of casts) {
        issued += shield.maxHp;
        absorbed += shield.maxHp - shield.hp;
        if (shield.hp < shield.maxHp) hit++;
        if (shield.hp <= 0) broken++;
        if (gs.shields?.includes(shield)) active++;
      }
      return { shields: casts.size, issued: round2(issued), absorbed: round2(absorbed), hit, broken, active };
    }
  };
}

function emptyTeamTelemetry() {
  return { dmgDealt: 0, tickDmg: 0, selfDmg: 0, healDone: 0, tickHeal: 0, shieldGained: 0, shieldLost: 0, kills: 0, tickKills: 0, abilities: {} };
}

function roundTelemetry(telemetry) {
  const out = {};
  for (const team of ['snow', 'ash']) {
    const t = telemetry[team];
    const abilities = {};
    for (const [k, v] of Object.entries(t.abilities)) {
      abilities[k] = {
        uses: v.uses,
        dmgDealt: round2(v.dmgDealt),
        healDone: round2(v.healDone),
        shieldGained: round2(v.shieldGained),
        kills: v.kills
      };
    }
    out[team] = {
      dmgDealt: round2(t.dmgDealt),
      tickDmg: round2(t.tickDmg),
      selfDmg: round2(t.selfDmg),
      healDone: round2(t.healDone),
      tickHeal: round2(t.tickHeal),
      shieldGained: round2(t.shieldGained),
      shieldLost: round2(t.shieldLost),
      kills: t.kills,
      tickKills: t.tickKills,
      abilities
    };
  }
  return out;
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

export function summarizeRows(selected, { pairName, requestedGames, maxPlies, format = 'classic9' }) {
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
    lines.push(`| ${pairName} (format=${format}, maxPlies=${maxPlies}) opener wins / draws / losses | ${wins} / ${draws} / ${losses} |`);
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
  if (PAIRS[pairName] === difficultyPair) {
    for (const side of ['snow', 'ash']) {
      const games = selected.filter(r => r.snowIsA === (side === 'snow'));
      const count = result => games.filter(r => r.result === result).length;
      lines.push(`| Hard as ${side} (wins / draws / losses) | ${count('A')} / ${count('draw')} / ${count('B')} |`);
    }
  }
  const frost = selected.filter(r => r.frostShield);
  if (frost.length) {
    const sum = key => frost.reduce((total, row) => total + row.frostShield[key], 0);
    lines.push(`| Frost shields hit / issued (${frost.length} tracked games) | ${sum('hit')} / ${sum('shields')} |`);
    lines.push(`| Frost shield HP absorbed / issued | ${sum('absorbed').toFixed(1)} / ${sum('issued').toFixed(1)} |`);
  }
  const tracked = selected.filter(r => r.pillar);
  if (tracked.length) {
    const sum = key => tracked.reduce((total, row) => total + row.pillar[key], 0);
    lines.push(`| Pillar shields hit / issued (${tracked.length} tracked games) | ${sum('hit')} / ${sum('shields')} |`);
    lines.push(`| Pillar HP absorbed / issued | ${sum('absorbed').toFixed(1)} / ${sum('issued').toFixed(1)} |`);
  }
  for (const side of ['snow', 'ash']) {
    const enemy = side === 'snow' ? 'ash' : 'snow';
    const leads = selected.filter(r => {
      const thresholds = r.hpThresholds;
      const ply = thresholds?.[enemy]?.[25];
      return Number.isFinite(ply) && ply < (thresholds[side]?.[25] ?? Infinity);
    });
    if (!leads.length) continue;
    const converted = leads.filter(r => r.winningFaction === side);
    const delay = converted.reduce((total, r) => total + r.plies - r.hpThresholds[enemy][25], 0);
    lines.push(`| ${side} wins after reducing opponent below 25% HP first | ${converted.length} / ${leads.length} |`);
    if (converted.length) lines.push(`| ${side} mean plies to finish those wins | ${(delay / converted.length).toFixed(1)} |`);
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
  const avgDmgSnow = avgField((r) => r.telemetry?.snow?.dmgDealt);
  const avgDmgAsh = avgField((r) => r.telemetry?.ash?.dmgDealt);
  const avgHealSnow = avgField((r) => r.telemetry?.snow?.healDone);
  const avgHealAsh = avgField((r) => r.telemetry?.ash?.healDone);
  const avgTickDmgSnow = avgField((r) => r.telemetry?.snow?.tickDmg);
  const avgTickDmgAsh = avgField((r) => r.telemetry?.ash?.tickDmg);
  const avgTickHealSnow = avgField((r) => r.telemetry?.snow?.tickHeal);
  const avgTickHealAsh = avgField((r) => r.telemetry?.ash?.tickHeal);
  const avgSelfDmgSnow = avgField((r) => r.telemetry?.snow?.selfDmg);
  const avgSelfDmgAsh = avgField((r) => r.telemetry?.ash?.selfDmg);
  const avgShGainSnow = avgField((r) => r.telemetry?.snow?.shieldGained);
  const avgShGainAsh = avgField((r) => r.telemetry?.ash?.shieldGained);
  const avgShLostSnow = avgField((r) => r.telemetry?.snow?.shieldLost);
  const avgShLostAsh = avgField((r) => r.telemetry?.ash?.shieldLost);
  if (avgDmgSnow !== null || avgDmgAsh !== null) {
    lines.push(`| Avg damage dealt (snow / ash) | ${fmtAvg(avgDmgSnow)} / ${fmtAvg(avgDmgAsh)} |`);
    lines.push(`| Avg tick/zone damage (snow / ash) | ${fmtAvg(avgTickDmgSnow)} / ${fmtAvg(avgTickDmgAsh)} |`);
    lines.push(`| Avg self damage (snow / ash) | ${fmtAvg(avgSelfDmgSnow)} / ${fmtAvg(avgSelfDmgAsh)} |`);
    lines.push(`| Avg heal done (snow / ash) | ${fmtAvg(avgHealSnow)} / ${fmtAvg(avgHealAsh)} |`);
    lines.push(`| Avg tick/zone heal (snow / ash) | ${fmtAvg(avgTickHealSnow)} / ${fmtAvg(avgTickHealAsh)} |`);
    lines.push(`| Avg shield gained (snow / ash) | ${fmtAvg(avgShGainSnow)} / ${fmtAvg(avgShGainAsh)} |`);
    lines.push(`| Avg shield lost (snow / ash) | ${fmtAvg(avgShLostSnow)} / ${fmtAvg(avgShLostAsh)} |`);
    for (const faction of ['snow', 'ash']) {
      const agg = {};
      for (const r of selected) {
        const ab = r.telemetry?.[faction]?.abilities;
        if (!ab) continue;
        for (const [name, v] of Object.entries(ab)) {
          agg[name] ||= { uses: 0, dmg: 0, heal: 0, shield: 0, kills: 0 };
          agg[name].uses += v.uses || 0;
          agg[name].dmg += v.dmgDealt || 0;
          agg[name].heal += v.healDone || 0;
          agg[name].shield += v.shieldGained || 0;
          agg[name].kills += v.kills || 0;
        }
      }
      const top = Object.entries(agg)
        .sort((a, b) => (b[1].dmg + b[1].heal + b[1].shield) - (a[1].dmg + a[1].heal + a[1].shield))
        .slice(0, 5)
        .map(([n, v]) => `${n}(u=${v.uses},d=${v.dmg.toFixed(1)},h=${v.heal.toFixed(1)},s=${v.shield.toFixed(1)},k=${v.kills})`);
      if (top.length > 0) {
        lines.push(`| Top ${faction} abilities | ${top.join('; ')} |`);
      }
    }
  }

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
  const format = job.format ?? 'classic9';
  const gs = { testMode: false, quiet: true };
  Logic.initGame(gs, format);
  // In self-play bot A opens both games of each seed, switching factions.
  if (job.pair === 'hard-vs-normal-ash-first' || (Object.hasOwn(mirrors, job.pair) && !job.snowIsA)) gs.currentTurn = 'ash';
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
  const telemetry = { snow: emptyTeamTelemetry(), ash: emptyTeamTelemetry() };
  const pillar = pillarTracker();
  const frostShield = pillarTracker('FrostShield');
  const opening = [];
  let endgame = null;
  const recordPolicy = Boolean(job.recordPolicy);
  const policySamples = recordPolicy ? [] : null;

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
    const budget = level === 'module' ? 1000 : resolveBudget(level, gs);
    const start = process.hrtime.bigint();
    const recentHistory = posHistory.slice(-24);
    let picked;
    try {
      const out = spec.kind === 'module'
        ? modules[botIndex].chooseAction(gs, { timeMs: budget, seed: (job.seed * 10007 + plies) >>> 0, rng: rand, history: recentHistory })
        : await (await import('../shared/ai/bot.js')).chooseAction(gs, { level: spec.level, personality: spec.personality, timeMs: budget, seed: (job.seed * 10007 + plies) >>> 0, rng: rand, history: recentHistory });
      picked = out?.action ?? out;
      if (recordPolicy && out?.tree?.root?.children?.length) {
        const sample = buildPolicySample(gs, gs.currentTurn, out);
        if (sample) policySamples.push(sample);
      }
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
    const actorTeam = gs.currentTurn === 'ash' ? 'ash' : 'snow';
    const beforeSnap = snapshotUnits(gs);
    let preSwitchSnap = null;
    const snapHooks = {
      beforeSwitchTurn: (state) => {
        pillar.observe(state);
        frostShield.observe(state);
        preSwitchSnap = snapshotUnits(state);
      }
    };
    let executedAction = picked;
    try {
      Logic.withGameState(gs, () => applyAction(gs, picked, snapHooks));
    } catch {
      illegal++;
      preSwitchSnap = null;
      const fallback = actions[0];
      executedAction = fallback;
      try {
        Logic.withGameState(gs, () => applyAction(gs, fallback, snapHooks));
      } catch {
        emptyPool++;
        return result('draw', plyNum);
      }
    }
    if (plyNum <= 8) opening.push([actorTeam, actionSig(executedAction)]);
    pillar.observe(gs);
    frostShield.observe(gs);
    const afterSnap = snapshotUnits(gs);
    const actionSnap = preSwitchSnap || afterSnap;
    const abilityKey = executedAction?.type === 'ABILITY' ? executedAction?.data?.abilityKey : null;
    const teamTel = telemetry[actorTeam];
    let abTel = null;
    if (abilityKey) {
      abTel = (teamTel.abilities[abilityKey] ||= { uses: 0, dmgDealt: 0, healDone: 0, shieldGained: 0, kills: 0 });
      abTel.uses++;
    }
    // Phase 1: direct action/ability effects (before switchTurn zone ticks)
    for (const [id, pre] of beforeSnap.units.entries()) {
      const post = actionSnap.units.get(id);
      const afterHp = post ? post.hp : 0;
      const delta = afterHp - pre.hp;
      if (delta < 0) {
        const amt = -delta;
        if (pre.team !== actorTeam) {
          teamTel.dmgDealt += amt;
          if (abTel) abTel.dmgDealt += amt;
        } else {
          teamTel.selfDmg += amt;
        }
      } else if (delta > 0) {
        telemetry[pre.team].healDone += delta;
        if (abTel && pre.team === actorTeam) abTel.healDone += delta;
      }
      if (pre.hp > 0 && !post && pre.team !== actorTeam) {
        teamTel.kills++;
        if (abTel) abTel.kills++;
      }
    }
    const actionShieldIds = new Set([...beforeSnap.shields.keys(), ...actionSnap.shields.keys()]);
    for (const id of actionShieldIds) {
      const preSh = beforeSnap.shields.get(id) || 0;
      const postSh = actionSnap.shields.get(id) || 0;
      const shDelta = postSh - preSh;
      if (shDelta === 0) continue;
      const ownerTeam = actionSnap.units.get(id)?.team || beforeSnap.units.get(id)?.team;
      if (!ownerTeam) continue;
      if (shDelta > 0) {
        telemetry[ownerTeam].shieldGained += shDelta;
        if (abTel && ownerTeam === actorTeam) abTel.shieldGained += shDelta;
      } else {
        telemetry[ownerTeam].shieldLost += -shDelta;
      }
    }
    // Phase 2: turn-transition zone/upkeep ticks (never credited to ability or selfDmg)
    if (preSwitchSnap) {
      for (const [id, pre] of preSwitchSnap.units.entries()) {
        const post = afterSnap.units.get(id);
        const afterHp = post ? post.hp : 0;
        const delta = afterHp - pre.hp;
        const opponent = pre.team === 'snow' ? 'ash' : 'snow';
        if (delta < 0) {
          const amt = -delta;
          telemetry[opponent].dmgDealt += amt;
          telemetry[opponent].tickDmg += amt;
        } else if (delta > 0) {
          telemetry[pre.team].healDone += delta;
          telemetry[pre.team].tickHeal += delta;
        }
        if (pre.hp > 0 && !post) {
          telemetry[opponent].kills++;
          telemetry[opponent].tickKills++;
        }
      }
      const tickShieldIds = new Set([...preSwitchSnap.shields.keys(), ...afterSnap.shields.keys()]);
      for (const id of tickShieldIds) {
        const preSh = preSwitchSnap.shields.get(id) || 0;
        const postSh = afterSnap.shields.get(id) || 0;
        const shDelta = postSh - preSh;
        if (shDelta === 0) continue;
        const ownerTeam = afterSnap.units.get(id)?.team || preSwitchSnap.units.get(id)?.team;
        if (!ownerTeam) continue;
        if (shDelta > 0) {
          telemetry[ownerTeam].shieldGained += shDelta;
        } else {
          telemetry[ownerTeam].shieldLost += -shDelta;
        }
      }
    }

    // Track HP thresholds, damage/stagnation plies, and repeated board+turn positions
    const snapshot = computeTeamHp(gs);
    const curHp = snapshot.total;
    if (!endgame && (curHp.snow < startHp.snow / 4 || curHp.ash < startHp.ash / 4)) {
      const survivors = gs.pieces.filter(alive);
      endgame = { ply: plyNum, next: gs.currentTurn, leaderHp: snapshot.leader,
        units: { snow: 0, ash: 0 }, saves: { snow: false, ash: false } };
      for (const p of survivors) {
        endgame.units[p.team]++;
        if (isLeader(p)) endgame.saves[p.team] = saveReady(p, gs);
      }
    }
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
      format,
      seed: job.seed,
      snowIsA: job.snowIsA,
      firstFaction,
      revision: process.env.GITHUB_SHA || undefined,
      opening,
      endgame,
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
      pillar: pillar.summary(gs),
      frostShield: frostShield.summary(gs),
      telemetry: roundTelemetry(telemetry),
      policySamples: recordPolicy ? labelPolicySamples(policySamples, winner || 'draw') : undefined,
      ms: totals,
      illegal,
      overCap,
      overCapMoves,
      emptyPool
    };
  }
}

export function strengthJobs(pairName, games, maxPlies, recordPolicy = false, seedStart = DEFAULT_SEED_START, format = 'classic9') {
  return Array.from({ length: games }, (_, i) => ({
    pair: pairName,
    format,
    seed: seedStart + (Object.hasOwn(mirrors, pairName) ? Math.floor(i / 2) : i),
    snowIsA: i % 2 === 0,
    maxPlies,
    recordPolicy,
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
    format: { type: 'string' },
    games: { type: 'string' },
    workers: { type: 'string' },
    state: { type: 'string' },
    maxPlies: { type: 'string' },
    seedStart: { type: 'string' },
    recordPolicy: { type: 'string' }
  });
  const pairName = cli.pair;
  const format = cli.format || 'classic9';
  const games = intArg(cli.games, NaN, { min: 1, name: 'games' });
  const workers = intArg(cli.workers, 1, { min: 1, name: 'workers' });
  const maxPlies = intArg(cli.maxPlies, DEFAULT_MAX_PLIES, { min: 1, name: 'maxPlies' });
  const seedStart = intArg(cli.seedStart, DEFAULT_SEED_START, { min: 0, name: 'seedStart' });
  const statePath = path.resolve(cli.state || 'strength-state.json');
  const policyPath = cli.recordPolicy ? path.resolve(cli.recordPolicy) : null;
  if (!PAIRS[pairName] || !SUPPORTED_FORMATS.has(format) || !Number.isInteger(games) || games < 1) {
    throw new Error('Use --pair=<supported pair> --games=N [--format=quick|classic9] [--seedStart=42000] [--maxPlies=200] [--workers=K] --state=path.json [--recordPolicy=path.jsonl]');
  }
  const rows = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : [];
  if (!Array.isArray(rows)) throw new Error('State file must contain a JSON array');
  const rowMaxPlies = (r) => r.maxPlies ?? DEFAULT_MAX_PLIES;
  const rowFormat = (r) => r.format;
  const existing = new Set(rows.filter((r) => r.pair === pairName && rowFormat(r) === format && rowMaxPlies(r) === maxPlies).map((r) => `${r.seed}:${r.snowIsA}`));
  const jobs = strengthJobs(pairName, games, maxPlies, Boolean(policyPath), seedStart, format);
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
          if (policyPath && Array.isArray(r.policySamples) && r.policySamples.length > 0) {
            fs.mkdirSync(path.dirname(policyPath), { recursive: true });
            const lines = r.policySamples.map((s) => JSON.stringify(s)).join('\n') + '\n';
            fs.appendFileSync(policyPath, lines);
          }
          delete r.policySamples;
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
    .filter((r) => r.pair === pairName && rowFormat(r) === format && rowMaxPlies(r) === maxPlies && requested.has(`${r.seed}:${r.snowIsA}`))
    .sort((x, y) => x.seed - y.seed);
  console.log(summarizeRows(selected, { pairName, requestedGames: games, maxPlies, format }));
}
