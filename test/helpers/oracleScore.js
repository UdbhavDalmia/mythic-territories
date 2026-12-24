/**
 * test/helpers/oracleScore.js
 *
 * TEST USE ONLY. True EHP-delta oracle via cloneForSearch + executeAbility /
 * applyGameAction (same team EHP formula as the Phase 2 reference).
 */

import * as Logic from '../../shared/logic.js';
import { applyGameAction } from '../../shared/actions.js';
import { cloneForSearch } from '../../shared/ai/engine.js';
import { getEffectiveDefense } from '../../shared/utils.js';

const alive = (p) => p && (typeof p.currentHp !== 'number' || p.currentHp > 0);
const isLeader = (p) =>
  Boolean(p && (p.isLeader === true || (typeof p.key === 'string' && (p.key.includes('Lord') || p.key.includes('Tyrant')))));

export function teamEhp(gs, team) {
  let sum = 0;
  const pieces = gs?.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!alive(p) || p.team !== team) continue;
    const hp = typeof p.currentHp === 'number' ? p.currentHp : (p.maxHp ?? 5);
    const def = getEffectiveDefense(p, gs);
    sum += hp * (def + 6) / 6;
    if (isLeader(p)) sum += hp;
  }
  return sum;
}

export function oracleEhpDelta(gs, action) {
  const side = gs.currentTurn;
  const opp = side === 'snow' ? 'ash' : 'snow';
  const before = teamEhp(gs, side) - teamEhp(gs, opp);

  const clone = cloneForSearch(gs);
  let ok = false;
  try {
    if (action.type === 'ABILITY') {
      const { pieceId, target, abilityKey } = action.data || {};
      const cpiece = clone.pieces.find((p) => p.id === pieceId);
      if (!cpiece) return { ok: false, delta: 0 };
      Logic.withGameState(clone, () => {
        ok = Logic.executeAbility(cpiece, target ?? null, abilityKey, clone, true);
      });
    } else if (action.type === 'COMPOSITE') {
      ok = Logic.withGameState(clone, () => {
        for (const step of action.steps || []) {
          const res = applyGameAction(clone, step.type, step.data || {});
          if (res.gameOver) break;
        }
        return true;
      });
    } else {
      ok = Logic.withGameState(clone, () => {
        applyGameAction(clone, action.type, action.data || {});
        return true;
      });
    }
  } catch {
    return { ok: false, delta: 0 };
  }
  if (!ok) return { ok: false, delta: 0 };

  const after = teamEhp(clone, side) - teamEhp(clone, opp);
  return { ok: true, delta: after - before };
}
