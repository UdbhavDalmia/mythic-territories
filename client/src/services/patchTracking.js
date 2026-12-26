import { PATCHES } from '../data/patchNotes.jsx';
import { getSetting, setSetting } from './cookies.js';

// SECTION: STATE
const STORAGE_KEY = 'mt_last_viewed_patch';
let cachedLastViewed = null;
let cachedLatestReleased = null;

// SECTION: LATEST VERSION
export function getLatestReleasedVersion() {
  if (cachedLatestReleased) return cachedLatestReleased;
  const released = PATCHES.find(p => !p.version.includes('UPCOMING'));
  cachedLatestReleased = released ? released.version : '1.9';
  return cachedLatestReleased;
}

// SECTION: UNREAD CHECK
export function hasUnreadPatchNotes() {
  if (typeof window === 'undefined') return false;
  try {
    if (cachedLastViewed === null) {
      cachedLastViewed = getSetting(STORAGE_KEY);
    }
    const latest = getLatestReleasedVersion();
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
    cachedLastViewed = latest;
    setSetting(STORAGE_KEY, latest);
    window.dispatchEvent(new CustomEvent('mt_patch_viewed', { detail: { version: latest } }));
  } catch { /* ignore */ }
}
