// Shared room-code, timeout, and TTL constants used by both server/ and client/.
export const ROOM_WORDS = ['FROST', 'EMBER'];
export const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const VALID_INVITE_CODE = /^(FROST|EMBER)-[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4}$/;
export const VALID_CODE = /^(FROST|EMBER)-(?:\d{3}|[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4})$/;

export const INACTIVITY_TIMEOUT_MS = 90 * 1000;
export const LOBBY_WAIT_TIMEOUT_MS = 3 * 60 * 1000;

export function roomTtlMs(status = 'WAITING', now = Date.now()) {
  const hours = status === 'DISBANDED' ? 1 : status === 'FINISHED' ? 2 : status === 'PLAYING' ? 6 : 24;
  return now + hours * 60 * 60 * 1000;
}
