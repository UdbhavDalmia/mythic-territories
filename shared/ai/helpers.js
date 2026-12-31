import { boardFor } from '../modes/battleConfig.js';
// SECTION: PIECE & STATE PREDICATES
export const alive = (p) => Boolean(p && (typeof p.currentHp !== 'number' || p.currentHp > 0));

export const isLeaderKey = (key) =>
  typeof key === 'string' && (key.includes('Lord') || key.includes('Tyrant'));

export const isLeader = (p) =>
  Boolean(p && (p.isLeader === true || isLeaderKey(p.key)));

export const isRooted = (p) =>
  Boolean(p && ((p.rootedFor ?? 0) > 0 || (p.isRooted && p.rootedFor === undefined)));

export const isDazed = (p) =>
  Boolean(p && ((p.dazedFor ?? 0) > 0 || (p.isDazed && p.dazedFor === undefined)));

export const isStuck = (p) => Boolean(p && (p.stuck || 0) > 0);

export const clamp01 = (x) => (!(x > 0) ? 0 : x >= 1 ? 1 : x);

export const SUMMON_KEYS = new Set(['snowIceWisp', 'ashAshClone']);
export const NON_SACRIFICE_KEYS = new Set(['snowFrostLord', 'ashAshTyrant', 'snowIceWisp', 'ashAshClone']);

export function findLeader(pieces, team) {
  if (!pieces) return null;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (alive(p) && p.team === team && isLeader(p)) return p;
  }
  return null;
}

export function sumActiveShields(gs, weightFn = null) {
  const rawShields = gs?.shields;
  if (!Array.isArray(rawShields) || rawShields.length === 0) return null;
  const byPiece = new Map();
  for (let i = 0; i < rawShields.length; i++) {
    const sh = rawShields[i];
    if (!sh || sh.pieceId === null || sh.pieceId === undefined) continue;
    if (sh.duration !== undefined && sh.duration <= 0) continue;
    let value = sh.hp ?? 1;
    if (weightFn) {
      const w = weightFn(sh);
      if (w === null) continue;
      value *= w;
    }
    byPiece.set(sh.pieceId, (byPiece.get(sh.pieceId) || 0) + value);
  }
  return byPiece.size > 0 ? byPiece : null;
}

// Cache sorted ascension key signatures by raw key list so cloned states reuse
// them without allocating Object.keys().sort() on every hash, while staying
// accurate if an ascension object is mutated in place.
const ascSigCache = new Map();
function ascensionKeySig(asc) {
  let raw = '';
  for (const k in asc) {
    if (Object.prototype.hasOwnProperty.call(asc, k)) raw += k + '\0';
  }
  let entry = ascSigCache.get(raw);
  if (entry) return entry;
  const keys = raw ? raw.slice(0, -1).split('\0').sort() : [];
  entry = { keys, joined: keys.join(',') };
  if (ascSigCache.size < 256) ascSigCache.set(raw, entry);
  return entry;
}

// SECTION: PRNG (deterministic Mulberry32)
export function seededRng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// SECTION: GEOMETRY
export function dist(r1, c1, r2, c2) {
  const dr = r1 - r2;
  const dc = c1 - c2;
  return Math.sqrt(dr * dr + dc * dc);
}

export function pointToSegDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function segsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const ccw = (p1x, p1y, p2x, p2y, p3x, p3y) =>
    (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
  return (
    ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) &&
    ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy)
  );
}

// SECTION: STATE KEYS
export function positionalKey(gs) {
  if (!gs) return '';
  let s = `${gs.battleFormat ? gs.battleFormat + '|' : ''}${gs.currentTurn || 'snow'}|${gs.pendingAscension ? 1 : 0}|${gs.pendingHitAndRun ? 1 : 0}|${gs.gameOver ? 1 : 0}`;
  const pieces = gs.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p) s += `;${p.id}:${p.row},${p.col},${p.currentHp}`;
  }
  return s;
}

/**
 * Paired 32-bit integer hash (pure Math.imul, zero string/array allocation).
 * Returns a 52-bit safe integer key suitable for high-frequency TT/evalCache Maps.
 */
