import { boardFor, QUICK_LAYOUT, CLASSIC9_LAYOUT } from '@shared/modes/battleConfig.js';
import { computePowerDiagram } from '@shared/voronoi.js';
// SECTION: UNIT KEY REGISTRIES
const keys = layout => ({
  snowKeys: layout.bottomLayout.map(entry => entry[2]),
  ashKeys: layout.topLayout.map(entry => entry[2])
});
const classic = keys(CLASSIC9_LAYOUT);
const quick = keys(QUICK_LAYOUT);
export const INITIAL_SNOW_KEYS = classic.snowKeys;
export const INITIAL_ASH_KEYS = classic.ashKeys;

let lastTerritoryCache = {
  piecesKey: '',
  voronoiData: null,
  scores: { snow: 50.0, ash: 50.0, neutral: 0.0 }
};

export function buildPiecesKey(pieces) {
  if (!Array.isArray(pieces) || pieces.length === 0) return '';
  const piecesLen = pieces.length;
  const parts = new Array(piecesLen);
  for (let i = 0; i < piecesLen; i++) {
    const p = pieces[i];
    parts[i] = `${p.id}:${Number(p.col).toFixed(2)},${Number(p.row).toFixed(2)},${p.currentHp},${p.isVeteran ? 1 : 0}`;
  }
  return parts.join('|');
}

// SECTION: CALCULATE DYNAMIC TERRITORY AREAS
export function calculateDynamicTerritoryAreas(gs) {
  if (!gs || !gs.pieces || gs.pieces.length === 0) return { snow: 50.0, ash: 50.0, neutral: 0.0 };

  const piecesKey = gs._piecesKey || buildPiecesKey(gs.pieces);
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

export function getFallenUnits(pieces, battleFormat = 'classic9') {
  const { layout } = boardFor({ battleFormat });
  const signature = Array.isArray(pieces)
    ? pieces.map(p => (!p || (typeof p.currentHp === 'number' && p.currentHp <= 0)) ? '' : `${p.team}:${p.key}`).join(',')
    : '';
  if (lastLayout === layout && pieces === lastPiecesRef && lastPiecesRef !== null && signature === lastPiecesSignature) {
    return lastFallenCache;
  }
  const { snowKeys, ashKeys } = layout === QUICK_LAYOUT ? quick : classic;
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
