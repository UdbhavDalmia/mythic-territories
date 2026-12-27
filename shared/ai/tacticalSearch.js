/**
 * shared/ai/tacticalSearch.js
 *
 * Lightweight, bounded iterative-deepening Negamax + Alpha-Beta tactical search
 * over forcing moves only (kills, Leader threats, heavy damage, defenses).
 * Runs right after 1-ply win/defense shortcuts in MCTS, strictly capped at
 * Math.min(120, Math.floor(timeMs * 0.06)) ms.
 */

import { cloneForSearch, legalActions, applyAction, isTerminal } from './engine.js';
import { actionSig } from './candidates.js';
import { evaluate } from './evaluate.js';
import { fullStateKey, nowMs, alive as alivePiece, isLeader as isLeaderPiece } from './helpers.js';

const MAX_TACTICAL_TT = 4096;
const WIN_SCORE = 1000;
const FORCED_WIN_THRESHOLD = 900;

function findLeader(gs, team) {
  const pieces = gs.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (alivePiece(p) && p.team === team && isLeaderPiece(p)) return p;
  }
  return null;
}

function teamMaxHp(p) {
  return (typeof p.maxHp === 'number' && p.maxHp > 0) ? p.maxHp : ((typeof p.hp === 'number' && p.hp > 0) ? p.hp : 0);
}

function teamHpSum(gs, team) {
  const pieces = gs.pieces || [];
  let sum = 0;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (alivePiece(p) && p.team === team) sum += (p.currentHp || 0);
  }
  return sum;
}

function pieceById(gs, id) {
  const pieces = gs.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p && p.id === id) return p;
  }
  return null;
}

function isLeaderUnderThreat(gs, team) {
  const leader = findLeader(gs, team);
  if (!leader) return false;
  const maxHp = teamMaxHp(leader);
  if (maxHp > 0 && leader.currentHp <= maxHp * 0.5) return true;
  const opp = team === 'snow' ? 'ash' : 'snow';
  const pieces = gs.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!alivePiece(p) || p.team !== opp) continue;
    const range = typeof p.range === 'number' ? p.range : 1.5;
    const agi = typeof p.agility === 'number' ? p.agility : 1.5;
    if (Math.hypot(p.row - leader.row, p.col - leader.col) <= Math.max(range, agi) + 1.5) return true;
  }
  return false;
}

/**
 * Fast gate: skip tactical search on calm full-HP openings where no unit is near
 * either Leader and no piece is injured/killable.
 */
function hasTacticalTension(gs) {
  const pieces = gs.pieces || [];
  const snowL = findLeader(gs, 'snow');
  const ashL = findLeader(gs, 'ash');
  if (!snowL || !ashL) return true;
  if (snowL.currentHp <= 6 || ashL.currentHp <= 6) return true;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!alivePiece(p)) continue;
    const oppL = p.team === 'snow' ? ashL : snowL;
    const range = typeof p.range === 'number' ? p.range : 1.5;
    const agi = typeof p.agility === 'number' ? p.agility : 1.5;
    if (Math.hypot(p.row - oppL.row, p.col - oppL.col) <= Math.max(range, agi) + 0.5) return true;
  }
  return false;
}

function ttPut(tt, key, entry) {
  if (tt.size >= MAX_TACTICAL_TT) {
    const oldest = tt.keys().next().value;
    if (oldest !== undefined) tt.delete(oldest);
  }
  tt.set(key, entry);
}

/**
 * Returns up to `maxForcing` tactical actions sorted highest impact first.
 */