export function zobristStateKey(gs) {
  if (!gs) return 0;
  let h1 = 0x811c9dc5 | 0;
  let h2 = 0x9e3779b9 | 0;
  const mix = (v) => {
    const x = v | 0;
    h1 = Math.imul(h1 ^ x, 0x01000193);
    h2 = Math.imul((h2 + x) ^ (h1 >>> 13), 0x85ebca6b);
  };
  const mixStr = (s) => {
    if (!s) { mix(0); return; }
    mix(s.length);
    for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i));
  };
  if (gs.battleFormat) mix(boardFor(gs).cacheBit);
  mix(gs.currentTurn === 'ash' ? 1 : 2);
  mix(gs.turnCount || 0);
  mix(gs.gameOver ? 1 : 0);
  mix(gs.shrineIsOverloaded ? 1 : 0);
  mix(gs.shrineChargeLevel || 0);
  mix(gs.trappedPiece !== null && gs.trappedPiece !== undefined ? (gs.trappedPiece | 0) + 503 : 0);
  if (gs.pendingAscension) {
    mix(gs.pendingAscension.team === 'ash' ? 11 : 12);
    mix((gs.pendingAscension.sacrificedPieceId | 0) + 17);
  }
  if (gs.pendingHitAndRun) {
    mix((gs.pendingHitAndRun.pieceId | 0) + 31);
    mix(Math.round((gs.pendingHitAndRun.maxDist || 0) * 10));
  }
  const pieces = gs.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!p) continue;
    mix(p.id | 0);
    if (p.key === 'snowFrostLord' || p.key === 'ashAshTyrant') {
      mix(p.helpFromAboveCooldown || 0);
      mix(p.helpFromAboveActiveTurns || 0);
      mix(p.deathMeteorCooldown || 0);
      mix(p.deathMeteorInvincibilityTurns || 0);
    }
    mix(Math.round((p.row || 0) * 100));
    mix(Math.round((p.col || 0) * 100));
    mix(Math.round((p.currentHp ?? 0) * 10));
    mix(Math.round((p.strength ?? 0) * 10));
    mix(Math.round((p.def ?? 0) * 10));
    mix(Math.round((p.agility ?? 0) * 10));
    mix((p.ability?.cooldown || 0) | ((p.secondaryAbilityCooldown || 0) << 6));
    mix((p.rootedFor || 0) | ((p.dazedFor || 0) << 4) | ((p.stuck || 0) << 8));
    mix(
      (p.isVeteran ? 1 : 0) |
      (p.isCounterStance ? 2 : 0) |
      (p.hasHelpFromAboveActive ? 4 : 0) |
      (p.hasDeathMeteorInvincibility ? 8 : 0) |
      (p.isTrapped ? 16 : 0) |
      ((p.heat || 0) << 5) |
      ((p.coiledCharges || 0) << 8)
    );
    mix(Math.round((p.shrineBoost || 0) * 10));
    mix(Math.round((p.anchorBoost || 0) * 10));
  }
  const walls = gs.glacialWalls;
  if (walls && walls.length > 0) {
    mix(walls.length + 101);
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (!w) continue;
      mix(Math.round((w.row || 0) * 10));
      mix(Math.round((w.col || 0) * 10));
      mix(w.duration ?? 0);
    }
  }
  const shields = gs.shields;
  if (shields && shields.length > 0) {
    mix(shields.length + 211);
    for (let i = 0; i < shields.length; i++) {
      const s = shields[i];
      if (!s) continue;
      mix(s.pieceId | 0);
      mix(Math.round((s.hp || 0) * 10));
      mix(s.duration || 0);
      mixStr(s.name);
    }
  }
  const debuffs = gs.debuffs;
  if (debuffs && debuffs.length > 0) {
    mix(debuffs.length + 307);
    for (let i = 0; i < debuffs.length; i++) {
      const d = debuffs[i];
      if (!d) continue;
      mix(d.pieceId | 0);
      mixStr(d.name);
      mix(d.duration ?? 0);
    }
  }
  const boosts = gs.temporaryBoosts;
  if (boosts && boosts.length > 0) {
    mix(boosts.length + 401);
    for (let i = 0; i < boosts.length; i++) {
      const b = boosts[i];
      if (!b) continue;
      mix(b.pieceId | 0);
      mixStr(b.name);
      mix(b.duration ?? 0);
    }
  }
  const tethers = gs.moltenTethers;
  if (tethers && tethers.length > 0) {
    mix(tethers.length + 509);
    for (let i = 0; i < tethers.length; i++) {
      const m = tethers[i];
      if (!m) continue;
      mix(m.unitAId | 0);
      mix(m.unitBId | 0);
      mix(m.duration ?? 0);
    }
  }
  const links = gs.fateLinks;
  if (links && links.length > 0) {
    mix(links.length + 601);
    for (let i = 0; i < links.length; i++) {
      const f = links[i];
      if (!f) continue;
      mix(f.sourceId | 0);
      mix(f.targetId | 0);
      mix(f.duration ?? 0);
    }
  }
  if (gs.unstableGrounds?.length) mix(gs.unstableGrounds.length + 701);
  if (gs.specialTerrains?.length) mix(gs.specialTerrains.length + 809);
  const snowA = gs.factionPassives?.snow?.ascension;
  const ashA = gs.factionPassives?.ash?.ascension;
  if (snowA?.isChosen) {
    mix(907);
    const { keys: sk } = ascensionKeySig(snowA);
    for (let i = 0; i < sk.length; i++) mixStr(sk[i]);
  }
  if (ashA?.isChosen) {
    mix(919);
    const { keys: ak } = ascensionKeySig(ashA);
    for (let i = 0; i < ak.length; i++) mixStr(ak[i]);
  }
  if (gs.factionPassives?.snow?.territory?.IcyHighways) mix(971);
  if (gs.factionPassives?.ash?.territory?.ScorchedEarth) mix(977);
  // Combine into a 52-bit safe non-negative integer
  return (h1 >>> 0) * 0x100000 + ((h2 >>> 0) & 0xfffff);
}

