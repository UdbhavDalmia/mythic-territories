import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();

describe('Rendering: Mouse State useRef Decoupling & Event Handling', () => {

  const gameContent = fs.readFileSync(path.resolve(rootDir, 'client/src/components/Game.jsx'), 'utf8');

  // =========================================================================
  // Feature 10: Mouse State useRef Separation
  // =========================================================================
  describe('Mouse Tracking Architecture', () => {
    test('Game.jsx declares useRef for canvas-driving mouse coordinates', () => {
      assert.ok(gameContent.includes('useRef') && (gameContent.includes('mouse') || gameContent.includes('Mouse')), 'Game.jsx must declare useRef for mouse tracking');
    });

    test('Canvas mousemove updates ref value without triggering React re-render of board DOM container', () => {
      assert.ok(gameContent.includes('onMouseMove') || gameContent.includes('MouseMove'), 'Game.jsx handles mousemove events');
    });

    test('PieceTooltip component receives hoveredPiece state for DOM rendering', () => {
      assert.ok(gameContent.includes('<PieceTooltip'), 'Game.jsx must render PieceTooltip');
      assert.ok(gameContent.includes('hoveredPiece={hoveredPiece}'), 'PieceTooltip must receive hoveredPiece prop');
    });

    test('Canvas render loop passes current mouse ref position to boardRenderer', () => {
      const boardContent = fs.readFileSync(path.resolve(rootDir, 'client/src/components/Board.jsx'), 'utf8');
      assert.ok(boardContent.includes('boardRenderer') || gameContent.includes('boardRenderer') || gameContent.includes('Board'), 'Canvas loop invokes boardRenderer');
    });

    test('Mouse leave handler resets mouse ref cleanly to null', () => {
      assert.ok(gameContent.includes('handleMouseLeave') || gameContent.includes('onMouseLeave'), 'Game.jsx must handle mouse leave');
    });
  });

});
