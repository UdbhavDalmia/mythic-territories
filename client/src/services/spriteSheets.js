/**
 * spriteSheets.js
 * Multi-frame sprite sheet registry and frame-stepping player for unit
 * movement, combat/attack, and ability animations.
 *
 * Units without a configured sprite sheet (or when reduced motion is enabled)
 * seamlessly fall back to their static .webp portrait in Piece.jsx.
 */

import { glacierMonkSprites } from '../units/glacierMonk/sprites.js';

export const SPRITE_SHEETS = {
  snowGlacierMonk: glacierMonkSprites,
};

const preloadedSheets = new Map();

/**
 * Look up a sprite sheet descriptor for a unit key and action state.
 * @param {string} unitKey – e.g. 'snowGlacierMonk'
 * @param {'idle'|'idleLoop'|'move'|'attack'|'meleeAttack'|'rangedAttack'|'projectile'|'ability'|'death'|'alert'|'toAlert'|'counterStance'|'counterStanceAlert'|'toCounterStance'} action
 * @returns {object|null}
 */
export function getSpriteSheetConfig(unitKey, action) {
  if (!unitKey || !action) return null;
  const unitSheets = SPRITE_SHEETS[unitKey];
  if (!unitSheets) return null;
  return unitSheets[action] || null;
}

/**
 * Determine whether any living opposing unit is within `radius` tiles of `piece`.
 * Used for combat-ready / alert idle poses (e.g. Glacier Monk guard stance).
 * @param {object} piece
 * @param {object} gameState
 * @param {number} [radius=2.2]
 * @returns {boolean}
 */
export function hasNearbyEnemy(piece, gameState, radius = 2.2) {
  if (!piece || !gameState?.pieces) return false;
  return gameState.pieces.some(
    (other) =>
      other &&
      other.team !== piece.team &&
      (other.currentHp === undefined || other.currentHp > 0) &&
      (other.row - piece.row) * (other.row - piece.row) + (other.col - piece.col) * (other.col - piece.col) <= radius * radius
  );
}

/**
 * Preload a sprite sheet image once in the browser so first playback has no flicker.
 * Safe no-op in non-DOM environments.
 * @param {string} src
 */
export function preloadSpriteSheet(src) {
  if (!src || typeof Image === 'undefined') return;
  if (preloadedSheets.has(src)) return;
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  if (typeof img.decode === 'function') {
    img.decode().catch(() => {});
  }
  preloadedSheets.set(src, img);
}

/**
 * Compute just the CSS `backgroundPosition` string for a given frame index.
 * Used for zero-rerender direct DOM updates during ambient/action loops.
 * @param {object} config – { cols, rows, frameCount }
 * @param {number} frameIndex – 0-based frame index
 * @returns {string} e.g. '0% 100%'
 */
export function getSpriteFramePosition(config, frameIndex) {
  if (!config || !config.cols || !config.rows) return '0% 0%';
  const totalFrames = Math.max(1, config.frameCount || config.cols * config.rows);
  const clamped = ((Math.floor(frameIndex) % totalFrames) + totalFrames) % totalFrames;
  const col = clamped % config.cols;
  const row = Math.floor(clamped / config.cols);
  const xPercent = config.cols > 1 ? (col / (config.cols - 1)) * 100 : 0;
  const yPercent = config.rows > 1 ? (row / (config.rows - 1)) * 100 : 0;
  return `${xPercent}% ${yPercent}%`;
}

/**
 * Compute CSS background styles to display a single frame from a grid sprite sheet.
 * @param {object} config – { src, cols, rows, frameCount }
 * @param {number} frameIndex – 0-based frame index
 * @param {boolean} [flipX=false] – mirror horizontally (e.g. moving left)
 * @returns {object|null}
 */
