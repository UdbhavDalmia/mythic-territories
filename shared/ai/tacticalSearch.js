/**
 * shared/ai/tacticalSearch.js
 *
 * Lightweight, bounded iterative-deepening Negamax + Alpha-Beta tactical search
 * over forcing moves only (kills, Leader threats, heavy damage, defenses).
 * Runs right after 1-ply win/defense shortcuts in MCTS, strictly capped at
 * Math.min(45, Math.floor(timeMs * 0.04)) ms.
 */

import { cloneForSearch, legalActions, applyAction, isTerminal } from './engine.js';
import { actionSig, candidates as scoreCandidates } from './candidates.js';
import { evaluate } from './evaluate.js';
import { zobristStateKey, nowMs, findLeader, alive as alivePiece, isLeader as isLeaderPiece } from './helpers.js';

const REPLY_CAP = 6;
const MAX_TACTICAL_TT = 4096;
const WIN_SCORE = 1000;
const FORCED_WIN_THRESHOLD = 900;

function toTtScore(score, ply) {
  if (score >= FORCED_WIN_THRESHOLD) return score + ply;
  if (score <= -FORCED_WIN_THRESHOLD) return score - ply;
  return score;
}

function fromTtScore(score, ply) {
  if (score >= FORCED_WIN_THRESHOLD) return score - ply;
  if (score <= -FORCED_WIN_THRESHOLD) return score + ply;
  return score;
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
  const leader = findLeader(gs.pieces, team);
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
  const snowL = findLeader(pieces, 'snow');
  const ashL = findLeader(pieces, 'ash');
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
  return forcingMoves(state, side, maxForcing, false);
}

// Only internal probes use copy-on-write. Returned public states must allow
// arbitrary caller mutations without affecting the original or their siblings.
function forcingMoves(state, side, maxForcing, shareAbilities, deadline = Infinity) {
  const raw = legalActions(state).filter((a) => a && a.type !== 'SWITCH_TURN');
  if (raw.length === 0) return [];
  const opp = side === 'snow' ? 'ash' : 'snow';
  const myLeader = findLeader(state.pieces, side);
  const oppLeader = findLeader(state.pieces, opp);
  const underThreat = isLeaderUnderThreat(state, side);
  const oppHpBefore = teamHpSum(state, opp);
  const oppLeaderHpBefore = oppLeader ? oppLeader.currentHp : 0;

  // Equal spell scores let the first caster exhaust every probe. Rank
  // legal targets by expected effects before spending simulation time.
  const abilities = raw.filter(a => a.type === 'ABILITY');
  const ranked = abilities.length > 1
    ? scoreCandidates(state, abilities, { raw: true })
    : abilities.map(action => ({ action, mustKeep: false, score: 0 }));
  if (nowMs() >= deadline) return null;
  const candidates = ranked.map(({ action, mustKeep, score }) => ({
    action, pre: mustKeep ? 110 : 40 + Math.min(55, Math.max(0, score * 5))
  }));
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    let pre = 0;
    if (a.type === 'MOVE' && a.data) {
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
          pre = 75;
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
  const enemyCount = state.pieces.filter(p => p.team === opp && alivePiece(p)).length;

  for (let i = 0; i < probeCap; i++) {
    if (nowMs() >= deadline) return null;
    const a = candidates[i].action;
    const c = cloneForSearch(state, shareAbilities);
    try {
      if (!applyAction(c, a).applied) continue;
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
    const oppLeaderAfter = findLeader(c.pieces, opp);
    const oppLeaderDmg = oppLeaderHpBefore - (oppLeaderAfter ? oppLeaderAfter.currentHp : 0);
    const oppDmg = oppHpBefore - teamHpSum(c, opp);
    let remaining = 0;
    for (const p of c.pieces) if (p.team === opp && alivePiece(p)) remaining++;
    const killedEnemy = remaining < enemyCount;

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
  const moves = scored.slice(0, maxForcing);
  // A selective reply set cannot prove that every defense loses.
  if (shareAbilities) moves.complete = moves.length === raw.length;
  return moves;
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
  const budgetMs = Math.min(45, Math.floor(timeMs * 0.04));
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

    const ttKey = zobristStateKey(state);
    const origAlpha = alpha;
    const entry = tt.get(ttKey);
    if (entry && entry.depth >= depth) {
      const ttScore = fromTtScore(entry.score, ply);
      if (entry.flag === 'EXACT') return ttScore;
      if (entry.flag === 'LOWER' && ttScore > alpha) alpha = ttScore;
      else if (entry.flag === 'UPPER' && ttScore < beta) beta = ttScore;
      if (alpha >= beta) return ttScore;
    }

    const maxF = ply >= 4 ? 4 : REPLY_CAP;
    const forcing = forcingMoves(state, side, maxF, true, deadline);
    if (!forcing || nowMs() >= deadline) {
      aborted = true;
      return 0;
    }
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
    const clamped = !forcing.complete && bestScore <= -FORCED_WIN_THRESHOLD;
    if (clamped) bestScore = -0.99;
    // Skip caching clamped LOWER/EXACT bounds so an incomplete forcing search
    // never stores a bogus non-losing bound at -0.99.
    if (!clamped || flag === 'UPPER') {
      ttPut(tt, ttKey, { depth, score: toTtScore(bestScore, ply), flag, bestSig });
    }
    return bestScore;
  }

  let rootForcing = forcingMoves(rootState, rootSide, 6, true, deadline);
  if (opts.winsOnly && rootForcing?.length) {
    // A defender with more legal replies than the first-ply cap cannot
    // yield a proven loss at any depth. Skip only when no blunder scores
    // are requested. Terminals and same-side continuations still qualify.
    rootForcing = rootForcing.filter(({ state }) => {
      if (isTerminal(state).over || state.currentTurn === rootSide) return true;
      if (nowMs() >= deadline) return false;
      // SWITCH_TURN only appears as a singleton in legalActions.
      return legalActions(state).length <= REPLY_CAP;
    });
  }
  if (!rootForcing?.length) {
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
