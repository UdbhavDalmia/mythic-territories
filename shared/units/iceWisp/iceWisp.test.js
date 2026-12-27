// SECTION: IMPORTS
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { IceWispUnit, handleColdFarewellDeath } from './index.js';

// SECTION: REGISTRATION TESTS
describe('Ice Wisp Unit Domain Tests', () => {
  it('manifest contains correct metadata, stats, and abilities', () => {
    assert.equal(IceWispUnit.key, 'snowIceWisp');
    assert.equal(IceWispUnit.team, 'snow');
    assert.equal(IceWispUnit.stats.stats.hp, 2);
    assert.ok(typeof IceWispUnit.handlers.onDeath === 'function');
    assert.ok(typeof IceWispUnit.handlers.cannotAttack === 'function');
  });

  // SECTION: CANNOT ATTACK TESTS
  it('cannotAttack always returns false (Ice Wisp can always attack)', () => {
    const wispZero = { key: 'snowIceWisp', strength: 0 };
    const wispBuffed = { key: 'snowIceWisp', strength: 1 };
    assert.equal(IceWispUnit.handlers.cannotAttack(wispZero), false);
    assert.equal(IceWispUnit.handlers.cannotAttack(wispBuffed), false);
  });

  // SECTION: COLD FAREWELL TESTS
  it('handleColdFarewellDeath damages enemies and buffs allies upon destruction', () => {
    const wisp = { id: 'w1', key: 'snowIceWisp', team: 'snow', row: 4, col: 4, currentHp: 0 };
    const enemy = { id: 'en1', key: 'ashBeast', team: 'ash', row: 4, col: 5, currentHp: 3 };
    const ally = { id: 'al1', key: 'snowKnight', team: 'snow', row: 5, col: 4, currentHp: 5 };
    const gs = {
      pieces: [wisp, enemy, ally],
      temporaryBoosts: [],
      debuffs: [],
      blizzardStorms: [],
      events: []
    };

    handleColdFarewellDeath(wisp, null, gs);

    assert.equal(enemy.currentHp, 1);
    assert.ok(gs.debuffs.some(d => d.pieceId === 'en1' && d.name === 'ColdFarewellAgi'));
    assert.ok(gs.temporaryBoosts.some(b => b.pieceId === 'al1' && b.name === 'ColdFarewellStr'));
    assert.equal(gs.blizzardStorms.length, 1);
  });

  it('handleColdFarewellDeath removes enemies reduced to 0 HP', () => {
    const wisp = { id: 'w1', key: 'snowIceWisp', team: 'snow', row: 4, col: 4, currentHp: 0 };
    const lowEnemy = { id: 'en2', key: 'ashAshMimic', team: 'ash', row: 4, col: 5, currentHp: 2 };
    const gs = {
      pieces: [wisp, lowEnemy],
      temporaryBoosts: [],
      debuffs: [],
      blizzardStorms: [],
      events: []
    };

    handleColdFarewellDeath(wisp, null, gs);

    assert.equal(lowEnemy.currentHp, 0);
    assert.equal(gs.pieces.some(p => p.id === 'en2'), false);
  });
});
