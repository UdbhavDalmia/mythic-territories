import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initGame, updateVoronoiState } from '../../shared/logic.js';
import { fullStateKey, zobristStateKey } from '../../shared/ai/helpers.js';
import { evaluate } from '../../shared/ai/evaluate.js';
import { buildCtx } from '../../shared/ai/ctx.js';
import { pillarValue } from '../../shared/ai/tactics.js';
import { CompactBoard } from '../../shared/ai/compactBoard.js';
import { candidates } from '../../shared/ai/candidates.js';
import { legalActions } from '../../shared/ai/engine.js';

function duel() {
  const gs = initGame({ quiet: true, testMode: false });
  gs.gameStarted = true;
  gs.pieces = gs.pieces.filter(p => ['ashAshTyrant', 'snowFrostLord'].includes(p.key));
  for (const p of gs.pieces) {
    p.currentHp = 1;
    p.row = 3;
    p.col = p.team === 'ash' ? 4 : 3;
    p.ability.cooldown = 9;
  }
  updateVoronoiState(gs, true);
  return gs;
}

for (const [team, cooldown, turns] of [
  ['snow', 'helpFromAboveCooldown', 'helpFromAboveActiveTurns'],
  ['ash', 'deathMeteorCooldown', 'deathMeteorInvincibilityTurns']
]) {
  test(team + ' leader protection changes both cache keys and evaluation', () => {
    const gs = duel();
    const leader = gs.pieces.find(p => p.team === team);
    const keys = () => [fullStateKey(gs), zobristStateKey(gs)];
    const ready = keys();
    const score = evaluate(gs, team);
    leader[cooldown] = 9;
    const waiting = keys();
    assert.ok(score > evaluate(gs, team));
    leader[turns] = 1;
    keys().forEach((value, i) => {
      assert.notEqual(ready[i], waiting[i]);
      assert.notEqual(value, waiting[i]);
    });
  });
}

test('a safe Pillar adds no immediate material and an exposed target gets priority', () => {
  const gs = initGame({ quiet: true, testMode: false });
  gs.gameStarted = true;
  gs.currentTurn = 'ash';
  gs.pieces.find(p => p.key === 'ashMagmaShaper').ability.cooldown = 0;
  const action = legalActions(gs).find(a => a.data?.abilityKey === 'ObsidianPillar' &&
    a.data.target.r === 0 && a.data.target.c === 4);
  assert.ok(action);
  const target = gs.pieces.find(p => p.row === 0 && p.col === 4);
  const score = () => candidates(gs, [action], { raw: true })[0].score;
  const ehp = () => buildCtx(gs).units.find(u => u.id === target.id).ehp;
  const safe = score();
  const base = ehp();
  gs.shields = [{ name: 'ObsidianPillarShield', pieceId: target.id, duration: 1, hp: 2 }];
  assert.equal(ehp(), base);
  const enemy = gs.pieces.find(p => p.team === 'snow');
  enemy.row = 0;
  enemy.col = 3;
  assert.equal(pillarValue(target, gs), 1);
  const exposed = ehp();
  gs.shields = [];
  assert.ok(exposed > ehp());
  assert.ok(score() > safe);
});

test('a leading side prefers closing on a vulnerable lone leader', () => {
  const gs = duel();
  const ash = gs.pieces.find(p => p.team === 'ash');
  const snow = gs.pieces.find(p => p.team === 'snow');
  snow.currentHp = snow.maxHp;
  ash.deathMeteorCooldown = 10;
  ash.col = 9;
  const far = evaluate(gs, 'snow');
  ash.col = 5;
  assert.ok(evaluate(gs, 'snow') > far);
  assert.ok(Math.abs(evaluate(gs, 'snow') + evaluate(gs, 'ash')) < 1e-9);
});

test('compact board preserves precision, sparse IDs and fractional occupancy fallback', () => {
  const board = new CompactBoard();
  board.reset();
  board.place({row: 3, col: 4}, 0);
  board.place({row: 3.2, col: 5}, 1);
  assert.equal(board.occupancy[34], 0);
  assert.equal(board.fractional, true);
  for (const id of [0, '0', 90000]) board.hpMap.set(id, id === 0 ? 0.1 : 2.3);
  assert.equal(board.hpMap.get(0), 0.1);
  assert.equal(board.hpMap.get('0'), 2.3);
  assert.equal(board.hpMap.get(90000), 2.3);
  board.reset();
  assert.equal(board.occupancy[34], -1);
  assert.equal(board.fractional, false);
  assert.equal(board.hpMap.get(90000), undefined);
});

