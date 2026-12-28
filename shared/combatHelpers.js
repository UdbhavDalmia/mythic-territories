// SECTION: IMPORTS
import { invalidateStatCache, markVoronoiDirty } from './stateCache.js';

// SECTION: DETERMINISTIC RNG
export function nextRandom(gs) {
  if (gs && Array.isArray(gs._rngQueue) && gs._rngQueue.length > 0) {
    return gs._rngQueue.shift();
  }
  if (!gs) return Math.random();
  gs.rngCounter = (gs.rngCounter || 0) + 1;
  const seed = Math.imul(gs.turnCount || 1, 2654435761) + Math.imul(gs.rngCounter, 1597334677);
  let t = (seed + 0x6D2B79F5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// SECTION: SHIELD ABSORPTION
export function applyShieldAbsorption(defender, incomingDmg, gameState, { mutate = true } = {}) {
  if (!defender || incomingDmg <= 0 || !Array.isArray(gameState?.shields)) {
    return { remainingDmg: Math.max(0, incomingDmg), absorbed: 0 };
  }

  let remaining = incomingDmg;
  let totalAbsorbed = 0;
  const depletedIndices = [];

  // SECTION: TEMPORARY SHIELDS FIRST (two-pass avoids sort)
  for (let i = 0; i < gameState.shields.length && remaining > 0; i++) {
    const shield = gameState.shields[i];
    if (shield?.pieceId !== defender.id || shield.permanent) continue;
    const currentHp = shield.hp ?? 1;
    const absorbed = Math.min(remaining, currentHp);
    remaining = Math.max(0, Math.round((remaining - absorbed) * 10) / 10);
    totalAbsorbed = Math.round((totalAbsorbed + absorbed) * 10) / 10;
    if (mutate) {
      shield.hp = Math.max(0, Math.round((currentHp - absorbed) * 10) / 10);
      if (shield.hp <= 0) depletedIndices.push(i);
    }
  }

  // SECTION: PERMANENT SHIELDS SECOND
  for (let i = 0; i < gameState.shields.length && remaining > 0; i++) {
    const shield = gameState.shields[i];
    if (shield?.pieceId !== defender.id || !shield.permanent) continue;
    const currentHp = shield.hp ?? 1;
    const absorbed = Math.min(remaining, currentHp);
    remaining = Math.max(0, Math.round((remaining - absorbed) * 10) / 10);
    totalAbsorbed = Math.round((totalAbsorbed + absorbed) * 10) / 10;
    if (mutate) {
      shield.hp = Math.max(0, Math.round((currentHp - absorbed) * 10) / 10);
      if (shield.hp <= 0) depletedIndices.push(i);
    }
  }

  // SECTION: DEPLETED SHIELD SIDE EFFECTS
  if (mutate && depletedIndices.length > 0) {
    for (let i = depletedIndices.length - 1; i >= 0; i--) {
      const shield = gameState.shields[depletedIndices[i]];
      if (shield.name === "ObsidianPillarShield" || shield.onBreak === "magmaShards") {
        gameState.specialTerrains = gameState.specialTerrains || [];
        gameState.specialTerrains.push({
          row: defender.row,
          col: defender.col,
          type: "magmaShards",
          duration: 2,
          age: 0
        });
        gameState.events = gameState.events || [];
        gameState.events.push({
          type: "ANIMATION",
          name: "ObsidianShatter",
          r: defender.row,
          c: defender.col
        });
      }
      gameState.shields.splice(depletedIndices[i], 1);
    }
  }

  return { remainingDmg: remaining, absorbed: totalAbsorbed };
}

// SECTION: PUSHBACK DISTANCE
export function getPushbackDistance(target, baseDistance, gs) {
  if (!target || baseDistance <= 0) return 0;
  if (target.key === "snowYeti" || target.isSteadfast || target.hasPermanentSteadfast) return 0;
  let ctrl = _statHelpers.getEffectiveControl
    ? _statHelpers.getEffectiveControl(target, gs)
    : (typeof target.control === "number" ? target.control : 0.1);
  if (!_statHelpers.getEffectiveControl && gs?.factionPassives?.[target.team]?.ascension?.GlacialSpread) {
    ctrl += 0.1;
  }
  return ctrl >= 1.0 ? Math.max(0, baseDistance - 1) : baseDistance;
}

// SECTION: ABILITY DAMAGE
export function applyAbilityDamage(target, amount, gameState, { bypassShields = false, mirrorFateLink = true } = {}) {
  if (!target || amount <= 0) return { actualDmg: 0, absorbed: 0 };
  if (
    (target.key === "snowFrostLord" && target.hasHelpFromAboveActive) ||
    (target.key === "ashAshTyrant" && target.hasDeathMeteorInvincibility)
  ) {
    return { actualDmg: 0, absorbed: 0 };
  }

  if (typeof target.currentHp !== "number") {
    target.maxHp = target.maxHp || 5;
    target.currentHp = target.maxHp;
  }

  target.turnsOutOfCombat = 0;
  let remaining = amount;
  let absorbed = 0;
  if (!bypassShields) {
    const res = applyShieldAbsorption(target, remaining, gameState, { mutate: true });
    remaining = res.remainingDmg;
    absorbed = res.absorbed;
  }

  const actualDmg = Math.min(target.currentHp, remaining);
  target.currentHp = Math.max(0, Math.round((target.currentHp - actualDmg) * 10) / 10);
  if (Math.abs(target.currentHp - Math.round(target.currentHp)) < 1e-4) {
    target.currentHp = Math.round(target.currentHp);
  }

  if (mirrorFateLink && actualDmg > 0 && Array.isArray(gameState?.fateLinks) && Array.isArray(gameState?.pieces)) {
    for (const fl of gameState.fateLinks) {
      if (fl.sourceId !== target.id) continue;
      const boundEnemy = gameState.pieces.find((p) => p.id === fl.targetId);
      if (!boundEnemy || (typeof boundEnemy.currentHp === "number" && boundEnemy.currentHp <= 0)) continue;
      applyAbilityDamage(boundEnemy, actualDmg, gameState, { bypassShields: true, mirrorFateLink: false });
      if (boundEnemy.currentHp <= 0) {
        gameState.pendingCaptures = gameState.pendingCaptures || [];
        gameState.pendingCaptures.push({ capturedId: boundEnemy.id, attackerId: null });
      }
      gameState.events = gameState.events || [];
      gameState.events.push({
        type: "ANIMATION",
        name: "FateLinkMirror",
        sourceId: target.id,
        targetId: boundEnemy.id
      });
    }
  }

  if (actualDmg > 0 || absorbed > 0) {
    invalidateStatCache(gameState);
    markVoronoiDirty(gameState);
  }
  return { actualDmg, absorbed };
}

// SECTION: DEBUFF APPLICATION
export function applyDebuffToPiece(target, sourceTeam, debuffSpec = {}, gs) {
  if (!target || !gs) return false;
  if (typeof target.currentHp === "number" && target.currentHp <= 0) return false;

  if (
    target.team === "snow" &&
    sourceTeam === "ash" &&
    gs.factionPassives?.snow?.ascension?.PermafrostAnchor
  ) {
    if (nextRandom(gs) < 0.25) {
      if (!gs.events) gs.events = [];
      gs.events.push({ type: "ANIMATION", name: "PermafrostResist", pieceId: target.id, r: target.row, c: target.col });
      return false;
    }
  }

  const kind = debuffSpec.type || "debuff";
  let isRefresh = false;
  if (kind === "root") {
    if (target.isSteadfast || target.hasPermanentSteadfast || target.key === "snowYeti") return false;
    isRefresh = Boolean(target.isRooted && (target.rootedFor || 0) > 0);
    target.isRooted = true;
    target.rootedFor = Math.max(target.rootedFor || 0, debuffSpec.duration || 1);
  } else if (kind === "dazed") {
    if (target.isSteadfast || target.hasPermanentSteadfast || target.key === "snowYeti") return false;
    isRefresh = Boolean(target.isDazed && (target.dazedFor || 0) > 0);
    target.isDazed = true;
    target.dazedFor = Math.max(target.dazedFor || 0, debuffSpec.duration || 1);
  } else if (kind === "stuck") {
    if (target.isSteadfast || target.hasPermanentSteadfast || target.key === "snowYeti") return false;
    isRefresh = (target.stuck || 0) > 0;
    target.stuck = Math.max(target.stuck || 0, debuffSpec.duration || 1);
  } else if (kind === "marked") {
    gs.markedPieces = gs.markedPieces || [];
    const existingMark = gs.markedPieces.find((m) => m && m.targetId === target.id);
    isRefresh = Boolean(existingMark && (existingMark.duration || 0) > 0);
    if (existingMark) {
      existingMark.duration = Math.max(existingMark.duration || 0, debuffSpec.duration || 2);
    } else {
      gs.markedPieces.push({ targetId: target.id, duration: debuffSpec.duration || 2 });
    }
  } else if (kind === "frostbite") {
    gs.debuffs = gs.debuffs || [];
    isRefresh = gs.debuffs.some((d) => d.pieceId === target.id && d.type === "frostbite" && (d.duration || 0) > 0);
    gs.debuffs = gs.debuffs.filter((d) => !(d.pieceId === target.id && d.type === "frostbite"));
    gs.debuffs.push({
      pieceId: target.id,
      type: "frostbite",
      name: "Frostbite",
      strDebuff: debuffSpec.strDebuff || 0.5,
      agiDebuff: debuffSpec.agiDebuff || 0.3,
      duration: debuffSpec.duration || 2
    });
  } else if (kind === "debuffEntry") {
    gs.debuffs = gs.debuffs || [];
    const entryName = debuffSpec.name || "Debuff";
    const existingEntry = gs.debuffs.find((d) => d && d.pieceId === target.id && d.name === entryName);
    isRefresh = Boolean(existingEntry && (existingEntry.duration || 0) > 0);
    if (existingEntry && debuffSpec.refresh !== false && !debuffSpec.stackable) {
      existingEntry.duration = Math.max(existingEntry.duration || 0, debuffSpec.duration || 1);
      if (debuffSpec.amount !== undefined) existingEntry.amount = debuffSpec.amount;
    } else {
      gs.debuffs.push({
        pieceId: target.id,
        name: entryName,
        amount: debuffSpec.amount || 0,
        duration: debuffSpec.duration || 1
      });
    }
  }

  if (
    !isRefresh &&
    sourceTeam === "ash" &&
    target.team !== "ash" &&
    gs.factionPassives?.ash?.ascension?.SoulTax
  ) {
    applyAbilityDamage(target, 0.5, gs, { bypassShields: true });
    if (target.currentHp <= 0) {
      gs.pendingCaptures = gs.pendingCaptures || [];
      gs.pendingCaptures.push({ capturedId: target.id, attackerId: null });
    }
  }

  invalidateStatCache(gs);
  markVoronoiDirty(gs);
  return true;
}

// SECTION: SAFE STAT ACCESSORS (late-bound to avoid circular imports)
const _statHelpers = {
  getEffectiveDefense: null,
  getEffectiveStrength: null,
  getEffectiveControl: null
};

export function registerStatHelpers(helpers = {}) {
  if (typeof helpers.getEffectiveDefense === "function") {
    _statHelpers.getEffectiveDefense = helpers.getEffectiveDefense;
  }
  if (typeof helpers.getEffectiveStrength === "function") {
    _statHelpers.getEffectiveStrength = helpers.getEffectiveStrength;
  }
  if (typeof helpers.getEffectiveControl === "function") {
    _statHelpers.getEffectiveControl = helpers.getEffectiveControl;
  }
}

export function getEffectiveDefenseSafe(piece, gs) {
  if (_statHelpers.getEffectiveDefense) {
    return _statHelpers.getEffectiveDefense(piece, gs);
  }
  let def = piece?.def ?? 0;
  for (const d of gs?.debuffs || []) {
    if (d && d.pieceId === piece?.id && (d.name === "ShatterfangDef" || d.name === "ArmorShredDef")) {
      def -= Number(d.amount) || 0;
    }
  }
  return Math.max(0, def);
}

export function getEffectiveStrengthSafe(piece, gs, opponent = null) {
  if (_statHelpers.getEffectiveStrength) {
    return _statHelpers.getEffectiveStrength(piece, gs, opponent);
  }
  return Math.max(0, piece?.strength ?? 1);
}
