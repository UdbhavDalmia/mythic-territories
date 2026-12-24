/**
 * sim/bots/approach.mjs
 * Baseline bot: attack if possible, else ability (30%), else move toward enemy Leader.
 */

import * as C from '../../shared/constants.js';

const alive = (p) => p && (typeof p.currentHp !== 'number' || p.currentHp > 0);
const isLeader = (p) =>
  Boolean(p && (p.isLeader === true || (typeof p.key === 'string' && (p.key.includes('Lord') || p.key.includes('Tyrant')))));

export function chooseAction(gs, legalActions, opts = {}) {
  if (!legalActions || legalActions.length === 0) return null;
  const rng = opts.rng || Math.random;
  const side = gs.currentTurn;
  const pieces = gs.pieces || [];

  // 1. Attack moves
  const attacks = [];
  const moves = [];
  const abilities = [];
  for (let i = 0; i < legalActions.length; i++) {
    const a = legalActions[i];
    if (a.type === 'MOVE') {
      const def = C.getPieceAt(a.data.r, a.data.c, pieces);
      if (def && alive(def) && def.team !== side) attacks.push(a);
      else moves.push(a);
    } else if (a.type === 'ABILITY' || a.type === 'COMPOSITE') {
      abilities.push(a);
    }
  }

  if (attacks.length > 0) {
    return attacks[Math.floor(rng() * attacks.length)];
  }

  // 2. Ability with 30% chance
  if (abilities.length > 0 && rng() < 0.3) {
    return abilities[Math.floor(rng() * abilities.length)];
  }

  // 3. Move toward enemy Leader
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
    return best;
  }

  return legalActions[Math.floor(rng() * legalActions.length)];
}
