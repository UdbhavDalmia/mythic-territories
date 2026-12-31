/**
 * shared/ai/select.js
 *
 * Pure, deterministic category-budget selector operating on the full scored
 * pool returned by candidates(gs, actions, { maxKeep: 9999, minKeep: 9999 }).
 *
 * Categories:
 *   - always keep (outside budgets): win-in-one, defenses against enemy
 *     win-in-one, SACRIFICE, RELEASE, ASCENSION_CHOICE, DESPAWN,
 *     CANCEL_HIT_AND_RUN, and hit-and-run moves.
 *   - attacks: top A by prior/score (kills and Leader attacks first).
 *   - abilities: best target of EACH ready ability always, then extra targets
 *     only while ability budget B_ab is not used up (at most B_ab total).
 *   - quiet moves: up to R (best quiet move of up to R different pieces),
 *     plus up to 2 safe retreats for threatened units (if marked).
 *
 * Options:
 *   - sortedRest: when true, caller guarantees quiet moves and each ability
 *     group in `pool` are already sorted descending by rank, skipping re-sorts.
 */

import { alive, isLeader } from './helpers.js';

const ALWAYS_KEEP_TYPES = new Set([
  'SACRIFICE',
  'RELEASE',
  'ASCENSION_CHOICE',
  'DESPAWN',
  'CANCEL_HIT_AND_RUN'
]);

function getPieceAt(r, c, pieces) {
  if (!pieces) return null;
  let best = null;
  let bestDistSq = 0.49;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!alive(p)) continue;
    const dr = p.row - r;
    if (dr > 0.7 || dr < -0.7) continue;
    const dc = p.col - c;
    if (dc > 0.7 || dc < -0.7) continue;
    const dSq = dr * dr + dc * dc;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = p;
      if (dSq === 0) return p;
    }
  }
  return best;
}

