import { boardFor } from '@shared/modes/battleConfig.js';
import { computePowerDiagram } from '@shared/voronoi.js';
// SECTION: UNIT KEY REGISTRIES
export const INITIAL_SNOW_KEYS = [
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

export const INITIAL_ASH_KEYS = [
  'ashAshTyrant',
  'ashScorchPriest',
  'ashAshReaper',
  'ashObsidianBinder',
  'ashFurnaceGolem',
  'ashSlagMortar',
  'ashAshblade',
  'ashAshMimic',
  'ashBloodWing',
  'ashMagmaShaper'
];

let lastTerritoryCache = {
  piecesKey: '',
  voronoiData: null,
  scores: { snow: 50.0, ash: 50.0, neutral: 0.0 }
};

// SECTION: CALCULATE DYNAMIC TERRITORY AREAS
export function calculateDynamicTerritoryAreas(gs) {
  if (!gs || !gs.pieces || gs.pieces.length === 0) return { snow: 50.0, ash: 50.0, neutral: 0.0 };

  const piecesKey = gs._piecesKey || gs.pieces
    .map(p => `${p.id}:${Number(p.col).toFixed(2)},${Number(p.row).toFixed(2)},${p.currentHp},${p.isVeteran ? 1 : 0}`)
    .join('|');
  if (!gs._piecesKey) {
    gs._piecesKey = piecesKey;
  }

  if (!gs.voronoiData) {
    gs.voronoiData = computePowerDiagram(gs.pieces, boardFor(gs).bounds, gs);
  }

  if (lastTerritoryCache.piecesKey === piecesKey && lastTerritoryCache.voronoiData === gs.voronoiData) {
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
let lastLayout = null;
let lastPiecesSignature = '';
let lastFallenCache = {
  fallenSnow: [],
  fallenAsh: []
};

export function getFallenUnits(pieces, battleFormat = 'classic') {
  const { layout } = boardFor({ battleFormat });
  const signature = Array.isArray(pieces)
    ? pieces.map(p => (!p || (typeof p.currentHp === 'number' && p.currentHp <= 0)) ? '' : `${p.team}:${p.key}`).join(',')
    : '';
  if (lastLayout === layout && pieces === lastPiecesRef && lastPiecesRef !== null && signature === lastPiecesSignature) {
    return lastFallenCache;
  }
  const snowKeys = layout?.bottomLayout.map(entry => entry[2]) ?? INITIAL_SNOW_KEYS;
  const ashKeys = layout?.topLayout.map(entry => entry[2]) ?? INITIAL_ASH_KEYS;
  const aliveList = (pieces || []).filter(p => p && (typeof p.currentHp !== 'number' || p.currentHp > 0));
  const aliveSnowKeys = new Set(aliveList.filter(p => p.team === 'snow').map(p => p.key));
  const aliveAshKeys = new Set(aliveList.filter(p => p.team === 'ash').map(p => p.key));
  const fallenSnow = snowKeys.filter(k => !aliveSnowKeys.has(k));
  const fallenAsh = ashKeys.filter(k => !aliveAshKeys.has(k));
  lastLayout = layout;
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