export function fullStateKey(gs) {
  if (!gs) return '';
  // Collect segments in an array and join once so V8 emits a flat string instead
  // of retaining deep ConsString rope trees (~20x lower heap in MCTS nodes).
  const parts = [
    gs.battleFormat ? gs.battleFormat + '|' : '', gs.currentTurn, '|', gs.turnCount || 0, '|',
    gs.pendingAscension ? `${gs.pendingAscension.team}:${gs.pendingAscension.sacrificedPieceId}` : 0, '|',
    gs.pendingHitAndRun ? `${gs.pendingHitAndRun.pieceId}:${gs.pendingHitAndRun.maxDist}` : 0, '|',
    gs.gameOver ? 1 : 0, '|',
    gs.shrineIsOverloaded ? 1 : 0, ':', gs.shrineChargeLevel || 0, ':', gs.trappedPiece ?? ''
  ];
  const pieces = gs.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!p) continue;
    parts.push(
      ';', p.id, ':', p.row, ',', p.col, ',', p.currentHp, ',',
      p.strength ?? '', ',', p.def ?? '', ',', p.agility ?? '', ',',
      p.ability?.cooldown || 0, ',', p.secondaryAbilityCooldown || 0, ',',
      p.rootedFor || 0, ',', p.dazedFor || 0, ',', p.stuck || 0, ',',
      p.isVeteran ? 1 : 0, ',', p.isCounterStance ? 1 : 0, ',',
      p.heat || 0, ',', p.hasHelpFromAboveActive ? 1 : 0, ',',
      p.hasDeathMeteorInvincibility ? 1 : 0, ',',
      p.helpFromAboveCooldown || 0, ',', p.helpFromAboveActiveTurns || 0, ',',
      p.deathMeteorCooldown || 0, ',', p.deathMeteorInvincibilityTurns || 0, ',',
      p.isTrapped ? 1 : 0, ',', p.coiledCharges || 0, ',',
      p.shrineBoost || 0, ',', p.anchorBoost || 0
    );
  }
  if (gs.glacialWalls?.length) {
    parts.push('|w:');
    for (let i = 0; i < gs.glacialWalls.length; i++) {
      const w = gs.glacialWalls[i];
      if (i > 0) parts.push(';');
      parts.push(w.row, ',', w.col, ',', w.duration ?? '');
    }
  }
  if (gs.shields?.length) {
    parts.push('|s:');
    for (let i = 0; i < gs.shields.length; i++) {
      const sh = gs.shields[i];
      if (i > 0) parts.push(',');
      parts.push(sh.pieceId, ':', sh.hp ?? 1, ':', sh.duration ?? '', ':', sh.name ?? '');
    }
  }
  if (gs.debuffs?.length) {
    parts.push('|d:');
    for (let i = 0; i < gs.debuffs.length; i++) {
      const d = gs.debuffs[i];
      if (i > 0) parts.push(',');
      parts.push(d.pieceId, ':', d.name, ':', d.duration ?? '');
    }
  }
  if (gs.temporaryBoosts?.length) {
    parts.push('|b:');
    for (let i = 0; i < gs.temporaryBoosts.length; i++) {
      const b = gs.temporaryBoosts[i];
      if (i > 0) parts.push(',');
      parts.push(b.pieceId, ':', b.name, ':', b.duration ?? '');
    }
  }
  if (gs.moltenTethers?.length) {
    parts.push('|mt:');
    for (let i = 0; i < gs.moltenTethers.length; i++) {
      const m = gs.moltenTethers[i];
      if (i > 0) parts.push(',');
      parts.push(m.unitAId, '-', m.unitBId, ':', m.duration ?? '');
    }
  }
  if (gs.fateLinks?.length) {
    parts.push('|fl:');
    for (let i = 0; i < gs.fateLinks.length; i++) {
      const f = gs.fateLinks[i];
      if (i > 0) parts.push(',');
      parts.push(f.sourceId, '-', f.targetId, ':', f.duration ?? '');
    }
  }
  if (gs.unstableGrounds?.length) parts.push('|ug:', gs.unstableGrounds.length);
  if (gs.specialTerrains?.length) parts.push('|st:', gs.specialTerrains.length);
  const snowA = gs.factionPassives?.snow?.ascension;
  const ashA = gs.factionPassives?.ash?.ascension;
  if (snowA?.isChosen) parts.push('|sa:', ascensionKeySig(snowA).joined);
  if (ashA?.isChosen) parts.push('|aa:', ascensionKeySig(ashA).joined);
  if (gs.factionPassives?.snow?.territory?.IcyHighways) parts.push('|ih:1');
  if (gs.factionPassives?.ash?.territory?.ScorchedEarth) parts.push('|se:1');
  return parts.join('');
}

// SECTION: TIMING
export const nowMs = () =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
