/**
 * shared/ai/bot.js
 *
 * Production AI bot entry point. Implements BOT INTERFACE:
 *   chooseAction(gs, opts) -> { action, info: { ms, iterations, note? } }
 *
 * Currently a deterministic STUB using the approach policy (attack, then
 * ability, then move toward enemy Leader). Never mutates `gs`, never returns
 * SWITCH_TURN when another legal action exists.
 */

import * as C from '../constants.js';
import { legalActions } from './engine.js';

const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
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

export function chooseAction(gs, opts = {}) {
  const t0 = nowMs();
  const rawActs = legalActions(gs);
  if (!rawActs || rawActs.length === 0) {
    return { action: null, info: { ms: nowMs() - t0, iterations: 0, note: 'no-legal-actions' } };
  }

  // Never use SWITCH_TURN if any other legal action exists.
  const nonSwitch = rawActs.filter((a) => a.type !== 'SWITCH_TURN');
  const acts = nonSwitch.length > 0 ? nonSwitch : rawActs;

  const rng = seededRng(opts.seed ?? 1);
  const side = gs.currentTurn;
  const pieces = gs.pieces || [];

  const attacks = [];
  const abilities = [];
  const moves = [];
  for (let i = 0; i < acts.length; i++) {
    const a = acts[i];
    if (a.type === 'MOVE') {
      const def = C.getPieceAt(a.data?.r, a.data?.c, pieces);
      if (def && alive(def) && def.team !== side) attacks.push(a);
      else moves.push(a);
    } else if (a.type === 'ABILITY' || a.type === 'COMPOSITE') {
      abilities.push(a);
    }
  }

  let action;
  let note;
  if (attacks.length > 0) {
    action = attacks[Math.floor(rng() * attacks.length)];
    note = 'stub-attack';
  } else if (abilities.length > 0 && rng() < 0.3) {
    action = abilities[Math.floor(rng() * abilities.length)];
    note = 'stub-ability';
  } else {
    const enemyLeader = pieces.find((p) => alive(p) && p.team !== side && isLeader(p));
    if (moves.length > 0 && enemyLeader) {
      let best = moves[0];
      let bestDist = Infinity;
      for (let i = 0; i < moves.length; i++) {
        const m = moves[i];
        const d = Math.hypot(m.data.r - enemyLeader.row, m.data.c - enemyLeader.col);
        if (d < bestDist) {
          bestDist = d;
          best = m;
        }
      }
      action = best;
      note = 'stub-approach';
    } else {
      action = acts[Math.floor(rng() * acts.length)];
      note = 'stub-fallback';
    }
  }

  return {
    action,
    info: { ms: nowMs() - t0, iterations: 1, note }
  };
}
