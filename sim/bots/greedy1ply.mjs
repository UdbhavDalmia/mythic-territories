/**
 * sim/bots/greedy1ply.mjs
 * 1-ply greedy baseline bot using EHP + Leader HP difference.
 */

import * as Logic from '../../shared/logic.js';
import { cloneForSearch, applyAction, isTerminal } from '../../shared/ai/engine.js';
import { getEffectiveDefense } from '../../shared/utils.js';

const alive = (p) => p && (typeof p.currentHp !== 'number' || p.currentHp > 0);
const isLeader = (p) =>
  Boolean(p && (p.isLeader === true || (typeof p.key === 'string' && (p.key.includes('Lord') || p.key.includes('Tyrant')))));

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

export function chooseAction(gs, legalActions, opts = {}) {
  if (!legalActions || legalActions.length === 0) return null;
  const rng = opts.rng || Math.random;
  const side = gs.currentTurn;
  const deadline = opts.deadlineMs ? Date.now() + opts.deadlineMs : Infinity;

  let bestScore = -Infinity;
  const ties = [];
  for (let i = 0; i < legalActions.length; i++) {
    if (i > 0 && Date.now() >= deadline) break;
    const a = legalActions[i];
    const clone = cloneForSearch(gs);
    try {
      Logic.withGameState(clone, () => applyAction(clone, a));
    } catch {
      continue;
    }
    const sc = evalEhp(clone, side);
    if (sc > bestScore + 1e-9) {
      bestScore = sc;
      ties.length = 0;
      ties.push(a);
    } else if (Math.abs(sc - bestScore) <= 1e-9) {
      ties.push(a);
    }
  }
  if (ties.length === 0) return legalActions[0];
  return ties[Math.floor(rng() * ties.length)];
}
