import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initGame, updateVoronoiState } from '../../shared/logic.js';
import { boardFor, insideBoard, shrineTiles } from '../../shared/modes/battleConfig.js';
import { cloneForSearch, legalActions, applyAction } from '../../shared/ai/engine.js';
import { positionalKey, fullStateKey, zobristStateKey } from '../../shared/ai/helpers.js';
import { buildCtx } from '../../shared/ai/ctx.js';
import { search } from '../../shared/ai/mcts.js';
import { serializeGameStatePayload, parseAndRehydrateState } from '../../shared/gameStateCodec.js';
import { syncTerritorySetsDirect } from '../../shared/voronoi.js';

for (const [format, size, army, min] of [['classic',10,10,0], ['classic9',9,8,0], ['quick',8,6,1]]) {
  test(format + ' preserves geometry and roster in saves and AI clones', () => {
    const gs = initGame({ quiet: true }, format);
    gs.gameStarted = true;
    const payload = serializeGameStatePayload(gs);
    if (format === 'classic') assert.equal(JSON.parse(payload).battleFormat, undefined);
    for (const state of [gs, parseAndRehydrateState(payload), cloneForSearch(gs)]) {
      const board = boardFor(state);
      assert.equal(board.size, size);
      assert.equal(board.min, min);
      const ctx = buildCtx(state);
      assert.equal(ctx.shrine.row, min + (size - 1) / 2);
      assert.equal(ctx.territory.area, size * size);
      if (format === 'classic9') assert.equal(ctx.territory.threshold, 25);
      for (const team of ['snow','ash']) assert.equal(ctx.byTeam[team].length, army);
      assert.equal(new Set(state.pieces.map(p => p.row * 10 + p.col)).size, 2 * army);
      for (const p of state.pieces) assert.ok(insideBoard(state,p.row,p.col));
      updateVoronoiState(state, true);
      const exact = [state.snowTerritory, state.ashTerritory].map(s => new Set(s));
      syncTerritorySetsDirect(state);
      assert.deepEqual([state.snowTerritory, state.ashTerritory], exact);
      for (const tile of [...exact[0], ...exact[1]]) {
        const [r,c] = tile.split(',').map(Number);
        assert.ok(r >= min && c >= min && r < min + size && c < min + size);
      }
    }
  });
}

test('Classic 9 has a centered shrine and distinct search keys', () => {
  const gs = initGame({ quiet: true }, 'classic9');
  assert.equal(shrineTiles(gs).length, 5);
  for (const [r,c] of shrineTiles(gs)) assert.ok(Math.abs(r-4)+Math.abs(c-4) <= 1);
  for (const key of [positionalKey, fullStateKey, zobristStateKey]) {
    assert.equal(new Set(['classic9','quick',undefined].map(battleFormat => key({ ...gs, battleFormat }))).size, 3);
  }
});

test('Classic 9 rejects outer targets and keeps both armies inside after AI actions', () => {
  const gs = cloneForSearch(initGame({ quiet: true }, 'classic9'));
  for (const side of ['snow','ash']) {
    gs.currentTurn = side;
    const leader = gs.pieces.find(p => p.team === side);
    for (const action of [
      { type: 'MOVE', data: { pieceId: leader.id, r: 9, c: 4 } },
      { type: 'ABILITY', data: { pieceId: leader.id, abilityKey: leader.ability.key, target: { r: 4, c: 9 } } }
    ]) assert.equal(applyAction(cloneForSearch(gs), action).applied, false);
    for (const a of legalActions(gs)) {
      const t = a.type === 'MOVE' ? a.data : a.data?.target;
      if (t) assert.ok(insideBoard(gs,t.r,t.c));
      const child = cloneForSearch(gs);
      assert.ok(applyAction(child, a).applied, JSON.stringify(a));
      assert.ok(child.pieces.every(p => insideBoard(child, p.row, p.col)));
    }
    const { action } = search(gs, { timeMs: 200, maxIterations: 32 });
    assert.ok(applyAction(cloneForSearch(gs), action).applied);
  }
});

test('Classic 9 paired benchmark reports opening order and shrine events', async () => {
  const { execFileSync } = await import('node:child_process');
  const raw = execFileSync(process.execPath, [
    '--import', './test/helpers/registerHooks.js', 'sim/quick_battle.mjs',
    '--format=classic9', '--pairs=1', '--seed=45000', '--iters=8', '--cap=8', '--json'
  ], { encoding: 'utf8', timeout: 20000 });
  const { games, summary } = JSON.parse(raw);
  assert.deepEqual(games.map(g => g.first), ['snow', 'ash']);
  assert.equal(summary.all.visited, games.filter(g => g.firstShrine !== null).length);
  assert.equal(summary.all.openerWins, games.filter(g => g.first === g.winner).length);
  assert.equal(summary.all.ascended, games.filter(g => g.ascensions > 0).length);
  assert.equal(summary.all.overloaded, games.filter(g => g.overloads > 0).length);
  assert.ok(games.every(g => g.charges >= g.overloads && g.overloads >= g.ascensions));
});
