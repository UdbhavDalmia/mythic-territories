import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '@shared/logic.js';
import { evaluate, explain } from '@shared/ai/evaluate.js';
import { cloneForSearch } from '@shared/ai/engine.js';
import { term as abilityReadiness } from '@shared/ai/terms/abilityReadiness.js';
import { buildCtx } from '@shared/ai/ctx.js';

function makeFormatState(format) {
  const gs = { quiet: true, testMode: false };
  Logic.initGame(gs, format);
  return gs;
}

describe('AI intelligence: conversion, defensive readiness, format tuning', () => {
  test('evaluation stays strictly zero-sum across both quick and classic9', () => {
    for (const fmt of ['quick', 'classic9']) {
      const gs = makeFormatState(fmt);
      const s = evaluate(gs, 'snow', 'balanced');
      const a = evaluate(gs, 'ash', 'balanced');
      assert.ok(Math.abs(s + a) < 1e-12, `${fmt} must be zero-sum: ${s} vs ${a}`);
    }
  });

  test('format-specific tuning weights Quick toward pressure/safety and Classic9 toward territory/shrine', () => {
    const quick = explain(makeFormatState('quick'), 'snow', 'balanced');
    const c9 = explain(makeFormatState('classic9'), 'snow', 'balanced');
    assert.ok(quick.terms.leaderPressure.weight > c9.terms.leaderPressure.weight);
    assert.ok(quick.terms.exposure.weight > c9.terms.exposure.weight);
    assert.ok(c9.terms.territory.weight > quick.terms.territory.weight);
    assert.ok(c9.terms.shrineAscension.weight > quick.terms.shrineAscension.weight);
    assert.equal(quick.terms.shrineAscension.weight, 0);
  });

  test('endgame conversion rewards bringing a second finisher closer to the enemy leader', () => {
    const far = makeFormatState('quick');
    far.pieces = [
      { id: 1, key: 'snowFrostLord', name: 'Frost Lord', team: 'snow', row: 7, col: 4, maxHp: 12, currentHp: 12, strength: 4.5, def: 3, agility: 1.8, isLeader: true },
      { id: 2, key: 'snowYeti', name: 'Yeti', team: 'snow', row: 3, col: 4, maxHp: 10, currentHp: 10, strength: 3, def: 2.5, agility: 1.3 },
      { id: 3, key: 'snowGlacialBrute', name: 'Glacial Brute', team: 'snow', row: 7, col: 7, maxHp: 9, currentHp: 9, strength: 3, def: 2, agility: 1.5 },
      { id: 4, key: 'ashAshTyrant', name: 'Ash Tyrant', team: 'ash', row: 1, col: 4, maxHp: 12, currentHp: 5, strength: 5, def: 3, agility: 1.8, isLeader: true }
    ];
    const close = cloneForSearch(far);
    close.pieces.find((p) => p.id === 3).row = 2;
    close.pieces.find((p) => p.id === 3).col = 5;

    assert.ok(
      evaluate(close, 'snow', 'balanced') > evaluate(far, 'snow', 'balanced'),
      'bringing a second finisher closer should raise conversion evaluation'
    );
  });

  test('defensive ability readiness values ready defensive tools higher when leader is injured', () => {
    const healthy = makeFormatState('quick');
    healthy.pieces = [
      { id: 1, key: 'snowFrostLord', name: 'Frost Lord', team: 'snow', row: 7, col: 4, maxHp: 12, currentHp: 12, strength: 4.5, def: 3, agility: 1.8, isLeader: true, ability: { key: 'FrostfallBlessing', cooldown: 5 } },
      { id: 2, key: 'snowGlacierMonk', name: 'Glacier Monk', team: 'snow', row: 6, col: 4, maxHp: 6.5, currentHp: 6.5, strength: 2, def: 1.5, agility: 1.3, ability: { key: 'CounterStance', cooldown: 0 } },
      { id: 3, key: 'ashAshTyrant', name: 'Ash Tyrant', team: 'ash', row: 1, col: 4, maxHp: 12, currentHp: 12, strength: 5, def: 3, agility: 1.8, isLeader: true, ability: { key: 'ReignOfFire', cooldown: 5 } }
    ];
    const injured = cloneForSearch(healthy);
    injured.pieces.find((p) => p.id === 1).currentHp = 6;

    const healthyVal = abilityReadiness(buildCtx(healthy)).snow;
    const injuredVal = abilityReadiness(buildCtx(injured)).snow;
    assert.ok(injuredVal > healthyVal, `expected ${injuredVal} > ${healthyVal}`);
  });
});

test('reused evaluation slots match independent contexts across format and roster changes', () => {
  const classic = makeFormatState('classic9');
  const quick = makeFormatState('quick');
  quick.pieces[0].currentHp = 1;
  quick.pieces[1].isTrapped = true;
  quick.shields = [{ pieceId: quick.pieces[0].id, hp: 2 }];
  const saved = buildCtx(classic);
  const before = JSON.stringify(saved.units);
  for (const gs of [classic, quick, classic, quick]) {
    for (const side of ['ash', 'snow']) {
      assert.equal(evaluate(gs, side), explain(gs, side).total);
    }
  }
  assert.equal(JSON.stringify(saved.units), before);
});
