/**
 * shared/ai/rollout.js
 *
 * Fast, pure, deterministic, browser/Web-Worker-safe rollout policy for MCTS.
 * Clones ONCE per rollout and plays `depth` plies in place on the scratch clone.
 * Never calls candidates(), never uses Math.random, never mutates `gs`.
 *
 * Exports:
 *   rollout(gs, { team, depth, rng, profile, stats }) -> number in [-1, 1]
 */

import * as C from '../constants.js';
import { getEffectiveDefense, getEffectiveStrength } from '../utils.js';
import { cloneForSearch, legalActions, applyAction, isTerminal } from './engine.js';
import { evaluate } from './evaluate.js';

const alive = (p) => p && (typeof p.currentHp !== 'number' || p.currentHp > 0);
const isLeader = (p) =>
  Boolean(p && (p.isLeader === true || (typeof p.key === 'string' && (p.key.includes('Lord') || p.key.includes('Tyrant')))));

function defaultSeededRng(seed) {
  let a = (seed ?? 1) >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function terminalScore(term, team) {
  if (!term.winner) return 0;
  return term.winner === team ? 1 : -1;
}

function pickWeighted(items, weights, rand) {
  let sum = 0;
  for (let i = 0; i < weights.length; i++) sum += weights[i];
  if (sum <= 0) return items[Math.floor(rand() * items.length)];
  let r = rand() * sum;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

function findOccupyingEnemy(gs, r, c, side) {
  const pieces = gs.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!alive(p) || p.team === side) continue;
    if (Math.hypot(p.col - c, p.row - r) < 0.7) return p;
  }
  return null;
}

function pickRolloutAction(gs, acts, rand) {
  if (acts.length === 1) return acts[0];

  const nonSwitch = [];
  for (let i = 0; i < acts.length; i++) {
    if (acts[i].type !== 'SWITCH_TURN') nonSwitch.push(acts[i]);
  }
  const pool = nonSwitch.length > 0 ? nonSwitch : acts;
  if (pool.length === 1) return pool[0];

  // Pending Ascension: sample among ASCENSION_CHOICE options
  if (gs.pendingAscension) {
    return pool[Math.floor(rand() * pool.length)];
  }

  const side = gs.currentTurn;
  const pieces = gs.pieces || [];

  // Pending Hit-and-Run: pick MOVE away from nearest enemy (or stay/cancel)
  if (gs.pendingHitAndRun?.team === side) {
    const enemies = [];
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (alive(p) && p.team !== side) enemies.push(p);
    }
    if (enemies.length === 0) return pool[0];
    let best = pool[0];
    let bestScore = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const a = pool[i];
      if (a.type !== 'MOVE') {
        if (0 > bestScore) { bestScore = 0; best = a; }
        continue;
      }
      let minD = Infinity;
      for (let j = 0; j < enemies.length; j++) {
        const d = Math.hypot(a.data.r - enemies[j].row, a.data.c - enemies[j].col);
        if (d < minD) minD = d;
      }
      const s = minD + rand() * 0.25;
      if (s > bestScore) { bestScore = s; best = a; }
    }
    return best;
  }

  // Build fast piece lookups once per ply (alive enemies + id -> piece)
  const byId = Object.create(null);
  const enemies = [];
  let enemyLeader = null;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!alive(p)) continue;
    byId[p.id] = p;
    if (p.team !== side) {
      enemies.push(p);
      if (!enemyLeader && isLeader(p)) enemyLeader = p;
    }
  }

  const attacks = [];
  const atkWeights = [];
  const abilities = [];
  const moves = [];
  const moveWeights = [];

  let bestKill = null;
  let bestKillScore = -Infinity;

  for (let i = 0; i < pool.length; i++) {
    const a = pool[i];
    if (a.type === 'MOVE') {
      const r = a.data.r;
      const c = a.data.c;
      let def = null;
      for (let eIdx = 0; eIdx < enemies.length; eIdx++) {
        const e = enemies[eIdx];
        const dr = e.row - r;
        if (dr > 0.7 || dr < -0.7) continue;
        const dc = e.col - c;
        if (dc > 0.7 || dc < -0.7) continue;
        if (dr * dr + dc * dc < 0.49) { def = e; break; }
      }
      if (def) {
        const attacker = byId[a.data.pieceId];
        const hp = typeof def.currentHp === 'number' ? def.currentHp : (def.maxHp ?? 5);
        const effDef = typeof def.def === 'number' ? def.def : 0;
        const effStr = attacker && typeof attacker.strength === 'number' ? attacker.strength : 2;
        const estDmg = Math.max(0.5, effStr - effDef * 0.5);
        const isKill = estDmg >= hp;
        const defIsLeader = isLeader(def);
        if (isKill) {
          const ks = defIsLeader ? 100 : (10 + hp);
          if (ks > bestKillScore) { bestKillScore = ks; bestKill = a; }
        }
        const ehp = Math.max(0.5, hp * (effDef + 6) / 6);
        // Strongly prefer kills, Leader attacks, and lowest-EHP targets
        const w = (10 / ehp) + (defIsLeader ? 18 : 0) + (isKill ? 25 : 0);
        attacks.push(a);
        atkWeights.push(w);
      } else {
        let w = 1;
        if (enemyLeader) {
          const dr = r - enemyLeader.row;
          const dc = c - enemyLeader.col;
          w = 1 / (1 + (dr * dr + dc * dc) * 0.2);
        }
        moves.push(a);
        moveWeights.push(w);
      }
    } else if (a.type === 'ABILITY' || a.type === 'COMPOSITE') {
      abilities.push(a);
    }
  }

  // Always take a likely killing blow immediately in rollouts for sharper tactical signal
  if (bestKill) return bestKill;

  // Tiered fast policy: attacks (85%) > ready abilities (35%) > approach moves > fallback
  if (attacks.length > 0 && (abilities.length === 0 || rand() < 0.85)) {
    return pickWeighted(attacks, atkWeights, rand);
  }
  if (abilities.length > 0 && rand() < 0.35) {
    return abilities[Math.floor(rand() * abilities.length)];
  }
  if (moves.length > 0) {
    return pickWeighted(moves, moveWeights, rand);
  }
  return pool[Math.floor(rand() * pool.length)];
}

/**
 * Plays up to `depth` plies in place on a single scratch clone of `gs`,
 * ending early on terminal states, and returns evaluate() from `team`'s view.
 */
export function rollout(gs, opts = {}) {
  const sim = cloneForSearch(gs);
  const team = opts.team || sim.currentTurn || 'snow';
  const depth = typeof opts.depth === 'number' ? opts.depth : 3;
  const profile = opts.profile || 'balanced';
  const rand = typeof opts.rng === 'function' ? opts.rng : defaultSeededRng(opts.seed ?? 1);
  const stats = opts.stats || null;

  for (let ply = 0; ply < depth; ply++) {
    const term = isTerminal(sim);
    if (term.over) {
      return terminalScore(term, team);
    }
    const acts = legalActions(sim);
    if (acts.length === 0) break;

    const chosen = pickRolloutAction(sim, acts, rand);
    const res = applyAction(sim, chosen);
    if (stats) {
      stats.actions = (stats.actions || 0) + 1;
      if (!res.applied && !res.turnEnded && !res.ascensionPending && !res.gameOver) {
        stats.noops = (stats.noops || 0) + 1;
      }
    }
  }

  const term = isTerminal(sim);
  if (term.over) return terminalScore(term, team);
  return evaluate(sim, team, profile);
}
