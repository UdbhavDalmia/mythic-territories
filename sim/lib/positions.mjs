import * as Logic from '../../shared/logic.js';
import { legalActions, applyAction, cloneForSearch } from '../../shared/ai/engine.js';
import { seededRng } from '../../shared/ai/helpers.js';

export function baseState(format = 'classic9') {
  const gs = { testMode: false, quiet: true, searchMode: true };
  Logic.initGame(gs, format);
  gs.gameStarted = true;
  gs.quiet = true;
  gs.searchMode = true;
  return gs;
}

export function generatePositions({
  format = 'classic9',
  count = 50,
  seedStart = 50000,
  maxSeeds = 200,
  minTurn = 6,
  maxTurn = 60,
  sampleEvery = 5,
  skipPending = true
} = {}) {
  const positions = [];
  for (let seed = seedStart; positions.length < count && seed < seedStart + maxSeeds; seed++) {
    const rand = seededRng(seed);
    const gs = baseState(format);
    for (let turn = 0; turn < maxTurn && !gs.gameOver && positions.length < count; turn++) {
      const acts = legalActions(gs);
      if (acts.length === 0) break;
      const pick = acts[Math.floor(rand() * acts.length)];
      applyAction(gs, pick);
      if (turn < minTurn || turn % sampleEvery !== 0 || gs.gameOver) continue;
      if (skipPending && (gs.pendingAscension || gs.pendingHitAndRun)) continue;
      positions.push({ gs: cloneForSearch(gs), seed, turn });
    }
  }
  return positions;
}

export function boardSig(gs) {
  let s = `${gs.currentTurn}|${gs.gameOver ? 1 : 0}|${gs.shrineChargeLevel || 0}|${gs.shrineIsOverloaded ? 1 : 0}|${gs.trappedPiece ?? ''}|${gs.pendingAscension ? 1 : 0}|${gs.pendingHitAndRun ? 1 : 0}`;
  const pieces = gs.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p) {
      s += `;${p.id}:${p.row},${p.col},${p.currentHp},${p.ability?.cooldown || 0},${p.secondaryAbilityCooldown || 0},${p.rootedFor || 0},${p.stuck || 0},${p.isCounterStance ? 1 : 0},${p.heat || 0}`;
    }
  }
  if (gs.glacialWalls?.length) s += `|w:${gs.glacialWalls.length}`;
  if (gs.shields?.length) s += `|s:${gs.shields.length}`;
  if (gs.debuffs?.length) s += `|d:${gs.debuffs.length}`;
  if (gs.temporaryBoosts?.length) s += `|b:${gs.temporaryBoosts.length}`;
  if (gs.moltenTethers?.length) s += `|mt:${gs.moltenTethers.length}`;
  if (gs.fateLinks?.length) s += `|fl:${gs.fateLinks.length}`;
  return s;
}
