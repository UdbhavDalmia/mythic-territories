import { openingCounts } from './openingCounts.js';
import { replyFactors, replyToken } from './replyModel.js';
import { createStopCheck } from './earlyStop.js';
/**
 * shared/ai/mcts.js
 *
 * Pure, deterministic, browser/Web-Worker-safe MCTS core for Mythic Territories.
 * Uses only engine.js, candidates.js, and evaluate.js (no Math.random, no mutation of gs).
 *
 * Exports:
 *   search(gs, opts) -> { action, stats: { iterations, nodes, depthAvg, rootValue, top } }
 */

import { cloneForSearch, legalActions, applyAction, isTerminal, canFastPlainMove } from './engine.js';
import { candidates, actionSig } from './candidates.js';
import { evaluate } from './evaluate.js';
import { fullStateKey, zobristStateKey, positionalKey, nowMs, findLeader, alive as alivePiece, isLeader as isLeaderPiece } from './helpers.js';
import { releaseSearchCache, setActiveSharedMoveCache } from '../stateCache.js';
import { runTacticalSearch } from './tacticalSearch.js';
import { blendLearnedPriors } from './policyPrior.js';

export const boardSig = fullStateKey;

function isEffectiveOnClone(gs, action) {
  const c = cloneForSearch(gs, true);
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

function applyFactoredUnitPriors(ranked) {
  if (!Array.isArray(ranked) || ranked.length <= 2) return ranked;
  const counts = new Map();
  for (let i = 0; i < ranked.length; i++) {
    const a = ranked[i].action;
    const pid = a?.data?.pieceId ?? a?.pieceId;
    if (pid === undefined || pid === null) continue;
    counts.set(pid, (counts.get(pid) || 0) + 1);
  }
  if (counts.size <= 1) return ranked;
  let sum = 0;
  const out = new Array(ranked.length);
  for (let i = 0; i < ranked.length; i++) {
    const item = ranked[i];
    const a = item.action;
    const pid = a?.data?.pieceId ?? a?.pieceId;
    const cnt = (pid !== undefined && pid !== null) ? (counts.get(pid) || 1) : 1;
    // Blend flat prior (0.7) with sqrt(unitCount)-dampened unit-balanced prior (0.3)
    // so high-AGI units with 20 moves don't drown out slower units' key abilities.
    const damp = 1 / Math.sqrt(cnt);
    const p = item.prior * (0.7 + 0.3 * damp * 2.0);
    out[i] = { action: item.action, prior: p };
    sum += p;
  }
  if (sum <= 0) return ranked;
  for (let i = 0; i < out.length; i++) out[i].prior /= sum;
  return out;
}

function sharpenPriors(list, exp = 1.5) {
  if (list.length === 0) return [];
  // Sharpen priors once (exponent 1.5) so MCTS concentrates visits on
  // stronger tactical candidates instead of spreading evenly across shuffles.
  const ranked = new Array(list.length);
  let sum = 0;
  for (let i = 0; i < list.length; i++) {
    const p = list[i].prior;
    const w = (typeof p === 'number' && Number.isFinite(p) && p > 0) ? Math.pow(p, exp) : 0;
    ranked[i] = { action: list[i].action, prior: w };
    sum += w;
  }
  const uniform = 1 / list.length;
  for (let i = 0; i < ranked.length; i++) {
    ranked[i].prior = sum > 0 ? ranked[i].prior / sum : uniform;
  }
  return ranked;
}

function normalizePriors(list) {
  if (list.length === 0) return [];
  const ranked = new Array(list.length);
  let sum = 0;
  for (let i = 0; i < list.length; i++) {
    const p = list[i].prior;
    const w = (typeof p === 'number' && Number.isFinite(p) && p > 0) ? p : 0;
    ranked[i] = { action: list[i].action, prior: w };
    sum += w;
  }
  const uniform = 1 / list.length;
  for (let i = 0; i < ranked.length; i++) {
    ranked[i].prior = sum > 0 ? ranked[i].prior / sum : uniform;
  }
  return ranked;
}

function filterNonSwitch(acts) {
  const non = acts.filter((a) => a && a.type !== 'SWITCH_TURN');
  return non.length > 0 ? non : acts;
}

/**
 * Fast pre-check: can `attackerTeam` plausibly threaten `defenderTeam`'s Leader
 * on this turn (either a unit is close enough or a territory/shrine win is near)?
 */
function canThreatenWinInOne(gs, attackerTeam) {
  const defTeam = attackerTeam === 'snow' ? 'ash' : 'snow';
  const defLeader = findLeader(gs.pieces, defTeam);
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

function enemyHasWinInOne(gs, rootSide, deadlineMs = Infinity) {
  if (!gs || gs.pendingAscension || gs.pendingHitAndRun?.team === rootSide) return false;
  const opp = rootSide === 'snow' ? 'ash' : 'snow';
  if (!canThreatenWinInOne(gs, opp)) return false;
  const probe = cloneForSearch(gs, true);
  probe.currentTurn = opp;
  const oppLeaderTarget = findLeader(probe.pieces, rootSide);
  const oppActs = filterNonSwitch(legalActions(probe));
  for (let i = 0; i < oppActs.length; i++) {
    if (deadlineMs < Infinity && nowMs() >= deadlineMs) return false;
    const a = oppActs[i];
    // For MOVE actions, only simulate moves near the target Leader
    if (a.type === 'MOVE' && oppLeaderTarget) {
      if (Math.hypot(a.data.r - oppLeaderTarget.row, a.data.c - oppLeaderTarget.col) > 1.2) continue;
    }
    const c = cloneForSearch(probe, true);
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

function computeIsTactical(state, action) {
  if (action && (action.type === 'ABILITY' || action.type === 'ATTACK' || action.isAttack || action.captures)) {
    return true;
  }
  const pieces = state?.pieces;
  if (pieces) {
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (!alivePiece(p) || !isLeaderPiece(p)) continue;
      const maxHp = typeof p.maxHp === 'number' && p.maxHp > 0 ? p.maxHp : (typeof p.hp === 'number' && p.hp > 0 ? p.hp : 0);
      if (maxHp > 0 && p.currentHp <= maxHp * 0.5) return true;
    }
  }
  return false;
}

function isTacticalNode(node) {
  if (node.isTactical) return true;
  if (node.visits > 0 && Math.abs(node.valueSum / node.visits) > 0.35) return true;
  return false;
}

function createNode(state, action, prior, parent, profile, arena = null, posSig = null) {
  const term = isTerminal(state);
  const side = state.currentTurn;
  const _aIdx = arena ? arenaAlloc(arena, parent ? parent._aIdx : -1, side, 0, 0, prior) : -1;
  return {
    state,
    sig: zobristStateKey(state),
    posSig: posSig ?? (state ? positionalKey(state) : null),
    side,
    action,
    prior,
    parent,
    visits: 0,
    valueSum: 0,
    children: [],
    ranked: null,
    expandedCount: 0,
    terminal: term.over ? term : null,
    profile,
    isTactical: computeIsTactical(state, action),
    _aIdx,
    _bwSlot: -1
  };
}

function discardBoard(node) {
  releaseSearchCache(node.state);
  node.state = null;
}

// Keep the root and immediate replies for reuse and repetition checks. Deeper
// boards are disposable: their actions, rankings and visit counts stay in the tree.
// Deduplicated clock (second-chance) eviction prevents hot internal parents from
// being evicted by duplicate entries or transient 1-visit leaves (notably in Quick).
function boardWindow(timeMs) {
  // Limit live simulation states, preserving actions and visits on eviction.
  const cap = timeMs > 1000 ? 1536 : 768;
  const slots = new Array(cap);
  const used = new Uint8Array(cap);
  let cursor = 0;
  return {
    touch(node) {
      const idx = node._bwSlot;
      if (idx >= 0) used[idx] = 1;
    },
    keep(node) {
      if (!node.parent?.parent) return;
      const existing = node._bwSlot;
      if (existing >= 0) {
        used[existing] = 1;
        return;
      }
      // Bounded second-chance scan prefers evicting cold nodes without going O(cap).
      for (let probes = 0; probes < 16; probes++) {
        const evicted = slots[cursor];
        if (!evicted || used[cursor] === 0) break;
        used[cursor] = 0;
        cursor = (cursor + 1) % cap;
      }
      const evicted = slots[cursor];
      if (evicted) {
        discardBoard(evicted);
        evicted._bwSlot = -1;
      }
      slots[cursor] = node;
      used[cursor] = 1;
      node._bwSlot = cursor;
      cursor = (cursor + 1) % cap;
    },
    release() {
      for (let i = 0; i < cap; i++) {
        const node = slots[i];
        if (node) {
          discardBoard(node);
          node._bwSlot = -1;
          slots[i] = undefined;
        }
      }
    }
  };
}

function ensureNodeState(node, boards) {
  if (node.state !== null) {
    boards?.touch(node);
    return node.state;
  }
  // Reconstruct a cold path on one private board. Cloning every missing
  // ancestor wastes slots on intermediate positions that may never expand.
  let ancestor = node.parent;
  let path;
  while (ancestor && !ancestor.state) {
    (path ??= []).push(ancestor);
    ancestor = ancestor.parent;
  }
  if (!ancestor || !node.action) return null;
  boards?.touch(ancestor);
  const nextState = cloneForSearch(ancestor.state, true);
  try {
    for (let i = (path?.length ?? 0) - 1; i >= -1; i--) {
      const step = i < 0 ? node : path[i];
      const result = applyAction(nextState, step.action, undefined, step.parent.posSig);
      if (result.corrupt || (!result.applied && !result.turnEnded && !result.ascensionPending && !result.gameOver)) return null;
    }
  } catch {
    return null;
  }
  node.state = nextState;
  boards?.keep(node);
  return nextState;
}

function tryReuseSubtree(prevTree, targetSig, rootSide, profile) {
  const prevRoot = prevTree?.root;
  if (!prevRoot || prevRoot.profile !== profile) return null;
  if (prevRoot.sig === targetSig && prevRoot.side === rootSide && !prevRoot.terminal) {
    if (!ensureNodeState(prevRoot)) return null;
    prevRoot.parent = null;
    return prevRoot;
  }
  const c1 = prevRoot.children || [];
  for (let i = 0; i < c1.length; i++) {
    const ch = c1[i];
    if (ch.sig === targetSig && ch.side === rootSide && !ch.terminal) {
      if (!ensureNodeState(ch)) return null;
      ch.parent = null;
      return ch;
    }
    const c2 = ch.children || [];
    for (let j = 0; j < c2.length; j++) {
      const gc = c2[j];
      if (gc.sig === targetSig && gc.side === rootSide && !gc.terminal) {
        if (!ensureNodeState(gc)) return null;
        gc.parent = null;
        return gc;
      }
    }
  }
  return null;
}

const TT_SIZE = 32768;
const TT_MASK = TT_SIZE - 1;
const MAX_AMAF_ENTRIES = 8192;
const AMAF_EQUIV = 18;

// Reusable direct-mapped typed-array transposition table (no Map/entry GC churn).
const TT_ARENA = {
  tag: new Float64Array(TT_SIZE),
  visits: new Int32Array(TT_SIZE),
  valueSum: new Float64Array(TT_SIZE),
  side: new Uint8Array(TT_SIZE), // 0 = empty, 1 = snow, 2 = ash
  moveSource: new Array(TT_SIZE),
  ranked: new Array(TT_SIZE),
  rankedMeta: new Uint16Array(TT_SIZE), // (maxCap << 5) | minCap when cacheable (depth !== 1 reply-protected)
  hits: 0,
  misses: 0,
  promoteHits: 0,
  rankedHits: 0
};

// Numeric storage only. JS arrays and their contents live on the heap.
export const ttStorage = {
  slots: TT_SIZE,
  typedBytes: TT_ARENA.tag.byteLength + TT_ARENA.visits.byteLength +
    TT_ARENA.valueSum.byteLength + TT_ARENA.side.byteLength +
    TT_ARENA.rankedMeta.byteLength
};

function resetTT(tt) {
  tt.tag.fill(0);
  tt.visits.fill(0);
  tt.valueSum.fill(0);
  tt.side.fill(0);
  tt.moveSource.fill(null);
  tt.ranked.fill(null);
  tt.rankedMeta.fill(0);
  tt.hits = 0;
  tt.misses = 0;
  tt.promoteHits = 0;
  tt.rankedHits = 0;
}

function sideCodeByte(side) {
  return side === 'snow' ? 1 : 2;
}

// Reusable typed-array node arena (eliminates per-iteration numeric GC churn).
const ARENA_INIT_CAP = 32768;
const SEARCH_ARENA = {
  cap: ARENA_INIT_CAP,
  count: 0,
  visits: new Int32Array(ARENA_INIT_CAP),
  parent: new Int32Array(ARENA_INIT_CAP),
  side: new Int8Array(ARENA_INIT_CAP), // 0 = snow, 1 = ash
  valueSum: new Float64Array(ARENA_INIT_CAP),
  prior: new Float32Array(ARENA_INIT_CAP)
};

function arenaEnsureCap(arena, needed) {
  if (needed < arena.cap) return;
  let newCap = arena.cap;
  while (newCap <= needed) newCap *= 2;
  const nv = new Int32Array(newCap); nv.set(arena.visits); arena.visits = nv;
  const np = new Int32Array(newCap); np.set(arena.parent); arena.parent = np;
  const ns = new Int8Array(newCap); ns.set(arena.side); arena.side = ns;
  const nvs = new Float64Array(newCap); nvs.set(arena.valueSum); arena.valueSum = nvs;
  const npr = new Float32Array(newCap); npr.set(arena.prior); arena.prior = npr;
  arena.cap = newCap;
}

function arenaAlloc(arena, parentIdx, sideStr, v = 0, vs = 0, pr = 1) {
  const idx = arena.count++;
  if (idx >= arena.cap) arenaEnsureCap(arena, idx);
  arena.visits[idx] = v;
  arena.parent[idx] = parentIdx;
  arena.side[idx] = sideStr === 'ash' ? 1 : 0;
  arena.valueSum[idx] = vs;
  arena.prior[idx] = pr;
  return idx;
}

function importSubtreeToArena(root, arena, tt) {
  let restored = 0;
  const stack = [[root, -1]];
  while (stack.length > 0) {
    const [node, pIdx] = stack.pop();
    const idx = arenaAlloc(arena, pIdx, node.side, node.visits || 0, node.valueSum || 0, node.prior || 1);
    node._aIdx = idx;
    // Restore only values from the accepted subtree. Keep the strongest
    // sample per slot, never sum overlapping ancestor and descendant visits.
    // Rankings and best moves remain local to the current search.
    if (tt && node.visits > 0) {
      const slot = node.sig & TT_MASK;
      if (node.visits > tt.visits[slot]) {
        if (!tt.side[slot]) restored++;
        tt.side[slot] = sideCodeByte(node.side);
        tt.tag[slot] = node.sig;
        tt.visits[slot] = node.visits;
        tt.valueSum[slot] = node.valueSum;
      }
    }
    const chs = node.children;
    if (chs && chs.length > 0) {
      for (let i = 0; i < chs.length; i++) {
        if (chs[i]) stack.push([chs[i], idx]);
      }
    }
  }
  return restored;
}

function syncArenaToTree(root, arena) {
  const av = arena.visits;
  const avs = arena.valueSum;
  const stack = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    const idx = node._aIdx;
    if (idx !== undefined && idx >= 0 && idx < arena.count) {
      node.visits = av[idx];
      node.valueSum = avs[idx];
    }
    const chs = node.children;
    if (chs && chs.length > 0) {
      for (let i = 0; i < chs.length; i++) {
        if (chs[i]) stack.push(chs[i]);
      }
    }
  }
}

function ttFindIdx(tt, sig) {
  if (!tt) return -1;
  const idx = (sig & TT_MASK) >>> 0;
  return (tt.side[idx] !== 0 && tt.tag[idx] === sig) ? idx : -1;
}

function ttUpdate(tt, node, leafSide, leafValue) {
  if (!tt) return;
  const sig = node.sig;
  const idx = (sig & TT_MASK) >>> 0;
  const nSide = sideCodeByte(node.side);
  if (tt.side[idx] !== nSide || tt.tag[idx] !== sig) {
    tt.tag[idx] = sig;
    tt.side[idx] = nSide;
    tt.visits[idx] = 0;
    tt.valueSum[idx] = 0;
    tt.moveSource[idx] = null;
    tt.ranked[idx] = null;
    tt.rankedMeta[idx] = 0;
  }
  tt.visits[idx] += 1;
  tt.valueSum[idx] += (nSide === sideCodeByte(leafSide) ? leafValue : -leafValue);
  // Most hits reuse the entire ranking. Defer finding and serializing
  // the best move until a lookup actually needs a single suggestion.
  if (node.children.length) tt.moveSource[idx] = node;
}

function suggestedAction(source) {
  let best = null;
  let max = -1;
  for (const child of source.children) {
    // Node fields are only synchronized after the arena search finishes.
    const visits = child._aIdx >= 0 ? SEARCH_ARENA.visits[child._aIdx] : child.visits;
    if (visits > max) {
      best = child.action;
      max = visits;
    }
  }
  return best ? actionSig(best) : null;
}

function ensureRanked(node, contextPriors, depth, selective, tt, boards) {
  if (node.ranked !== null) return node.ranked;
  const ttIdx = ttFindIdx(tt, node.sig);
  const nSide = sideCodeByte(node.side);
  let maxCap = 16;
  let minCap = 8;
  if (selective && depth >= 2) {
    if (isTacticalNode(node)) {
      maxCap = 12;
      minCap = 6;
    } else {
      maxCap = 8;
      minCap = 4;
    }
  }
  const metaKey = (maxCap << 5) | minCap;
  const replyProtect = depth === 1 && node.action?.data?.pieceId !== undefined && node.action?.data?.pieceId !== null;
  if (!replyProtect && ttIdx >= 0 && tt.ranked[ttIdx] && tt.ranked[ttIdx].length > 0 &&
      tt.side[ttIdx] === nSide && tt.rankedMeta[ttIdx] === metaKey) {
    tt.rankedHits += 1;
    node.ranked = tt.ranked[ttIdx].slice();
    return node.ranked;
  }
  const state = ensureNodeState(node, boards);
  if (!state) {
    node.ranked = [];
    return node.ranked;
  }
  const rawActs = filterNonSwitch(legalActions(state));
  if (rawActs.length === 0) {
    node.ranked = [];
    return node.ranked;
  }
  const scored = candidates(state, rawActs, {
    skipStats: true,
    maxKeep: Math.min(rawActs.length, maxCap), minKeep: Math.min(rawActs.length, minCap), contextPriors
  });
  let ranked = sharpenPriors(scored, 1.5);
  // Protect up to 3 direct replies at depth === 1 (opponent's first reply)
  // that hit or block the piece that just moved.
  let hasReplyProtection = false;
  if (replyProtect && ranked.length < rawActs.length) {
    const movedId = node.action.data.pieceId;
    const pieces = state.pieces || [];
    let movedPiece = null;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (p && alivePiece(p) && p.id === movedId) {
        movedPiece = p;
        break;
      }
    }
    if (movedPiece && movedPiece.team !== node.side) {
      const keptSigs = new Set();
      for (let i = 0; i < ranked.length; i++) keptSigs.add(actionSig(ranked[i].action));
      const directHits = [];
      const directBlocks = [];
      for (let i = 0; i < rawActs.length; i++) {
        const a = rawActs[i];
        const sig = actionSig(a);
        if (keptSigs.has(sig)) continue;
        if (a.type === 'MOVE' && a.data) {
          const d = Math.hypot(a.data.r - movedPiece.row, a.data.c - movedPiece.col);
          if (d < 0.7) directHits.push(a);
          else if (d <= 1.55) directBlocks.push(a);
        } else if (a.type === 'ABILITY' && a.data?.target) {
          const tr = a.data.target.r ?? a.data.target.row;
          const tc = a.data.target.c ?? a.data.target.col;
          if (typeof tr === 'number' && typeof tc === 'number' && Math.hypot(tr - movedPiece.row, tc - movedPiece.col) <= 1.5) {
            directHits.push(a);
          }
        }
      }
      const extras = directHits.concat(directBlocks).slice(0, 3);
      if (extras.length > 0) {
        hasReplyProtection = true;
        const minPrior = ranked.length > 0 ? ranked[ranked.length - 1].prior : 0.02;
        const replyPrior = Math.max(0.015, Math.min(minPrior * 0.6, 0.04));
        const insertAt = Math.min(4, ranked.length);
        const extraEntries = extras.map((action) => ({ action, prior: replyPrior }));
        ranked.splice(insertAt, 0, ...extraEntries);
        ranked = normalizePriors(ranked);
      }
    }
  }
  const source = ttIdx >= 0 ? tt.moveSource[ttIdx] : null;
  const ttBestSig = source && ranked.length > 1 ? suggestedAction(source) : null;
  if (ttBestSig && ranked.length > 1) {
    for (let i = 1; i < ranked.length; i++) {
      if (actionSig(ranked[i].action) === ttBestSig) {
        const [item] = ranked.splice(i, 1);
        ranked.unshift(item);
        tt.promoteHits++;
        break;
      }
    }
  }
  if (tt && !hasReplyProtection && ranked.length > 0) {
    const idx = (node.sig & TT_MASK) >>> 0;
    if (tt.side[idx] !== nSide || tt.tag[idx] !== node.sig) {
      tt.tag[idx] = node.sig;
      tt.side[idx] = nSide;
      tt.visits[idx] = 0;
      tt.valueSum[idx] = 0;
      tt.moveSource[idx] = null;
    }
    tt.ranked[idx] = ranked.slice();
    tt.rankedMeta[idx] = metaKey;
  }
  node.ranked = ranked;
  return node.ranked;
}

function targetChildrenCount(node, widening, contextPriors, depth = 0, selective = false, tt = null, entropyWidening = true, arena = null, boards = null) {
  const ranked = ensureRanked(node, contextPriors, depth, selective, tt, boards);
  if (node.expandedCount >= ranked.length) return 0;
  const av = arena ? arena.visits : null;
  const avs = arena ? arena.valueSum : null;
  const nVisits = (av && node._aIdx >= 0) ? av[node._aIdx] : node.visits;
  const { w0, k, alpha, quietK } = widening;
  let effW0 = w0;
  let effK = k;
  const effAlpha = alpha;
  if (selective && depth > 0) {
    if (isTacticalNode(node)) {
      if (depth <= 2) effW0 = w0 + 1;
    } else if (depth >= 2) {
      effW0 = Math.max(2, w0 - 1);
      effK = quietK;
    }
  }
  let limit = Math.max(effW0, Math.floor(effW0 + effK * Math.pow(nVisits, effAlpha)));
  // Entropy / tie-aware widening: widen by +1 when top-2 visited moves are close,
  // and tighten by -1 on quiet deep nodes when one move is clearly dominating.
  if (entropyWidening && node.children.length >= 2) {
    const chs = node.children;
    let v1 = 0, q1 = 0, v2 = 0, q2 = 0;
    for (let i = 0; i < chs.length; i++) {
      const ch = chs[i];
      const chV = (av && ch._aIdx >= 0) ? av[ch._aIdx] : ch.visits;
      if (chV < 2) continue;
      const chVS = (avs && ch._aIdx >= 0) ? avs[ch._aIdx] : ch.valueSum;
      const q = ch.side === node.side ? chVS / chV : -chVS / chV;
      if (chV >= v1) {
        v2 = v1; q2 = q1;
        v1 = chV; q1 = q;
      } else if (chV > v2) {
        v2 = chV; q2 = q;
      }
    }
    if (v2 >= 2) {
      const gap = Math.abs(q1 - q2);
      if (gap < 0.08) limit += 1;
      else if (depth >= 2 && !isTacticalNode(node) && gap > 0.22) limit = Math.max(2, limit - 1);
    }
  }
  return Math.min(ranked.length, limit);
}

function bestVisitedChildQ(node) {
  const chs = node.children;
  if (!chs || chs.length === 0) return null;
  let best = -Infinity;
  let found = false;
  for (let i = 0; i < chs.length; i++) {
    const c = chs[i];
    if (c.visits < 2) continue;
    const raw = c.valueSum / c.visits;
    const q = c.side === node.side ? raw : -raw;
    if (q > best) {
      best = q;
      found = true;
    }
  }
  return found ? best : null;
}

function selectChild(node, cPuct, penaltyFn = null, tt = null, fpuReduction = 0, minimaxAlpha = 0, amaf = null, arena = null, factors = null) {
  const children = node.children;
  let best = children[0];
  let bestScore = -Infinity;
  const av = arena ? arena.visits : null;
  const avs = arena ? arena.valueSum : null;
  const apr = arena ? arena.prior : null;
  const nIdx = node._aIdx;
  const nVisits = (av && nIdx >= 0) ? av[nIdx] : node.visits;
  const nValueSum = (avs && nIdx >= 0) ? avs[nIdx] : node.valueSum;
  const sqrtN = Math.sqrt(Math.max(1, nVisits));
  const parentQ = (fpuReduction > 0 && nVisits > 0) ? (nValueSum / nVisits) : 0;
  for (let i = 0; i < children.length; i++) {
    const ch = children[i];
    const cIdx = ch._aIdx;
    const chV = (av && cIdx >= 0) ? av[cIdx] : ch.visits;
    const chVS = (avs && cIdx >= 0) ? avs[cIdx] : ch.valueSum;
    const chP = (apr && cIdx >= 0) ? apr[cIdx] : ch.prior;
    let qRaw;
    let usedTt = false;
    if (chV > 0) {
      qRaw = chVS / chV;
      if (minimaxAlpha > 0 && chV >= 4) {
        const bestCQ = bestVisitedChildQ(ch);
        if (bestCQ !== null) {
          qRaw = (1 - minimaxAlpha) * qRaw + minimaxAlpha * bestCQ;
        }
      }
    } else if (fpuReduction > 0) {
      const fpu = parentQ - fpuReduction;
      qRaw = ch.side === node.side ? fpu : -fpu;
    } else {
      qRaw = 0;
    }
    if (tt && (chV < 4 || (chV & 7) === 0)) {
      const tIdx = ttFindIdx(tt, ch.sig);
      if (tIdx >= 0) {
        const tVisits = tt.visits[tIdx];
        const tSide = tt.side[tIdx];
        const chSideB = sideCodeByte(ch.side);
        if (chV < 4 && tVisits > chV) {
          tt.hits++;
          usedTt = true;
          const ttQ = (tSide === chSideB ? tt.valueSum[tIdx] : -tt.valueSum[tIdx]) / tVisits;
          qRaw = (chVS + ttQ) / (chV + 1);
        } else if (chV >= 4 && tVisits > chV * 1.5) {
          // Sampled TT-backed value blending on mature nodes (1 in 8 visits).
          tt.hits++;
          const ttQ = (tSide === chSideB ? tt.valueSum[tIdx] : -tt.valueSum[tIdx]) / tVisits;
          qRaw = 0.8 * qRaw + 0.2 * ttQ;
        }
      } else if (chV < 4) {
        tt.misses++;
      }
    }
    if (amaf && chV >= 1 && ch.action) {
      const aKey = ch._amafKey ??= orderingKey(node.side, ch.action);
      const aEntry = amaf.get(aKey);
      if (aEntry && aEntry.v >= 3) {
        const beta = Math.min(0.3, Math.sqrt(AMAF_EQUIV / (3 * chV + AMAF_EQUIV)));
        const aQ = aEntry.s / aEntry.v;
        const qOriented = ch.side === node.side ? qRaw : -qRaw;
        const blended = (1 - beta) * qOriented + beta * aQ;
        qRaw = ch.side === node.side ? blended : -blended;
      }
    }
    const q = (ch.side === node.side ? qRaw : -qRaw) - (penaltyFn ? penaltyFn(ch) : 0);
    const u = cPuct * chP * sqrtN / (1 + chV) * (factors ? factors[i] : 1);
    const score = q + u;
    if (score > bestScore || (usedTt && score === bestScore)) {
      bestScore = score;
      best = ch;
    }
  }
  return best;
}

function orderingKey(side, action) {
  const sideBit = side === 'snow' ? 0 : 1;
  const type = action?.type;
  const typeCode = type === 'MOVE' ? 0 : (type === 'ABILITY' ? 1 : 2);
  const data = action?.data;
  const rawPid = data?.pieceId ?? action?.pieceId ?? 0;
  const pid = (Number.isInteger(rawPid) ? rawPid : 0) & 0xff;
  let rRaw = data?.r ?? data?.target?.r ?? data?.target?.row;
  let cRaw = data?.c ?? data?.target?.c ?? data?.target?.col;
  if ((rRaw === undefined || cRaw === undefined) && Array.isArray(action?.steps)) {
    for (let i = 0; i < action.steps.length; i++) {
      const sd = action.steps[i]?.data;
      if (action.steps[i]?.type === 'HANDLE_CLICK' && typeof sd?.r === 'number' && typeof sd?.c === 'number') {
        rRaw = sd.r;
        cRaw = sd.c;
        break;
      }
    }
  }
  const r = ((rRaw ?? 0) | 0) & 0xf;
  const c = ((cRaw ?? 0) | 0) & 0xf;
  const ab = data?.abilityKey ?? action?.abilityKey;
  let h = 0;
  if (typeof ab === 'string' && ab.length > 0) {
    h = 0x811c9dc5;
    for (let i = 0; i < ab.length; i++) {
      h = Math.imul(h ^ ab.charCodeAt(i), 0x01000193);
    }
  }
  const t1 = data?.target?.target1;
  if (t1) {
    h = Math.imul(h ^ (((t1.r ?? t1.row ?? 0) | 0) + 1), 0x01000193);
    h = Math.imul(h ^ (((t1.c ?? t1.col ?? 0) | 0) + 17), 0x01000193);
    if (t1.id !== null && t1.id !== undefined) h = Math.imul(h ^ (t1.id | 0), 0x01000193);
  }
  const abHash = (h ^ (h >>> 12)) & 0xfff;
  // Always non-negative 31-bit integer so sentinel -1 in Int32Array killers never collides.
  return (sideBit << 30) | (typeCode << 28) | (pid << 20) | (r << 16) | (c << 12) | abHash;
}

function killerSlot(depth, side) {
  return ((depth & 31) << 1) | (side === 'snow' ? 0 : 1);
}

function promoteCandidate(node, ranked, depth, ordering) {
  const start = node.expandedCount;
  if (start === 0 || start === ranked.length - 1 ||
      (!ordering.history.size && !ordering.hasKillers)) return;
  const killer = ordering.killers[killerSlot(depth, node.side)];
  const prior = ranked[start].prior;
  let best = start;
  let bestScore = prior;
  for (let i = start; i < ranked.length; i++) {
    const item = ranked[i];
    const key = item.orderingKey ??= orderingKey(node.side, item.action);
    const bonus = (ordering.history.get(key) || 0) + (key === killer ? 0.75 : 0);
    if (!bonus) continue;
    // Limit promotions to moves with comparable priors.
    const score = item.prior + bonus / ranked.length;
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  }
  if (best !== start) {
    const [item] = ranked.splice(best, 1);
    ranked.splice(start, 0, item);
    ordering.promotions++;
  }
}

function expandOne(node, profile, depth, contextPriors, ordering, selective = false, tt = null, fastLeafCache = null, evalCache = null, arena = null, boards = null) {
  const ranked = ensureRanked(node, contextPriors, depth, selective, tt, boards);
  if (node.expandedCount >= ranked.length) return null;
  const parentState = ensureNodeState(node, boards);
  if (!parentState) return null;
  if (ordering) promoteCandidate(node, ranked, depth, ordering);
  const item = ranked[node.expandedCount++];
  // Turn upkeep can change other units, faction bonuses and effects even for
  // a quiet move. Evaluate on the same isolated board as other expansions.
  const nextState = cloneForSearch(parentState, true);
  let res;
  try {
    res = applyAction(nextState, item.action, undefined, node.posSig);
    if (!res || res.corrupt || (!res.applied && !res.turnEnded && !res.ascensionPending && !res.gameOver)) {
      return null;
    }
  } catch {
    return null;
  }
  const child = createNode(nextState, item.action, item.prior, node, profile, arena, res.posSig);
  if (fastLeafCache && depth >= 1 && parentState.pieces.length > 6 && canFastPlainMove(parentState, item.action)) {
    const { sig, side } = child;
    const prevPiece = parentState.pieces.find(p => p?.id === item.action.data.pieceId);
    const movedPiece = nextState.pieces.find(p => p?.id === item.action.data.pieceId);
    let leafVal;
    if (child.terminal) {
      leafVal = terminalValue(child.terminal, side);
    } else if (evalCache && evalCache.has(sig)) {
      leafVal = evalCache.get(sig);
    } else if (fastLeafCache.has(sig)) {
      leafVal = fastLeafCache.get(sig);
    } else if (typeof node._rawEvalForSide === 'number' && prevPiece && movedPiece) {
      // Approximate the leaf value from the change in distance to the mover's enemy leader.
      const moverTeam = movedPiece.team;
      const oppOfMover = moverTeam === 'snow' ? 'ash' : 'snow';
      const oppLeader = findLeader(nextState.pieces, oppOfMover);
      const pVal = node.side === side ? node._rawEvalForSide : -node._rawEvalForSide;
      let delta = 0;
      if (oppLeader) {
        const oldD = Math.hypot(prevPiece.row - oppLeader.row, prevPiece.col - oppLeader.col);
        const newD = Math.hypot(movedPiece.row - oppLeader.row, movedPiece.col - oppLeader.col);
        const leaderScale = isLeaderPiece(movedPiece) ? -0.015 : 0.018;
        const moverDelta = Math.max(-0.08, Math.min(0.08, (oldD - newD) * leaderScale));
        delta = moverTeam === side ? moverDelta : -moverDelta;
      }
      const damp = Math.max(0.1, 1 - pVal * pVal);
      leafVal = Math.max(-0.99, Math.min(0.99, pVal + delta * damp));
      fastLeafCache.set(sig, leafVal);
    } else {
      leafVal = evaluate(nextState, side, profile);
      if (evalCache) evalCache.set(sig, leafVal);
    }
    child._fastLeafVal = leafVal;
    child.isTactical = computeIsTactical(null, item.action);
  }
  node.children.push(child);
  return child;
}

function recordOrderingResult(parent, child, depth, value, ordering) {
  const parentValue = child.side === parent.side ? value : -value;
  const won = child.terminal?.winner === parent.side;
  const improved = parent.visits > 0 && parentValue > parent.valueSum / parent.visits + 0.05;
  if (!won && !improved) return;
  const key = orderingKey(parent.side, child.action);
  const previous = ordering.history.get(key) || 0;
  ordering.history.set(key, Math.min(0.6, previous + 0.15));
  if (won) {
    ordering.killers[killerSlot(depth, parent.side)] = key;
    ordering.hasKillers = true;
  }
}

function leafQuiescence(state, side, profile, baseVal, deadlineMs) {
  if (!state || nowMs() >= deadlineMs) return baseVal;
  const opp = side === 'snow' ? 'ash' : 'snow';
  const pieces = state.pieces || [];
  // Zero-legalActions tactical threat probe: only inspect enemy attackers that
  // can directly hit our Leader, a Dazed ally, or a <=2.5 HP hanging ally.
  const vulnerable = [];
  const attackers = [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!p || !alivePiece(p)) continue;
    if (p.team === opp) {
      if ((p.dazedFor || 0) <= 0 && (p.stuck || 0) <= 0) attackers.push(p);
    } else if (isLeaderPiece(p) || (p.dazedFor || 0) > 0 || (p.currentHp ?? 9) <= 2.5) {
      vulnerable.push(p);
    }
  }
  if (vulnerable.length === 0 || attackers.length === 0) return baseVal;
  let worstThreat = 0;
  for (let i = 0; i < attackers.length; i++) {
    const a = attackers[i];
    const reach = Math.max(typeof a.range === 'number' ? a.range : 1.5, typeof a.agility === 'number' ? a.agility : 1.5) + 0.6;
    const str = typeof a.strength === 'number' ? a.strength : 2;
    for (let j = 0; j < vulnerable.length; j++) {
      const v = vulnerable[j];
      const dr = a.row - v.row;
      const dc = a.col - v.col;
      if (dr * dr + dc * dc <= reach * reach) {
        const hp = v.currentHp ?? 5;
        const tVal = isLeaderPiece(v) ? (hp <= str ? 0.6 : 0.25) : (hp <= str ? 0.22 : (v.dazedFor || 0) > 0 ? 0.16 : 0.1);
        if (tVal > worstThreat) worstThreat = tVal;
      }
    }
  }
  if (worstThreat <= 0) return baseVal;
  return Math.max(-0.99, baseVal - worstThreat * 0.45);
}

