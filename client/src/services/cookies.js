// SECTION: COOKIE HELPERS
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

// SECTION: READ / WRITE / DELETE
export function getCookie(name) {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const encodedName = `${encodeURIComponent(name)}=`;
  const parts = document.cookie.split(';');
  const partsLen = parts.length;
  for (let i = 0; i < partsLen; i += 1) {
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

const isSecureProtocol = () =>
  typeof window !== 'undefined' && window.location?.protocol === 'https:';

export function setCookie(name, value, maxAgeSeconds = ONE_YEAR_SECONDS) {
  if (typeof document === 'undefined') return;
  try {
    const secure = isSecureProtocol() ? '; Secure' : '';
    document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(String(value))}; Max-Age=${maxAgeSeconds}; Path=/; SameSite=Lax${secure}`;
  } catch {
    // Graceful no-op on restricted cookie contexts
  }
}

export function deleteCookie(name) {
  if (typeof document === 'undefined') return;
  try {
    const secure = isSecureProtocol() ? '; Secure' : '';
    document.cookie = `${encodeURIComponent(name)}=; Max-Age=0; Path=/; SameSite=Lax${secure}`;
  } catch {
    // Graceful no-op on restricted cookie contexts
  }
}

// SECTION: SETTINGS WITH LOCALSTORAGE MIGRATION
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
