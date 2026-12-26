/**
 * shared/ai/mcts.js
 *
 * Pure, deterministic, browser/Web-Worker-safe MCTS core for Mythic Territories.
 * Uses only engine.js, candidates.js, and evaluate.js (no Math.random, no mutation of gs).
 *
 * Exports:
 *   search(gs, opts) -> { action, stats: { iterations, nodes, depthAvg, rootValue, top } }
 */

import { cloneForSearch, legalActions, applyAction, isTerminal } from './engine.js';
import { candidates, actionSig } from './candidates.js';
import { evaluate } from './evaluate.js';

const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

export function boardSig(gs) {
  let s = `${gs.currentTurn}|${gs.turnCount || 0}|${gs.pendingAscension ? `${gs.pendingAscension.team}:${gs.pendingAscension.sacrificedPieceId}` : 0}|${gs.pendingHitAndRun ? `${gs.pendingHitAndRun.pieceId}:${gs.pendingHitAndRun.maxDist}` : 0}|${gs.gameOver ? 1 : 0}|${gs.shrineIsOverloaded ? 1 : 0}:${gs.shrineChargeLevel || 0}:${gs.trappedPiece ?? ''}`;
  const pieces = gs.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p) s += `;${p.id}:${p.row},${p.col},${p.currentHp},${p.ability?.cooldown || 0},${p.secondaryAbilityCooldown || 0},${p.rootedFor || 0},${p.stuck || 0},${p.isVeteran ? 1 : 0},${p.isCounterStance ? 1 : 0},${p.heat || 0}`;
  }
  if (gs.glacialWalls?.length) s += `|w:${gs.glacialWalls.length}`;
  if (gs.shields?.length) s += `|s:${gs.shields.map((sh) => `${sh.pieceId}:${sh.hp ?? 1}`).join(',')}`;
  if (gs.debuffs?.length) s += `|d:${gs.debuffs.length}`;
  if (gs.temporaryBoosts?.length) s += `|b:${gs.temporaryBoosts.length}`;
  if (gs.moltenTethers?.length) s += `|mt:${gs.moltenTethers.length}`;
  if (gs.fateLinks?.length) s += `|fl:${gs.fateLinks.length}`;
  return s;
}

function isEffectiveOnClone(gs, action) {
  const c = cloneForSearch(gs);
  const before = boardSig(c);
  try {
    const res = applyAction(c, action);
    return boardSig(c) !== before || Boolean(res.turnEnded || res.ascensionPending || res.gameOver);
  } catch {
    return false;
  }
}

function terminalValue(term, side) {
  if (!term.winner) return 0;
  return term.winner === side ? 1 : -1;
}

function normalizePriors(list) {
  if (list.length === 0) return [];
  // Sharpen priors slightly (exponent 1.5) so MCTS concentrates visits on
  // stronger tactical candidates instead of spreading evenly across shuffles.
  const weights = new Float64Array(list.length);
  let sum = 0;
  for (let i = 0; i < list.length; i++) {
    const p = list[i].prior;
    const w = (typeof p === 'number' && Number.isFinite(p) && p > 0) ? Math.pow(p, 1.5) : 0;
    weights[i] = w;
    sum += w;
  }
  if (sum <= 0) {
    const u = 1 / list.length;
    return list.map((x) => ({ action: x.action, prior: u }));
  }
  return list.map((x, i) => ({
    action: x.action,
    prior: weights[i] / sum
  }));
}

function filterNonSwitch(acts) {
  const non = acts.filter((a) => a && a.type !== 'SWITCH_TURN');
  return non.length > 0 ? non : acts;
}

const alivePiece = (p) => p && (typeof p.currentHp !== 'number' || p.currentHp > 0);
const isLeaderPiece = (p) =>
  Boolean(p && (p.isLeader === true || (typeof p.key === 'string' && (p.key.includes('Lord') || p.key.includes('Tyrant')))));

function findLeader(gs, team) {
  const pieces = gs.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (alivePiece(p) && p.team === team && isLeaderPiece(p)) return p;
  }
  return null;
}

/**
 * Fast pre-check: can `attackerTeam` plausibly threaten `defenderTeam`'s Leader
 * on this turn (either a unit is close enough or a territory/shrine win is near)?
 */
function canThreatenWinInOne(gs, attackerTeam) {
  const defTeam = attackerTeam === 'snow' ? 'ash' : 'snow';
  const defLeader = findLeader(gs, defTeam);
  if (!defLeader) return true;
  const pieces = gs.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!alivePiece(p) || p.team !== attackerTeam) continue;
    const range = typeof p.range === 'number' ? p.range : 1.5;
    const agi = typeof p.agility === 'number' ? p.agility : 1.5;
    const reach = Math.max(range, agi) + 1.5;
    if (Math.hypot(p.row - defLeader.row, p.col - defLeader.col) <= reach) return true;
  }
  // Fast reach pre-check (territory does not win the game)
  return false;
}