export function getForcingMoves(state, side, maxForcing = 6) {
  const raw = legalActions(state).filter((a) => a && a.type !== 'SWITCH_TURN');
  if (raw.length === 0) return [];
  const opp = side === 'snow' ? 'ash' : 'snow';
  const myLeader = findLeader(state, side);
  const oppLeader = findLeader(state, opp);
  const underThreat = isLeaderUnderThreat(state, side);
  const oppHpBefore = teamHpSum(state, opp);
  const oppLeaderHpBefore = oppLeader ? oppLeader.currentHp : 0;

  // Quick geometric pre-score so we only simulate promising tactical candidates
  const candidates = [];
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    let pre = 0;
    if (a.type === 'ABILITY') {
      pre = 60;
    } else if (a.type === 'MOVE' && a.data) {
      const mover = pieceById(state, a.data.pieceId);
      const pieces = state.pieces || [];
      let attacksEnemy = false;
      let attacksLeader = false;
      for (let j = 0; j < pieces.length; j++) {
        const other = pieces[j];
        if (!alivePiece(other) || other.team === side) continue;
        if (Math.hypot(other.col - a.data.c, other.row - a.data.r) < 0.7) {
          attacksEnemy = true;
          if (isLeaderPiece(other)) attacksLeader = true;
          break;
        }
      }
      if (attacksLeader) pre = 100;
      else if (attacksEnemy) pre = 70;
      else if (underThreat && myLeader) {
        if (mover && isLeaderPiece(mover)) {
          // Leader escape: reward moving away from enemies
          pre = 35;
        } else if (Math.hypot(a.data.r - myLeader.row, a.data.c - myLeader.col) <= 2.2) {
          // Potential block/screen near threatened leader
          pre = 25;
        }
      } else if (oppLeader && Math.hypot(a.data.r - oppLeader.row, a.data.c - oppLeader.col) <= 2.0) {
        pre = 15;
      }
    }
    if (pre > 0) candidates.push({ action: a, pre });
  }

  candidates.sort((a, b) => b.pre - a.pre);
  const probeCap = Math.min(candidates.length, 16);
  const scored = [];

  for (let i = 0; i < probeCap; i++) {
    const a = candidates[i].action;
    const c = cloneForSearch(state);
    try {
      applyAction(c, a);
    } catch {
      continue;
    }
    const term = isTerminal(c);
    if (term.over && term.winner === side) {
      scored.push({ action: a, score: 10000, state: c });
      continue;
    }
    if (term.over && term.winner === opp) {
      // Skip immediate self-mate in forcing list unless nothing else exists
      continue;
    }
    const oppLeaderAfter = findLeader(c, opp);
    const oppLeaderDmg = oppLeaderHpBefore - (oppLeaderAfter ? oppLeaderAfter.currentHp : 0);
    const oppDmg = oppHpBefore - teamHpSum(c, opp);
    const killedEnemy = (c.pieces || []).filter((p) => p && p.team === opp && !alivePiece(p)).length >
      (state.pieces || []).filter((p) => p && p.team === opp && !alivePiece(p)).length;

    let impact = 0;
    if (oppLeaderDmg > 0) impact += 500 + oppLeaderDmg * 50;
    if (killedEnemy) impact += 400;
    if (oppDmg >= 2) impact += 200 + oppDmg * 30;
    else if (oppDmg > 0 && (a.type === 'ABILITY' || candidates[i].pre >= 70)) impact += 80 + oppDmg * 20;
    else if (underThreat && candidates[i].pre >= 25) impact += 60 + candidates[i].pre;

    if (impact > 0) {
      scored.push({ action: a, score: impact, state: c });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxForcing);
}

/**
 * Runs iterative-deepening Negamax + Alpha-Beta over forcing moves.
 *
 * @returns {{
 *   forcedWin: { action: object, depth: number } | null,
 *   blunders: Set<string>,
 *   bestSurvival: object | null,
 *   stats: { tacticalMs: number, tacticalDepth: number, tacticalNodes: number, forcedWinFound: boolean, blundersPruned: number }
 * }}
 */
