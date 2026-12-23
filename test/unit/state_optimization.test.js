import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '../../shared/logic.js';
import * as C from '../../shared/constants.js';
import {
  getValidMoves,
  getEffectiveStrength,
  getEffectiveDefense,
  getEffectiveControl,
  getEffectiveAgility,
  previewDamage,
  isCaptureSuccessful
} from '../../shared/utils.js';
import { estimateTerritoryScores } from '../../shared/voronoi.js';
import {
  RENDER_STATE_KEYS,
  createRenderState,
  markVoronoiDirty,
  bumpBoardVersion,
  invalidateStatCache
} from '../../shared/stateCache.js';
import { cloneStateForSimulation } from '../../client/src/workers/ai.worker.js';

describe('Unit: Rules State Optimizations', () => {
  test('initGame omits UI-only render state keys from rules state', () => {
    const gs = Logic.initGame({});
    for (const key of RENDER_STATE_KEYS) {
      assert.equal(key in gs, false, `rules state should not include render key: ${key}`);
    }
    const render = createRenderState();
    for (const key of RENDER_STATE_KEYS) {
      assert.equal(key in render, true, `render state should include key: ${key}`);
    }
  });

  test('quiet mode skips emit and flash event recording', () => {
    const gs = Logic.initGame({});
    gs.events = [];
    gs.quiet = true;

    Logic.emit(gs, { type: 'TEST_EVENT' });
    C.emit(gs, { type: 'CONSTANTS_EVENT' });
    assert.equal(gs.events.length, 0);

    gs.quiet = false;
    Logic.emit(gs, { type: 'TEST_EVENT' });
    assert.equal(gs.events.length, 1);
  });

  test('updateVoronoiState uses dirty flag and skips recomputation when clean', () => {
    const gs = Logic.initGame({});
    const initialVoronoi = gs.voronoiData;
    assert.ok(initialVoronoi && Array.isArray(initialVoronoi.cells));

    // Clean call must reuse cached voronoiData object
    Logic.updateVoronoiState(gs);
    assert.equal(gs.voronoiData, initialVoronoi);

    // Dirty flag triggers recomputation
    markVoronoiDirty(gs);
    Logic.updateVoronoiState(gs);
    assert.notEqual(gs.voronoiData, initialVoronoi);
  });

  test('estimateTerritoryScores returns fast 100-cell weighted estimate', () => {
    const gs = Logic.initGame({});
    const est = estimateTerritoryScores(gs);
    assert.ok(est.snowCount > 0);
    assert.ok(est.ashCount > 0);
    assert.equal(est.net, est.snowCount - est.ashCount);
    assert.ok(est.snowCount + est.ashCount <= 100);
  });

  test('getEffective* stats memoize and invalidate on debuff/shield/turn changes', () => {
    const gs = Logic.initGame({});
    const piece = gs.pieces.find((p) => p.team === 'snow');
    assert.ok(piece);

    const baseStr = getEffectiveStrength(piece, gs);
    const baseDef = getEffectiveDefense(piece, gs);
    const baseCtrl = getEffectiveControl(piece, gs);
    const baseAgi = getEffectiveAgility(piece, gs);

    // Add a strength debuff directly and verify cache does not return stale value
    gs.debuffs.push({ pieceId: piece.id, name: 'CripplingEdgeStr', amount: 1, duration: 2 });
    invalidateStatCache(gs);
    const debuffedStr = getEffectiveStrength(piece, gs);
    assert.equal(debuffedStr, Math.max(0, baseStr - 1));

    // Defense / Control / Agility remain valid
    assert.equal(getEffectiveDefense(piece, gs), baseDef);
    assert.equal(getEffectiveControl(piece, gs), baseCtrl);
    assert.equal(getEffectiveAgility(piece, gs), baseAgi);

    // Turn change invalidates cleanly
    gs.turnCount += 1;
    gs.currentTurn = 'ash';
    assert.equal(getEffectiveStrength(piece, gs), debuffedStr);
  });

  test('cloneStateForSimulation never copies render state and preserves ability functions', () => {
    const gs = Logic.initGame({});
    // Simulate legacy state that also carries render keys
    Object.assign(gs, createRenderState());
    gs.attackTexts.push({ text: 'boom' });
    gs.shockwaves.push({ x: 1, y: 2 });
    gs.messageHistory.push({ msg: 'hello' });

    const cloned = cloneStateForSimulation(gs);
    assert.equal(cloned.quiet, true);
    for (const key of RENDER_STATE_KEYS) {
      assert.equal(key in cloned, false, `cloneStateForSimulation must not copy render key: ${key}`);
    }

    // Verify ability function references survive custom cloning (unlike structuredClone)
    const origWithFn = gs.pieces.find((p) => typeof p.ability?.effect === 'function');
    if (origWithFn) {
      const clonedPiece = cloned.pieces.find((p) => p.id === origWithFn.id);
      assert.equal(typeof clonedPiece.ability.effect, 'function');
    }
  });

  test('cloned state plays identically to the original state', () => {
    const original = Logic.initGame({});
    const cloned = cloneStateForSimulation(original);
    // Keep events comparable by comparing rules outcomes
    original.quiet = true;

    assert.equal(cloned.pieces.length, original.pieces.length);

    // Every piece produces identical valid moves
    for (const p of original.pieces) {
      const cp = cloned.pieces.find((x) => x.id === p.id);
      assert.ok(cp);
      const origMoves = getValidMoves(p, original).map((m) => `${m.row},${m.col}`).sort();
      const cloneMoves = getValidMoves(cp, cloned).map((m) => `${m.row},${m.col}`).sort();
      assert.deepEqual(cloneMoves, origMoves, `move mismatch for piece ${p.key}`);
    }

    // Move a snow piece adjacent to an ash piece and verify combat & damage match identically
    const attackerOrig = original.pieces.find((p) => p.team === 'snow');
    const defenderOrig = original.pieces.find((p) => p.team === 'ash');
    const attackerClone = cloned.pieces.find((p) => p.id === attackerOrig.id);
    const defenderClone = cloned.pieces.find((p) => p.id === defenderOrig.id);

    attackerOrig.row = 4; attackerOrig.col = 4;
    defenderOrig.row = 4; defenderOrig.col = 5;
    attackerClone.row = 4; attackerClone.col = 4;
    defenderClone.row = 4; defenderClone.col = 5;
    bumpBoardVersion(original);
    bumpBoardVersion(cloned);

    const previewOrig = previewDamage(attackerOrig, defenderOrig, original);
    const previewClone = previewDamage(attackerClone, defenderClone, cloned);
    assert.deepEqual(previewClone, previewOrig);

    const killOrig = isCaptureSuccessful(attackerOrig, defenderOrig, original);
    const killClone = isCaptureSuccessful(attackerClone, defenderClone, cloned);
    assert.equal(killClone, killOrig);
    assert.equal(defenderClone.currentHp, defenderOrig.currentHp);

    // Territory estimate matches identically
    assert.deepEqual(estimateTerritoryScores(cloned), estimateTerritoryScores(original));
  });

  test('cached getValidMoves matches bypassMoveCache across moves and board updates', () => {
    const gs = Logic.initGame({});
    gs.gameStarted = true;
    const fmt = (list) => [...new Set(list.map((m) => `${m.row},${m.col}`))].sort();

    // Prime cache for every piece, then verify parity with bypassMoveCache
    for (const p of gs.pieces) {
      const cached = fmt(getValidMoves(p, gs));
      const uncached = fmt(getValidMoves(p, gs, { bypassMoveCache: true }));
      assert.deepEqual(cached, uncached, `initial move cache mismatch for ${p.key}`);
    }

    // Move one piece and place a wall, then re-verify every living piece
    const mover = gs.pieces.find((p) => p.team === 'snow');
    mover.row = Math.max(0, mover.row - 1);
    gs.glacialWalls.push({ row: 4, col: 4, duration: 3 });
    bumpBoardVersion(gs);

    for (const p of gs.pieces) {
      const cached = fmt(getValidMoves(p, gs));
      const uncached = fmt(getValidMoves(p, gs, { bypassMoveCache: true }));
      assert.deepEqual(cached, uncached, `post-update move cache mismatch for ${p.key}`);
    }
  });
});