test('Classic 9 leaders favor pursuit in a lone duel outside enemy range', () => {
  const gs = duel();
  gs.battleFormat = 'classic9';
  const frost = gs.pieces.find(p => p.team === 'snow');
  const ash = gs.pieces.find(p => p.team === 'ash');
  frost.col = 2;
  ash.col = 7;
  const score = c => candidates(gs, [
    { type: 'MOVE', data: { pieceId: frost.id, r: 3, c } }
  ], { raw: true })[0].score;
  assert.ok(score(3) > score(1));
  delete gs.battleFormat;
  assert.equal(score(3), score(1));
});

test('Pillar discounts a blocked shot and an ability still charging', () => {
  const gs = initGame({ quiet: true });
  const target = gs.pieces.find(p => p.key === 'ashAshTyrant');
  const archer = gs.pieces.find(p => p.key === 'snowFrostArcher');
  const blocker = gs.pieces.find(p => p.key === 'ashAshblade');
  Object.assign(target, { row: 4, col: 4 });
  Object.assign(archer, { row: 4, col: 6 });
  Object.assign(blocker, { row: 4, col: 5 });
  gs.pieces = [target, archer, blocker];
  assert.equal(pillarValue(target, gs), 0);
  archer.ability.cooldown = 0;
  assert.ok(pillarValue(target, gs) > 0 && pillarValue(target, gs) < 1);
});

test('Quick Frostfall prioritizes saving the leader and detects edge hits', () => {
  const gs = initGame({ quiet: true }, 'quick');
  gs.gameStarted = true;
  const lord = gs.pieces.find(p => p.key === 'snowFrostLord');
  const tyrant = gs.pieces.find(p => p.key === 'ashAshTyrant');
  gs.pieces = [lord, tyrant];
  Object.assign(lord, { row: 5, col: 4 });
  Object.assign(tyrant, { row: 4, col: 4 });
  lord.ability.cooldown = 0;
  const cast = r => ({ type: 'ABILITY', data: { pieceId: lord.id, abilityKey: 'FrostfallBlessing', target: { r, c: 4 } } });
  const score = r => candidates(gs, [cast(r)], { raw: true })[0];
  assert.ok(score(6).score > score(7).score);
  lord.currentHp = 0.1;
  tyrant.strength = 1;
  assert.ok(score(5).mustKeep);
  assert.equal(score(7.5).mustKeep, false);
});

test('Quick duel takes account of initiative and avoids a lethal approach', () => {
  const gs = duel();
  gs.battleFormat = 'quick';
  const frost = gs.pieces.find(p => p.team === 'snow');
  const ash = gs.pieces.find(p => p.team === 'ash');
  assert.ok(evaluate(gs, 'snow') > evaluate({ ...gs, currentTurn: 'ash' }, 'snow'));
  ash.col = 5;
  const score = c => candidates(gs, [
    { type: 'MOVE', data: { pieceId: frost.id, r: 3, c } }
  ], { raw: true })[0].score;
  assert.ok(score(4) < score(2));
});

test('Pillar discounts an attacker already covered by another shield', () => {
  const gs = duel();
  const target = gs.pieces.find(p => p.team === 'ash');
  assert.equal(pillarValue(target, gs), 1);
  gs.shields = [{ name: 'Other', pieceId: target.id, hp: 10 }];
  assert.equal(pillarValue(target, gs), 0);
});

for (const side of ['snow', 'ash']) {
  test(side + ' opening discourages an unsupported step into enemy reach', () => {
    const gs = initGame({ quiet: true }, 'quick');
    gs.currentTurn = side;
    const [p, support] = gs.pieces.filter(u => u.team === side && !u.isLeader && !/Lord|Tyrant/.test(u.key));
    const enemy = gs.pieces.find(u => u.team !== side && /Lord|Tyrant/.test(u.key));
    Object.assign(enemy, { row: 3, col: 4 });
    Object.assign(p, { row: 5, col: 4 });
    const score = () => candidates(gs, [
      { type: 'MOVE', data: { pieceId: p.id, r: 4, c: 4 } }
    ], { raw: true })[0].score;
    const alone = score();
    Object.assign(support, { row: 4, col: 5 });
    assert.ok(score() > alone);
  });
}
