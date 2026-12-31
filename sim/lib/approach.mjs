import * as C from '../../shared/constants.js';
import { alive } from '../../shared/ai/helpers.js';

/**
 * Lightweight scripted action helper for simulation/soak scripts:
 * 75% attack any reachable enemy, else 85% move toward the nearest enemy
 * (never casts abilities). Distinct from the BOT INTERFACE baseline bot
 * in `sim/bots/approach.mjs` (`chooseAction()`), which uses abilities and
 * targets the enemy Leader.
 */
export function approachAction(gs, acts, rand) {
  if (acts.length === 0) return null;
  const side = gs.currentTurn;
  const pieces = gs.pieces || [];
  const attacks = [];
  const moves = [];
  for (let i = 0; i < acts.length; i++) {
    const a = acts[i];
    if (a.type === 'MOVE') {
      moves.push(a);
      const t = C.getPieceAt(a.data.r, a.data.c, pieces);
      if (t && t.team !== side && alive(t)) attacks.push(a);
    }
  }
  if (attacks.length > 0 && rand() < 0.75) {
    return attacks[Math.floor(rand() * attacks.length)];
  }
  if (moves.length > 0) {
    const enemies = pieces.filter((p) => alive(p) && p.team !== side);
    if (enemies.length > 0) {
      let best = moves[0];
      let bd = Infinity;
      for (let i = 0; i < moves.length; i++) {
        const m = moves[i];
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          const d = Math.hypot(m.data.r - e.row, m.data.c - e.col);
          if (d < bd) { bd = d; best = m; }
        }
      }
      if (rand() < 0.85) return best;
      return moves[Math.floor(rand() * moves.length)];
    }
  }
  return acts[Math.floor(rand() * acts.length)];
}