function enemyHasWinInOne(gs, rootSide) {
  const opp = rootSide === 'snow' ? 'ash' : 'snow';
  if (!canThreatenWinInOne(gs, opp)) return false;
  const probe = cloneForSearch(gs);
  probe.currentTurn = opp;
  const oppLeaderTarget = findLeader(probe, rootSide);
  const oppActs = filterNonSwitch(legalActions(probe));
  for (let i = 0; i < oppActs.length; i++) {
    const a = oppActs[i];
    // For MOVE actions, only simulate moves near the target Leader
    if (a.type === 'MOVE' && oppLeaderTarget) {
      if (Math.hypot(a.data.r - oppLeaderTarget.row, a.data.c - oppLeaderTarget.col) > 1.2) continue;
    }
    const c = cloneForSearch(probe);
    try {
      applyAction(c, a);
    } catch {
      continue;
    }
    const term = isTerminal(c);
    if (term.over && term.winner === opp) return true;
  }
  return false;
}

function createNode(state, action, prior, parent, profile) {
  const term = isTerminal(state);
  return {
    state,
    sig: boardSig(state),
    side: state.currentTurn,
    action,
    prior,
    parent,
    visits: 0,
    valueSum: 0,
    children: [],
    ranked: null,
    expandedCount: 0,
    terminal: term.over ? term : null,
    profile
  };
}

function tryReuseSubtree(prevTree, targetSig, rootSide, profile) {
  const prevRoot = prevTree?.root;
  if (!prevRoot || prevRoot.profile !== profile) return null;
  if (prevRoot.sig === targetSig && prevRoot.side === rootSide && !prevRoot.terminal) {
    prevRoot.parent = null;
    return prevRoot;
  }
  const c1 = prevRoot.children || [];
  for (let i = 0; i < c1.length; i++) {
    const ch = c1[i];
    if (ch.sig === targetSig && ch.side === rootSide && !ch.terminal) {
      ch.parent = null;
      return ch;
    }
    const c2 = ch.children || [];
    for (let j = 0; j < c2.length; j++) {
      const gc = c2[j];
      if (gc.sig === targetSig && gc.side === rootSide && !gc.terminal) {
        gc.parent = null;
        return gc;
      }
    }
  }
  return null;
}

function ensureRanked(node) {
  if (node.ranked !== null) return node.ranked;
  const rawActs = filterNonSwitch(legalActions(node.state));
  if (rawActs.length === 0) {
    node.ranked = [];
    return node.ranked;
  }
  const scored = candidates(node.state, rawActs, { maxKeep: Math.min(rawActs.length, 16), minKeep: Math.min(rawActs.length, 8) });
  node.ranked = normalizePriors(scored);
  return node.ranked;
}

function targetChildrenCount(node, w0, k, alpha) {
  const ranked = ensureRanked(node);
  if (ranked.length === 0) return 0;
  const limit = Math.max(w0, Math.floor(w0 + k * Math.pow(node.visits, alpha)));
  return Math.min(ranked.length, limit);
}

function selectChild(node, cPuct) {
  const children = node.children;
  let best = children[0];
  let bestScore = -Infinity;
  const sqrtN = Math.sqrt(Math.max(1, node.visits));
  for (let i = 0; i < children.length; i++) {
    const ch = children[i];
    const qRaw = ch.visits > 0 ? ch.valueSum / ch.visits : 0;
    const q = ch.side === node.side ? qRaw : -qRaw;
    const u = cPuct * ch.prior * sqrtN / (1 + ch.visits);
    const score = q + u;
    if (score > bestScore) {
      bestScore = score;
      best = ch;
    }
  }
  return best;
}

function expandOne(node, profile) {
  const ranked = ensureRanked(node);
  if (node.expandedCount >= ranked.length) return null;
  const item = ranked[node.expandedCount++];
  const nextState = cloneForSearch(node.state);
  try {
    const res = applyAction(nextState, item.action);
    if (!res || res.corrupt || (!res.applied && !res.turnEnded && !res.ascensionPending && !res.gameOver)) {
      return null;
    }
  } catch {
    return null;
  }
  const child = createNode(nextState, item.action, item.prior, node, profile);
  node.children.push(child);
  return child;
}

function backpropagate(node, leafSide, leafValue) {
  let curr = node;
  while (curr !== null) {
    curr.visits += 1;
    curr.valueSum += curr.side === leafSide ? leafValue : -leafValue;
    curr = curr.parent;
  }
}

