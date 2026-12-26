// SECTION: CONSTANTS
const LOG_STORAGE_KEY = 'mythic_ai_game_log_v1';
const MAX_LOG_ENTRIES = 100;
const VALID_AI_MODES = new Set(['full', 'easy', 'off']);
const VALID_LEVELS = new Set(['easy', 'normal', 'hard']);

// SECTION: KILL SWITCH
export function resolveAiMode(rawOverride) {
  let raw = rawOverride;
  if (raw === undefined) {
    try {
      raw = import.meta.env?.VITE_AI_MODE;
    } catch {
      raw = undefined;
    }
  }
  const normalized = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return VALID_AI_MODES.has(normalized) ? normalized : 'full';
}

export function resolveEffectiveAiLevel(requestedLevel, { mode = resolveAiMode(), fallenBack = false } = {}) {
  if (mode === 'off') return null;
  if (mode === 'easy' || fallenBack) return 'easy';
  return VALID_LEVELS.has(requestedLevel) ? requestedLevel : 'normal';
}

// SECTION: AUTOMATIC FALLBACK TRACKER
export function telemetryNowMs() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

export function createAiFallbackTracker({ threshold = 3, multiplier = 2 } = {}) {
  let slowCount = 0;
  let slowestMs = 0;
  let fallenBack = false;

  return {
    recordMove(elapsedMs, capMs) {
      const ms = Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;
      if (ms > slowestMs) slowestMs = ms;
      if (Number.isFinite(capMs) && capMs > 0 && ms > capMs * multiplier) {
        slowCount += 1;
        if (slowCount >= threshold) {
          fallenBack = true;
          return { triggeredFallback: true, slowCount, slowestMs };
        }
      }
      return { triggeredFallback: false, slowCount, slowestMs };
    },
    isFallbackActive() {
      return fallenBack;
    },
    getSlowCount() {
      return slowCount;
    },
    getSlowestMs() {
      return slowestMs;
    },
    reset() {
      slowCount = 0;
      slowestMs = 0;
      fallenBack = false;
    }
  };
}

// SECTION: LOCAL GAME LOG (NO PII)
function getDefaultStorage() {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage || null;
  } catch {
    return null;
  }
}

export function sanitizeAiGameLogEntry(entry = {}) {
  return {
    timestamp: typeof entry.timestamp === 'string' ? entry.timestamp : new Date().toISOString(),
    level: VALID_LEVELS.has(entry.level) ? entry.level : 'normal',
    personality: typeof entry.personality === 'string' ? entry.personality : 'balanced',
    side: entry.side === 'ash' ? 'ash' : 'snow',
    result: typeof entry.result === 'string' ? entry.result : 'unknown',
    plies: Number.isFinite(entry.plies) ? Math.max(0, Math.floor(entry.plies)) : 0,
    slowestMs: Number.isFinite(entry.slowestMs) ? Math.max(0, Math.round(entry.slowestMs)) : 0,
    workerErrors: Number.isFinite(entry.workerErrors) ? Math.max(0, Math.floor(entry.workerErrors)) : 0,
    fallbacks: Number.isFinite(entry.fallbacks) ? Math.max(0, Math.floor(entry.fallbacks)) : 0
  };
}

export function readAiGameLog(storage = getDefaultStorage()) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendAiGameLog(entry, storage = getDefaultStorage()) {
  const sanitized = sanitizeAiGameLogEntry(entry);
  const existing = readAiGameLog(storage);
  existing.push(sanitized);
  const trimmed = existing.length > MAX_LOG_ENTRIES
    ? existing.slice(existing.length - MAX_LOG_ENTRIES)
    : existing;
  if (storage) {
    try {
      storage.setItem(LOG_STORAGE_KEY, JSON.stringify(trimmed));
    } catch { /* ignore quota or restricted storage */ }
  }
  return trimmed;
}

export function exportAiGameLogJson(storage = getDefaultStorage()) {
  return JSON.stringify(readAiGameLog(storage), null, 2);
}

// SECTION: OFFLINE MOVE REPORT
export function buildMoveReport({ seed = 0, actions = [], gameState = null, meta = {} } = {}) {
  const pieces = Array.isArray(gameState?.pieces)
    ? gameState.pieces.filter(Boolean).map((p) => ({
        id: p.id,
        key: p.key,
        team: p.team,
        row: p.row,
        col: p.col,
        currentHp: p.currentHp,
        isVeteran: Boolean(p.isVeteran)
      }))
    : [];

  return {
    version: 1,
    seed,
    actionCount: Array.isArray(actions) ? actions.length : 0,
    actions: Array.isArray(actions) ? actions.slice() : [],
    turnCount: gameState?.turnCount ?? 0,
    currentTurn: gameState?.currentTurn ?? null,
    pieces,
    meta: {
      level: meta.level ?? null,
      personality: meta.personality ?? null,
      fallbackActive: Boolean(meta.fallbackActive)
    }
  };
}
