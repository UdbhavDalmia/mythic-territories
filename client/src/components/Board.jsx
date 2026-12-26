// SECTION: IMPORTS
import React, { useEffect, useRef, useMemo, useState } from 'react';
import Piece from './Piece.jsx';
import * as C from '@shared/constants.js';
import * as Effects from '@/effects';
import { Snowflake } from "lucide-react";
import { getValidMoves, getPieceMoveRadius } from '@shared/utils.js';
import { computePowerDiagram, isPointInPolygon } from '@shared/voronoi.js';
import {
  isPointInTeamTerritory,
  renderTerritoryLayer,
  renderInteractiveReticles,
  renderEnvironmentalEffects,
  ensureCanvasDPR
} from '../rendering/boardRenderer.js';

// SECTION: COMPONENT
function Board({
  gameState,
  myTeam,
  onCellClick,
  onPieceClick,
  onBoardClick,
  onMouseEnterPiece,
  onMouseLeavePiece,
  onMouseMovePiece,
  onLungeComplete,
  hoveredAbilityKey
}) {
  const canvasRef = useRef(null);
  const bgCanvasRef = useRef(null);
  const requestRef = useRef(null);
  const lastAnimTime = useRef(0);
  const effectsCanvasRef = useRef(null);
  const terrCacheCanvasRef = useRef(null);
  const terrCacheKeyRef = useRef('');
  const gradCacheRef = useRef(new Map());
  const lastBgDrawRef = useRef(0);
  const hadActiveFracturesRef = useRef(false);
  const [keyboardIndex, setKeyboardIndex] = useState(0);

  const playerTeam = gameState?.playerTeam || myTeam || 'snow';
  const isAsh = playerTeam === 'ash';

  const mousePosRef = useRef({ r: -1, c: -1, visualCol: -1, visualRow: -1, active: false });
  const ambientSnowRef = useRef([]);
  const ambientEmbersRef = useRef([]);

  const gameStateRef = useRef(gameState);
  const hoveredAbilityKeyRef = useRef(hoveredAbilityKey);
  useEffect(() => {
    gameStateRef.current = gameState;
    hoveredAbilityKeyRef.current = hoveredAbilityKey;
  });

  // 1. PARTICLE CANVAS OVERLAY RENDER LOOP
  useEffect(() => {
    lastAnimTime.current = performance.now();
    const canvas = canvasRef.current;
    if (!canvas) return;
    ensureCanvasDPR(canvas, C.CANVAS_SIZE, 2);
    const ctx = canvas.getContext('2d');
    const bgCanvas = bgCanvasRef.current;
    if (bgCanvas) ensureCanvasDPR(bgCanvas, C.CANVAS_SIZE, 2);
    const bgCtx = bgCanvas ? bgCanvas.getContext('2d') : null;

    // Create memory buffer canvas for effects.js particles if not created
    if (!effectsCanvasRef.current) {
      const eCanvas = document.createElement('canvas');
      eCanvas.width = C.CANVAS_SIZE;
      eCanvas.height = C.CANVAS_SIZE;
      effectsCanvasRef.current = eCanvas;
    }

    const effectsCtx = effectsCanvasRef.current.getContext('2d');

    // Initialize the effects context
    Effects.initEffects(ctx, effectsCtx);
    if (gameStateRef.current) {
      Effects.initParticles(gameStateRef.current);
    }

    // Background canvas context (territory trails + special terrain, drawn BEHIND pieces)
    const animationLoop = (time) => {
      if (typeof document !== 'undefined' && document.hidden) {
        requestRef.current = null;
        return;
      }

      const currentGs = gameStateRef.current;
      if (!currentGs) {
        requestRef.current = requestAnimationFrame(animationLoop);
        return;
      }

      let dt = time - lastAnimTime.current;
      if (dt > 100) dt = 16.67; // Cap dt for smooth animations
      lastAnimTime.current = time;

      // Clear main canvas (dynamic particles & reticles)
      ctx.clearRect(0, 0, C.CANVAS_SIZE, C.CANVAS_SIZE);

      // Determine orientation once for the whole frame
      const isAshLocal = (currentGs.playerTeam || myTeam || 'snow') === 'ash';
      const CS = C.CANVAS_SIZE / 10;

      // Render background territory & terrain layers only when invalidated or dynamic ground effects active
      if (bgCtx) {
        const pieces = currentGs?.pieces || [];
        const piecesKey = currentGs?._piecesKey || (currentGs ? (currentGs._piecesKey = pieces
          .map(p => `${p.id}:${Number(p.col).toFixed(2)},${Number(p.row).toFixed(2)},${p.currentHp},${p.isVeteran ? 1 : 0}`)
          .join('|')) : '');
        let terrainKey = '';
        const st = currentGs.specialTerrains;
        if (st && st.length > 0) {
          for (let ti = 0; ti < st.length; ti++) {
            const t = st[ti];
            terrainKey += (ti > 0 ? ';' : '') + t.type + ':' + t.row + ',' + t.col;
          }
        }
        const newKey = `${piecesKey}_${currentGs?.gameStarted ? 1 : 0}_${terrainKey}`;
        const hasActiveFractures = !!(currentGs.glacialFractureAnimations && currentGs.glacialFractureAnimations.length > 0);
        const fracturesJustEnded = hadActiveFracturesRef.current && !hasActiveFractures;
        hadActiveFracturesRef.current = hasActiveFractures;

        const hasDynamicGround = (currentGs.deathMeteors && currentGs.deathMeteors.length > 0) ||
          (currentGs.specialTerrains && currentGs.specialTerrains.some(t => t.type === 'crater')) ||
          hasActiveFractures;
        const bgNeedsSync = newKey !== terrCacheKeyRef.current || !terrCacheCanvasRef.current || fracturesJustEnded;
        const bgPulseDue = hasDynamicGround && (time - lastBgDrawRef.current >= 16);
        if (bgNeedsSync || bgPulseDue) {
          lastBgDrawRef.current = time;
          bgCtx.clearRect(0, 0, C.CANVAS_SIZE, C.CANVAS_SIZE);
          renderTerritoryLayer(bgCtx, currentGs, isAshLocal, CS, terrCacheCanvasRef, terrCacheKeyRef, gradCacheRef.current);
          if (hasActiveFractures && Effects.drawGlacialFractureAnimations) {
            bgCtx.save();
            if (isAshLocal) {
              bgCtx.translate(C.CANVAS_SIZE, C.CANVAS_SIZE);
              bgCtx.rotate(Math.PI);
            }
            Effects.drawGlacialFractureAnimations(bgCtx, currentGs);
            bgCtx.restore();
          }
        }
      }

      ctx.save();
      // Apply screenshake if active
      if (currentGs.screenshake && currentGs.screenshake.duration > 0) {
        const intensity = currentGs.screenshake.intensity || 5;
        const dx = (Math.random() - 0.5) * intensity;
        const dy = (Math.random() - 0.5) * intensity;
        ctx.translate(dx, dy);
        currentGs.screenshake.duration -= dt;
      }

      // Rotate canvas 180 degrees if playing as Ash
      if (isAshLocal) {
        ctx.translate(C.CANVAS_SIZE, C.CANVAS_SIZE);
        ctx.rotate(Math.PI);
      }

      // Render interactive reticles, selected ranges, ability targeting
      renderInteractiveReticles(ctx, currentGs, isAshLocal, CS, mousePosRef.current, hoveredAbilityKeyRef.current);

      // Render environmental particle systems, remnants, clash sparks
      renderEnvironmentalEffects(ctx, currentGs, isAshLocal, CS, dt, ambientSnowRef, ambientEmbersRef);
      ctx.restore();

      requestRef.current = requestAnimationFrame(animationLoop);
    };

    requestRef.current = requestAnimationFrame(animationLoop);

    const handleVisibilityChange = () => {
      if (!document.hidden && !requestRef.current) {
        lastAnimTime.current = performance.now();
        requestRef.current = requestAnimationFrame(animationLoop);
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (requestRef.current) {
        cancelAnimationFrame(requestRef.current);
      }
    };
  }, []);

  // 2. GRID CELL COORDINATE HELPER
  const getCellCoords = (index) => {
    const visualRow = Math.floor(index / 10);
    const visualCol = index % 10;

    if (isAsh) {
      return { r: 9 - visualRow, c: 9 - visualCol };
    }
    return { r: visualRow, c: visualCol };
  };

  // 3. FOCUSED CELL DESCRIPTION (accessibility)
  const focusedCellDescription = useMemo(() => {
    if (!gameState) return '';
    const { r, c } = getCellCoords(keyboardIndex);
    const piece = gameState.pieces?.find((candidate) =>
      Math.floor(candidate.row) === r && Math.floor(candidate.col) === c
    );
    if (!piece) return `Row ${r + 1}, column ${c + 1}, empty.`;
    const info = C.PIECE_TYPES[piece.key] || {};
    const ability = piece.ability?.name || C.ABILITIES[piece.ability?.key]?.name;
    return [
      `Row ${r + 1}, column ${c + 1}.`,
      `${info.name || piece.name || 'Unit'}, ${piece.team}.`,
      `Health ${piece.currentHp ?? piece.hp ?? 0} of ${piece.maxHp ?? info.hp ?? piece.hp ?? 0}.`,
      `Strength ${piece.strength ?? info.stats?.strength ?? 0}.`,
      ability ? `Ability: ${ability}.` : ''
    ].filter(Boolean).join(' ');
  }, [gameState, isAsh, keyboardIndex]);

  // 4. MEMOIZED GRID CELLS (eliminate redundant 100-cell VDOM allocations)
  const memoizedCells = useMemo(() => {
    if (!gameState) return null;
    const cells = [];
    const voidSet = new Set((gameState?.voidSquares || []).map(v => `${v.row},${v.col}`));
    const wallSet = new Set((gameState?.glacialWalls || []).filter(w => w.type !== 'glacialArc').map(w => `${w.row},${w.col}`));
    const craterSet = new Set((gameState?.specialTerrains || []).filter(st => st.type === 'crater').map(st => `${Math.round(st.row)},${Math.round(st.col)}`));
    const pieceAt = new Map((gameState?.pieces || []).map(piece => [
      `${Math.floor(piece.row)},${Math.floor(piece.col)}`,
      piece
    ]));

    for (let i = 0; i < 100; i++) {
      const { r, c } = getCellCoords(i);
      const posKey = `${r},${c}`;

      const isVoid = voidSet.has(posKey);
      const isWall = wallSet.has(posKey);
      const hasCrater = craterSet.has(posKey);
      const occupant = pieceAt.get(posKey);

      const wallObj = isWall ? (gameState?.glacialWalls || []).find(w => w.row === r && w.col === c) : null;
      const isObsidian = wallObj && wallObj.type === 'obsidianPillar';

      // Boundless continuous board styling (no rigid box boundaries)
      let cellStyle = { border: 'none' };
      let cellClass = '';
      if (hasCrater) {
        cellStyle = { border: 'none', outline: 'none' };
      } else if (isVoid) {
        cellStyle = { backgroundColor: 'rgba(15, 10, 25, 0.95)', border: '1.5px solid rgba(147, 51, 234, 0.2)' };
      } else if (isWall) {
        if (isObsidian) {
          // Minimal, natural blend into the terrain without high-contrast black box cutoff
          cellStyle = {
            backgroundColor: 'transparent',
            border: 'none',
            boxShadow: 'none'
          };
          cellClass = 'z-10';
        } else {
          cellStyle = { backgroundColor: 'rgba(14, 165, 233, 0.25)', border: '2px solid rgba(125, 211, 252, 0.5)' };
          cellClass = 'animate-pulse';
        }
      }

      cells.push(
        <div
          key={i}
          id={`board-cell-${i}`}
          role="gridcell"
          aria-label={`Row ${r + 1}, column ${c + 1}${occupant ? `, ${C.PIECE_TYPES[occupant.key]?.name || 'unit'}, ${occupant.team}` : ''}`}
          aria-selected={keyboardIndex === i}
          style={cellStyle}
          className={`relative w-full aspect-square flex items-center justify-center pointer-events-none ${cellClass}`}
        >
          {/* Wall Visualization: Obsidian Pillar or Ice Wall */}
          {isWall && wallObj && (
            <div className={`absolute inset-0 flex flex-col items-center justify-center pointer-events-none p-0.5 ${isObsidian ? 'overflow-hidden' : ''}`}>
              {isObsidian ? (
                <>
                  <img
                    src="/images/obsidian-pillar.webp"
                    alt="Obsidian Pillar"
                    className="w-full h-full object-contain filter drop-shadow-[0_8px_14px_rgba(0,0,0,0.7)] select-none pointer-events-none animate-pillar-erupt"
                  />
                  <div className="absolute bottom-1 right-1 bg-black/80 text-orange-200 border border-orange-500/50 rounded-full w-4 h-4 flex items-center justify-center text-[10px] font-bold shadow-md pointer-events-none z-10">
                    {wallObj.duration}
                  </div>
                </>
              ) : (
                <>
                  <div className="w-full h-full rounded border border-cyan-300/40 bg-cyan-500/20 backdrop-blur-[1px] flex items-center justify-center shadow-[0_0_8px_rgba(6,182,212,0.4)]">
                    <Snowflake className="h-3 w-3 text-cyan-200" aria-hidden="true" />
                  </div>
                  <div className="absolute bottom-1 right-1 bg-cyan-950/90 text-cyan-200 border border-cyan-400/70 rounded-full w-4 h-4 flex items-center justify-center text-[10px] font-bold shadow pointer-events-none">
                    {wallObj.duration}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      );
    }
    return cells;
  }, [
    gameState?.pieces,
    gameState?.currentState,
    gameState?.selectedPiece?.id,
    gameState?.specialTerrains,
    gameState?.voidSquares,
    gameState?.glacialWalls,
    gameState?.snowTerritory,
    gameState?.ashTerritory,
    gameState?.abilityContext,
    isAsh,
    keyboardIndex
  ]);

  // 5. SVG PATHS RENDERING (Active Fate Links / tethers)
  const renderSVGOverlays = () => {
    if (!gameState || !gameState.pieces) return null;

    const lines = [];
    const toPctX = (col) => (isAsh ? 95 - col * 10 : col * 10 + 5);
    const toPctY = (row) => (isAsh ? 95 - row * 10 : row * 10 + 5);

    // Legacy piece tethers (if any)
    const pieces = gameState.pieces || [];
    const piecesLen = pieces.length;
    for (let pi = 0; pi < piecesLen; pi++) {
      const piece = pieces[pi];
      if (!piece.tethers || !Array.isArray(piece.tethers)) continue;
      const fromCol = toPctX(piece.col);
      const fromRow = toPctY(piece.row);
      const strokeColor = piece.team === 'snow' ? '#64c8ff' : '#ff6450';
      const tethers = piece.tethers || [];
      const tethersLen = tethers.length;
      for (let ti = 0; ti < tethersLen; ti++) {
        const tether = tethers[ti];
        const targetId = typeof tether === 'object' ? (tether.allyId ?? tether.enemyId ?? tether.targetId) : tether;
        const target = gameState.pieces.find(p => p.id === targetId);
        if (!target) continue;
        const toCol = toPctX(target.col);
        const toRow = toPctY(target.row);
        lines.push(
          <g key={`tether-${piece.id}-${targetId}-${ti}`}>
            <line
              x1={`${fromCol}%`} y1={`${fromRow}%`}
              x2={`${toCol}%`} y2={`${toRow}%`}
              stroke={strokeColor}
              strokeWidth={3}
              strokeDasharray="4 4"
              style={{ filter: `drop-shadow(0 0 4px ${strokeColor})` }}
            />
          </g>
        );
      }
    }

    return (
      <svg className="absolute inset-0 w-full h-full pointer-events-none z-10">
        {lines}
      </svg>
    );
  };

  // 6. EVENT HANDLERS
  const handleBoardContainerClick = (e) => {
    if (!onBoardClick) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    const visualCol = Math.max(0, Math.min(10, (clickX / rect.width) * 10));
    const visualRow = Math.max(0, Math.min(10, (clickY / rect.height) * 10));
    const rawR = isAsh ? 10 - visualRow : visualRow;
    const rawC = isAsh ? 10 - visualCol : visualCol;
    const r = Number(rawR.toFixed(2));
    const c = Number(rawC.toFixed(2));
    onBoardClick(r, c);
  };

  const handlePointerMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    const visualCol = Math.max(0, Math.min(10, (clickX / rect.width) * 10));
    const visualRow = Math.max(0, Math.min(10, (clickY / rect.height) * 10));
    const rawR = isAsh ? 10 - visualRow : visualRow;
    const rawC = isAsh ? 10 - visualCol : visualCol;
    mousePosRef.current = {
      r: Number(rawR.toFixed(2)),
      c: Number(rawC.toFixed(2)),
      visualCol,
      visualRow,
      active: true
    };
  };

  const handlePointerLeave = () => {
    mousePosRef.current.active = false;
  };

  const handleKeyDown = (event) => {
    let next = keyboardIndex;
    if (event.key === 'ArrowLeft') next = Math.max(0, keyboardIndex - 1);
    else if (event.key === 'ArrowRight') next = Math.min(99, keyboardIndex + 1);
    else if (event.key === 'ArrowUp') next = Math.max(0, keyboardIndex - 10);
    else if (event.key === 'ArrowDown') next = Math.min(99, keyboardIndex + 10);
    else if (event.key === 'Home') next = Math.floor(keyboardIndex / 10) * 10;
    else if (event.key === 'End') next = Math.floor(keyboardIndex / 10) * 10 + 9;
    else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const { r, c } = getCellCoords(keyboardIndex);
      (onCellClick || onBoardClick)?.(r + 0.5, c + 0.5);
      return;
    } else {
      return;
    }
    event.preventDefault();
    setKeyboardIndex(next);
  };

  // 7. RENDER
  return (
    <>
    <div
      id="gameBoard"
      role="grid"
      tabIndex={0}
      aria-label="Battlefield. Use arrow keys to move between cells and Enter or Space to act."
      aria-activedescendant={`board-cell-${keyboardIndex}`}
      aria-describedby="board-focused-cell-details"
      className="relative select-none overflow-hidden"
      onClick={handleBoardContainerClick}
      onKeyDown={handleKeyDown}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={{
        backgroundImage: isAsh ? "url('/images/bg-game2.webp')" : "url('/images/bg-game.webp')",
        backgroundSize: '100% 100%',
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'center center'
      }}
    >
      {/* Grid Cells Layer */}
      <div className="absolute inset-0 grid grid-cols-10 grid-rows-10 z-0">
        {Array.from({ length: 10 }, (_, row) => (
          <div key={row} role="row" className="contents">
            {memoizedCells?.slice(row * 10, row * 10 + 10)}
          </div>
        ))}
      </div>

      {/* Background Canvas Layer for territory trails (renders UNDER pieces) */}
      <canvas
        ref={bgCanvasRef}
        width={C.CANVAS_SIZE}
        height={C.CANVAS_SIZE}
        className="absolute inset-0 w-full h-full pointer-events-none"
        style={{ zIndex: 5 }}
      />

      {/* SVG Tether & Ley Line Connections Overlay */}
      {renderSVGOverlays()}

      {/* Canvas Layer for high-performance particle animation effects (above pieces) */}
      <canvas
        ref={canvasRef}
        width={C.CANVAS_SIZE}
        height={C.CANVAS_SIZE}
        className="absolute inset-0 w-full h-full pointer-events-none z-30"
      />

      {/* Piece Component Tokens absolute overlay */}
      {gameState?.pieces && gameState.pieces.map(piece => {
        return (
          <Piece
            key={piece.id}
            piece={piece}
            gameState={gameState}
            isAsh={isAsh}
            isSelected={gameState.selectedPiece?.id === piece.id}
            onClick={onPieceClick}
            onLungeComplete={onLungeComplete}
            onMouseEnter={onMouseEnterPiece}
            onMouseMove={onMouseMovePiece}
            onMouseLeave={onMouseLeavePiece}
          />
        );
      })}
      {gameState?.dyingPieces && gameState.dyingPieces.map(piece => {
        return (
          <Piece
            key={`dying-${piece.id}`}
            piece={piece}
            gameState={gameState}
            isAsh={isAsh}
            isSelected={false}
          />
        );
      })}
    </div>
    <p id="board-focused-cell-details" className="sr-only" aria-live="polite">
      {focusedCellDescription}
    </p>
    </>
  );
}

export default React.memo(Board);