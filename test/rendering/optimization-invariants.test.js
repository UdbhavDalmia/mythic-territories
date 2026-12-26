import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createBaseGameState, createActiveCombatGameState } from '../helpers/fixtureState.js';
import { createMockContext2D } from '../helpers/mockCanvas.js';

const rootDir = process.cwd();

describe('Rendering: Performance & Optimization Invariants', () => {
  test('Ambient snow and ember particles move and age identically at 60fps (1x dt) and 120fps (2x half-dt)', async () => {
    const { renderEnvironmentalEffects } = await import(path.resolve(rootDir, 'client/src/rendering/boardRenderer.js'));
    const { initEffects } = await import(path.resolve(rootDir, 'client/src/effects/core.js'));

    const makeParticleState = () => ({
      snow: Array.from({ length: 28 }, (_, i) => ({
        x: 100 + i * 5,
        y: 120,
        vy: 0.6,
        vx: 0.1,
        size: 1.5,
        baseAlpha: 0.6,
        life: 150,
        maxLife: 230,
        sway: 0,
        swaySpeed: 0,
        intensity: 1.0,
        inZone: true,
        _tick: 1
      })),
      embers: Array.from({ length: 28 }, (_, i) => ({
        x: 200 + i * 5,
        y: 300,
        vy: -0.5,
        vx: -0.1,
        size: 1.6,
        baseAlpha: 0.7,
        life: 140,
        maxLife: 210,
        flickerSpeed: 0.05,
        seed: 1,
        isOrange: true,
        color: '255, 80, 20',
        intensity: 1.0,
        inZone: true,
        _tick: 1
      }))
    });

    const ctx60 = createMockContext2D();
    initEffects(ctx60, ctx60);
    const gs60 = createBaseGameState();
    const p60 = makeParticleState();
    renderEnvironmentalEffects(ctx60, gs60, false, 70, 16.67, { current: p60.snow }, { current: p60.embers });

    const ctx120 = createMockContext2D();
    initEffects(ctx120, ctx120);
    const gs120 = createBaseGameState();
    const p120 = makeParticleState();
    renderEnvironmentalEffects(ctx120, gs120, false, 70, 8.335, { current: p120.snow }, { current: p120.embers });
    renderEnvironmentalEffects(ctx120, gs120, false, 70, 8.335, { current: p120.snow }, { current: p120.embers });

    assert.ok(Math.abs(p60.snow[0].y - p120.snow[0].y) < 1e-6, 'Snow y displacement must be frame-rate independent');
    assert.ok(Math.abs(p60.snow[0].life - p120.snow[0].life) < 1e-6, 'Snow life decay must be frame-rate independent');
    assert.ok(Math.abs(p60.embers[0].y - p120.embers[0].y) < 1e-6, 'Ember y displacement must be frame-rate independent');
    assert.ok(Math.abs(p60.embers[0].life - p120.embers[0].life) < 1e-6, 'Ember life decay must be frame-rate independent');
  });

  test('renderTerritoryLayer invalidates cache on in-place specialTerrains mutation even when _piecesKey is unchanged', async () => {
    const { renderTerritoryLayer } = await import(path.resolve(rootDir, 'client/src/rendering/boardRenderer.js'));
    const ctx = createMockContext2D();
    const gs = createActiveCombatGameState();
    const terrKeyRef = { current: null };
    const terrCacheRef = { current: null };

    renderTerritoryLayer(ctx, gs, false, 70, terrCacheRef, terrKeyRef, null);
    const firstKey = terrKeyRef.current;
    assert.ok(firstKey, 'Initial territory cache key must be populated');

    // Mutate specialTerrains in-place without clearing gs._piecesKey
    gs.specialTerrains.push({ type: 'crater', row: 2, col: 2, owner: 'ash' });
    renderTerritoryLayer(ctx, gs, false, 70, terrCacheRef, terrKeyRef, null);

    assert.notStrictEqual(terrKeyRef.current, firstKey, 'Territory key must reflect in-place specialTerrains updates');
    assert.ok(terrKeyRef.current.includes('crater:2,2'));
  });

  test('Board.jsx pauses rAF when document.hidden and resumes on visibilitychange', () => {
    const boardSrc = fs.readFileSync(path.resolve(rootDir, 'client/src/components/Board.jsx'), 'utf8');
    assert.ok(boardSrc.includes('document.hidden'));
    assert.ok(boardSrc.includes("addEventListener('visibilitychange'"));
    assert.ok(boardSrc.includes("removeEventListener('visibilitychange'"));
  });
});