function backpropagate(node, leafSide, leafValue, tt = null, amaf = null, arena = null) {
  const leafSideCode = leafSide === 'ash' ? 1 : 0;
  if (arena && node._aIdx >= 0) {
    const av = arena.visits;
    const avs = arena.valueSum;
    const ap = arena.parent;
    const asd = arena.side;
    let idx = node._aIdx;
    while (idx >= 0) {
      av[idx] += 1;
      avs[idx] += asd[idx] === leafSideCode ? leafValue : -leafValue;
      idx = ap[idx];
    }
  }
  let curr = node;
  while (curr !== null) {
    if (!arena || curr._aIdx < 0) {
      curr.visits += 1;
      curr.valueSum += curr.side === leafSide ? leafValue : -leafValue;
    }
    ttUpdate(tt, curr, leafSide, leafValue);
    if (amaf && curr.parent && curr.action) {
      const pSide = curr.parent.side;
      const aKey = curr._amafKey ??= orderingKey(pSide, curr.action);
      const val = pSide === leafSide ? leafValue : -leafValue;
      const entry = amaf.get(aKey);
      if (entry) {
        entry.v += 1;
        entry.s += val;
      } else {
        if (amaf.size >= MAX_AMAF_ENTRIES) {
          const oldest = amaf.keys().next().value;
          if (oldest !== undefined) amaf.delete(oldest);
        }
        amaf.set(aKey, { v: 1, s: val });
      }
    }
    curr = curr.parent;
  }
}

