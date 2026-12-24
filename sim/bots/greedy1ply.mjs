/**
 * sim/bots/greedy1ply.mjs
 * 1-ply greedy baseline bot using EHP + Leader HP difference.
 * Implements BOT INTERFACE:
 *   chooseAction(gs, opts) -> { action, info: { ms, iterations, note? } }
 */

import * as Logic from '../../shared/logic.js';
import { cloneForSearch, legalActions, applyAction, isTerminal } from '../../shared/ai/engine.js';
import { getEffectiveDefense } from '../../shared/utils.js';

const alive = (p) => p && (typeof p.currentHp !== 'number' || p.currentHp > 0);
const isLeader = (p) =>
  Boolean(p && (p.isLeader === true || (typeof p.key === 'string' && (p.key.includes('Lord') || p.key.includes('Tyrant')))));

function seededRng(seed) {
  let a = (seed ?? 1) >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function evalEhp(gs, ourTeam) {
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
    const def = getEffectiveDefense(p, gs);
    const ehp = hp * (def + 6) / 6;
    if (p.team === ourTeam) {
      ourSum += ehp;
      if (isLeader(p)) ourLeaderHp += hp;
    } else {
      enemySum += ehp;
      if (isLeader(p)) enemyLeaderHp += hp;
    }
  }
  return (ourSum - enemySum) + (ourLeaderHp - enemyLeaderHp);
}

export function chooseAction(gs, opts = {}) {
  const t0 = Number(process.hrtime.bigint()) / 1e6;
  const acts = legalActions(gs);
  if (!acts || acts.length === 0) {
    return { action: null, info: { ms: Number(process.hrtime.bigint()) / 1e6 - t0, iterations: 0, note: 'no-legal-actions' } };
  }
  const rng = opts.rng || seededRng(opts.seed ?? 1);
  const side = gs.currentTurn;
  const timeMs = typeof opts.timeMs === 'number' ? opts.timeMs : Infinity;
  const deadline = t0 + timeMs;

  let bestScore = -Infinity;
  const ties = [];
  let iterations = 0;
  for (let i = 0; i < acts.length; i++) {
    if (i > 0 && Number(process.hrtime.bigint()) / 1e6 >= deadline) break;
    const a = acts[i];
    const clone = cloneForSearch(gs);
    try {
      Logic.withGameState(clone, () => applyAction(clone, a));
    } catch {
      continue;
    }
    iterations++;
    const sc = evalEhp(clone, side);
    if (sc > bestScore + 1e-9) {
      bestScore = sc;
      ties.length = 0;
      ties.push(a);
    } else if (Math.abs(sc - bestScore) <= 1e-9) {
      ties.push(a);
    }
  }
  const action = ties.length === 0 ? acts[0] : ties[Math.floor(rng() * ties.length)];
  return {
    action,
    info: { ms: Number(process.hrtime.bigint()) / 1e6 - t0, iterations }
  };
}
