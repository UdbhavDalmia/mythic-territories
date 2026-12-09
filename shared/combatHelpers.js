/**
 * Zero-dependency shared combat, shield, debuff, and deterministic RNG helpers.
 * Imported by utils.js, logic.js, and unit ability modules without circular dependencies.
 */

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
    remaining = Math.max(0, remaining - absorbed);
    totalAbsorbed += absorbed;

    if (mutate) {
      shield.hp = shieldHp - absorbed;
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

export function applyAbilityDamage(target, amount, gameState, { bypassShields = false } = {}) {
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
    if (nextRandom(gs) < 0.1) {
      if (!gs.events) gs.events = [];
      gs.events.push({ type: "ANIMATION", name: "PermafrostResist", pieceId: target.id, r: target.row, c: target.col });
      return false;
    }
  }

  const kind = debuffSpec.type || "debuff";
  if (kind === "daze") {
    if (target.isSteadfast) return false;
    target.isDazed = true;
    target.dazedFor = Math.max(target.dazedFor || 0, debuffSpec.duration || 1);
  } else if (kind === "stuck") {
    if (target.isSteadfast) return false;
    target.stuck = Math.max(target.stuck || 0, debuffSpec.duration || 1);
  } else if (kind === "marked") {
    gs.markedPieces = gs.markedPieces || [];
    gs.markedPieces.push({ targetId: target.id, duration: debuffSpec.duration || 2 });
  } else if (kind === "debuffEntry") {
    gs.debuffs = gs.debuffs || [];
    gs.debuffs.push({
      pieceId: target.id,
      name: debuffSpec.name || "Debuff",
      amount: debuffSpec.amount || 0,
      duration: debuffSpec.duration || 1
    });
  }

  // Soul Tax: Enemies debuffed by Ash take 1 unavoidable damage in all cases
  if (
    sourceTeam === "ash" &&
    target.team !== "ash" &&
    gs.factionPassives?.ash?.ascension?.SoulTax
  ) {
    applyAbilityDamage(target, 1, gs, { bypassShields: true });
    if (target.currentHp <= 0) {
      gs.pendingCaptures = gs.pendingCaptures || [];
      gs.pendingCaptures.push({ capturedId: target.id, attackerId: null });
    }
  }

  return true;
}
