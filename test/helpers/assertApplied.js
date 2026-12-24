/**
 * test/helpers/assertApplied.js
 *
 * Verifies that applying an action actually changed the board signature
 * (pieces' id, row, col, hp + currentTurn). Throws if unchanged.
 */

import { applyAction } from '../../shared/ai/engine.js';

export function boardSignature(gs) {
  const pieces = (gs?.pieces || [])
    .filter(Boolean)
    .map((p) => {
      const hp = typeof p.currentHp === 'number' ? p.currentHp : (p.maxHp ?? '');
      const r = typeof p.row === 'number' ? p.row.toFixed(4) : '';
      const c = typeof p.col === 'number' ? p.col.toFixed(4) : '';
      return `${p.id}:${r},${c}:${typeof hp === 'number' ? hp.toFixed(4) : hp}`;
    })
    .sort()
    .join('|');
  return `${gs?.currentTurn ?? ''}#${pieces}`;
}

export function assertApplied(gs, action, applyFn = applyAction) {
  const before = boardSignature(gs);
  const res = applyFn(gs, action);
  const after = boardSignature(gs);
  if (after === before) {
    const label = action ? `${action.type}${action.data?.abilityKey ? ':' + action.data.abilityKey : ''}` : 'null';
    throw new Error(`assertApplied: action ${label} left board signature unchanged (${before})`);
  }
  return res;
}
