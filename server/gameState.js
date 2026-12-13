import {
  serializeGameStatePayload,
  rehydrateGameStateObject
} from '../shared/gameStateCodec.js';

export function serializeGameState(gs) {
  return serializeGameStatePayload(gs);
}

export function parseGameState(raw) {
  if (!raw) return null;
  const state = typeof raw === 'string' ? JSON.parse(raw) : raw;
  return rehydrateGameStateObject(state);
}
