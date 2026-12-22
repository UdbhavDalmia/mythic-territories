/**
 * Lightweight browser cookie helpers for persisting user settings.
 * Safely no-ops in non-browser (Node/SSR) or restricted storage environments.
 */

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

export function getCookie(name) {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const encodedName = `${encodeURIComponent(name)}=`;
  const parts = document.cookie.split(';');
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i].trim();
    if (part.startsWith(encodedName)) {
      try {
        return decodeURIComponent(part.slice(encodedName.length));
      } catch {
        return part.slice(encodedName.length);
      }
    }
  }
  return null;
}

export function setCookie(name, value, maxAgeSeconds = ONE_YEAR_SECONDS) {
  if (typeof document === 'undefined') return;
  try {
    const secure = typeof window !== 'undefined' && window.location?.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(String(value))}; Max-Age=${maxAgeSeconds}; Path=/; SameSite=Lax${secure}`;
  } catch {
    // Graceful no-op on restricted cookie contexts
  }
}

export function deleteCookie(name) {
  if (typeof document === 'undefined') return;
  try {
    document.cookie = `${encodeURIComponent(name)}=; Max-Age=0; Path=/; SameSite=Lax`;
  } catch {
    // Graceful no-op on restricted cookie contexts
  }
}

/**
 * Reads a setting from cookies first, falling back to localStorage to migrate
 * existing users seamlessly into cookies.
 */
export function getSetting(key) {
  const fromCookie = getCookie(key);
  if (fromCookie !== null) return fromCookie;
  try {
    if (typeof localStorage !== 'undefined') {
      const legacy = localStorage.getItem(key);
      if (legacy !== null) {
        setCookie(key, legacy);
        return legacy;
      }
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

export function setSetting(key, value) {
  setCookie(key, value);
}
