export const AI_CONFIG_STORAGE_KEY = 'mythic_territories_ai_config';

const VALID_AI_LEVELS = new Set(['easy', 'normal', 'hard']);
const VALID_AI_PERSONALITIES = new Set(['balanced', 'aggressor', 'turtle']);

export function loadSavedAiConfig() {
  try {
    const raw = typeof window !== 'undefined' && window.localStorage?.getItem(AI_CONFIG_STORAGE_KEY);
    if (!raw) return { side: 'snow', level: 'normal', personality: 'balanced' };
    const parsed = JSON.parse(raw);
    const side = parsed?.side === 'ash' ? 'ash' : 'snow';
    const level = VALID_AI_LEVELS.has(parsed?.level) ? parsed.level : 'normal';
    const personality = VALID_AI_PERSONALITIES.has(parsed?.personality) ? parsed.personality : 'balanced';
    return { side, level, personality };
  } catch {
    return { side: 'snow', level: 'normal', personality: 'balanced' };
  }
}

export function saveAiConfig(cfg) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(AI_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
    }
  } catch {
    // Ignore storage quota/privacy errors
  }
}
