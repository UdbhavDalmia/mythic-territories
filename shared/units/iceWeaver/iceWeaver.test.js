import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { IceWeaverUnit } from '@iceWeaver/index.js';
import { isValidWallPoint, executeGlacialWallPlacement } from '@iceWeaver/ability.js';
import * as C from '@shared/constants.js';

describe('Ice Weaver Unit Domain Tests', () => {
  it('manifest contains correct metadata, stats, and abilities', () => {
    assert.equal(IceWeaverUnit.key, 'snowIceWeaver');
    assert.equal(IceWeaverUnit.name, 'Ice Weaver');
    assert.equal(IceWeaverUnit.team, 'snow');
    assert.equal(IceWeaverUnit.role, 'Shaper');
    assert.equal(IceWeaverUnit.stats.stats.hp, 7);
    assert.equal(IceWeaverUnit.stats.ability.key, 'GlacialWall');
    assert.equal(IceWeaverUnit.stats.veteranAbility.key, 'GlacialFortress');
    assert.ok(IceWeaverUnit.abilityValues.GlacialWall);
    assert.ok(IceWeaverUnit.abilityValues.GlacialFortress);
    assert.ok(IceWeaverUnit.descriptions.GlacialWall);
  });

  it('isValidWallPoint rejects bounds, occupied tiles, and void squares', () => {
    const gs = {
      pieces: [{ id: 1, row: 4, col: 4, currentHp: 5 }],
      voidSquares: [{ row: 2, col: 3 }]
    };

    assert.equal(isValidWallPoint(-0.1, 4, gs, 10, 10), false);
    assert.equal(isValidWallPoint(4, 10, gs, 10, 10), false);
    assert.equal(isValidWallPoint(4.1, 4.1, gs, 10, 10), false);
    assert.equal(isValidWallPoint(2.4, 3.4, gs, 10, 10), false);
    assert.equal(isValidWallPoint(5.5, 5.5, gs, 10, 10), true);
  });

  it('executeGlacialWallPlacement creates 3-point glacialArc across three placement steps', () => {
    const GameState = {
      PLAYER_TURN: 'PLAYER_TURN',
      WALL_PLACEMENT_FIRST: 'WALL_PLACEMENT_FIRST',
      WALL_PLACEMENT_SECOND: 'WALL_PLACEMENT_SECOND',
      WALL_PLACEMENT_THIRD: 'WALL_PLACEMENT_THIRD'
    };
    const weaver = {
      id: 'iw1',
      key: 'snowIceWeaver',
      team: 'snow',
      row: 5,
      col: 5,
      currentHp: 7,
      ability: { key: 'GlacialWall', cooldown: 0 }
    };
    const gs = {
      pieces: [weaver],
      selectedPiece: weaver,
      currentState: GameState.WALL_PLACEMENT_FIRST,
      wallPoints: [],
      glacialWalls: [],
      voidSquares: [],
      specialTerrains: []
    };
    const emitted = [];
    const deps = {
      C,
      GameState,
      isState: (state, s) => s.currentState === state,
      setCurrentState: (state, s) => { s.currentState = state; },
      flash: () => {},
      deselectPiece: (s) => { s.selectedPiece = null; s.currentState = GameState.PLAYER_TURN; },
      emit: (s, ev) => emitted.push(ev),
      updateBoardMap: () => {}
    };

    // rawRow/rawCol are converted via raw - 0.5
    assert.equal(executeGlacialWallPlacement(5.5, 6.5, gs, deps), false);
    assert.equal(gs.currentState, GameState.WALL_PLACEMENT_SECOND);
    assert.equal(gs.wallPoints.length, 1);

    assert.equal(executeGlacialWallPlacement(4.5, 7.0, gs, deps), false);
    assert.equal(gs.currentState, GameState.WALL_PLACEMENT_THIRD);
    assert.equal(gs.wallPoints.length, 2);

    assert.equal(executeGlacialWallPlacement(3.5, 6.5, gs, deps), true);
    assert.equal(gs.glacialWalls.length, 1);
    assert.equal(gs.glacialWalls[0].type, 'glacialArc');
    assert.equal(gs.glacialWalls[0].points.length, 3);
    assert.equal(gs.glacialWalls[0].duration, C.ABILITY_VALUES.GlacialWall.duration);
    assert.equal(weaver.ability.cooldown, C.ABILITIES.GlacialWall.cooldown);
    assert.equal(emitted.filter(e => e.name === 'GlacialWall').length, 3);
    assert.deepEqual(gs.wallPoints, []);
    assert.equal(gs.selectedPiece, null);
  });

  it('executeGlacialWallPlacement rejects acute fold-back angles (< 90 deg) for point 3', () => {
    const GameState = {
      PLAYER_TURN: 'PLAYER_TURN',
      WALL_PLACEMENT_FIRST: 'WALL_PLACEMENT_FIRST',
      WALL_PLACEMENT_SECOND: 'WALL_PLACEMENT_SECOND',
      WALL_PLACEMENT_THIRD: 'WALL_PLACEMENT_THIRD'
    };
    const weaver = { id: 'iw1', key: 'snowIceWeaver', team: 'snow', row: 5, col: 5, ability: { cooldown: 0 } };
    const gs = {
      currentState: GameState.WALL_PLACEMENT_FIRST,
      selectedPiece: weaver,
      pieces: [weaver],
      voidSquares: [],
      glacialWalls: [],
      wallPoints: []
    };
    const deps = {
      C,
      GameState,
      isState: (state, s) => s.currentState === state,
      setCurrentState: (state, s) => { s.currentState = state; },
      flash: () => {},
      deselectPiece: (s) => { s.selectedPiece = null; s.currentState = GameState.PLAYER_TURN; },
      emit: () => {},
      updateBoardMap: () => {}
    };

    executeGlacialWallPlacement(5.5, 6.5, gs, deps); // p1 = (5, 6)
    executeGlacialWallPlacement(5.5, 7.5, gs, deps); // p2 = (5, 7), dir = (0, +1)
    // Fold back toward (5, 6.2) -> dot product < 0, should cancel instead of creating spike wall
    executeGlacialWallPlacement(5.6, 6.7, gs, deps);
    assert.equal(gs.glacialWalls.length, 0);
    assert.deepEqual(gs.wallPoints, []);
  });
});
