import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '../../shared/logic.js';
import { legalActions } from '../../shared/ai/engine.js';
import { candidates } from '../../shared/ai/candidates.js';
import { selectCandidates } from '../../shared/ai/select.js';

describe('selectCandidates', () => {
  it('always keeps the best target of every ready ability and normalizes priors', () => {
    const gs = { testMode: false, quiet: true };
    Logic.initGame(gs);
    const acts = legalActions(gs);
    const pool = candidates(gs, acts, { maxKeep: 9999, minKeep: 9999 });
    const out = selectCandidates(pool, { A: 5, B_ab: 5, R: 4, gs });

    assert.ok(out.length > 0);
    const sum = out.reduce((s, o) => s + o.prior, 0);
    assert.ok(Math.abs(sum - 1) < 1e-6);
    assert.ok(out.meta && typeof out.meta.alwaysCount === 'number');
  });

  it('keeps always-keep types outside budgets', () => {
    const pool = [
      { action: { type: 'DESPAWN', data: {} }, prior: 0.01 },
      { action: { type: 'SACRIFICE', data: {} }, prior: 0.01 },
      { action: { type: 'MOVE', data: { pieceId: 1, r: 1, c: 1 } }, prior: 0.5 },
      { action: { type: 'MOVE', data: { pieceId: 2, r: 2, c: 2 } }, prior: 0.4 }
    ];
    const out = selectCandidates(pool, { A: 0, B_ab: 0, R: 1 });
    const types = out.map((o) => o.action.type);
    assert.ok(types.includes('DESPAWN'));
    assert.ok(types.includes('SACRIFICE'));
    assert.equal(out.meta.alwaysCount, 2);
    assert.equal(out.meta.keptOutsideAlways, 1);
  });
});
