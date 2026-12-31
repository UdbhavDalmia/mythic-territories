// SECTION: CONSTANTS
export const HELP_PREF_STORAGE_KEY = 'mythic_control_help_v1';
export const INACTIVITY_HELP_MS = 12000;

// SECTION: STORAGE HELPERS
export function getStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) return globalThis.localStorage;
  } catch {
    return null;
  }
  return null;
}

export function getControlHelpEnabled() {
  const storage = getStorage();
  if (!storage) return true;
  try {
    const raw = storage.getItem(HELP_PREF_STORAGE_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw);
    return parsed?.disabled !== true;
  } catch {
    return true;
  }
}

export function setControlHelpEnabled(enabled) {
  const storage = getStorage();
  if (!storage) return false;
  try {
    storage.setItem(HELP_PREF_STORAGE_KEY, JSON.stringify({ disabled: !enabled }));
    return true;
  } catch {
    return false;
  }
}

// SECTION: RESULT SUMMARY
export function getLatestResultSummary(eventLog, currentTurn = null) {
  if (!Array.isArray(eventLog) || eventLog.length === 0) return null;
  const last = eventLog[eventLog.length - 1];
  const raw = typeof last === 'string' ? last : (last && typeof last.text === 'string' ? last.text : '');
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return null;

  const compact = trimmed.length > 96 ? `${trimmed.slice(0, 93).trimEnd()}…` : trimmed;
  if (!currentTurn) return compact;
  const sideLabel = currentTurn === 'ash' ? 'Ash' : currentTurn === 'snow' ? 'Frost' : null;
  if (!sideLabel) return compact;
  if (new RegExp(`${sideLabel} to move`, 'i').test(compact)) return compact;
  const suffix = /[.!?]$/.test(compact) ? '' : '.';
  return `${compact}${suffix} ${sideLabel} to move.`;
}
