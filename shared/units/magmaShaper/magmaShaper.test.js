// SECTION: IMPORTS
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MagmaShaperUnit, ObsidianPillarAbility } from './index.js';

// SECTION: REGISTRATION TESTS
describe('Magma Shaper Unit Domain Tests', () => {
  it('manifest contains correct metadata, stats, and abilities', () => {
    assert.equal(MagmaShaperUnit.key, 'ashMagmaShaper');
    assert.equal(MagmaShaperUnit.team, 'ash');
    assert.equal(MagmaShaperUnit.stats.stats.hp, 7.5);
    assert.ok(MagmaShaperUnit.abilities.ObsidianPillar);
  });

  // SECTION: OBSIDIAN PILLAR TESTS
  it('ObsidianPillar on empty tile raises pillar wall without granting non-unit territory', () => {
    const shaper = { id: 'ms1', key: 'ashMagmaShaper', team: 'ash', row: 5, col: 5 };
    const gs = {
      pieces: [shaper],
      glacialWalls: [],
      ashTerritory: new Set(),
      snowTerritory: new Set(),
      territoryCaptureTurn: {},
      turnCount: 1,
      events: []
    };

    ObsidianPillarAbility.effect(shaper, { r: 5, c: 6 }, gs);

    assert.equal(gs.glacialWalls.length, 1);
    assert.equal(gs.glacialWalls[0].type, 'obsidianPillar');
    assert.equal(gs.ashTerritory.has('5,6'), false);
  });

  it('ObsidianPillar on ally grants ObsidianPillarShield', () => {
    const shaper = { id: 'ms1', key: 'ashMagmaShaper', team: 'ash', row: 5, col: 5 };
    const ally = { id: 'al1', key: 'ashWarrior', team: 'ash', row: 5, col: 6 };
    const gs = {
      pieces: [shaper, ally],
      shields: [],
      events: []
    };

    ObsidianPillarAbility.effect(shaper, { r: 5, c: 6 }, gs);

    assert.equal(gs.shields.length, 1);
    assert.equal(gs.shields[0].pieceId, 'al1');
    assert.equal(gs.shields[0].name, 'ObsidianPillarShield');
  });
});