export function getSpriteFrameStyle(config, frameIndex, flipX = false) {
  if (!config || !config.src || !config.cols || !config.rows) return null;

  return {
    backgroundImage: `url("${config.src}")`,
    backgroundSize: `${config.cols * 100}% ${config.rows * 100}%`,
    backgroundPosition: getSpriteFramePosition(config, frameIndex),
    backgroundRepeat: 'no-repeat',
    willChange: 'background-position',
    transform: flipX ? 'scaleX(-1)' : undefined,
  };
}

/**
 * Start a requestAnimationFrame-driven sprite sheet playback loop.
 *
 * When `stepCount` is provided, each tile step completes one full walk cycle
 * (`totalFrames` frames per step) so frame changes match physical board steps.
 *
 * @param {object} opts
 * @param {object} opts.config – sprite sheet config
 * @param {number} opts.durationMs – total playback duration in ms (e.g. 360 for 1 step)
 * @param {number} [opts.stepCount] – number of board tiles moved (syncs frames to steps)
 * @param {boolean} [opts.reverse=false] – play frames in reverse order (e.g. alert → idle)
 * @param {function} opts.onFrame – called with (frameIndex) whenever frame changes
 * @param {function} [opts.onComplete] – called once when durationMs elapses
 * @returns {function} cancel function
 */
function getFrameSequenceInfo(config) {
  const customFrames = Array.isArray(config?.frames) && config.frames.length > 0 ? config.frames : null;
  const totalFrames = customFrames
    ? customFrames.length
    : Math.max(1, config?.frameCount || (config?.cols || 1) * (config?.rows || 1));
  return { customFrames, totalFrames };
}

function resolveSequenceFrame(config, rawIndex, reverse = false) {
  const { customFrames, totalFrames } = getFrameSequenceInfo(config);
  const seqIdx = config?.loop
    ? ((rawIndex % totalFrames) + totalFrames) % totalFrames
    : Math.max(0, Math.min(totalFrames - 1, rawIndex));
  const orderedIdx = reverse ? totalFrames - 1 - seqIdx : seqIdx;
  return customFrames ? customFrames[orderedIdx] : orderedIdx;
}

function resolveAmbientFrame(config, now, phaseOffsetMs) {
  const { totalFrames } = getFrameSequenceInfo(config);
  const frameMs = 1000 / Math.max(1, config.fps || 3);
  const rawIndex = Math.floor((now + phaseOffsetMs) / frameMs) % totalFrames;
  return resolveSequenceFrame(config, rawIndex, false);
}

export function getSpriteSheetDurationMs(config) {
  if (!config) return 0;
  if (Array.isArray(config.frameDurations) && config.frameDurations.length > 0) {
    return config.frameDurations.reduce((sum, ms) => sum + ms, 0);
  }
  const { totalFrames } = getFrameSequenceInfo(config);
  const fps = Math.max(0.1, config.fps || 10);
  return Math.round((totalFrames / fps) * 1000);
}

export function playSpriteSheet({ config, durationMs, stepCount, reverse = false, onFrame, onComplete }) {
  if (!config || !onFrame) return () => {};

  const { totalFrames } = getFrameSequenceInfo(config);
  const frameDurations = !stepCount && Array.isArray(config.frameDurations) && config.frameDurations.length === totalFrames
    ? config.frameDurations
    : null;
  const fps = Math.max(0.1, config.fps || 10);
  const fallbackDuration = frameDurations
    ? frameDurations.reduce((sum, ms) => sum + ms, 0)
    : totalFrames * (1000 / fps);
  const totalDuration = Math.max(1000 / fps, durationMs || fallbackDuration);

  // If stepCount is given, complete `stepCount` full cycles across totalDuration
  const frameDurationMs = stepCount && stepCount > 0
    ? totalDuration / (stepCount * totalFrames)
    : 1000 / fps;

  let cancelled = false;
  let rafId = null;
  let lastFrame = -1;
  // Anchor startTime on the first rAF timestamp so clock epochs always match.
  let startTime = null;

  const resolveRawIndex = (elapsed) => {
    if (!frameDurations) return Math.floor(elapsed / frameDurationMs);
    let acc = 0;
    for (let i = 0; i < frameDurations.length; i++) {
      acc += frameDurations[i];
      if (elapsed < acc) return i;
    }
    return frameDurations.length - 1;
  };

  const step = (now) => {
    if (cancelled) return;
    const ts = typeof now === 'number' && Number.isFinite(now)
      ? now
      : (typeof performance !== 'undefined' ? performance.now() : Date.now());
    if (startTime === null) startTime = ts;
    const elapsed = Math.max(0, ts - startTime);

    if (elapsed >= totalDuration) {
      if (onComplete) onComplete();
      return;
    }

    const rawIndex = resolveRawIndex(elapsed);
    const frameIndex = resolveSequenceFrame(config, rawIndex, reverse);

    if (frameIndex !== lastFrame) {
      lastFrame = frameIndex;
      onFrame(frameIndex);
    }

    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(step);
    }
  };

  // Emit initial frame immediately
  const initialFrame = resolveSequenceFrame(config, 0, reverse);
  lastFrame = initialFrame;
  onFrame(initialFrame);
  if (typeof requestAnimationFrame === 'function') {
    rafId = requestAnimationFrame(step);
  } else if (onComplete) {
    onComplete();
  }

  return () => {
    cancelled = true;
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
    }
  };
}

