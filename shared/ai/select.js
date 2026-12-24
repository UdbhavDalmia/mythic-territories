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
 */

const ALWAYS_KEEP_TYPES = new Set([
  'SACRIFICE',
  'RELEASE',
  'ASCENSION_CHOICE',
  'DESPAWN',
  'CANCEL_HIT_AND_RUN'
]);

const isLeader = (p) =>
  Boolean(p && (p.isLeader === true || (typeof p.key === 'string' && (p.key.includes('Lord') || p.key.includes('Tyrant')))));

const alive = (p) => p && (typeof p.currentHp === 'number' || p.currentHp > 0);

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
  const R = opts.R ?? 3;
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
      if (pieces && side) {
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

  // Sort attacks: Leader attacks first, then by prior desc
  attacks.sort((x, y) => {
    if (x.isLeaderTarget !== y.isLeaderTarget) return x.isLeaderTarget ? -1 : 1;
    return y.item.prior - x.item.prior;
  });

  const kept = [...always];
  const keptSet = new Set(kept);

  // Attacks budget: top A
  for (let i = 0; i < attacks.length && i < A; i++) {
    if (!keptSet.has(attacks[i].item)) {
      kept.push(attacks[i].item);
      keptSet.add(attacks[i].item);
    }
  }

  // Abilities budget: best target of EACH ready ability always, then extras up to B_ab total
  const extras = [];
  let abCount = 0;
  for (const group of abilitiesByKey.values()) {
    group.sort((a, b) => b.prior - a.prior);
    const best = group[0];
    if (best && !keptSet.has(best)) {
      kept.push(best);
      keptSet.add(best);
      abCount++;
    }
    for (let i = 1; i < group.length; i++) {
      extras.push(group[i]);
    }
  }
  extras.sort((a, b) => b.prior - a.prior);
  for (let i = 0; i < extras.length && abCount < B_ab; i++) {
    if (!keptSet.has(extras[i])) {
      kept.push(extras[i]);
      keptSet.add(extras[i]);
      abCount++;
    }
  }

  // Quiet moves budget: best quiet move of up to R different pieces
  quietMoves.sort((a, b) => b.prior - a.prior);
  const seenPieces = new Set();
  let qCount = 0;
  for (let i = 0; i < quietMoves.length && qCount < R; i++) {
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

  // Re-normalize priors to sum to 1
  const out = kept.map((o) => ({ action: o.action, prior: Math.max(0, o.prior) }));
  const sum = out.reduce((s, o) => s + o.prior, 0);
  if (out.length > 0) {
    if (sum > 0) {
      for (let i = 0; i < out.length; i++) out[i].prior /= sum;
    } else {
      const u = 1 / out.length;
      for (let i = 0; i < out.length; i++) out[i].prior = u;
    }
  }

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
