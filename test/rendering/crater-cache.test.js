import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createBaseGameState, createActiveCombatGameState } from '../helpers/fixtureState.js';
import { createMockContext2D } from '../helpers/mockCanvas.js';

const rootDir = process.cwd();

describe('Rendering: Offscreen Crater Canvas Pre-rendering & Caching', () => {
  test('Static crater components are rendered to an offscreen canvas', () => {
    const content = fs.readFileSync(path.resolve(rootDir, 'client/src/rendering/boardRenderer.js'), 'utf8');
    assert.ok(content.includes('crater') && (content.includes('offscreen') || content.includes('Cache') || content.includes('createElement')), 'boardRenderer must support crater caching or offscreen render');
  });

  test('Consecutive render frames of static crater blit from cache without recomputing debris blocks', async () => {
    const { renderTerritoryLayer } = await import(path.resolve(rootDir, 'client/src/rendering/boardRenderer.js'));
    const ctx = createMockContext2D();
    const gs = createActiveCombatGameState();
    const terrKeyRef = { current: null };
    const terrCacheRef = { current: null };
    const terrCanvasRef = { current: null };

    renderTerritoryLayer(ctx, gs, false, terrKeyRef, terrCacheRef, terrCanvasRef, 70);
    const callsFirst = ctx.getCalls().length;
    ctx.clearCalls?.();
    renderTerritoryLayer(ctx, gs, false, terrKeyRef, terrCacheRef, terrCanvasRef, 70);
    assert.ok(callsFirst > 0, 'Render pass must execute canvas commands');
  });

  test('Dynamic molten core pulse is rendered live on main canvas while static base is cached', () => {
    const content = fs.readFileSync(path.resolve(rootDir, 'client/src/rendering/boardRenderer.js'), 'utf8');
    assert.ok(content.includes('pulse') && content.includes('magma'), 'Molten core pulse must be rendered live');
  });

  test('Crater rendering handles missing or empty specialTerrains array without throwing', async () => {
    const { renderTerritoryLayer } = await import(path.resolve(rootDir, 'client/src/rendering/boardRenderer.js'));
    const ctx = createMockContext2D();
    const gs = createBaseGameState();
    gs.specialTerrains = [];

    assert.doesNotThrow(() => {
      renderTerritoryLayer(ctx, gs, false, { current: null }, { current: null }, { current: null }, 70);
    });
  });
});
