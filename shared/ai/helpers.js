// SECTION: PIECE & STATE PREDICATES
export const alive = (p) => Boolean(p && (typeof p.currentHp !== 'number' || p.currentHp > 0));

export const isLeaderKey = (key) =>
  typeof key === 'string' && (key.includes('Lord') || key.includes('Tyrant'));

export const isLeader = (p) =>
  Boolean(p && (p.isLeader === true || isLeaderKey(p.key)));

export const isRooted = (p) =>
  Boolean(p && ((p.rootedFor ?? 0) > 0 || (p.isRooted && p.rootedFor === undefined)));

export const isStuck = (p) => Boolean(p && (p.stuck || 0) > 0);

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
  let s = `${gs.currentTurn || 'snow'}|${gs.pendingAscension ? 1 : 0}|${gs.pendingHitAndRun ? 1 : 0}|${gs.gameOver ? 1 : 0}`;
  const pieces = gs.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p) s += `;${p.id}:${p.row},${p.col},${p.currentHp}`;
  }
  return s;
}

export function fullStateKey(gs) {
  if (!gs) return '';
  let s = `${gs.currentTurn}|${gs.turnCount || 0}|${gs.pendingAscension ? `${gs.pendingAscension.team}:${gs.pendingAscension.sacrificedPieceId}` : 0}|${gs.pendingHitAndRun ? `${gs.pendingHitAndRun.pieceId}:${gs.pendingHitAndRun.maxDist}` : 0}|${gs.gameOver ? 1 : 0}|${gs.shrineIsOverloaded ? 1 : 0}:${gs.shrineChargeLevel || 0}:${gs.trappedPiece ?? ''}`;
  const pieces = gs.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!p) continue;
    s += `;${p.id}:${p.row},${p.col},${p.currentHp},${p.strength ?? ''},${p.def ?? ''},${p.agility ?? ''},${p.ability?.cooldown || 0},${p.secondaryAbilityCooldown || 0},${p.rootedFor || 0},${p.stuck || 0},${p.isVeteran ? 1 : 0},${p.isCounterStance ? 1 : 0},${p.heat || 0},${p.hasHelpFromAboveActive ? 1 : 0},${p.hasDeathMeteorInvincibility ? 1 : 0}`;
  }
  if (gs.glacialWalls?.length) {
    s += `|w:${gs.glacialWalls.map((w) => `${w.row},${w.col},${w.duration ?? ''}`).join(';')}`;
  }
  if (gs.shields?.length) {
    s += `|s:${gs.shields.map((sh) => `${sh.pieceId}:${sh.hp ?? 1}:${sh.duration ?? ''}`).join(',')}`;
  }
  if (gs.debuffs?.length) {
    s += `|d:${gs.debuffs.map((d) => `${d.pieceId}:${d.name}:${d.duration ?? ''}`).join(',')}`;
  }
  if (gs.temporaryBoosts?.length) {
    s += `|b:${gs.temporaryBoosts.map((b) => `${b.pieceId}:${b.name}:${b.duration ?? ''}`).join(',')}`;
  }
  if (gs.moltenTethers?.length) {
    s += `|mt:${gs.moltenTethers.map((m) => `${m.unitAId}-${m.unitBId}:${m.duration ?? ''}`).join(',')}`;
  }
  if (gs.fateLinks?.length) {
    s += `|fl:${gs.fateLinks.map((f) => `${f.sourceId}-${f.targetId}:${f.duration ?? ''}`).join(',')}`;
  }
  if (gs.unstableGrounds?.length) {
    s += `|ug:${gs.unstableGrounds.length}`;
  }
  if (gs.specialTerrains?.length) {
    s += `|st:${gs.specialTerrains.length}`;
  }
  const snowA = gs.factionPassives?.snow?.ascension;
  const ashA = gs.factionPassives?.ash?.ascension;
  if (snowA?.isChosen) s += '|sa:1';
  if (ashA?.isChosen) s += '|aa:1';
  if (gs.factionPassives?.snow?.territory?.IcyHighways) s += '|ih:1';
  if (gs.factionPassives?.ash?.territory?.ScorchedEarth) s += '|se:1';
  return s;
}

// SECTION: TIMING
export const nowMs = () =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
