/**
 * Motion preference detection and management
 * In-memory caching avoids repeated localStorage reads and media-query evaluations.
 */

import { getSetting, setSetting } from './cookies.js';

// SECTION: MOTION PREFERENCE STATE
let cachedMotionMode = null;

export function getMotionPreference() {
  if (cachedMotionMode !== null) return cachedMotionMode;
  if (typeof window === 'undefined') return 'full';
  try {
    const saved = getSetting('mythic_motion_mode');
    if (saved === 'full' || saved === 'reduced') {
      cachedMotionMode = saved;
      return cachedMotionMode;
    }
    cachedMotionMode = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'reduced'
      : 'full';
  } catch {
    cachedMotionMode = 'full';
  }
  return cachedMotionMode;
}

// SECTION: APPLY MOTION PREFERENCE
export function applyMotionPreference(mode) {
  const normalized = mode === 'reduced' ? 'reduced' : 'full';
  cachedMotionMode = normalized;
  if (typeof document === 'undefined') return;
  if (normalized === 'reduced') {
    document.documentElement.classList.add('reduced-motion');
  } else {
    document.documentElement.classList.remove('reduced-motion');
  }
  try {
    setSetting('mythic_motion_mode', normalized);
  } catch {
    // Graceful fallback on restricted storage
  }
}
