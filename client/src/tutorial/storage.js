// SECTION: CONSTANTS
export const TUTORIAL_STORAGE_KEY = 'mythic_tutorial_v1';
export const TUTORIAL_SCHEMA_VERSION = 1;
export const TUTORIAL_CONTENT_VERSION = 1;

// SECTION: IN-MEMORY FALLBACK
let memoryProgress = null;

function createEmptyProgress() {
  return {
    schemaVersion: TUTORIAL_SCHEMA_VERSION,
    contentVersion: TUTORIAL_CONTENT_VERSION,
    completedLessonIds: [],
    skippedLessonIds: [],
    lastLessonId: null,
    checkpointId: null,
    helpEnabled: true
  };
}

function getStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) return globalThis.localStorage;
  } catch {
    return null;
  }
  return null;
}

function normalizeIds(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (typeof item === 'string' && item.length > 0 && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

function normalizeProgress(raw) {
  if (!raw || typeof raw !== 'object') return createEmptyProgress();
  if (raw.schemaVersion !== TUTORIAL_SCHEMA_VERSION) return createEmptyProgress();
  const staleContent = raw.contentVersion !== TUTORIAL_CONTENT_VERSION;
  return {
    schemaVersion: TUTORIAL_SCHEMA_VERSION,
    contentVersion: TUTORIAL_CONTENT_VERSION,
    completedLessonIds: normalizeIds(raw.completedLessonIds),
    skippedLessonIds: normalizeIds(raw.skippedLessonIds),
    lastLessonId: staleContent ? null : (typeof raw.lastLessonId === 'string' ? raw.lastLessonId : null),
    checkpointId: staleContent ? null : (typeof raw.checkpointId === 'string' ? raw.checkpointId : null),
    helpEnabled: raw.helpEnabled !== false
  };
}

// SECTION: PUBLIC API
export function loadTutorialProgress() {
  const storage = getStorage();
  if (!storage) {
    if (!memoryProgress) memoryProgress = createEmptyProgress();
    return structuredClone(memoryProgress);
  }
  try {
    const raw = storage.getItem(TUTORIAL_STORAGE_KEY);
    if (!raw) return createEmptyProgress();
    return normalizeProgress(JSON.parse(raw));
  } catch {
    if (!memoryProgress) memoryProgress = createEmptyProgress();
    return structuredClone(memoryProgress);
  }
}

export function saveTutorialProgress(next) {
  const normalized = normalizeProgress(next);
  memoryProgress = structuredClone(normalized);
  const storage = getStorage();
  if (!storage) return false;
  try {
    storage.setItem(TUTORIAL_STORAGE_KEY, JSON.stringify(normalized));
    return true;
  } catch {
    return false;
  }
}

export function saveCheckpoint(lessonId, checkpointId) {
  const p = loadTutorialProgress();
  p.lastLessonId = lessonId;
  p.checkpointId = checkpointId;
  saveTutorialProgress(p);
  return p;
}

export function markLessonCompleted(lessonId) {
  const p = loadTutorialProgress();
  if (typeof lessonId === 'string' && lessonId.length > 0) {
    if (!p.completedLessonIds.includes(lessonId)) p.completedLessonIds.push(lessonId);
    p.skippedLessonIds = p.skippedLessonIds.filter((id) => id !== lessonId);
    p.lastLessonId = lessonId;
    p.checkpointId = null;
  }
  saveTutorialProgress(p);
  return p;
}

export function markLessonSkipped(lessonId) {
  const p = loadTutorialProgress();
  if (typeof lessonId === 'string' && lessonId.length > 0) {
    if (!p.completedLessonIds.includes(lessonId) && !p.skippedLessonIds.includes(lessonId)) {
      p.skippedLessonIds.push(lessonId);
    }
    p.lastLessonId = lessonId;
    p.checkpointId = null;
  }
  saveTutorialProgress(p);
  return p;
}

export function resetAllTutorialProgress() {
  const empty = createEmptyProgress();
  memoryProgress = structuredClone(empty);
  const storage = getStorage();
  if (storage) {
    try {
      storage.removeItem(TUTORIAL_STORAGE_KEY);
    } catch {
      // ignore denied storage
    }
  }
  return empty;
}
