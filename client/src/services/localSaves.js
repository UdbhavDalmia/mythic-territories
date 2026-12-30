// SECTION: IMPORTS
import { isBattleFormat } from '@shared/modes/battleConfig.js';
import { serializeGameStatePayload, rehydrateGameStateObject } from '@shared/gameStateCodec.js';

// SECTION: CONSTANTS
export const LOCAL_SAVES_STORAGE_KEY = 'mythic_local_saves_v1';
export const SAVE_SCHEMA_VERSION = 1;
export const MAX_LOCAL_MODE_SAVES = 2;
export const MAX_LOCAL_SAVES = 5;
export const SAVE_LIMIT_DISCLAIMER =
  'Stored locally in this browser. Keeps up to 5 active battles per format (2 Pass & Play, 1 per AI difficulty) — starting a new match in a full slot replaces the oldest save in that slot.';

export const SAVE_IDS = {
  AI_EASY: 'active-ai-easy-classic9',
  AI_NORMAL: 'active-ai-normal-classic9',
  AI_HARD: 'active-ai-hard-classic9',
  LOCAL_PREFIX: 'active-local-'
};

const VALID_AI_LEVELS = new Set(['easy', 'normal', 'hard']);

// SECTION: INTERNAL HELPERS
function getStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) return globalThis.localStorage;
  } catch {
    return null;
  }
  return null;
}

function normalizeAiLevel(level) {
  const key = String(level || 'normal').toLowerCase();
  return VALID_AI_LEVELS.has(key) ? key : 'normal';
}

function readRawSaves() {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(LOCAL_SAVES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        item.schemaVersion === SAVE_SCHEMA_VERSION &&
        typeof item.stateJson === 'string'
    );
  } catch {
    return [];
  }
}

function writeRawSaves(list) {
  const storage = getStorage();
  if (!storage) return false;
  try {
    storage.setItem(LOCAL_SAVES_STORAGE_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

function countAlive(pieces, team) {
  return (pieces || []).reduce((count, p) => {
    if (!p || p.team !== team) return count;
    if (typeof p.currentHp === 'number' && p.currentHp <= 0) return count;
    return count + 1;
  }, 0);
}

export function normalizeFormat(value) {
  return value === 'quick' ? 'quick' : 'classic9';
}

export function formatLabel(value) {
  return value === 'quick' ? 'Quick · 8×8' : 'Classic · 9×9';
}

function enforceSlotLimits(saves) {
  const counts = new Map();
  return [...saves].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).filter(save => {
    const ai = save.mode === 'ai';
    const key = normalizeFormat(save.battleFormat) + ':' + (ai ? normalizeAiLevel(save.aiLevel) : 'local');
    const count = counts.get(key) || 0;
    if (count >= (ai ? 1 : MAX_LOCAL_MODE_SAVES)) return false;
    counts.set(key, count + 1);
    return true;
  });
}

// SECTION: PUBLIC API
export function getSaveId({ vsAI = false, aiLevel = 'normal', resumeId = null, format = 'classic9' } = {}) {
  if (resumeId) return resumeId;
  if (vsAI) {
    return `active-ai-${normalizeAiLevel(aiLevel)}-${normalizeFormat(format)}`;
  }
  return `${SAVE_IDS.LOCAL_PREFIX}${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export function listLocalSaves() {
  return enforceSlotLimits(readRawSaves().filter(s => isBattleFormat(s.battleFormat)));
}

export function loadLocalSave(id) {
  if (!id) return null;
  return readRawSaves().find((s) => s.id === id && isBattleFormat(s.battleFormat)) || null;
}

export function parseSavedGameState(save) {
  if (!save?.stateJson) return null;
  try {
    const parsed = JSON.parse(save.stateJson);
    if (!isBattleFormat(parsed?.battleFormat) || parsed.battleFormat !== save.battleFormat) return null;
    return rehydrateGameStateObject(parsed);
  } catch {
    return null;
  }
}

export function saveLocalGame(id, gs, meta = {}) {
  if (!id || !isBattleFormat(gs?.battleFormat) || !gs.gameStarted || gs.gameOver) return false;
  const stateJson = serializeGameStatePayload(gs, { maxEvents: 0 });
  if (!stateJson) return false;

  const isAi = meta.mode ? meta.mode === 'ai' : id.startsWith('active-ai');
  const aiLevel = isAi ? normalizeAiLevel(meta.aiLevel) : null;
  const battleFormat = normalizeFormat(gs.battleFormat);
  const resolvedId = isAi ? getSaveId({ vsAI: true, aiLevel, format: battleFormat }) : id;

  const record = {
    id: resolvedId,
    battleFormat,
    mode: isAi ? 'ai' : 'local',
    playerTeam: meta.playerTeam || gs.playerTeam || 'snow',
    aiLevel,
    aiPersonality: isAi ? (meta.aiPersonality || 'balanced') : null,
    turnCount: gs.turnCount || 1,
    currentTurn: gs.currentTurn || 'snow',
    snowAlive: countAlive(gs.pieces, 'snow'),
    ashAlive: countAlive(gs.pieces, 'ash'),
    updatedAt: meta.updatedAt || Date.now(),
    schemaVersion: SAVE_SCHEMA_VERSION,
    stateJson
  };

  const existing = readRawSaves().filter((s) => s.id !== resolvedId);
  existing.unshift(record);
  // Keep incompatible data untouched and out of the playable slot limits.
  const archived = existing.filter(s => !isBattleFormat(s.battleFormat));
  const active = existing.filter(s => isBattleFormat(s.battleFormat));
  return writeRawSaves([...enforceSlotLimits(active), ...archived]);
}

export function deleteLocalSave(id) {
  if (!id) return false;
  const existing = readRawSaves();
  const next = existing.filter((s) => s.id !== id);
  if (next.length === existing.length) return false;
  return writeRawSaves(next);
}

export function formatRelativeTime(updatedAt, now = Date.now()) {
  if (!updatedAt) return 'Recently';
  const diffSec = Math.max(0, Math.floor((now - updatedAt) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(updatedAt).toLocaleDateString();
}