export function runTacticalSearch(rootState, opts = {}) {
  const t0 = nowMs();
  const timeMs = typeof opts.timeMs === 'number' ? opts.timeMs : 1000;
  const budgetMs = Math.min(120, Math.floor(timeMs * 0.06));
  const deadline = t0 + budgetMs;
  const rootSide = opts.team || rootState.currentTurn || 'snow';
  const profile = opts.profile || 'balanced';

  const emptyStats = (ms = 0) => ({
    tacticalMs: Math.round(ms),
    tacticalDepth: 0,
    tacticalNodes: 0,
    forcedWinFound: false,
    blundersPruned: 0
  });

  if (budgetMs <= 0 || !hasTacticalTension(rootState)) {
    return { forcedWin: null, blunders: new Set(), bestSurvival: null, stats: emptyStats(nowMs() - t0) };
  }

  const tt = new Map();
  let nodes = 0;
  let aborted = false;

  function negamax(state, depth, ply, alpha, beta, side) {
    if (nowMs() >= deadline) {
      aborted = true;
      return 0;
    }
    nodes++;

    const term = isTerminal(state);
    if (term.over) {
      if (!term.winner) return 0;
      return term.winner === side ? (WIN_SCORE - ply) : (-WIN_SCORE + ply);
    }

    if (depth <= 0) {
      return evaluate(state, side, profile);
    }

    const ttKey = fullStateKey(state);
    const origAlpha = alpha;
    const entry = tt.get(ttKey);
    if (entry && entry.depth >= depth) {
      if (entry.flag === 'EXACT') return entry.score;
      if (entry.flag === 'LOWER' && entry.score > alpha) alpha = entry.score;
      else if (entry.flag === 'UPPER' && entry.score < beta) beta = entry.score;
      if (alpha >= beta) return entry.score;
    }

    const maxF = ply >= 4 ? 4 : 6;
    const forcing = getForcingMoves(state, side, maxF);
    if (forcing.length === 0) {
      return evaluate(state, side, profile);
    }

    // Move ordering: promote TT best move
    if (entry && entry.bestSig && forcing.length > 1) {
      for (let i = 1; i < forcing.length; i++) {
        if (actionSig(forcing[i].action) === entry.bestSig) {
          const [it] = forcing.splice(i, 1);
          forcing.unshift(it);
          break;
        }
      }
    }

    let bestScore = -Infinity;
    let bestSig = null;

    for (let i = 0; i < forcing.length; i++) {
      const m = forcing[i];
      const nextState = m.state;
      const nextSide = nextState.currentTurn;
      const raw = negamax(nextState, depth - 1, ply + 1, nextSide === side ? alpha : -beta, nextSide === side ? beta : -alpha, nextSide);
      if (aborted) return 0;
      const score = nextSide === side ? raw : -raw;
      if (score > bestScore) {
        bestScore = score;
        bestSig = actionSig(m.action);
      }
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }

    const flag = bestScore <= origAlpha ? 'UPPER' : (bestScore >= beta ? 'LOWER' : 'EXACT');
    ttPut(tt, ttKey, { depth, score: bestScore, flag, bestSig });
    return bestScore;
  }

  const rootForcing = getForcingMoves(rootState, rootSide, 6);
  if (rootForcing.length === 0) {
    tt.clear();
    return { forcedWin: null, blunders: new Set(), bestSurvival: null, stats: emptyStats(nowMs() - t0) };
  }

  let completedDepth = 0;
  let forcedWin = null;
  let lastScores = new Map();

  for (let d = 2; d <= 6; d++) {
    if (nowMs() >= deadline) break;
    aborted = false;
    const depthScores = new Map();
    let depthForcedWin = null;

    for (let i = 0; i < rootForcing.length; i++) {
      const m = rootForcing[i];
      const nextState = m.state;
      const term = isTerminal(nextState);
      let score;
      if (term.over) {
        score = !term.winner ? 0 : (term.winner === rootSide ? (WIN_SCORE - 1) : (-WIN_SCORE + 1));
      } else {
        const nextSide = nextState.currentTurn;
        const raw = negamax(nextState, d - 1, 1, -WIN_SCORE * 2, WIN_SCORE * 2, nextSide);
        if (aborted) break;
        score = nextSide === rootSide ? raw : -raw;
      }
      const sig = actionSig(m.action);
      depthScores.set(sig, { action: m.action, score });
      if (score >= FORCED_WIN_THRESHOLD && (!depthForcedWin || score > depthForcedWin.score)) {
        depthForcedWin = { action: m.action, depth: d, score };
      }
    }

    if (aborted) break;
    completedDepth = d;
    lastScores = depthScores;
    if (depthForcedWin) {
      forcedWin = { action: depthForcedWin.action, depth: depthForcedWin.depth };
      break;
    }
  }

  const blunders = new Set();
  let bestSurvival = null;
  let bestSurvivalScore = -Infinity;
  for (const [sig, entry] of lastScores.entries()) {
    if (entry.score <= -FORCED_WIN_THRESHOLD) {
      blunders.add(sig);
    }
    if (entry.score > bestSurvivalScore) {
      bestSurvivalScore = entry.score;
      bestSurvival = entry.action;
    }
  }

  tt.clear();
  return {
    forcedWin,
    blunders,
    bestSurvival,
    stats: {
      tacticalMs: Math.round(nowMs() - t0),
      tacticalDepth: completedDepth,
      tacticalNodes: nodes,
      forcedWinFound: Boolean(forcedWin),
      blundersPruned: blunders.size
    }
  };
}