// ─── SHARED AMBIENT IDLE TICKER (1 global clock for all units) ───────────────

const ambientSubscribers = new Set();
let ambientTimerId = null;
let ambientVisibilityBound = false;

function handleAmbientVisibilityChange() {
  if (typeof document !== 'undefined' && !document.hidden) {
    tickAmbientSubscribers();
  }
}

function stopAmbientTickerIfEmpty() {
  if (ambientSubscribers.size === 0) {
    if (ambientTimerId !== null) {
      clearInterval(ambientTimerId);
      ambientTimerId = null;
    }
    if (ambientVisibilityBound && typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', handleAmbientVisibilityChange);
      ambientVisibilityBound = false;
    }
  }
}

function tickAmbientSubscribers() {
  if (typeof document !== 'undefined' && document.hidden) return;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  for (const sub of ambientSubscribers) {
    const frameIndex = resolveAmbientFrame(sub.config, now, sub.phaseOffsetMs);
    if (frameIndex !== sub.lastFrame) {
      sub.lastFrame = frameIndex;
      sub.onFrame(frameIndex);
    }
  }
}

/**
 * Subscribe a unit to the single shared ambient idle loop clock.
 * Staggers phase per unit ID and pauses automatically when the tab is hidden
 * so scaling to 20+ units adds minimal CPU/GPU overhead.
 *
 * @param {object} opts
 * @param {object} opts.config – idleLoop sprite sheet config
 * @param {string|number} [opts.unitId] – used to stagger animation phase across units
 * @param {function} opts.onFrame – called only when frameIndex changes
 * @returns {function} unsubscribe
 */
export function subscribeAmbientIdle({ config, unitId, onFrame }) {
  if (!config || !onFrame) return () => {};

  const idStr = String(unitId ?? '');
  let hash = 0;
  for (let i = 0; i < idStr.length; i++) {
    hash = (hash * 31 + idStr.charCodeAt(i)) | 0;
  }
  const phaseOffsetMs = Math.abs(hash) % 1200;

  const sub = { config, phaseOffsetMs, lastFrame: -1, onFrame };
  ambientSubscribers.add(sub);

  // Emit initial frame immediately
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  sub.lastFrame = resolveAmbientFrame(config, now, phaseOffsetMs);
  onFrame(sub.lastFrame);

  if (ambientTimerId === null && typeof setInterval === 'function') {
    ambientTimerId = setInterval(tickAmbientSubscribers, 120);
  }

  if (!ambientVisibilityBound && typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    ambientVisibilityBound = true;
    document.addEventListener('visibilitychange', handleAmbientVisibilityChange);
  }

  return () => {
    ambientSubscribers.delete(sub);
    stopAmbientTickerIfEmpty();
  };
}