export function search(gs, opts = {}) {
  const t0 = nowMs();
  const rootState = cloneForSearch(gs);
  const rootSide = opts.team || rootState.currentTurn || 'snow';
  const profile = opts.profile || 'balanced';
  const timeMs = typeof opts.timeMs === 'number' ? opts.timeMs : 1000;
  const maxIterations = typeof opts.maxIterations === 'number' ? opts.maxIterations : Infinity;
  const cPuct = typeof opts.cPuct === 'number' ? opts.cPuct : 1.4;
  const widening = opts.widening || {};
  const w0 = typeof widening.w0 === 'number' ? widening.w0 : 4;
  const widenK = typeof widening.k === 'number' ? widening.k : 2;
  const widenAlpha = typeof widening.alpha === 'number' ? widening.alpha : 0.5;
  const leafMode = opts.leafMode || 'static';
  const rolloutFn = typeof opts.rollout === 'function' ? opts.rollout : null;

  const rootTerm = isTerminal(rootState);
  if (rootTerm.over) {
    return {
      action: null,
      stats: { iterations: 0, nodes: 1, depthAvg: 0, rootValue: terminalValue(rootTerm, rootSide), top: [] }
    };
  }

  const allLegal = legalActions(rootState);
  if (allLegal.length === 0) {
    return {
      action: null,
      stats: { iterations: 0, nodes: 1, depthAvg: 0, rootValue: 0, top: [] }
    };
  }
  const legalNonSwitch = filterNonSwitch(allLegal);
  const legalSigs = new Set(legalNonSwitch.map((a) => actionSig(a)));

  // Shortcut 1: win-in-one (guarded by fast reach/territory pre-check)
  const oppSide = rootSide === 'snow' ? 'ash' : 'snow';
  const oppLeader = findLeader(rootState, oppSide);
  if (canThreatenWinInOne(rootState, rootSide)) {
    for (let i = 0; i < legalNonSwitch.length; i++) {
      const a = legalNonSwitch[i];
      if (a.type === 'MOVE' && oppLeader) {
        if (Math.hypot(a.data.r - oppLeader.row, a.data.c - oppLeader.col) > 1.2) continue;
      }
      const c = cloneForSearch(rootState);
      try {
        applyAction(c, a);
      } catch {
        continue;
      }
      const term = isTerminal(c);
      if (term.over && term.winner === rootSide) {
        return {
          action: a,
          stats: {
            iterations: 1,
            nodes: 2,
            depthAvg: 1,
            rootValue: 1,
            top: [{ action: a, visits: 1, value: 1 }]
          }
        };
      }
    }
  }

  // Shortcut 2: forced defense against enemy win-in-one (time-bounded)
  let rootCandidatesInput = legalNonSwitch;
  if (enemyHasWinInOne(rootState, rootSide)) {
    const safe = [];
    for (let i = 0; i < legalNonSwitch.length; i++) {
      if ((i & 7) === 0 && (nowMs() - t0) >= timeMs * 0.6) break;
      const a = legalNonSwitch[i];
      const c = cloneForSearch(rootState);
      try {
        applyAction(c, a);
      } catch {
        continue;
      }
      if (isTerminal(c).over) {
        if (isTerminal(c).winner === rootSide) safe.push(a);
        continue;
      }
      if (!enemyHasWinInOne(c, rootSide)) {
        safe.push(a);
      }
    }
    if (safe.length > 0) {
      rootCandidatesInput = safe;
    }
  }

  const rootSig = boardSig(rootState);
  const forcedDefense = rootCandidatesInput !== legalNonSwitch;
  const reused = (!forcedDefense && opts.prevTree)
    ? tryReuseSubtree(opts.prevTree, rootSig, rootSide, profile)
    : null;
  const root = reused || createNode(rootState, null, 1, null, profile);
  if (!reused) {
    root.ranked = normalizePriors(
      candidates(rootState, rootCandidatesInput, {
        maxKeep: rootCandidatesInput.length,
        minKeep: rootCandidatesInput.length
      })
    );
    if (root.ranked.length === 0 && rootCandidatesInput.length > 0) {
      const msg = `MCTS root candidate pool unexpectedly empty (legal=${rootCandidatesInput.length})`;
      if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') {
        throw new Error(msg);
      }
      if (typeof console !== 'undefined' && console.warn) console.warn(msg);
      root.ranked = normalizePriors(rootCandidatesInput.map((a) => ({ action: a, prior: 1 })));
    }
  }

  let nodes = reused ? Math.max(1, reused.visits) : 1;
  let iterations = 0;
  let depthSum = 0;

  while (iterations < maxIterations) {
    if (iterations > 0 && (iterations & 3) === 0 && (nowMs() - t0) >= timeMs) {
      break;
    }

    let node = root;
    let depth = 0;

    // Selection
    while (!node.terminal) {
      const target = targetChildrenCount(node, w0, widenK, widenAlpha);
      if (node.children.length < target && node.expandedCount < ensureRanked(node).length) {
        break;
      }
      if (node.children.length === 0) break;
      node = selectChild(node, cPuct);
      depth++;
    }

    // Expansion + Evaluation
    let leaf = node;
    if (!node.terminal && node.expandedCount < ensureRanked(node).length) {
      const child = expandOne(node, profile);
      if (child) {
        nodes++;
        depth++;
        leaf = child;
      }
    }

    let leafVal;
    if (leaf.terminal) {
      leafVal = terminalValue(leaf.terminal, leaf.side);
    } else if (leafMode === 'rollout' && rolloutFn) {
      leafVal = rolloutFn(leaf.state, leaf.side, opts);
    } else {
      leafVal = evaluate(leaf.state, leaf.side, profile);
    }

    backpropagate(leaf, leaf.side, leafVal);
    iterations++;
    depthSum += depth;
  }

  // Build recent 12-ply repetition count map if opts.history is supplied
  const recentHistory = Array.isArray(opts.history) ? opts.history.slice(-12) : [];
  const historyCounts = new Map();
  for (let i = 0; i < recentHistory.length; i++) {
    const h = recentHistory[i];
    historyCounts.set(h, (historyCounts.get(h) || 0) + 1);
  }
  const hasHistory = historyCounts.size > 0;
  const rootLeaderThreatened = hasHistory ? enemyHasWinInOne(rootState, rootSide) : false;

  const isAttackOrKill = (child) => {
    const act = child.action;
    if (!act || act.type !== 'MOVE') return false;
    const pieces = rootState.pieces || [];
    const r = act.data?.r;
    const c = act.data?.c;
    if (r == null || c == null) return false;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (!alivePiece(p) || p.team === rootSide) continue;
      if (Math.hypot(p.col - c, p.row - r) < 0.7) return true;
    }
    return false;
  };

  const childPenalty = (child) => {
    if (!hasHistory || rootLeaderThreatened) return 0;
    const repeats = historyCounts.get(child.sig) || 0;
    if (repeats === 0) return 0;
    if (isAttackOrKill(child)) return 0;
    return Math.min(0.3, repeats * 0.08);
  };

  const childAdjustedValue = (ch) => {
    const raw = ch.visits > 0 ? (ch.side === root.side ? ch.valueSum / ch.visits : -ch.valueSum / ch.visits) : -1;
    return raw - childPenalty(ch);
  };

  // Always sort primarily by visit count (avoiding 1-visit Q-value flukes),
  // using repetition-penalized value as the tie-breaker.
  const rankedChildren = root.children
    .slice()
    .sort((a, b) => {
      if (b.visits !== a.visits) return b.visits - a.visits;
      return childAdjustedValue(b) - childAdjustedValue(a);
    });

  const top = rankedChildren.slice(0, 5).map((ch) => ({
    action: ch.action,
    visits: ch.visits,
    value: ch.visits > 0 ? (ch.side === root.side ? ch.valueSum / ch.visits : -ch.valueSum / ch.visits) : 0,
    repetitionPenalty: childPenalty(ch)
  }));

  // Safety: verify returned action is in legalActions(gs), not SWITCH_TURN if alternatives exist, and effective
  let chosenAction = null;
  for (let i = 0; i < rankedChildren.length; i++) {
    const act = rankedChildren[i].action;
    if (!act || !legalSigs.has(actionSig(act))) continue;
    if (isEffectiveOnClone(gs, act)) {
      chosenAction = act;
      break;
    }
  }
  if (!chosenAction) {
    for (let i = 0; i < rootCandidatesInput.length; i++) {
      const act = rootCandidatesInput[i];
      if (isEffectiveOnClone(gs, act)) {
        chosenAction = act;
        break;
      }
    }
  }
  if (!chosenAction) chosenAction = legalNonSwitch[0] || allLegal[0] || null;

  const rootValue = root.visits > 0 ? root.valueSum / root.visits : 0;
  return {
    action: chosenAction,
    tree: { root },
    stats: {
      iterations,
      nodes,
      depthAvg: iterations > 0 ? depthSum / iterations : 0,
      rootValue,
      reused: Boolean(reused),
      reusedVisits: reused ? reused.visits : 0,
      top
    }
  };
}
