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
  // Collect segments in an array and join once so V8 emits a flat string instead
  // of retaining deep ConsString rope trees (~20x lower heap in MCTS nodes).
  const parts = [
    gs.currentTurn, '|', gs.turnCount || 0, '|',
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
      parts.push(sh.pieceId, ':', sh.hp ?? 1, ':', sh.duration ?? '');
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
  if (snowA?.isChosen) parts.push('|sa:', Object.keys(snowA).sort().join(','));
  if (ashA?.isChosen) parts.push('|aa:', Object.keys(ashA).sort().join(','));
  if (gs.factionPassives?.snow?.territory?.IcyHighways) parts.push('|ih:1');
  if (gs.factionPassives?.ash?.territory?.ScorchedEarth) parts.push('|se:1');
  return parts.join('');
}

// SECTION: TIMING
export const nowMs = () =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
