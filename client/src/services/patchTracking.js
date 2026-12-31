import { PATCHES } from '../data/patchNotes.jsx';
import { getSetting, setSetting } from './cookies.js';

// SECTION: STATE
const STORAGE_KEY = 'mt_last_viewed_patch';
let cachedLastViewed = null;

// SECTION: LATEST VERSION
export function getLatestReleasedVersion() {
  return PATCHES?.[0]?.version || '';
}

// SECTION: UNREAD CHECK
export function hasUnreadPatchNotes() {
  if (typeof window === 'undefined') return false;
  try {
    const latest = getLatestReleasedVersion();
    if (!latest) return false;
    if (cachedLastViewed === null) {
      cachedLastViewed = getSetting(STORAGE_KEY);
    }
    return cachedLastViewed !== latest;
  } catch {
    return false;
  }
}

// SECTION: MARK VIEWED
export function markPatchNotesAsViewed() {
  if (typeof window === 'undefined') return;
  try {
    const latest = getLatestReleasedVersion();
    if (!latest) return;
    cachedLastViewed = latest;
    setSetting(STORAGE_KEY, latest);
    window.dispatchEvent(new CustomEvent('mt_patch_viewed', { detail: { version: latest } }));
  } catch { /* ignore */ }
}
