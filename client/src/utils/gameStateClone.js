/**
 * Safe state cloner and timer formatting helpers for Game.jsx
 */
import { isRenderStateKey } from '@shared/stateCache.js';

export function formatTime(seconds) {
  if (seconds === undefined || seconds === null) return '10:00';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function cloneGameState(gs) {
  if (!gs) return null;
  const seen = new WeakMap();
  const clone = (value) => {
    if (value === null || typeof value !== 'object') return value;
    if (typeof Element !== 'undefined' && value instanceof Element) return value;
    if (typeof ImageBitmap !== 'undefined' && value instanceof ImageBitmap) return value;
    if (seen.has(value)) return seen.get(value);
    if (value instanceof Date) return new Date(value.getTime());
    if (value instanceof Set) {
      const result = new Set();
      seen.set(value, result);
      value.forEach((item) => result.add(clone(item)));
      return result;
    }
    if (value instanceof Map) {
      const result = new Map();
      seen.set(value, result);
      value.forEach((item, key) => result.set(clone(key), clone(item)));
      return result;
    }

    const result = Array.isArray(value)
      ? []
      : Object.create(Object.getPrototypeOf(value));
    seen.set(value, result);
    for (const key of Reflect.ownKeys(value)) {
      // Skip deep-cloning client-owned render state arrays/objects on root state
      if (value === gs && typeof key === 'string' && isRenderStateKey(key)) continue;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor) continue;
      if ('value' in descriptor) descriptor.value = clone(descriptor.value);
      Object.defineProperty(result, key, descriptor);
    }
    return result;
  };

  const cloned = clone(gs);
  // Preserve client-owned render state references without duplicating them
  for (const key of Reflect.ownKeys(gs)) {
    if (typeof key === 'string' && isRenderStateKey(key)) {
      cloned[key] = gs[key];
    }
  }
  // Browser image dictionaries are immutable runtime assets and should not be duplicated.
  if (gs.images) cloned.images = gs.images;
  if (gs.boardImgs) cloned.boardImgs = gs.boardImgs;
  return cloned;
}