export function selectCandidates(pool, opts = {}) {
  const A = opts.A ?? 5;
  const B_ab = opts.B_ab ?? 8;
  const R = opts.R ?? 5;
  const minKeep = typeof opts.minKeep === 'number' ? opts.minKeep : 0;
  const maxKeep = typeof opts.maxKeep === 'number' ? opts.maxKeep : Infinity;
  const rankOf = (o) => (typeof o.score === 'number' ? o.score : o.prior);
  const gs = opts.gs || null;
  const side = gs?.currentTurn || null;
  const pieces = gs?.pieces || null;
  const isHitAndRun = Boolean(gs?.pendingHitAndRun && (!side || gs.pendingHitAndRun.team === side));

  const always = [];
  const attacks = [];
  const abilitiesByKey = new Map();
  const quietMoves = [];

  for (let i = 0; i < pool.length; i++) {
    const item = pool[i];
    const a = item.action;
    if (!a) continue;
    const t = a.type;

    if (ALWAYS_KEEP_TYPES.has(t) || isHitAndRun || item.mustKeep) {
      always.push(item);
      continue;
    }

    if (t === 'ABILITY' || t === 'COMPOSITE') {
      const key = t === 'COMPOSITE'
        ? `GlacialWall:${a.pieceId ?? ''}`
        : `${a.data?.pieceId ?? ''}:${a.data?.abilityKey ?? ''}`;
      let group = abilitiesByKey.get(key);
      if (!group) {
        group = [];
        abilitiesByKey.set(key, group);
      }
      group.push(item);
      continue;
    }

    if (t === 'MOVE') {
      if (typeof item.isAttack === 'boolean') {
        if (item.isAttack) {
          attacks.push({ item, isLeaderTarget: Boolean(item.isLeaderTarget) });
          continue;
        }
      } else if (pieces && side) {
        const def = getPieceAt(a.data?.r, a.data?.c, pieces);
        if (def && def.team !== side) {
          attacks.push({ item, isLeaderTarget: isLeader(def) });
          continue;
        }
      }
      quietMoves.push(item);
      continue;
    }
  }

  // Sort attacks: Leader attacks first, then by raw score (or prior) desc
  attacks.sort((x, y) => {
    if (x.isLeaderTarget !== y.isLeaderTarget) return x.isLeaderTarget ? -1 : 1;
    return rankOf(y.item) - rankOf(x.item);
  });

  const kept = [...always];
  const keptSet = new Set(kept);

  // Attacks budget: top A
  for (let i = 0; i < attacks.length && i < A && kept.length < maxKeep; i++) {
    if (!keptSet.has(attacks[i].item)) {
      kept.push(attacks[i].item);
      keptSet.add(attacks[i].item);
    }
  }

  // Reserve up to 3 COMBINED safe-retreat + quiet-move slots BEFORE extra abilities
  // so ready abilities never crowd out escapes, and quiet moves never crowd out abilities.
  if (!opts.sortedRest) quietMoves.sort((a, b) => rankOf(b) - rankOf(a));
  const seenPieces = new Set();
  const reservedQuietTotal = Math.min(3, R);
  let retreatCount = 0;
  for (let i = 0; i < quietMoves.length && retreatCount < Math.min(2, reservedQuietTotal) && kept.length < maxKeep; i++) {
    const it = quietMoves[i];
    if (!it.safeRetreat) continue;
    const pId = it.action?.data?.pieceId;
    if (seenPieces.has(pId)) continue;
    seenPieces.add(pId);
    if (!keptSet.has(it)) {
      kept.push(it);
      keptSet.add(it);
      retreatCount++;
    }
  }
  let qCount = retreatCount;
  for (let i = 0; i < quietMoves.length && qCount < reservedQuietTotal && kept.length < maxKeep; i++) {
    const it = quietMoves[i];
    const pId = it.action?.data?.pieceId;
    if (seenPieces.has(pId)) continue;
    seenPieces.add(pId);
    if (!keptSet.has(it)) {
      kept.push(it);
      keptSet.add(it);
      qCount++;
    }
  }

  // Abilities budget: best target of EACH ready ability always, then extras up to B_ab total
  const extras = [];
  let abCount = 0;
  for (const group of abilitiesByKey.values()) {
    if (!opts.sortedRest) group.sort((a, b) => rankOf(b) - rankOf(a));
    const best = group[0];
    if (best && !keptSet.has(best) && kept.length < maxKeep) {
      kept.push(best);
      keptSet.add(best);
      abCount++;
    }
    for (let i = 1; i < group.length; i++) {
      extras.push(group[i]);
    }
  }
  extras.sort((a, b) => rankOf(b) - rankOf(a));
  for (let i = 0; i < extras.length && abCount < B_ab && kept.length < maxKeep; i++) {
    if (!keptSet.has(extras[i])) {
      kept.push(extras[i]);
      keptSet.add(extras[i]);
      abCount++;
    }
  }

  // Fill remaining quiet move quota up to R different pieces
  for (let i = 0; i < quietMoves.length && qCount < R && kept.length < maxKeep; i++) {
    const it = quietMoves[i];
    const pId = it.action?.data?.pieceId;
    if (seenPieces.has(pId)) continue;
    seenPieces.add(pId);
    if (!keptSet.has(it)) {
      kept.push(it);
      keptSet.add(it);
      qCount++;
    }
  }

  // Optional minKeep backfill from highest-ranked remaining items (quiet moves, extras, attacks)
  if (minKeep > 0 && kept.length < minKeep) {
    const overflow = [];
    for (let i = 0; i < quietMoves.length; i++) {
      if (!keptSet.has(quietMoves[i])) overflow.push(quietMoves[i]);
    }
    for (let i = 0; i < extras.length; i++) {
      if (!keptSet.has(extras[i])) overflow.push(extras[i]);
    }
    for (let i = 0; i < attacks.length; i++) {
      if (!keptSet.has(attacks[i].item)) overflow.push(attacks[i].item);
    }
    overflow.sort((a, b) => rankOf(b) - rankOf(a));
    for (let i = 0; i < overflow.length && kept.length < minKeep && kept.length < maxKeep; i++) {
      const it = overflow[i];
      if (!keptSet.has(it)) {
        kept.push(it);
        keptSet.add(it);
      }
    }
  }

  // Never drop SWITCH_TURN when it is the sole legal action in the pool
  if (kept.length === 0 && pool.length > 0) {
    kept.push(pool[0]);
    keptSet.add(pool[0]);
  }

  // Re-normalize priors to sum to 1 (with small floor so kept actions are never starved in PUCT)
  const out = new Array(kept.length);
  let sum = 0;
  for (let i = 0; i < kept.length; i++) {
    const o = kept[i];
    const prior = o.prior > 0 ? o.prior : 0;
    out[i] = { action: o.action, prior };
    sum += prior;
  }
  if (out.length > 0) {
    if (sum > 0) {
      let normSum = 0;
      for (let i = 0; i < out.length; i++) {
        out[i].prior = Math.max(1e-4, out[i].prior / sum);
        normSum += out[i].prior;
      }
      for (let i = 0; i < out.length; i++) out[i].prior /= normSum;
    } else {
      const u = 1 / out.length;
      for (let i = 0; i < out.length; i++) out[i].prior = u;
    }
  }

  if (opts.skipStats) return out;
  Object.defineProperty(out, 'meta', {
    value: {
      alwaysCount: always.length,
      keptTotal: out.length,
      keptOutsideAlways: Math.max(0, out.length - always.length)
    },
    enumerable: false
  });
  return out;
}