export function search(gs, opts = {}) {
  const sharedMoveCache = new Map();
  const prevSharedMoveCache = setActiveSharedMoveCache(sharedMoveCache);
  const tt = opts.useTT !== false ? TT_ARENA : null;
  if (tt) resetTT(tt);
  try {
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
  const width = {
    w0, k: widenK, alpha: widenAlpha,
    quietK: widening.quietK ?? widenK * 0.7
  };
  const leafMode = opts.leafMode || 'static';
  const rolloutFn = typeof opts.rollout === 'function' ? opts.rollout : null;
  const contextPriors = opts.contextPriors === true;
  const moveOrdering = opts.moveOrdering !== false;
  const selectiveWidening = opts.selectiveWidening !== false;
  const selectivePuct = opts.selectivePuct === true;
  const fastLeafMove = opts.fastLeafMove !== false;
  const useTacticalSearch = opts.useTacticalSearch !== false;
  const fpuReduction = opts.relativeFpu === false ? 0 : (typeof opts.fpuReduction === 'number' ? opts.fpuReduction : 0.15);
  let aliveCount = 0;
  const rootPieces = rootState.pieces || [];
  for (let i = 0; i < rootPieces.length; i++) {
    if (rootPieces[i] && alivePiece(rootPieces[i])) aliveCount++;
  }
  // Phase-aware exploration: tighten FPU slightly in crowded midgames, loosen in endgames for conversion.
  const phaseFpu = fpuReduction <= 0 ? 0 : (aliveCount <= 10 ? fpuReduction * 0.5 : (aliveCount >= 14 ? fpuReduction * 1.15 : fpuReduction));
  const phaseCPuct = aliveCount <= 10 ? cPuct * 1.08 : cPuct;
  const minimaxAlpha = opts.minimaxBackup === true ? (typeof opts.minimaxBackupAlpha === 'number' ? opts.minimaxBackupAlpha : 0.25) : 0;
  const earlyStop = opts.earlyStop !== false;
  const entropyWidening = opts.entropyWidening !== false;
  const amaf = opts.useRave !== false ? new Map() : null;
  const ordering = moveOrdering ? { history: new Map(), killers: new Int32Array(64).fill(-1), hasKillers: false, promotions: 0 } : null;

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
  const oppLeader = findLeader(rootState.pieces, oppSide);
  if (canThreatenWinInOne(rootState, rootSide)) {
    for (let i = 0; i < legalNonSwitch.length; i++) {
      const a = legalNonSwitch[i];
      if (a.type === 'MOVE' && oppLeader) {
        if (Math.hypot(a.data.r - oppLeader.row, a.data.c - oppLeader.col) > 1.2) continue;
      }
      const c = cloneForSearch(rootState, true);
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
            ttHits: 0,
            ttMisses: 0,
            ttPromoteHits: 0,
            ttRankedHits: 0,
            tacticalMs: 0,
            tacticalDepth: 0,
            tacticalNodes: 0,
            forcedWinFound: false,
            blundersPruned: 0,
            top: [{ action: a, visits: 1, value: 1 }]
          }
        };
      }
    }
  }

  // Shortcut 2: forced defense against enemy win-in-one (time-bounded)
  let rootCandidatesInput = legalNonSwitch;
  const rootLeaderThreatened = enemyHasWinInOne(rootState, rootSide);
  if (rootLeaderThreatened) {
    const safe = [];
    for (let i = 0; i < legalNonSwitch.length; i++) {
      if ((i & 7) === 0 && (nowMs() - t0) >= timeMs * 0.6) break;
      const a = legalNonSwitch[i];
      const c = cloneForSearch(rootState, true);
      try {
        applyAction(c, a);
      } catch {
        continue;
      }
      if (isTerminal(c).over) {
        if (isTerminal(c).winner === rootSide) safe.push(a);
        continue;
      }
      if (!enemyHasWinInOne(c, rootSide, t0 + timeMs * 0.85)) {
        safe.push(a);
      }
    }
    if (safe.length > 0) {
      rootCandidatesInput = safe;
    }
  }

  // Shortcut 3: bounded hybrid tactical search (2-6 ply forcing alpha-beta).
  // Promotes forcedWin as a strong prior instead of skipping MCTS outright,
  // since forcing-only search caps defender replies and could miss quiet escapes.
  let tacticalStats = { tacticalMs: 0, tacticalDepth: 0, tacticalNodes: 0, forcedWinFound: false, blundersPruned: 0 };
  let tacticalPriorSig = null;
  let tacticalPriorAction = null;
  if (useTacticalSearch && rootCandidatesInput.length > 1) {
    const tac = runTacticalSearch(rootState, {
      timeMs, team: rootSide, profile, winsOnly: opts.tacticalPruneBlunders !== true
    });
    tacticalStats = tac.stats;
    if (tac.forcedWin && legalSigs.has(actionSig(tac.forcedWin.action))) {
      tacticalPriorSig = actionSig(tac.forcedWin.action);
      tacticalPriorAction = tac.forcedWin.action;
    }
    if (opts.tacticalPruneBlunders === true && tac.blunders.size > 0) {
      const nonBlunders = rootCandidatesInput.filter((a) => !tac.blunders.has(actionSig(a)));
      if (nonBlunders.length > 0) {
        tacticalStats.blundersPruned = rootCandidatesInput.length - nonBlunders.length;
        rootCandidatesInput = nonBlunders;
      } else if (tac.bestSurvival && legalSigs.has(actionSig(tac.bestSurvival))) {
        rootCandidatesInput = [tac.bestSurvival];
      }
    }
  }

  const rootSig = zobristStateKey(rootState);
  const forcedDefense = rootCandidatesInput !== legalNonSwitch;
  const reused = (!forcedDefense && opts.prevTree?.contextPriors === contextPriors &&
    opts.prevTree?.moveOrdering === moveOrdering)
    ? tryReuseSubtree(opts.prevTree, rootSig, rootSide, profile)
    : null;
  const arena = opts.useArena !== false ? SEARCH_ARENA : null;
  if (arena) arena.count = 0;
  const root = reused || createNode(rootState, null, 1, null, profile, arena);
  const reusedVisits = reused?.visits ?? 0;
  const ttRestored = reused && arena
    ? importSubtreeToArena(root, arena, opts.reuseTT === false ? null : tt)
    : 0;

  // Always build the full root shortlist + tail, even on a reused root:
  // a reused root was an interior node in the previous search, so keeping its
  // old ranked array would narrow the root from ~80 moves down to 8-12.
  const rootTactical = rootLeaderThreatened || isTacticalNode(root);
  const rootMaxKeep = rootTactical ? 26 : 18;
  const rootMinKeep = rootTactical ? 14 : 10;
  const rootTail = opts.keepRootTail !== false ? [] : null;
  let rootRanked = sharpenPriors(
    candidates(rootState, rootCandidatesInput, {
      maxKeep: rootMaxKeep,
      minKeep: Math.min(rootMinKeep, rootCandidatesInput.length),
      contextPriors,
      outTail: rootTail
    }),
    1.5
  );
  if (rootRanked.length === 0 && rootCandidatesInput.length > 0) {
    const msg = `MCTS root candidate pool unexpectedly empty (legal=${rootCandidatesInput.length})`;
    if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') {
      throw new Error(msg);
    }
    if (typeof console !== 'undefined' && console.warn) console.warn(msg);
    rootRanked = normalizePriors(rootCandidatesInput.map((a) => ({ action: a, prior: 1 })));
  } else if (rootTail && rootTail.length > 0) {
    const keptSigs = new Set(rootRanked.map((item) => actionSig(item.action)));
    const minPrior = rootRanked.length > 0 ? rootRanked[rootRanked.length - 1].prior : 0.01;
    const tailPrior = Math.max(1e-4, Math.min(minPrior * 0.15, 0.002));
    for (let i = 0; i < rootTail.length; i++) {
      const a = rootTail[i];
      const sig = actionSig(a);
      if (keptSigs.has(sig)) continue;
      keptSigs.add(sig);
      rootRanked.push({ action: a, prior: tailPrior });
    }
    rootRanked = normalizePriors(rootRanked);
  }

  // Opt-in learned policy prior hook (#5, OFF by default).
  if (opts.useLearnedPrior === true && rootRanked.length > 1) {
    rootRanked = blendLearnedPriors(rootState, rootSide, rootRanked, opts);
  }

  // Factored unit -> action prior balancing (prevents high-AGI units from crowding out slow specialists).
  if (opts.useFactoredPriors !== false && rootRanked.length > 2) {
    rootRanked = applyFactoredUnitPriors(rootRanked);
  }

  // Boost/insert tactical forced-win prior without disturbing expandedCount invariants.
  if (tacticalPriorSig) {
    let found = false;
    for (let i = 0; i < rootRanked.length; i++) {
      if (actionSig(rootRanked[i].action) === tacticalPriorSig) {
        rootRanked[i].prior = Math.max(rootRanked[i].prior, 0.35);
        found = true;
        break;
      }
    }
    if (!found && tacticalPriorAction) {
      rootRanked.push({ action: tacticalPriorAction, prior: 0.35 });
    }
  }

  if (reused) {
    // Keep existing children statistics while strictly partitioning:
    //   [0 .. expandedCount-1]         = already-expanded legal children (1-to-1)
    //   [expandedCount .. length-1]    = unexpanded legal candidates (forced win first)
    const childBySig = new Map();
    const keptChildren = [];
    for (let i = 0; i < root.children.length; i++) {
      const ch = root.children[i];
      if (!ch || !ch.action) continue;
      const sig = actionSig(ch.action);
      if (!legalSigs.has(sig) || childBySig.has(sig)) continue;
      if (!ensureNodeState(ch)) continue;
      childBySig.set(sig, ch);
      keptChildren.push(ch);
    }
    const rankedBySig = new Map();
    for (let i = 0; i < rootRanked.length; i++) {
      const item = rootRanked[i];
      const sig = actionSig(item.action);
      if (!rankedBySig.has(sig)) rankedBySig.set(sig, item);
    }
    const expandedItems = [];
    const seenExpanded = new Set();
    for (let i = 0; i < keptChildren.length; i++) {
      const ch = keptChildren[i];
      const sig = actionSig(ch.action);
      seenExpanded.add(sig);
      const item = rankedBySig.get(sig);
      if (item) {
        expandedItems.push(item);
      } else {
        expandedItems.push({ action: ch.action, prior: Math.max(1e-4, ch.prior || 1e-4) });
      }
    }
    const unexpandedItems = [];
    for (let i = 0; i < rootRanked.length; i++) {
      const item = rootRanked[i];
      const sig = actionSig(item.action);
      if (!seenExpanded.has(sig)) unexpandedItems.push(item);
    }
    if (tacticalPriorSig) {
      const idx = unexpandedItems.findIndex((it) => actionSig(it.action) === tacticalPriorSig);
      if (idx > 0) {
        const [it] = unexpandedItems.splice(idx, 1);
        unexpandedItems.unshift(it);
      }
    }
    root.children = keptChildren;
    root.ranked = normalizePriors(expandedItems.concat(unexpandedItems));
    root.expandedCount = expandedItems.length;
  } else {
    if (tacticalPriorSig) {
      const idx = rootRanked.findIndex((it) => actionSig(it.action) === tacticalPriorSig);
      if (idx > 0) {
        const [it] = rootRanked.splice(idx, 1);
        rootRanked.unshift(it);
      }
    }
    root.ranked = normalizePriors(rootRanked);
    root.expandedCount = 0;
  }

  // Build recent 24-ply repetition count map before search so selection
  // gently discourages looping moves without dropping repeated tactics from top results.
  const recentHistory = Array.isArray(opts.history) ? opts.history.slice(-24) : [];
  const historyCounts = new Map();
  for (let i = 0; i < recentHistory.length; i++) {
    const h = recentHistory[i];
    historyCounts.set(h, (historyCounts.get(h) || 0) + 1);
  }
  const hasHistory = historyCounts.size > 0;

  const computeIsAttackOrKill = (act) => {
    if (!act || act.type !== 'MOVE') return false;
    const pieces = rootState.pieces || [];
    const r = act.data?.r;
    const c = act.data?.c;
    if (r === null || r === undefined || c === null || c === undefined) return false;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (!alivePiece(p) || p.team === rootSide) continue;
      if (Math.hypot(p.col - c, p.row - r) < 0.7) return true;
    }
    return false;
  };

  if (reused) {
    for (let i = 0; i < root.children.length; i++) {
      root.children[i]._isAttackOrKill = computeIsAttackOrKill(root.children[i].action);
    }
  }

  const isAttackOrKill = (child) => {
    if (child._isAttackOrKill !== undefined) return child._isAttackOrKill;
    const hit = computeIsAttackOrKill(child.action);
    child._isAttackOrKill = hit;
    return hit;
  };

  const childPenalty = (child) => {
    if (!hasHistory || rootLeaderThreatened) return 0;
    let repeats = (child.posSig && historyCounts.get(child.posSig)) || historyCounts.get(child.sig) || 0;
    if (!repeats && child.state) {
      const fSig = child._fullSig ??= boardSig(child.state);
      repeats = historyCounts.get(fSig) || 0;
    }
    if (repeats === 0) return 0;
    if (isAttackOrKill(child)) return 0;
    return Math.min(0.3, repeats * 0.08);
  };
  const rootSelectPenalty = hasHistory && !rootLeaderThreatened ? (ch) => childPenalty(ch) * 0.35 : null;
  const innerSelectPenalty = hasHistory && !rootLeaderThreatened ? (ch) => {
    const repeats = (ch.posSig && historyCounts.get(ch.posSig)) || historyCounts.get(ch.sig) || 0;
    return repeats > 0 ? Math.min(0.3, repeats * 0.08) * 0.2 : 0;
  } : null;
  const evalCache = leafMode === 'static' ? new Map() : null;
  const fastLeafCache = (fastLeafMove && leafMode === 'static') ? new Map() : null;

  let nodes = reused ? Math.max(1, reused.visits) : 1;
  let iterations = 0;
  const sample = opts.resourceSample;
  let exitReason = 'iterations';
  let depthSum = 0;
  const history = opts.replyHistory;
  const predictions = history?.opponent === oppSide && Array.isArray(history.recent) &&
    (history.ply < 7 || history.recent.length >= 3) ? new Map() : null;
  const checkStop = earlyStop && maxIterations === Infinity ? createStopCheck() : null;

  // Reserve a tiny 3% margin for post-loop sorting and effectiveness validation.
  const loopDeadlineMs = timeMs > 20 ? timeMs * 0.97 : timeMs;
  const maxDynamicDeadlineMs = (opts.dynamicTime !== false && maxIterations === Infinity && timeMs >= 200)
    ? timeMs * (opts.strictBudget ? 1 : 1.09)
    : loopDeadlineMs;
  const useQuiescence = opts.useQuiescence !== false && leafMode === 'static';
  const useRootRecheck = opts.rootRecheck !== false;
  let rootRechecked = false;
  let qChecks = 0;

  // A newly expanded position is often selected again almost immediately.
  // Retain a bounded window, then drop unexpanded boards as before.
  const boards = boardWindow(timeMs);
  const recentLeaves = new Array(32);
  let nextLeaf = 0;
  while (iterations < maxIterations) {
    const now = nowMs();
    if (iterations > 0 && (now - t0) >= loopDeadlineMs) {
      // Dynamic extension (up to +9% over soft cap, staying under strict 15% ceiling)
      // only when top-2 root moves are tightly contested on a tactical board.
      if ((now - t0) >= maxDynamicDeadlineMs || root.children.length < 2) {
        exitReason = 'deadline';
        break;
      }
      let v1 = 0, v2 = 0;
      const rc = root.children;
      const av = arena ? arena.visits : null;
      for (let i = 0; i < rc.length; i++) {
        const ch = rc[i];
        const v = (av && ch._aIdx >= 0) ? av[ch._aIdx] : ch.visits;
        if (v >= v1) { v2 = v1; v1 = v; }
        else if (v > v2) { v2 = v; }
      }
      if (v1 <= 0 || v2 < v1 * 0.85) {
        exitReason = 'deadline';
        break;
      }
    }
    if (checkStop && iterations > 0 && (iterations & 127) === 0 && root.children.length >= 2) {
      let leader;
      let bestV = 0, secondV = 0, totalV = 0;
      let bestQ = 0, secondQ = 0;
      const rc = root.children;
      const av = arena ? arena.visits : null;
      const avs = arena ? arena.valueSum : null;
      for (let i = 0; i < rc.length; i++) {
        const ch = rc[i];
        const v = (av && ch._aIdx >= 0) ? av[ch._aIdx] : ch.visits;
        const vs = (avs && ch._aIdx >= 0) ? avs[ch._aIdx] : ch.valueSum;
        const q = v > 0 ? (ch.side === root.side ? vs / v : -vs / v) : -1;
        totalV += v;
        if (v >= bestV) {
          secondV = bestV; secondQ = bestQ;
          leader = ch;
          bestV = v; bestQ = q;
        } else if (v > secondV) {
          secondV = v; secondQ = q;
        }
      }
      const elapsed = now - t0;
      const remainingMs = loopDeadlineMs - elapsed;
      if (remainingMs > 0 && elapsed > 0) {
        const reason = checkStop({
          leader, visits: bestV, second: secondV, total: totalV, gap: bestQ - secondQ,
          iterations, depthSum, elapsed, deadline: loopDeadlineMs, dynamic: opts.dynamicTime !== false
        });
        if (reason) {
          exitReason = reason;
          break;
        }
        // Root-only re-check: if top-2 moves are close after 50% of budget, unprune up to 2 skipped
        // candidates (preferring abilities) right to the front of the unexpanded queue.
        if (useRootRecheck && !rootRechecked && elapsed >= timeMs * 0.50 &&
            Math.abs(bestQ - secondQ) < 0.08 && root.expandedCount < root.ranked.length) {
          rootRechecked = true;
          const start = root.expandedCount;
          let promoted = 0;
          for (let ri = start; ri < root.ranked.length && promoted < 2; ri++) {
            const act = root.ranked[ri].action;
            if (act && (act.type === 'ABILITY' || act.type === 'COMPOSITE')) {
              const [it] = root.ranked.splice(ri, 1);
              it.prior = Math.max(it.prior, 0.04);
              root.ranked.splice(start + promoted, 0, it);
              promoted++;
            }
          }
          if (promoted === 0 && start < root.ranked.length) {
            root.ranked[start].prior = Math.max(root.ranked[start].prior, 0.04);
          }
        }
      }
    }

    let node = root;
    let depth = 0;

    // Selection
    while (!node.terminal) {
      const target = targetChildrenCount(node, width, contextPriors, depth, selectiveWidening, tt, entropyWidening, arena, boards);
      if (node.children.length < target && node.expandedCount < node.ranked.length) {
        break;
      }
      if (node.children.length === 0) break;
      const effCPuct = (selectivePuct && depth >= 2 && !isTacticalNode(node)) ? phaseCPuct * 0.85 : phaseCPuct;
      let factors = null;
      if (predictions && depth === 1 && node.side === oppSide) {
        let entry = predictions.get(node);
        if (!entry) {
          entry = {
            boosts: replyFactors(openingCounts, history, rootState.battleFormat, rootSide, node.action),
            factors: []
          };
          predictions.set(node, entry);
        }
        factors = entry.factors;
        while (factors.length < node.children.length) {
          const key = replyToken(node.children[factors.length].action);
          factors.push(1 + (entry.boosts.get(key) || 0));
        }
      }
      node = selectChild(node, effCPuct, node === root ? rootSelectPenalty : innerSelectPenalty, tt, phaseFpu, minimaxAlpha, amaf, arena, factors);
      depth++;
    }

    // Expansion + Evaluation
    let leaf = node;
    if (!node.terminal && node.expandedCount < node.ranked.length) {
      const child = expandOne(node, profile, depth, contextPriors, ordering, selectiveWidening, tt, fastLeafCache, evalCache, arena, boards);
      if (child) {
        if (node === root) child._isAttackOrKill = computeIsAttackOrKill(child.action);
        nodes++;
        depth++;
        leaf = child;
      }
    }

    let leafVal;
    if (typeof leaf._fastLeafVal === 'number') {
      leafVal = leaf._fastLeafVal;
      leaf._fastLeafVal = undefined;
    } else if (leaf.terminal) {
      leafVal = terminalValue(leaf.terminal, leaf.side);
    } else if (leafMode === 'rollout' && rolloutFn) {
      const leafState = ensureNodeState(leaf, boards);
      leafVal = leafState ? rolloutFn(leafState, leaf.side, opts) : 0;
    } else {
      const cacheKey = leaf.sig;
      if (evalCache.has(cacheKey)) {
        leafVal = evalCache.get(cacheKey);
      } else {
        const leafState = ensureNodeState(leaf, boards);
        leafVal = leafState ? evaluate(leafState, leaf.side, profile) : 0;
        // 1-ply leaf quiescence on noisy tactical states only (budget-bounded)
        if (useQuiescence && leafState && depth >= 2 && depth <= 6 && leaf.isTactical && qChecks < 96 && (nowMs() - t0) < loopDeadlineMs * 0.9) {
          qChecks++;
          leafVal = leafQuiescence(leafState, leaf.side, profile, leafVal, t0 + loopDeadlineMs);
        }
        evalCache.set(cacheKey, leafVal);
      }
      leaf._rawEvalForSide = leafVal;
    }

    if (leaf.parent && leaf.parent !== root && leaf.children.length === 0) {
      if (leaf.terminal || leaf === node) {
        discardBoard(leaf);
      } else {
        const oldest = recentLeaves[nextLeaf];
        if (oldest) {
          if (oldest.children.length) boards.keep(oldest);
          else discardBoard(oldest);
        }
        recentLeaves[nextLeaf] = leaf;
        nextLeaf = (nextLeaf + 1) % recentLeaves.length;
      }
    }

    if (ordering && leaf !== node) recordOrderingResult(node, leaf, depth - 1, leafVal, ordering);
    backpropagate(leaf, leaf.side, leafVal, tt, amaf, arena);
    iterations++;
    if (sample && (iterations & 255) === 0) sample();
    depthSum += depth;
  }
  const searchMs = nowMs() - t0;
  if (sample) sample();

  for (const recent of recentLeaves) {
    if (recent) discardBoard(recent);
  }
  boards.release();
  if (arena) syncArenaToTree(root, arena);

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
    tree: { root, contextPriors, moveOrdering },
    stats: {
      iterations,
      orderingPromotions: ordering?.promotions ?? 0,
      nodes,
      depthAvg: iterations > 0 ? depthSum / iterations : 0,
      rootValue,
      exitReason,
      searchMs,
      reused: Boolean(reused),
      reusedVisits,
      ttRestored,
      ttHits: tt?.hits ?? 0,
      ttMisses: tt?.misses ?? 0,
      ttPromoteHits: tt?.promoteHits ?? 0,
      ttRankedHits: tt?.rankedHits ?? 0,
      ...tacticalStats,
      top
    }
  };
  } finally {
    if (tt) resetTT(tt);
    sharedMoveCache.clear();
    setActiveSharedMoveCache(prevSharedMoveCache);
  }
}
