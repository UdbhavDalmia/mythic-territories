import { computePowerDiagram } from '@shared/voronoi.js';
import { TEAM_PIECES } from '@shared/constants.js';

export const INITIAL_SNOW_KEYS = TEAM_PIECES?.snow ? Object.values(TEAM_PIECES.snow) : [
  'snowFrostLord',
  'snowSoulLinker',
  'snowYeti',
  'snowIceWeaver',
  'snowGlacialMage',
  'snowFrostArcher',
  'snowIcebladeDuelist',
  'snowGlacialBrute',
  'snowPermafrostRavager',
  'snowGlacierMonk'
];

export const INITIAL_ASH_KEYS = TEAM_PIECES?.ash ? Object.values(TEAM_PIECES.ash) : [
  'ashAshTyrant',
  'ashAshReaper',
  'ashBlazeboundBeast',
  'ashRiftForger',
  'ashMagmaSpitter',
  'ashScorchPriest',
  'ashAshStrider',
  'ashMagmaProwler',
  'ashCinderScout',
  'ashMagmaShaper'
];

let lastTerritoryCache = {
  piecesKey: '',
  voronoiData: null,
  scores: { snow: 50.0, ash: 50.0, neutral: 0.0 }
};

export function calculateDynamicTerritoryAreas(gs) {
  if (!gs || !gs.pieces || gs.pieces.length === 0) return { snow: 50.0, ash: 50.0, neutral: 0.0 };
  
  // Fast cache check: piece id, coordinates, hp, power
  const piecesKey = gs._piecesKey || gs.pieces
    .map(p => `${p.id}:${Number(p.col).toFixed(2)},${Number(p.row).toFixed(2)},${p.currentHp},${p.power},${p.isVeteran ? 1 : 0}`)
    .join('|');
  if (!gs._piecesKey && !Object.isFrozen(gs)) {
    gs._piecesKey = piecesKey;
  }

  // Ensure gs.voronoiData is populated
  if (!gs.voronoiData) {
    gs.voronoiData = computePowerDiagram(gs.pieces, undefined, gs);
  }

  // Fast return if cached pieces and cached voronoiData match
  if (lastTerritoryCache.piecesKey === piecesKey && lastTerritoryCache.scores && lastTerritoryCache.voronoiData === gs.voronoiData) {
    return lastTerritoryCache.scores;
  }

  const voronoi = gs.voronoiData;
  const rawFrost = Number(voronoi?.frostShare);
  const rawAsh = Number(voronoi?.ashShare);
  const frostVal = Number.isFinite(rawFrost) ? rawFrost : 0;
  const ashVal = Number.isFinite(rawAsh) ? rawAsh : 0;
  const frost = parseFloat(frostVal.toFixed(1));
  const ash = parseFloat(ashVal.toFixed(1));
  const neutral = parseFloat(Math.max(0, 100 - (frost + ash)).toFixed(1));

  const result = {
    snow: frost,
    ash: ash,
    neutral: neutral
  };

  lastTerritoryCache = {
    piecesKey,
    voronoiData: voronoi,
    scores: result
  };

  return result;
}

let lastPiecesRef = null;
let lastPiecesSignature = '';
let lastFallenCache = {
  fallenSnow: [],
  fallenAsh: []
};

export function getFallenUnits(pieces) {
  const signature = Array.isArray(pieces)
    ? pieces.map(p => (!p || (typeof p.currentHp === 'number' && p.currentHp <= 0)) ? '' : `${p.team}:${p.key}`).join(',')
    : '';
  if (pieces === lastPiecesRef && lastPiecesRef !== null && signature === lastPiecesSignature) {
    return lastFallenCache;
  }
  const aliveList = (pieces || []).filter(p => p && (typeof p.currentHp !== 'number' || p.currentHp > 0));
  const aliveSnowKeys = new Set(aliveList.filter(p => p.team === 'snow').map(p => p.key));
  const aliveAshKeys = new Set(aliveList.filter(p => p.team === 'ash').map(p => p.key));
  const fallenSnow = INITIAL_SNOW_KEYS.filter(k => !aliveSnowKeys.has(k));
  const fallenAsh = INITIAL_ASH_KEYS.filter(k => !aliveAshKeys.has(k));
  lastPiecesRef = pieces;
  lastPiecesSignature = signature;
  lastFallenCache = { fallenSnow, fallenAsh };
  return lastFallenCache;
}

export function resetTerritoryCache() {
  lastTerritoryCache = {
    piecesKey: '',
    voronoiData: null,
    scores: { snow: 50.0, ash: 50.0, neutral: 0.0 }
  };
  lastPiecesRef = null;
  lastPiecesSignature = '';
  lastFallenCache = {
    fallenSnow: [],
    fallenAsh: []
  };
}
