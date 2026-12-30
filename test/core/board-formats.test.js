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

for (const [format, size, army, min] of [['classic9',9,8,0], ['quick',8,6,1]]) {
  test(format + ' preserves geometry and roster in saves and AI clones', () => {
    const gs = initGame({ quiet: true }, format);
    gs.gameStarted = true;
    const payload = serializeGameStatePayload(gs);
    assert.equal(JSON.parse(payload).battleFormat, format);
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

test('only Quick and Classic can start, and reset preserves each format', async () => {
  const { resetGame } = await import('../../shared/logic.js');
  assert.throws(() => initGame({}, 'classic'), RangeError);
  for (const format of ['quick', 'classic9']) {
    const gs = initGame({ quiet: true }, format);
    resetGame(gs);
    assert.equal(gs.battleFormat, format);
    assert.equal(gs.pieces.length, format === 'quick' ? 12 : 16);
  }
});

test('Quick balance applies to both the simulation and the ability model', async () => {
  const { getAbilityModel } = await import('../../shared/ai/abilityModels.js');
  const { ABILITIES } = await import('../../shared/constants.js');
  for (const format of ['quick', 'classic9']) {
    const gs = cloneForSearch(initGame({ quiet: true }, format));
    const lord = gs.pieces.find(p => p.key === 'snowFrostLord');
    ABILITIES.FrostfallBlessing.effect(lord, { r: 7, c: 4 }, gs);
    assert.equal(gs.shields.length, format === 'quick' ? 1 : 2);
    assert.equal(gs.frostfallBlessings[0].maxAllies, gs.shields.length);
    const enemy = gs.pieces.find(p => p.key === 'ashAshblade');
    const archer = gs.pieces.find(p => p.key === 'snowFrostArcher');
    const { getEffectiveDefense } = await import('../../shared/utils.js');
    const before = enemy.currentHp;
    const damage = getAbilityModel('FrostShower', gs).flatDamage;
    assert.equal(damage, format === 'quick' ? 3.8 : 4);
    const expected = Math.max(0, damage - getEffectiveDefense(enemy, gs));
    ABILITIES.FrostShower.effect(archer, { r: enemy.row, c: enemy.col }, gs);
    assert.equal(enemy.currentHp, Math.round((before - expected) * 10) / 10);
  }
});

for (const format of ['quick', 'classic9']) {
  test(format + ' charges each army after its own two turns', async () => {
    const { switchTurn } = await import('../../shared/logic.js');
    for (const first of ['snow', 'ash']) {
      const gs = initGame({ quiet: true }, format);
      gs.currentTurn = first;
      gs.gameStarted = true;
      for (let ply = 0; ply < 6; ply++) {
        const abilities = gs.pieces.filter(p => p.team === gs.currentTurn && p.ability);
        assert.ok(abilities.length);
        for (const p of abilities) assert.equal(p.ability.cooldown, 2 - Math.floor(ply / 2));
        assert.equal(legalActions(gs).some(a => a.type === 'ABILITY'), ply >= 4);
        switchTurn(gs);
      }
    }
  });
}

test('shorter attacks preserve movement to empty cells and reject distant enemies', async () => {
  const { getValidMoves, getPieceAttackRadius, getPieceMoveRadius } = await import('../../shared/utils.js');
  const { movePiece } = await import('../../shared/logic.js');
  for (const [key, distance] of [['snowIcebladeDuelist', 2], ['snowFrostArcher', 3]]) {
    const gs = initGame({ quiet: true }, 'quick');
    gs.gameStarted = true;
    const p = gs.pieces.find(u => u.key === key);
    const target = gs.pieces.find(u => u.key === 'ashAshblade');
    gs.pieces = [p, target];
    p.row = p.col = 4;
    const melee = key === 'snowIcebladeDuelist';
    if (melee) p.agility = 2;
    target.row = melee ? 2 : 1;
    target.col = 4;
    const canReach = () => getValidMoves(p, gs).some(m => m.row === target.row && m.col === target.col);
    assert.ok(getPieceAttackRadius(p, gs) < distance);
    assert.equal(canReach(), false);
    assert.equal(movePiece(p, target.row, target.col, false, gs), false);
    if (melee) {
      gs.pieces = [p];
      assert.equal(getPieceMoveRadius(p, gs), 2);
      assert.ok(canReach());
    }
  }
});
