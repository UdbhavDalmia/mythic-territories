// SECTION: IMPORTS
import { isRenderStateKey } from '@shared/stateCache.js';

// SECTION: TIMER FORMATTING
export function formatTime(seconds) {
  if (seconds === undefined || seconds === null || !Number.isFinite(seconds)) return '10:00';
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// SECTION: STATE CLONE
export function cloneGameState(gs) {
  if (!gs) return null;
  const seen = new WeakMap();

  const cloneSet = (value, result) => {
    seen.set(value, result);
    for (const item of value) {
      result.add(clone(item));
    }
    return result;
  };

  const cloneMap = (value, result) => {
    seen.set(value, result);
    for (const [key, item] of value) {
      result.set(clone(key), clone(item));
    }
    return result;
  };

  const clone = (value) => {
    if (value === null || typeof value !== 'object') return value;
    if (typeof Element !== 'undefined' && value instanceof Element) return value;
    if (typeof ImageBitmap !== 'undefined' && value instanceof ImageBitmap) return value;
    if (seen.has(value)) return seen.get(value);
    if (value instanceof Date) return new Date(value.getTime());
    if (value instanceof Set) return cloneSet(value, new Set());
    if (value instanceof Map) return cloneMap(value, new Map());

    const result = Array.isArray(value)
      ? []
      : Object.create(Object.getPrototypeOf(value));
    seen.set(value, result);

    const keys = Reflect.ownKeys(value);
    const keysLen = keys.length;
    for (let i = 0; i < keysLen; i++) {
      const key = keys[i];
      if (value === gs && typeof key === 'string' && (isRenderStateKey(key) || key === 'images' || key === 'boardImgs')) continue;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor) continue;
      if ('value' in descriptor) descriptor.value = clone(descriptor.value);
      Object.defineProperty(result, key, descriptor);
    }
    return result;
  };

  const cloned = clone(gs);

  // Preserve client-owned render state references without duplicating them
  const gsKeys = Object.keys(gs);
  const gsKeysLen = gsKeys.length;
  for (let i = 0; i < gsKeysLen; i++) {
    const key = gsKeys[i];
    if (isRenderStateKey(key)) {
      cloned[key] = gs[key];
    }
  }

  // Browser image dictionaries are immutable runtime assets and should not be duplicated.
  if (gs.images) cloned.images = gs.images;
  if (gs.boardImgs) cloned.boardImgs = gs.boardImgs;

  return cloned;
}
