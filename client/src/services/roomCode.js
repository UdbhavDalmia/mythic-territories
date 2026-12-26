// SECTION: REALM WORDS & CONSTANTS
export const REALM_WORDS = [
  'FROST',
  'EMBER'
];

export const INACTIVITY_TIMEOUT_MS = 90 * 1000;
export const LOBBY_WAIT_TIMEOUT_MS = 3 * 60 * 1000;
const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

// SECTION: CODE GENERATION
export function generateRoomCode() {
  const word = REALM_WORDS[Math.floor(Math.random() * REALM_WORDS.length)];
  const random = new Uint32Array(8);
  if (globalThis.crypto?.getRandomValues) crypto.getRandomValues(random);
  else for (let i = 0; i < random.length; i++) random[i] = Math.floor(Math.random() * 0x100000000);
  const suffix = Array.from(random, value => INVITE_ALPHABET[value % INVITE_ALPHABET.length]).join('');
  return `${word}-${suffix.slice(0, 4)}-${suffix.slice(4)}`;
}

// SECTION: CODE FORMATTING & VALIDATION
export function formatRoomCodeInput(raw, prev = '') {
  if (!raw) return '';
  if (raw.includes('?room=')) {
    try {
      const u = new URL(raw);
      const r = u.searchParams.get('room');
      if (r) raw = r;
    } catch { /* ignore */ }
  }

  const val = raw.toUpperCase().replace(/[^A-Z0-9-]/g, '');

  // Handle backspacing over hyphen (e.g. 'FROST-' -> user pressed Backspace -> 'FROST')
  if (prev.endsWith('-') && val === prev.slice(0, -1)) {
    return val.slice(0, -1);
  }

  const cleaned = val.replace(/-/g, '');
  const letterMatch = cleaned.match(/^[A-Z]+/);
  const letters = letterMatch ? letterMatch[0].slice(0, 5) : '';
  const suffix = cleaned.slice(letters.length).replace(/[^A-Z0-9]/g, '').slice(0, 8);

  if (!letters) return suffix;

  const hasSuffix = suffix.length > 0;
  const userTypedHyphen = val.includes('-');

  if (hasSuffix || userTypedHyphen || letters.length === 5) {
    if (!suffix) return `${letters}-`;
    return suffix.length > 4
      ? `${letters}-${suffix.slice(0, 4)}-${suffix.slice(4)}`
      : `${letters}-${suffix}`;
  }

  return letters;
}

export function isValidRoomCode(code) {
  if (!code) return false;
  const upper = code.trim().toUpperCase();
  return /^(FROST|EMBER)-(?:\d{3}|[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4})$/.test(upper);
}

// SECTION: PLAYER ID & SESSION
export function getOrCreatePlayerId() {
  if (typeof window === 'undefined') return 'p_node';
  const genId = (prefix) => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    }
    return `${prefix}_${Math.random().toString(36).substring(2, 9)}${Date.now().toString(36)}`;
  };
  let pid = null;
  try {
    pid = sessionStorage.getItem('mythic_pid');
  } catch {
    // Storage restricted
  }

  if (!pid) {
    pid = genId('p');
  }

  try {
    sessionStorage.setItem('mythic_pid', pid);
  } catch {
    // Storage restricted
  }

  return pid;
}

export const getPlayerId = getOrCreatePlayerId;

// SECTION: ACTIVE SESSION MANAGEMENT
export function saveActiveSession(session) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem('mythic_active_room_session', JSON.stringify({
      ...session,
      savedAt: Date.now()
    }));
  } catch { /* ignore */ }
}

export function getActiveSession() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('mythic_active_room_session');
    if (!raw) return null;
    const data = JSON.parse(raw);
    // Discard sessions older than 2 hours or with invalid roomId/team
    if (!data.savedAt || (Date.now() - data.savedAt) > 2 * 60 * 60 * 1000) {
      localStorage.removeItem('mythic_active_room_session');
      return null;
    }
    if (data.roomId && !isValidRoomCode(data.roomId)) {
      localStorage.removeItem('mythic_active_room_session');
      return null;
    }
    if (data.team && data.team !== 'snow' && data.team !== 'ash') {
      localStorage.removeItem('mythic_active_room_session');
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

export function clearActiveSession() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('mythic_active_room_session');
  } catch { /* ignore */ }
}
