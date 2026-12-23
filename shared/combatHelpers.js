/**
 * Zero-dependency shared combat, shield, debuff, and deterministic RNG helpers.
 * Imported by utils.js, logic.js, and unit ability modules without circular dependencies.
 */
import { invalidateStatCache, markVoronoiDirty } from './stateCache.js';

export function nextRandom(gs) {
  if (gs && Array.isArray(gs._rngQueue) && gs._rngQueue.length > 0) {
    return gs._rngQueue.shift();
  }
  if (!gs) return Math.random();
  gs.rngCounter = (gs.rngCounter || 0) + 1;
  const seed = ((gs.turnCount || 1) * 2654435761 + gs.rngCounter * 1597334677) >>> 0;
  return (seed % 100000) / 100000;
}

export function applyShieldAbsorption(defender, incomingDmg, gameState, { mutate = true } = {}) {
  if (!defender || incomingDmg <= 0 || !Array.isArray(gameState?.shields)) {
    return { remainingDmg: Math.max(0, incomingDmg), absorbed: 0 };
  }

  const matchingIndices = [];
  for (let i = 0; i < gameState.shields.length; i++) {
    if (gameState.shields[i]?.pieceId === defender.id) {
      matchingIndices.push(i);
    }
  }
  if (matchingIndices.length === 0) {
    return { remainingDmg: incomingDmg, absorbed: 0 };
  }

  // Temporary shields absorb before permanent Ascension shields
  matchingIndices.sort((ia, ib) => {
    const sa = gameState.shields[ia];
    const sb = gameState.shields[ib];
    return (sa.permanent ? 1 : 0) - (sb.permanent ? 1 : 0);
  });

  let remaining = incomingDmg;
  let totalAbsorbed = 0;
  const depletedIndices = new Set();

  for (const idx of matchingIndices) {
    if (remaining <= 0) break;
    const shield = gameState.shields[idx];
    const defaultHp = shield.name === "ObsidianPillarShield" ? 2 : 1;
    const shieldHp = typeof shield.hp === "number" ? shield.hp : defaultHp;
    if (shieldHp <= 0) continue;

    const absorbed = Math.min(remaining, shieldHp);
    remaining = Math.max(0, Math.round((remaining - absorbed) * 10) / 10);
    totalAbsorbed = Math.round((totalAbsorbed + absorbed) * 10) / 10;

    if (mutate) {
      shield.hp = Math.max(0, Math.round((shieldHp - absorbed) * 10) / 10);
      if (shield.hp <= 0) {
        depletedIndices.add(idx);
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
      }
    }
  }

  if (mutate && depletedIndices.size > 0) {
    gameState.shields = gameState.shields.filter((_, i) => !depletedIndices.has(i));
  }

  return { remainingDmg: remaining, absorbed: totalAbsorbed };
}

/**
 * Computes effective pushback distance after resistance for heavier units.
 * Steadfast units resist all pushback (0). Units with Control >= 1.0 resist 1 tile.
 */
export function getPushbackDistance(target, baseDistance, gs) {
  if (!target || baseDistance <= 0) return 0;
  if (target.key === "snowYeti" || target.isSteadfast || target.hasPermanentSteadfast) return 0;
  let ctrl = typeof target.control === "number" ? target.control : 0.1;
  if (gs?.factionPassives?.[target.team]?.ascension?.GlacialSpread) {
    ctrl += 0.1;
  }
  if (ctrl >= 1.0) return Math.max(0, baseDistance - 1);
  return baseDistance;
}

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
    gameState.fateLinks.forEach((fl) => {
      if (fl.sourceId !== target.id) return;
      const boundEnemy = gameState.pieces.find((p) => p.id === fl.targetId);
      if (!boundEnemy) return;
      applyAbilityDamage(boundEnemy, actualDmg, gameState, { bypassShields: true, mirrorFateLink: false });
      gameState.events = gameState.events || [];
      gameState.events.push({
        type: "ANIMATION",
        name: "FateLinkMirror",
        sourceId: target.id,
        targetId: boundEnemy.id
      });
    });
  }

  if (actualDmg > 0 || absorbed > 0) {
    invalidateStatCache(gameState);
    markVoronoiDirty(gameState);
  }
  return { actualDmg, absorbed };
}

/**
 * Centralized debuff application pipeline.
 * - Checks Snow's Permafrost Anchor (10% chance to resist Ash team debuffs).
 * - If a debuff lands from Ash and Soul Tax is active, deals 1 unavoidable damage.
 * Returns true if the debuff landed, false if resisted or invalid.
 */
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
    if (target.isSteadfast) return false;
    isRefresh = Boolean(target.isRooted && (target.rootedFor || 0) > 0);
    target.isRooted = true;
    target.rootedFor = Math.max(target.rootedFor || 0, debuffSpec.duration || 1);
  } else if (kind === "stuck") {
    if (target.isSteadfast) return false;
    isRefresh = (target.stuck || 0) > 0;
    target.stuck = Math.max(target.stuck || 0, debuffSpec.duration || 1);
  } else if (kind === "marked") {
    gs.markedPieces = gs.markedPieces || [];
    isRefresh = gs.markedPieces.some((m) => m.targetId === target.id && (m.duration || 0) > 0);
    gs.markedPieces.push({ targetId: target.id, duration: debuffSpec.duration || 2 });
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
    isRefresh = gs.debuffs.some((d) => d.pieceId === target.id && d.name === entryName && (d.duration || 0) > 0);
    gs.debuffs.push({
      pieceId: target.id,
      name: entryName,
      amount: debuffSpec.amount || 0,
      duration: debuffSpec.duration || 1
    });
  }

  // Soul Tax: Enemies newly debuffed by Ash take 0.5 unavoidable damage (ignores refreshes; bypasses Defence and Shields)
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

// Late-bound stat accessors registered by utils.js to prevent circular ESM imports
let _statHelpers = {
  getEffectiveDefense: null,
  getEffectiveStrength: null
};

export function registerStatHelpers(helpers = {}) {
  if (typeof helpers.getEffectiveDefense === "function") {
    _statHelpers.getEffectiveDefense = helpers.getEffectiveDefense;
  }
  if (typeof helpers.getEffectiveStrength === "function") {
    _statHelpers.getEffectiveStrength = helpers.getEffectiveStrength;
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
