import * as C from "./constants.js";
import { updateBoardMap, isCaptureSuccessful, getValidMoves, dealDamage, previewDamage, getPieceMoveRadius, getEffectiveControl, getEffectiveStrength, applyAbilityDamage } from "./utils.js";
import {
  executeAscensionChoice as _executeAscensionLogic,
  applySiphonSurgeShield,
  ensureCrystallineArmorHolder,
  ensureObsidianBulwarkHolder
} from "./ascension.js";
import { computePowerDiagram, syncTerritorySetsFromVoronoi, MAP_BOUNDS } from "./voronoi.js";
import {
  RENDER_STATE_KEYS,
  createRenderState,
  stripRenderState,
  bumpBoardVersion,
  invalidateStatCache,
  markVoronoiDirty,
  clearVoronoiDirty,
  isVoronoiDirty
} from "./stateCache.js";
import { UNIT_REGISTRY, isUnitInvulnerable, handleUnitLethalBlow, handleUnitDeath } from "./units/registry.js";
import { executeGlacialFracture } from "./units/glacialMage/index.js";
import { executeGlacialWallPlacement } from "./units/iceWeaver/ability.js";
import { nextRandom, applyDebuffToPiece } from "./combatHelpers.js";

export {
  nextRandom,
  applyDebuffToPiece,
  RENDER_STATE_KEYS,
  createRenderState,
  stripRenderState,
  bumpBoardVersion,
  invalidateStatCache,
  markVoronoiDirty
};

let gameState = {};

/**
 * Updates the continuous Weighted Voronoi (Power Diagram) state lazily via a
 * dirty flag and synchronizes the discrete territory sets for game mechanics.
 */
export function updateVoronoiState(gs = gameState, force = false) {
  if (!gs || !gs.pieces) return;
  const hasState = gs.voronoiData && Array.isArray(gs.voronoiData.cells) && gs.snowTerritory && gs.ashTerritory;
  if (!force && hasState && !isVoronoiDirty(gs)) {
    return;
  }
  const voronoi = computePowerDiagram(gs.pieces, MAP_BOUNDS, gs);
  gs.voronoiData = voronoi;
  syncTerritorySetsFromVoronoi(gs, voronoi);
  clearVoronoiDirty(gs);
}

export const GameState = {
  AWAITING_PIECE_SELECTION: "AWAITING_PIECE_SELECTION",
  PIECE_SELECTED: "PIECE_SELECTED",
  ABILITY_TARGETING: "ABILITY_TARGETING",
  WALL_PLACEMENT_FIRST: "WALL_PLACEMENT_FIRST",
  WALL_PLACEMENT_SECOND: "WALL_PLACEMENT_SECOND",
  WALL_PLACEMENT_THIRD: "WALL_PLACEMENT_THIRD",
  ASCENSION_CHOICE: "ASCENSION_CHOICE",
  GAME_OVER: "GAME_OVER"
};

export const getGameState = (gs = gameState) => gs;
export const getCurrentState = (gs = gameState) => (gs && gs.currentState) || GameState.AWAITING_PIECE_SELECTION;
export const setCurrentState = (s, gs = gameState) => {
  if (gs) {
    gs.currentState = s;
    emit(gs, { type: "STATE_CHANGE", state: s });
  }
};
export const isState = (s, gs = gameState) => getCurrentState(gs) === s;

// ============================================================================
// THE EVENT QUEUE (Multiplayer Architecture)
// ============================================================================
export function emit(gs = gameState, eventPayload) {
  if (!eventPayload && typeof gs === 'object' && gs?.type) {
    eventPayload = gs;
    gs = gameState;
  }
  if (!gs || gs.quiet) return;
  if (!gs.events) gs.events = [];
  gs.events.push(eventPayload);
}

// Helper to replace all old UI flash calls
const flash = (msg, team, gs = gameState) => {
  if (gs?.quiet) return;
  emit(gs, { type: "FLASH", message: msg, team });
};

// ============================================================================
// LOGIC HELPERS
// ============================================================================
export function checkTerritoryThresholds(gs = gameState) {
  if (!gs || !gs.factionPassives) return;
  updateVoronoiState(gs);
  const snowSize = gs.snowTerritory ? (typeof gs.snowTerritory.size === 'number' ? gs.snowTerritory.size : gs.snowTerritory.length) : 0;
  const ashSize = gs.ashTerritory ? (typeof gs.ashTerritory.size === 'number' ? gs.ashTerritory.size : gs.ashTerritory.length) : 0;
  gs.factionPassives.snow.territory.IcyHighways =
    snowSize >= C.TERRITORY_UNLOCK_THRESHOLD;
  gs.factionPassives.ash.territory.ScorchedEarth =
    ashSize >= C.TERRITORY_UNLOCK_THRESHOLD;
}

const isLeader = (piece) =>
  piece && (piece.key.includes("Lord") || piece.key.includes("Tyrant"));
const inBounds = (r, c) => r >= 0 && r < C.ROWS && c >= 0 && c < C.COLS;

export function checkSpecialTerrains(p, r, c, gs = gameState) {
  const trapIndex = gs.specialTerrains.findIndex(
    (t) => Math.round(t.row) === Math.round(r) && Math.round(t.col) === Math.round(c)
  );
  if (trapIndex !== -1) {
    const trap = gs.specialTerrains[trapIndex];
    if (trap.type === "beacon" && p.team !== "snow") {
      p.isRooted = true;
      p.rootedFor = Math.max(p.rootedFor || 0, 2);
      flash(`${C.PIECE_TYPES[p.key].name} triggered a Glacial Beacon and is Rooted!`, "neutral", gs);
      gs.specialTerrains.splice(trapIndex, 1);
    } else if (trap.type === "magmaShards" && p.team === "snow") {
      applyAbilityDamage(p, 1, gs);
      flash(`${C.PIECE_TYPES[p.key].name} stepped on Magma Shards and took 1 damage!`, "neutral", gs);
      gs.specialTerrains.splice(trapIndex, 1);
    }
  }
}

// Internal helper for state normalization
function ensureSets(gs = gameState) {
  if (Array.isArray(gs.snowTerritory)) gs.snowTerritory = new Set(gs.snowTerritory);
  if (Array.isArray(gs.ashTerritory)) gs.ashTerritory = new Set(gs.ashTerritory);
  if (!gs.territoryTrails) gs.territoryTrails = [];
}

export function resolveDeaths(gs = gameState, defaultAttacker = null) {
  let deathResolved = true;
  let anyDied = false;
  while (deathResolved) {
    deathResolved = false;
    const dyingPiece = gs.pieces.find(p => typeof p.currentHp === "number" && p.currentHp <= 0);
    if (dyingPiece) {
      handlePieceCapture(dyingPiece, defaultAttacker, gs);
      deathResolved = true;
      anyDied = true;
    }
  }
  if (anyDied) {
    bumpBoardVersion(gs);
    invalidateStatCache(gs);
    markVoronoiDirty(gs);
  }
}

/**
 * Bug 1.1 & 1.3 fix: Checks and applies lethal-strike passives (HelpFromAbove, Death Meteor)
 * before an AoE source removes a piece. Returns true if the passive intercepted the kill.
 * Call this in AoE upkeep loops instead of directly invoking handlePieceCapture when HP <= 0.
 */
export function applyAoeLethalPassives(piece, gs = gameState) {
  if (!piece || typeof piece.currentHp !== "number" || piece.currentHp > 0) return false;

  return handleUnitLethalBlow(piece, gs, {
    flash,
    emit,
    resolveDeaths,
    updatePiecePosition,
    ROWS: C.ROWS,
    COLS: C.COLS
  });
}

// Unified handler for unit destruction (reverts tethers, triggers passives)
export function handlePieceCapture(capturedPiece, attacker = null, gs = gameState) {
  if (!capturedPiece) return false;

  // 0. Intercept deaths via passives (e.g. Ash Tyrant's Death Meteor)
  if (applyAoeLethalPassives(capturedPiece, gs)) {
    return false; // Intercepted, piece survives
  }


  // 1b. Revert magma grips involving this piece
  if (gs.TheReapersTolls) {
    gs.TheReapersTolls = gs.TheReapersTolls.filter(mg => {
      if (mg.harvesterId === capturedPiece.id) {
        const target = gs.pieces.find(p => p.id === mg.targetId);
        if (target) {
          target.def = (target.def || 0) + (mg.defStolen || 0);
          target.agility = (target.agility || 1) + (mg.agiStolen || 0);
        }
        return false;
      }
      if (mg.targetId === capturedPiece.id) {
        const harvester = gs.pieces.find(p => p.id === mg.harvesterId);
        if (harvester) {
          harvester.def = Math.max(0, (harvester.def || 0) - (mg.defStolen || 0));
          harvester.agility = Math.max(0.1, (harvester.agility || 1) - (mg.agiStolen || 0));
        }
        return false;
      }
      return true;
    });
  }

  // 2. Martyrdom / Vengeance
  if (
    gs.factionPassives[capturedPiece.team]?.ascension?.Martyrdom &&
    attacker &&
    !attacker.isSteadfast
  ) {
    attacker.isRooted = true;
    attacker.rootedFor = 2;
  }
  if (gs.factionPassives[capturedPiece.team]?.ascension?.Vengeance && attacker) {
    gs.markedPieces.push({ targetId: attacker.id, duration: 2 });
  }

  // 3. Cold Snap: if this piece was a FateLink target, heal the Soul Linker
  if (gs.fateLinks) {
    const link = gs.fateLinks.find(fl => fl.targetId === capturedPiece.id);
    if (link) {
      const casterId = link.casterId ?? link.sourceId;
      const soulLinker = gs.pieces.find(
        p => p.id === casterId && (p.currentHp === undefined || p.currentHp > 0)
      );
      if (soulLinker) {
        const maxHp = soulLinker.maxHp || C.PIECE_TYPES[soulLinker.key]?.stats?.hp || 9;
        const healAmt = (soulLinker.isVeteran || soulLinker.isVeteranSoulAnchor) ? 3 : 2;
        const missingHp = maxHp - soulLinker.currentHp;
        if (missingHp >= healAmt) {
          soulLinker.currentHp = Math.min(maxHp, soulLinker.currentHp + healAmt);
          flash(`Cold Snap! Soul Linker healed for ${healAmt} HP.`, soulLinker.team, gs);
        } else {
          if (missingHp > 0) {
            soulLinker.currentHp = maxHp;
          }
          // Excess healing crystallises into a 1-damage Frost Shield
          gs.shields = gs.shields || [];
          gs.shields.push({ pieceId: soulLinker.id, duration: 999, name: 'FrostShield' });
          flash(`Cold Snap! Frost Shield formed on Soul Linker.`, soulLinker.team, gs);
        }
        emit(gs, {
          type: "ANIMATION",
          name: "ColdSnap",
          pieceId: soulLinker.id,
          r: soulLinker.row,
          c: soulLinker.col
        });
      }
    }
    gs.fateLinks = gs.fateLinks.filter(
      fl => fl.targetId !== capturedPiece.id && fl.sourceId !== capturedPiece.id && fl.casterId !== capturedPiece.id
    );
  }

  // 3a-2. Chain Snap (Molten Tether): if a tethered unit dies, deal 2.0 unavoidable damage & 1-turn Rooted to survivor
  if (Array.isArray(gs.moltenTethers) && gs.moltenTethers.length > 0) {
    const snapped = gs.moltenTethers.filter(
      (mt) => mt && (mt.unitAId === capturedPiece.id || mt.unitBId === capturedPiece.id)
    );
    gs.moltenTethers = gs.moltenTethers.filter(
      (mt) => mt && mt.unitAId !== capturedPiece.id && mt.unitBId !== capturedPiece.id
    );
    for (const mt of snapped) {
      const partnerId = mt.unitAId === capturedPiece.id ? mt.unitBId : mt.unitAId;
      const partner = (gs.pieces || []).find((p) => p && p.id === partnerId);
      if (partner && (partner.currentHp === undefined || partner.currentHp > 0) && partner.team !== mt.team) {
        applyAbilityDamage(partner, 2.0, gs, { bypassShields: false, noTetherEcho: true });
        partner.rootedFor = Math.max(partner.rootedFor || 0, 1);
        partner.isRooted = true;
        flash(`Chain Snap! ${C.PIECE_TYPES[partner.key]?.name || 'Unit'} takes 2.0 damage and is Rooted!`, mt.team, gs);
      }
    }
  }

  // 3b. Trigger unit death passive handlers (e.g. A Cold Farewell for Ice Wisp)
  handleUnitDeath(capturedPiece, attacker, gs, {
    flash,
    emit,
    applyDamage: (enemy, dmg, opts) => applyAbilityDamage(enemy, dmg, gs, opts),
    onKill: (dead, killer, state) => handlePieceCapture(dead, killer, state)
  });

  // 3b-2. Backfire (Ash Clone): destroying an Ash Clone Roots attacker for 1 turn, deals burn damage, and starts Mimic cooldown
  if (capturedPiece.key === "ashAshClone") {
    const owner = (gs.pieces || []).find((p) => p && p.id === capturedPiece.cloneOwnerId);
    if (owner?.ability?.key === "ShadowProjection") {
      owner.ability.cooldown = 4;
    }
    if (attacker && attacker.team !== capturedPiece.team && (attacker.currentHp === undefined || attacker.currentHp > 0)) {
      const burnDmg = capturedPiece.backfireDamage ?? 1.0;
      applyAbilityDamage(attacker, burnDmg, gs, { bypassShields: false });
      attacker.rootedFor = Math.max(attacker.rootedFor || 0, 1);
      attacker.isRooted = true;
      flash(`Backfire! ${C.PIECE_TYPES[attacker.key]?.name || 'Enemy'} is Rooted and takes ${burnDmg} burn damage!`, capturedPiece.team, gs);
    }
  }

  // Drop Magma Shards if captured unit has ObsidianPillarShield
  const activeShield = gs.shields && gs.shields.find(s => s.pieceId === capturedPiece.id && s.name === 'ObsidianPillarShield');
  if (activeShield) {
    gs.specialTerrains = gs.specialTerrains || [];
    gs.specialTerrains.push({
      row: capturedPiece.row,
      col: capturedPiece.col,
      type: 'magmaShards',
      duration: 2,
      age: 0
    });
    gs.shields = gs.shields.filter(s => s !== activeShield);
  }

  // 4. Remove piece and immediately recompute Voronoi territory
  gs.pieces = gs.pieces.filter((p) => p.id !== capturedPiece.id);
  if (gs.shields) {
    gs.shields = gs.shields.filter((s) => s.pieceId !== capturedPiece.id);
  }

  // 4b. Reassign regenerating Ascension shields if the current bearer died
  if (capturedPiece.team === "snow" && gs.factionPassives?.snow?.ascension?.CrystallineArmor) {
    ensureCrystallineArmorHolder(gs);
  }
  if (capturedPiece.team === "ash" && gs.factionPassives?.ash?.ascension?.ObsidianBulwark) {
    ensureObsidianBulwarkHolder(gs);
  }

  // 4c. Siphon Surge: refresh Frost Shield if an enemy dies within Range 3 of Frost Lord
  if (capturedPiece.team === "ash" && gs.factionPassives?.snow?.ascension?.SiphonSurge) {
    const frostLord = gs.pieces.find((p) => p.key === "snowFrostLord" && (p.currentHp === undefined || p.currentHp > 0));
    if (frostLord && Math.hypot(capturedPiece.row - frostLord.row, capturedPiece.col - frostLord.col) <= 3.05) {
      const shielded = applySiphonSurgeShield(gs);
      if (shielded) {
        flash(`Siphon Surge! ${C.PIECE_TYPES[shielded.key]?.name || "Ally"} gains a Frost Shield.`, "snow", gs);
      }
    }
  }

  // 4d. Cold Harvest: on enemy death, 1 random non-Leader, non-Wisp Snow teammate gains a 1.5-HP absorb shield
  if (capturedPiece.team === "ash" && gs.factionPassives?.snow?.ascension?.ColdHarvest) {
    const eligible = gs.pieces.filter(
      (p) =>
        p.team === "snow" &&
        p.key !== "snowFrostLord" &&
        p.key !== "snowIceWisp" &&
        (p.currentHp === undefined || p.currentHp > 0)
    );
    if (eligible.length > 0) {
      const idx = Math.floor(nextRandom(gs) * eligible.length);
      const chosen = eligible[idx];
      gs.shields = gs.shields || [];
      const existingIdx = gs.shields.findIndex((s) => s.pieceId === chosen.id && s.name === "ColdHarvestShield");
      const shieldData = {
        pieceId: chosen.id,
        name: "ColdHarvestShield",
        hp: 1.5,
        maxHp: 1.5,
        duration: 999,
        permanent: true
      };
      if (existingIdx !== -1) gs.shields[existingIdx] = shieldData;
      else gs.shields.push(shieldData);
      flash(`Cold Harvest! ${C.PIECE_TYPES[chosen.key]?.name || "Ally"} gains a 1.5-HP shield.`, "snow", gs);
    }
  }

  bumpBoardVersion(gs);
  invalidateStatCache(gs);
  markVoronoiDirty(gs);

  // 5. End game if leader
  if (capturedPiece.key.includes("Lord") || capturedPiece.key.includes("Tyrant")) {
    endGame(attacker ? attacker.team : (capturedPiece.team === "snow" ? "ash" : "snow"), gs);
  }

  flash(`${C.PIECE_TYPES[capturedPiece.key]?.name || 'Unit'} was captured!`, attacker ? attacker.team : 'neutral', gs);
  return true;
}

// ============================================================================
// ABILITY ACTIVATION & EXECUTION
// ============================================================================
export function activateAbility(piece, unleashCostOrKey = 0, gs = gameState) {
  if (!piece) return false;
  if ((piece.stuck || 0) > 0 || (piece.rootedFor ?? 0) > 0 || (piece.isRooted && piece.rootedFor === undefined)) {
    flash(
      "This unit cannot use abilities while stuck or rooted.",
      piece.team,
      gs
    );
    return false;
  }
  let abilityKeyToUse;

  if (typeof unleashCostOrKey === "string" && C.ABILITIES[unleashCostOrKey]) {
    const ownedPrimary = piece.ability?.key || piece.ability?.name;
    const ownedVeteran = piece.isVeteran ? (piece.veteranAbility?.key || null) : null;
    if (piece.secondaryAbilityKey === unleashCostOrKey) {
      if (piece.secondaryAbilityCooldown > 0) return false;
      abilityKeyToUse = unleashCostOrKey;
    } else if (
      unleashCostOrKey === ownedPrimary ||
      unleashCostOrKey === ownedVeteran ||
      (ownedVeteran === "GlacialFortress" && unleashCostOrKey === "GlacialWall")
    ) {
      if ((piece.ability?.cooldown || 0) > 0) return false;
      abilityKeyToUse = unleashCostOrKey;
    } else {
      return false;
    }
  } else if (
    piece.ability &&
    piece.ability.key &&
    piece.ability.cooldown <= 0
  ) {
    abilityKeyToUse = piece.ability.key;
  } else return false;

  if (abilityKeyToUse === "SummonIceWisp") {
    const activeWisps = (gs.pieces || []).filter(
      (x) => x && x.key === "snowIceWisp" && x.team === "snow" && (x.currentHp === undefined || x.currentHp > 0)
    );
    if (activeWisps.length >= 2) {
      flash("Maximum of 2 Ice Wisps are already active.", piece.team, gs);
      return false;
    }
  }

  const ability = C.ABILITIES[abilityKeyToUse];
  if (!ability) return false;

  emit(gs, { type: "HIDE_ABILITY_PANEL" });

  if (abilityKeyToUse === "GlacialWall" || (piece.ability?.isVeteranFortress && abilityKeyToUse === "GlacialFortress")) {
    setCurrentState(GameState.WALL_PLACEMENT_FIRST, gs);
    gs.abilityContext = { piece, abilityKey: "GlacialWall" };
    gs.wallPoints = [];
    flash("Wall: Select point 1.", piece.team, gs);
    return false;
  }

  if (abilityKeyToUse === "FateLink") {
    ensureSets(gs);
    gs.abilityContext = { piece, abilityKey: abilityKeyToUse, step: 1 };
    setCurrentState(GameState.ABILITY_TARGETING, gs);
    flash("Fate Link: Select first unit.", piece.team, gs);
    return false;
  }

  if (!ability.requiresTargeting) {
    if (ability.canUse && !ability.canUse(piece, gs)) {
      flash(`${ability.name} cannot be used right now.`, piece.team, gs);
      return false;
    }
    return executeAbility(piece, null, abilityKeyToUse, gs);
  }

  if (ability.canUse && !ability.canUse(piece, gs)) {
    flash(`${ability.name} requires at least 1 Heat.`, piece.team, gs);
    return false;
  }

  ensureSets(gs);
  gs.abilityContext = { piece, abilityKey: abilityKeyToUse };
  setCurrentState(GameState.ABILITY_TARGETING, gs);
  flash(`Select a target for ${ability.name}.`, piece.team, gs);
  return false;
}

export function executeAbility(
  piece,
  target = null,
  abilityKey = null,
  gameStateLocal = gameState,
  isAiTurn = false
) {
  const ability = C.ABILITIES[abilityKey];
  if (!ability) {
    // Defensive: unknown ability key received (possibly UI sent an incomplete payload)
    flash(
      `Internal error: unknown ability '${abilityKey}'.`,
      piece?.team || "neutral",
      gameStateLocal
    );
    return false;
  }

  if (
    ability.requiresTargeting &&
    !isTargetValid(piece, target, ability, gameStateLocal)
  ) {
    if (!isAiTurn) {
      return handleInvalidAbilityAttempt(gameStateLocal, "Invalid target.");
    }
    return false;
  }
  ensureSets(gameStateLocal);

  const oldPositions = gameStateLocal.pieces.map((p) => ({
    id: p.id,
    r: p.row,
    c: p.col
  }));

  const targetPiece = target ? C.getPieceAt(target.r, target.c, gameStateLocal.pieces) : null;
  let blocked = false;

  // 1. DEFENSIVE CHECKS
  if (targetPiece?.hasPriestsWard && ability.canBeBlocked) {
    targetPiece.hasPriestsWard = false;
    flash(`${C.PIECE_TYPES[targetPiece.key].name}'s Ward blocked ${ability.name}!`, targetPiece.team, gameStateLocal);
    blocked = true;
  } else if (targetPiece?.hasPermanentAegis && ability.canBeBlocked) {
    flash(`${C.PIECE_TYPES[targetPiece.key].name}'s Aegis blocked ${ability.name}!`, targetPiece.team, gameStateLocal);
    blocked = true;
  }

  // 2. EFFECT EXECUTION
  if (!blocked) {
    const oldRow = piece.row, oldCol = piece.col;

    // Execute standard or special effects
    if (abilityKey === "GlacialFracture") {
      const success = executeGlacialFracture(piece, target, gameStateLocal, (r, c, k, t) => createPiece(r, c, k, t, gameStateLocal), { flash, emit, inBounds });
      if (success === false) return false;
    } else if (abilityKey === "FurnaceBeam" && target) {
      const beamRes = ability.effect(piece, target, gameStateLocal, {
        applyDamage: (enemy, dmg, opts) => applyAbilityDamage(enemy, dmg, gameStateLocal, opts)
      });
      resolveDeaths(gameStateLocal, piece);
      if (beamRes) {
        emit(gameStateLocal, {
          type: "ANIMATION",
          name: "FurnaceBeam",
          pieceId: piece.id,
          sourceR: oldRow,
          sourceC: oldCol,
          dr: beamRes.dr,
          dc: beamRes.dc,
          heatSpent: beamRes.heatSpent
        });
      }
    } else if (abilityKey === "CinderSwarm" && target) {
      ability.effect(piece, target, gameStateLocal, {
        applyDamage: (enemy, dmg, opts) => applyAbilityDamage(enemy, dmg, gameStateLocal, opts)
      });
      resolveDeaths(gameStateLocal, piece);
    } else if (ability.effect) {
      ability.effect(piece, target, gameStateLocal, (r, c, k, t) => createPiece(r, c, k, t, gameStateLocal));
    }

    // Attach specific animations
    if (abilityKey === "GroundStomp" && target) {
      emit(gameStateLocal, { type: "ANIMATION", name: "GroundStomp", pieceId: piece.id, targetR: target.r, targetC: target.c });
    } else if (abilityKey === "ChainOfDeath" && target) {
      const pull = gameStateLocal.lastChainPull || {};
      emit(gameStateLocal, {
        type: "ANIMATION",
        name: "ChainOfDeath",
        pieceId: piece.id,
        targetId: pull.targetId,
        sourceR: oldRow,
        sourceC: oldCol,
        targetR: pull.toR ?? target.r,
        targetC: pull.toC ?? target.c,
        fromR: pull.fromR ?? target.r,
        fromC: pull.fromC ?? target.c,
        pulled: Boolean(pull.pulled)
      });
      gameStateLocal.lastChainPull = null;
    } else if (abilityKey === "FrostShower" && target) {
      const fsRadius = (piece.isVeteran || piece.isVeteranEyeOfTheBlizzard) ? 2.0 : 1.5;
      emit(gameStateLocal, { type: "ANIMATION", name: "FrostShower", pieceId: piece.id, targetR: target.r, targetC: target.c, radius: fsRadius });
    } else if (abilityKey === "FireStorm" && target) {
      const fireRadius = (piece.isVeteran || piece.isVeteranHeartOfTheInferno) ? 2.0 : 1.5;
      emit(gameStateLocal, { type: "ANIMATION", name: "FireStorm", pieceId: piece.id, targetR: target.r, targetC: target.c, radius: fireRadius });
    } else if (abilityKey === "AvalancheCharge" && target) {
      emit(gameStateLocal, { type: "ANIMATION", name: "AvalancheCharge", pieceId: piece.id, sourceR: oldRow, sourceC: oldCol, targetR: piece.row, targetC: piece.col, knocks: gameStateLocal.lastAvalancheKnocks || [] });
      gameStateLocal.lastAvalancheKnocks = null;
    } else if (abilityKey === "Shatterstrike" && target) {
      emit(gameStateLocal, { type: "ANIMATION", name: "Shatterstrike", pieceId: piece.id, sourceR: oldRow, sourceC: oldCol, targetR: target.r, targetC: target.c });
    } else if (abilityKey === "CounterStance") {
      emit(gameStateLocal, { type: "ANIMATION", name: "CounterStance", pieceId: piece.id, active: Boolean(piece.isCounterStance), r: piece.row, c: piece.col });
    }
    {
      if (abilityKey === "FrostfallBlessing") {
        emit(gameStateLocal, { type: "ANIMATION", name: "FrostfallBlessing", pieceId: piece.id, targetR: target.r, targetC: target.c });
      } else if (abilityKey === "ReignOfFire") {
        emit(gameStateLocal, { type: "ANIMATION", name: "ReignOfFire", pieceId: piece.id, targetR: target.r, targetC: target.c });
      } else if (abilityKey === "DeathMeteor") {
        emit(gameStateLocal, { type: "ANIMATION", name: "DeathMeteor", targetR: target.r, targetC: target.c });
      } else if (abilityKey === "TheReapersToll") {
        emit(gameStateLocal, { type: "ANIMATION", name: "TheReapersToll", pieceId: piece.id, targetR: target.r, targetC: target.c });
      }
    }
    const unitName = piece.name || C.PIECE_TYPES[piece.key]?.name || "Unit";
    const abName = ability.name || abilityKey;
    emit(gameStateLocal, { type: "BATTLE_LOG", message: `${unitName} unleashed ${abName}!`, team: piece.team });
  }

  // 3. RESOLVE TRAPS AND BOARD STATE (Runs even if blocked!)
  gameStateLocal.pieces.forEach((p) => {
    const oldPos = oldPositions.find((op) => op.id === p.id);
    if (oldPos && (oldPos.r !== p.row || oldPos.c !== p.col)) {
      if (p.id === piece.id && Math.hypot(oldPos.r - p.row, oldPos.c - p.col) > 0.05) {
        p.movedThisTurn = true;
      }
      checkSpecialTerrains(p, p.row, p.col, gameStateLocal);
      const isShrine = C.SHAPES.shrineArea.some(([sr, sc]) => sr === p.row && sc === p.col);
      if (isShrine && gameStateLocal.shrineIsOverloaded && !gameStateLocal.trappedPiece && !p.isTrapped) {
        p.isTrapped = true;
        gameStateLocal.trappedPiece = p.id;
      }
    }
  });

  // 4. APPLY COOLDOWNS & CONSUME CHARGES
  if (piece.ability?.key === abilityKey) {
    const baseCd = ability.cooldown || 0;
    piece.ability.cooldown = baseCd > 0 ? Math.max(1, baseCd - (piece.cooldownReduction || 0)) : 0;
  } else if (piece.secondaryAbilityKey === abilityKey) {
    const baseCd = ability.cooldown || 0;
    piece.secondaryAbilityCooldown = baseCd > 0 ? Math.max(1, baseCd - (piece.cooldownReduction || 0)) : 0;
  } else if (typeof ability.cost === "number") {
    piece.charges = Math.max(0, (piece.charges || 0) - ability.cost);
  }

  if (gameStateLocal.pieces.some((p) => p.id === piece.id)) {
    consumeCore(piece, piece.row, piece.col, gameStateLocal);
  }

  // 5. FINALIZE TURN
  resolveDeaths(gameStateLocal, piece);
  if (!isAiTurn) deselectPiece(gameStateLocal);
  updateBoardMap(gameStateLocal);
  checkTerritoryThresholds(gameStateLocal);
  return true;
}

export function handleAbilityClick(row, col, gs = gameState) {
  const gridR = Math.max(0, Math.min(9, Math.floor(row)));
  const gridC = Math.max(0, Math.min(9, Math.floor(col)));

  if (
    isState(GameState.WALL_PLACEMENT_FIRST, gs) ||
    isState(GameState.WALL_PLACEMENT_SECOND, gs) ||
    isState(GameState.WALL_PLACEMENT_THIRD, gs)
  )
    return handleGlacialWall(row, col, gs);

  if (isState(GameState.ABILITY_TARGETING, gs)) {
    const { piece, abilityKey, step, target1 } = gs.abilityContext;

    const findClickedPiece = (r, c) =>
      (gs.pieces || []).find(
        (p) => (typeof p.currentHp !== "number" || p.currentHp > 0) && Math.hypot((p.row + 0.5) - r, (p.col + 0.5) - c) <= 0.65
      ) || C.getPieceAt(r, c, gs.pieces) || C.getPieceAt(gridR, gridC, gs.pieces);

    if (abilityKey === "FateLink") {
      const tp = findClickedPiece(row, col);
      const fateRange = gs.testMode ? 10 : C.ABILITIES.FateLink.range;
      const hasLos = tp
        ? C.hasLineOfSight(piece.row, piece.col, tp.row, tp.col, gs, {
          ignoredPieceId: piece.id,
          targetPieceId: tp.id
        }).hasLos
        : false;
      if (step === 1) {
        if (tp && tp.id !== piece.id && Math.hypot(tp.col - piece.col, tp.row - piece.row) <= fateRange && hasLos) {
          gs.abilityContext.step = 2;
          gs.invalidAbilityAttempts = 0;
          gs.abilityContext.target1 = { r: tp.row, c: tp.col, id: tp.id, team: tp.team };
          const nextPrompt = tp.team === piece.team
            ? "Fate Link: Select enemy."
            : "Fate Link: Select ally.";
          flash(nextPrompt, piece.team, gs);
        } else {
          return handleInvalidAbilityAttempt(gs, tp && !hasLos ? "Fate Link blocked by obstacle." : "Invalid target.");
        }
        return false;
      } else if (step === 2) {
        const expectedOpposite = target1.team === piece.team ? "enemy" : "ally";
        const inRange = tp && Math.hypot(tp.col - piece.col, tp.row - piece.row) <= fateRange;
        if (tp && tp.team !== target1.team && inRange && hasLos) {
          if (target1.team === piece.team) {
            return executeAbility(piece, { r: tp.row, c: tp.col, target1 }, abilityKey, gs);
          }
          // Enemy was picked first, ally second: swap so target1 is ally and target is enemy
          const allyTarget = { r: tp.row, c: tp.col, id: tp.id };
          return executeAbility(piece, { r: target1.r, c: target1.c, target1: allyTarget }, abilityKey, gs);
        } else {
          let errMsg = `Select an ${expectedOpposite}.`;
          if (tp && tp.team !== target1.team && !hasLos) errMsg = "Fate Link blocked by obstacle.";
          else if (tp && tp.team !== target1.team && !inRange) errMsg = "Target out of Fate Link range.";
          return handleInvalidAbilityAttempt(gs, errMsg);
        }
      }
    }
    const isContinuousAoe = ['GlacialFracture', 'FrostfallBlessing', 'ReignOfFire'].includes(abilityKey);
    if (isContinuousAoe) {
      const contR = Math.max(0, Math.min(9, row - 0.5));
      const contC = Math.max(0, Math.min(9, col - 0.5));
      return executeAbility(piece, { r: contR, c: contC }, abilityKey, gs);
    }

    // Snap target to discrete grid cell for board tile structures (e.g. Obsidian Pillar wall, traps)
    const targetPiece = findClickedPiece(row, col);
    const targetCoords = targetPiece ? { r: targetPiece.row, c: targetPiece.col } : { r: gridR, c: gridC };
    return executeAbility(piece, targetCoords, abilityKey, gs);
  }
  return false;
}

function getLineCells(r1, c1, r2, c2) {
  const cells = [];
  let dr = Math.abs(r2 - r1);
  let dc = Math.abs(c2 - c1);
  let sr = r1 < r2 ? 1 : -1;
  let sc = c1 < c2 ? 1 : -1;
  let err = dr - dc;
  let r = r1;
  let c = c1;

  while (true) {
    cells.push({ row: r, col: c });
    if (r === r2 && c === c2) break;
    const e2 = 2 * err;
    if (e2 > -dc) {
      err -= dc;
      r += sr;
    }
    if (e2 < dr) {
      err += dr;
      c += sc;
    }
  }
  return cells;
}

function handleInvalidAbilityAttempt(gs, reasonMsg = "Invalid placement.") {
  gs.invalidAbilityAttempts = (gs.invalidAbilityAttempts || 0) + 1;
  if (gs.invalidAbilityAttempts >= 2) {
    gs.wallPoints = [];
    gs.invalidAbilityAttempts = 0;
    deselectPiece(gs);
    emit(gs, {
      type: "BOTTOM_WARNING",
      message: "Invalid placement — ability cancelled."
    });
  } else {
    emit(gs, {
      type: "BOTTOM_WARNING",
      message: `${reasonMsg} Try again — next invalid placement cancels the ability.`
    });
  }
  return false;
}

function handleGlacialWall(rawRow, rawCol, gs = gameState) {
  return executeGlacialWallPlacement(rawRow, rawCol, gs, {
    C,
    GameState,
    isState,
    setCurrentState,
    flash,
    deselectPiece,
    emit,
    updateBoardMap,
    onInvalidPlacement: (reason) => handleInvalidAbilityAttempt(gs, reason)
  });
}

function isTargetValid(piece, target, ability, gameStateLocal = gameState) {
  if (!target) return !ability?.requiresTargeting;
  const { r, c } = target;
  const targetPiece = C.getPieceAt(r, c, gameStateLocal.pieces);
  let distance;
  if (ability.circularRange) {
    distance = Math.hypot(piece.row - r, piece.col - c);
  } else {
    distance = Math.max(Math.abs(piece.row - r), Math.abs(piece.col - c));
  }
  let abilityRange = ability.range;
  if (gameStateLocal?.testMode && UNIT_REGISTRY[piece.key]) {
    abilityRange = 10;
  }
  const isDirectionalCone = ability.key === 'ReignOfFire' || ability.name === 'Reign of Fire';
  if (!isDirectionalCone && abilityRange > 0 && distance > abilityRange) return false;
  if (targetPiece?.hasDefensiveWard && ability.canBeBlocked) return false;

  // Vision / Line of Sight Check:
  // Targeted abilities require an unobstructed line of sight unless it's an unblockable/sky ability
  const isSkyAbility = ['FrostfallBlessing', 'ReignOfFire', 'Reign of Fire', 'GlacialFracture'].includes(ability.key || ability.name) || ability.canBeBlocked === false;
  if (!isSkyAbility) {
    const los = C.hasLineOfSight(piece.row, piece.col, r, c, gameStateLocal, {
      ignoredPieceId: piece.id,
      targetPieceId: targetPiece?.id || null
    });
    if (!los.hasLos) return false;
  }

  switch (ability.targetType) {
    case "enemy":
      return targetPiece && targetPiece.team !== piece.team;
    case "friendly":
      return targetPiece && targetPiece.team === piece.team;
    case "empty":
      return (
        !targetPiece &&
        !(gameStateLocal.glacialWalls || []).some(
          (w) => w.row === r && w.col === c
        ) &&
        !(gameStateLocal.voidSquares || []).some(
          (v) => v.row === r && v.col === c
        ) &&
        !(gameStateLocal.specialTerrains || []).some(
          (t) => t.type === 'crater' && Math.round(t.row) === r && Math.round(t.col) === c
        )
      );
    case "any":
      if (ability.name === "Obsidian Pillar" || ability?.key === "ObsidianPillar") {
        if (targetPiece) return true;
        const isWall = (gameStateLocal.glacialWalls || []).some(w => w.row === r && w.col === c);
        const isVoid = (gameStateLocal.voidSquares || []).some(v => v.row === r && v.col === c);
        const isCrater = (gameStateLocal.specialTerrains || []).some(t => t.type === 'crater' && Math.round(t.row) === r && Math.round(t.col) === c);
        return !isWall && !isVoid && !isCrater;
      }
      return true;
    case "special":
      return ability.specialTargeting(piece, target, gameStateLocal);
    default:
      return false;
  }
}

// ============================================================================
// MOVEMENT & COMBAT
// ============================================================================
export function movePiece(piece, targetRow, targetCol, isHighwayMove = false, gs = gameState) {
  if (!gs.gameStarted) return false;
  if (
    gs.gameOver ||
    !piece ||
    (piece.rootedFor ?? 0) > 0 ||
    (piece.isRooted && piece.rootedFor === undefined) ||
    (piece.stuck || 0) > 0 ||
    piece.isTrapped ||
    piece.team !== gs.currentTurn
  )
    return false;

  ensureSets(gs);

  const startRow = piece.row;
  const startCol = piece.col;

  if (gs.pendingHitAndRun) {
    if (gs.pendingHitAndRun.pieceId !== piece.id) {
      return false;
    }
    const maxDist = gs.pendingHitAndRun.maxDist ?? 1.05;
    if (Math.hypot(targetRow - startRow, targetCol - startCol) > maxDist + 0.08) {
      return false;
    }
  }

  // 1. Exact grid check for any other piece at destination
  const occupyingPiece = (gs.pieces || []).find(
    (p) => p.id !== piece.id && Math.hypot(p.col - targetCol, p.row - targetRow) < 0.7
  );

  // Pieces can NEVER land on or overlap an allied unit (or any unit during Hit and Run reposition)
  if (occupyingPiece && (occupyingPiece.team === piece.team || gs.pendingHitAndRun)) {
    return false;
  }

  const defender = occupyingPiece;
  if (piece.isCounterStance && !defender) {
    emit(gs, { type: "TOAST_ERROR", message: "Cannot move while in Counter-Stance!" });
    return false;
  }

  let finalTargetCol = targetCol;
  let finalTargetRow = targetRow;

  if (defender) {
    if (piece.key === "ashSlagMortar") {
      const minR = (piece.isVeteran || piece.isVeteranHeavyPayload) ? 1.2 : 1.5;
      if (Math.hypot(defender.row - startRow, defender.col - startCol) <= minR) {
        return false;
      }
    }
    finalTargetCol = defender.col;
    finalTargetRow = defender.row;
  }

  // Assign back to targetRow/targetCol so all subsequent logic behaves perfectly!
  targetRow = finalTargetRow;
  targetCol = finalTargetCol;

  const isActualHighway = isHighwayMove;
  let addedBoost = false;
  let ashbladeScoredKill = false;

  const actionTaken = () => {
    gs.lastMoveIndicator = { row: piece.row, col: piece.col, life: 1.0 };
    deselectPiece(gs);
    updateBoardMap(gs);
    checkTerritoryThresholds(gs);
  };

  const isMovingToShrine = C.SHAPES.shrineArea.some(
    ([r, c]) => Math.hypot(c - targetCol, r - targetRow) <= 0.5
  );

  if (isMovingToShrine && gs.shrineIsOverloaded) {
    const trapped = gs.pieces.find(
      (p) => p.id === gs.trappedPiece
    );
    if (
      defender &&
      trapped &&
      trapped.team !== piece.team &&
      defender.id === trapped.id
    ) {
      applySacrificeBuff(piece.team, gs);
      handlePieceCapture(trapped, piece, gs);
      resetShrine(gs);
      updatePiecePosition(piece, targetRow, targetCol, gs);
      checkSpecialTerrains(piece, targetRow, targetCol, gs);
      actionTaken();
      return true;
    } else if (!defender && !trapped) {
      updatePiecePosition(piece, targetRow, targetCol, gs);
      piece.isTrapped = true;
      gs.trappedPiece = piece.id;
      if (
        ashbladeScoredKill &&
        !gs.gameOver &&
        (piece.currentHp === undefined || piece.currentHp > 0)
      ) {
        const maxDist = (piece.isVeteran || piece.isVeteranExecutionersMomentum) ? 2.55 : 1.55;
        const prevPending = gs.pendingHitAndRun;
        gs.pendingHitAndRun = { pieceId: piece.id, team: piece.team, maxDist };
        const disengageMoves = getValidMoves(piece, gs);
        if (disengageMoves.length > 0) {
          gs.selectedPiece = piece;
          setCurrentState(GameState.PIECE_SELECTED, gs);
          emit(gs, { type: "SHOW_ABILITY_PANEL", pieceId: piece.id });
          flash("Fade Into Ash: Select a highlighted empty square to disengage (or click Ashblade to stay).", "ash", gs);
          return false;
        }
        gs.pendingHitAndRun = prevPending || null;
      }

      actionTaken();
      return true;
    }
  }

  // Inside movePiece, replace the capture block
  if (defender && defender.team !== piece.team) {
    if (!isHighwayMove) {
      const los = C.hasLineOfSight(piece.row, piece.col, defender.row, defender.col, gs, {
        ignoredPieceId: piece.id,
        targetPieceId: defender.id
      });
      if (!los.hasLos) return false;
    }

    const defenderSnapshot = defender
      ? {
        id: defender.id,
        key: defender.key,
        name: defender.name,
        team: defender.team,
        row: defender.row,
        col: defender.col,
        currentHp: defender.currentHp,
        maxHp: defender.maxHp,
        isDyingPreview: true
      }
      : null;

    let rangedAttackEvent = null;
    let meleeAttackEvent = null;
    if (piece.key === "snowIceWeaver") {
      rangedAttackEvent = {
        type: "ANIMATION",
        name: "IceShardsAttack",
        pieceId: piece.id,
        sourceR: startRow,
        sourceC: startCol,
        targetR: defender.row,
        targetC: defender.col
      };
      emit(gs, rangedAttackEvent);
    } else if (piece.key === "snowGlacialMage") {
      rangedAttackEvent = {
        type: "ANIMATION",
        name: "GlacialBoltAttack",
        pieceId: piece.id,
        sourceR: startRow,
        sourceC: startCol,
        targetR: defender.row,
        targetC: defender.col
      };
      emit(gs, rangedAttackEvent);
    } else if (piece.key === "snowGlacierMonk" && piece.isCounterStance) {
      rangedAttackEvent = {
        type: "ANIMATION",
        name: "ChiOrbAttack",
        pieceId: piece.id,
        sourceR: startRow,
        sourceC: startCol,
        targetR: defender.row,
        targetC: defender.col
      };
      emit(gs, rangedAttackEvent);
    } else if (piece.key === "ashMagmaShaper") {
      rangedAttackEvent = {
        type: "ANIMATION",
        name: "MagmaBoltAttack",
        pieceId: piece.id,
        sourceR: startRow,
        sourceC: startCol,
        targetR: defender.row,
        targetC: defender.col
      };
      emit(gs, rangedAttackEvent);
    } else if (piece.key === "snowFrostArcher") {
      rangedAttackEvent = {
        type: "ANIMATION",
        name: "FrostArrowAttack",
        pieceId: piece.id,
        sourceR: startRow,
        sourceC: startCol,
        targetR: defender.row,
        targetC: defender.col
      };
      emit(gs, rangedAttackEvent);
    } else if (piece.key === "ashScorchPriest") {
      rangedAttackEvent = {
        type: "ANIMATION",
        name: "FireOrbAttack",
        pieceId: piece.id,
        sourceR: startRow,
        sourceC: startCol,
        targetR: defender.row,
        targetC: defender.col
      };
      emit(gs, rangedAttackEvent);
    } else {
      meleeAttackEvent = {
        type: "ANIMATION",
        name: "MeleeAttack",
        pieceId: piece.id,
        sourceR: startRow,
        sourceC: startCol,
        targetR: defender.row,
        targetC: defender.col
      };
      emit(gs, meleeAttackEvent);
    }

    if (defender.key === "snowYeti" && (C.isRangedAttacker(piece) || (piece.range ?? C.PIECE_TYPES[piece.key]?.stats?.range ?? 1) > 1.5)) {
      emit(gs, { type: "ANIMATION", name: "ThickHide", pieceId: defender.id, r: defender.row, c: defender.col });
    }

    const defenderHpBefore = defender.currentHp;
    const attackWasFatal = isCaptureSuccessful(piece, defender, gs);
    piece.attackedThisTurn = true;
    if (piece.key === "ashFurnaceGolem" && (piece.heat || 0) > 0) {
      piece.heat = Math.max(0, (piece.heat || 0) - 1);
    }
    if (piece.key === "ashBloodWing") {
      piece.coiledCharges = 0;
    }
    let captureSettled = false;

    if (attackWasFatal) {
      const actuallyCaptured = handlePieceCapture(defender, piece, gs);
      captureSettled = true;

      if (!actuallyCaptured) {
        // Intercepted by lethal passives (e.g. Death Meteor)
        if (piece.readyForVeteranPromotion) {
          piece.readyForVeteranPromotion = false;
          promoteToVeteran(piece, gs);
        }
      } else {
        if (rangedAttackEvent && defenderSnapshot) {
          rangedAttackEvent.isFatal = true;
          rangedAttackEvent.capturedPiece = defenderSnapshot;
        } else if (meleeAttackEvent && defenderSnapshot) {
          meleeAttackEvent.isFatal = true;
          meleeAttackEvent.capturedPiece = defenderSnapshot;
        }
        const color = defender.team === "ash" ? "#ff4400" : "#00ccff";
        emit(gs, {
          type: "ANIMATION",
          name: "ShatterCapture",
          r: defender.row,
          c: defender.col,
          color,
          fromRanged: !!rangedAttackEvent
        });

        if (gs.factionPassives[piece.team].ascension.HitAndRun)
          piece.isEntrenched = true;
        if (gs.factionPassives[piece.team]?.ascension?.cinderReflex) {
          gs.temporaryBoosts = gs.temporaryBoosts || [];
          gs.temporaryBoosts.push({
            pieceId: piece.id,
            stat: "def",
            amount: 1.0,
            duration: 1,
            team: piece.team === "ash" ? "snow" : "ash",
            name: "CinderReflex"
          });
        }
        if (piece.key === "ashAshblade") {
          ashbladeScoredKill = true;
          if (piece.isVeteran || piece.isVeteranExecutionersMomentum) {
            const maxHp = piece.maxHp ?? 6;
            piece.currentHp = Math.min(maxHp, Math.round(((piece.currentHp ?? maxHp) + 1.5) * 10) / 10);
          }
        }

        if (piece.readyForVeteranPromotion) {
          piece.readyForVeteranPromotion = false;
          promoteToVeteran(piece, gs);
        }
        if (isMovingToShrine) handleShrineCapture(piece, defender, gs);

        if (!C.isRangedAttacker(piece)) {
          updatePiecePosition(piece, targetRow, targetCol, gs);
          if (
            isMovingToShrine &&
            gs.shrineIsOverloaded &&
            !gs.trappedPiece
          ) {
            piece.isTrapped = true;
            gs.trappedPiece = piece.id;
          }
        }
      }
    } else {
      if (!C.isRangedAttacker(piece)) {
        const dist = Math.hypot(defender.row - startRow, defender.col - startCol);
        if (dist > 1.15) {
          const uy = (startRow - defender.row) / dist;
          const ux = (startCol - defender.col) / dist;
          const stopR = Math.max(0, Math.min(C.ROWS - 1, defender.row + uy * 1.15));
          const stopC = Math.max(0, Math.min(C.COLS - 1, defender.col + ux * 1.15));
          const blocked = (gs.pieces || []).some(
            p => p.id !== piece.id && p.id !== defender.id && Math.hypot(p.row - stopR, p.col - stopC) < 0.65
          ) || (gs.voidSquares || []).some(
            v => Math.hypot(v.row - stopR, v.col - stopC) < 0.6
          );
          if (!blocked) {
            updatePiecePosition(piece, stopR, stopC, gs);
          }
        }
      }
      if (piece.readyForVeteranPromotion) {
        piece.readyForVeteranPromotion = false;
        promoteToVeteran(piece, gs);
      }
      // Resolve any secondary deaths (e.g. Fate Link mirror killing a bound enemy)
      if ((gs.pieces || []).some((p) => typeof p.currentHp === "number" && p.currentHp <= 0)) {
        resolveDeaths(gs, piece);
      }
    }

    // Slag Mortar post-impact AoE splash (hits all enemies within 1.5 tiles, including surviving primary target)
    if (piece.key === "ashSlagMortar") {
      const splashDmg = (piece.isVeteran || piece.isVeteranHeavyPayload) ? 1.2 : 0.8;
      (gs.pieces || []).forEach((enemy) => {
        if (
          enemy &&
          enemy.team !== piece.team &&
          (enemy.currentHp === undefined || enemy.currentHp > 0) &&
          Math.hypot(enemy.row - targetRow, enemy.col - targetCol) <= 1.55
        ) {
          applyAbilityDamage(enemy, splashDmg, gs, { bypassShields: false });
        }
      });
      resolveDeaths(gs, piece);
    }

    // Defensive strike-back reactions (Counter-Stance & Chi Resonance Ascension)
    const tookDamage = attackWasFatal || (typeof defender.currentHp === "number" && typeof defenderHpBefore === "number" && defender.currentHp < defenderHpBefore);
    if (defender.key === "snowGlacierMonk" && defender.isCounterStance && (piece.currentHp === undefined || piece.currentHp > 0)) {
      const reflectAmt = (defender.isVeteran || defender.isVeteranEnlightenedFocus) ? 2 : 1.5;
      applyAbilityDamage(piece, reflectAmt, gs, { sourcePiece: defender });
      const rootTurns = piece.team === gs.currentTurn ? 2 : 1;
      piece.isRooted = true;
      piece.rootedFor = Math.max(piece.rootedFor || 0, rootTurns);
      flash(`Counter-Stance! ${C.PIECE_TYPES[piece.key]?.name || "Attacker"} took ${reflectAmt} reflected damage & is Rooted!`, "snow", gs);
      emit(gs, {
        type: "ANIMATION",
        name: "CounterReflect",
        pieceId: defender.id,
        attackerId: piece.id,
        sourceR: defender.row,
        sourceC: defender.col,
        targetR: piece.row,
        targetC: piece.col,
        damage: reflectAmt
      });
    }
    if (
      defender.team === "snow" &&
      piece.team !== "snow" &&
      tookDamage &&
      (gs.factionPassives?.snow?.ascension?.chiResonance || gs.factionPassives?.snow?.ascension?.ChiResonance) &&
      (piece.currentHp === undefined || piece.currentHp > 0) &&
      nextRandom(gs) < 0.2
    ) {
      applyAbilityDamage(piece, 1, gs, { sourcePiece: defender });
      flash(`Chi Resonance! Reflected 1 damage to ${C.PIECE_TYPES[piece.key]?.name || "Attacker"}!`, "snow", gs);
      emit(gs, {
        type: "ANIMATION",
        name: "CounterReflect",
        pieceId: defender.id,
        attackerId: piece.id,
        sourceR: defender.row,
        sourceC: defender.col,
        targetR: piece.row,
        targetC: piece.col,
        damage: 1
      });
    }
    if ((gs.pieces || []).some((p) => typeof p.currentHp === "number" && p.currentHp <= 0)) {
      resolveDeaths(gs, defender);
    }

    if (!captureSettled) {
      // Volcanic Slam: Ash melee unit moving >= 2 tiles to attack has 50% chance to Root target (no knockback)
      if (
        piece.team === "ash" &&
        !C.isRangedAttacker(piece) &&
        gs.factionPassives?.ash?.ascension?.VolcanicSlam &&
        (defender.currentHp === undefined || defender.currentHp > 0)
      ) {
        const moveDist = Math.hypot(targetRow - startRow, targetCol - startCol);
        if (moveDist >= 2.0 && nextRandom(gs) < 0.5) {
          applyDebuffToPiece(defender, "ash", { type: "root", duration: 1 }, gs);
          flash(`Volcanic Slam! ${C.PIECE_TYPES[defender.key]?.name || "Enemy"} is Rooted!`, "ash", gs);
        }
      }
      // Heat Wave (Scorch Priest): basic attacks scorch targets (-0.3 Defence for 2 turns, non-stacking)
      if (
        piece.key === "ashScorchPriest" &&
        (defender.currentHp === undefined || defender.currentHp > 0)
      ) {
        gs.debuffs = gs.debuffs || [];
        const existingScorch = gs.debuffs.find(d => d.pieceId === defender.id && d.name === "HeatWaveScorch");
        if (existingScorch) {
          existingScorch.duration = Math.max(existingScorch.duration || 0, 2);
        } else {
          applyDebuffToPiece(defender, "ash", {
            type: "debuffEntry",
            name: "HeatWaveScorch",
            amount: 0.3,
            duration: 2
          }, gs);
        }
      }
      if (
        piece.key === "snowFrostArcher" &&
        (defender.currentHp === undefined || defender.currentHp > 0)
      ) {
        gs.debuffs = gs.debuffs || [];
        const existingChill = gs.debuffs.find(d => d.pieceId === defender.id && d.name === "FreezingGaleChill");
        if (existingChill) {
          existingChill.duration = Math.max(existingChill.duration || 0, 2);
        } else {
          applyDebuffToPiece(defender, "snow", {
            type: "debuffEntry",
            name: "FreezingGaleChill",
            amount: 0.2,
            duration: 2
          }, gs);
        }
      }
      // Biting Crosswind Ascension: Snow ranged attacks (Range >= 2.5) apply -0.2 Agility for 2 turns on hit
      const snowAsc = gs.factionPassives?.snow?.ascension;
      const attackerRange = piece.range ?? C.PIECE_TYPES[piece.key]?.stats?.range ?? 1;
      if (
        piece.team === "snow" &&
        C.isRangedAttacker(piece) &&
        attackerRange >= 2.5 &&
        (snowAsc?.bitingCrosswind || snowAsc?.BitingCrosswind) &&
        (defender.currentHp === undefined || defender.currentHp > 0)
      ) {
        gs.debuffs = gs.debuffs || [];
        const existingCrosswind = gs.debuffs.find(d => d.pieceId === defender.id && d.name === "BitingCrosswindAgi");
        if (existingCrosswind) {
          existingCrosswind.duration = Math.max(existingCrosswind.duration || 0, 2);
        } else {
          applyDebuffToPiece(defender, "snow", {
            type: "debuffEntry",
            name: "BitingCrosswindAgi",
            amount: 0.2,
            duration: 2
          }, gs);
        }
      }
      // Crippling Edge Ascension: Snow melee attacks (Range <= 1.5) apply -0.3 Strength for 1 turn (non-stacking)
      if (
        piece.team === "snow" &&
        !C.isRangedAttacker(piece) &&
        attackerRange <= 1.5 &&
        (snowAsc?.cripplingEdge || snowAsc?.CripplingEdge) &&
        (defender.currentHp === undefined || defender.currentHp > 0)
      ) {
        gs.debuffs = gs.debuffs || [];
        const existingCripple = gs.debuffs.find(d => d.pieceId === defender.id && d.name === "CripplingEdgeStr");
        if (existingCripple) {
          existingCripple.duration = Math.max(existingCripple.duration || 0, 1);
        } else {
          applyDebuffToPiece(defender, "snow", {
            type: "debuffEntry",
            name: "CripplingEdgeStr",
            amount: 0.3,
            duration: 1
          }, gs);
        }
      }
      // Shatterfang (Permafrost Ravager): basic attacks shred 1 Defence for 2 turns (stacks up to -2)
      if (
        piece.key === "snowPermafrostRavager" &&
        (defender.currentHp === undefined || defender.currentHp > 0)
      ) {
        gs.debuffs = gs.debuffs || [];
        const existingShred = gs.debuffs.filter(d => d.pieceId === defender.id && d.name === "ShatterfangDef");
        if (existingShred.length < 2) {
          applyDebuffToPiece(defender, "snow", {
            type: "debuffEntry",
            name: "ShatterfangDef",
            amount: 1,
            duration: 2
          }, gs);
        } else {
          existingShred.forEach(d => { d.duration = 2; });
        }
      }
      // Armor Shred Ascension: Snow melee attacks (Range <= 1.5) apply -0.5 Defence for 1 turn (non-stacking)
      if (
        piece.team === "snow" &&
        !C.isRangedAttacker(piece) &&
        attackerRange <= 1.5 &&
        (snowAsc?.armorShred || snowAsc?.ArmorShred) &&
        (defender.currentHp === undefined || defender.currentHp > 0)
      ) {
        gs.debuffs = gs.debuffs || [];
        const existingArmorShred = gs.debuffs.find(d => d.pieceId === defender.id && d.name === "ArmorShredDef");
        if (existingArmorShred) {
          existingArmorShred.duration = Math.max(existingArmorShred.duration || 0, 1);
        } else {
          applyDebuffToPiece(defender, "snow", {
            type: "debuffEntry",
            name: "ArmorShredDef",
            amount: 0.5,
            duration: 1
          }, gs);
        }
      }
    }
  } else {
    // Empty ground move: ensure target position is not blocked by an impassable obstacle
    const pointToSegDist = (px, py, x1, y1, x2, y2) => {
      const dx = x2 - x1, dy = y2 - y1;
      const lenSq = dx * dx + dy * dy;
      if (lenSq === 0) return Math.hypot(px - x1, py - y1);
      const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
      return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    };
    const segsIntersect = (ax, ay, bx, by, cx, cy, dx, dy) => {
      const ccw = (p1x, p1y, p2x, p2y, p3x, p3y) => (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
      return ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) &&
        ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy);
    };

    const isBlocked = (gs.voidSquares || []).some(v => Math.hypot(v.row - targetRow, v.col - targetCol) < 0.6) ||
      (gs.glacialWalls || []).some(w => {
        if (w.duration !== undefined && w.duration <= 0) return false;
        if (w.type === 'glacialArc' && Array.isArray(w.points) && w.points.length >= 2) {
          for (let i = 0; i < w.points.length - 1; i++) {
            const a = w.points[i], b = w.points[i + 1];
            if (pointToSegDist(targetRow, targetCol, a.row, a.col, b.row, b.col) < 0.45) return true;
            if (segsIntersect(startRow, startCol, targetRow, targetCol, a.row, a.col, b.row, b.col)) return true;
          }
          return false;
        }
        return Math.hypot(w.row - targetRow, w.col - targetCol) < 0.6;
      }) ||
      (gs.specialTerrains || []).some(t => t.type === 'crater' && Math.hypot(t.row - targetRow, t.col - targetCol) < 0.65);
    if (isBlocked) return false;

    if (!isHighwayMove) {
      const los = C.hasLineOfSight(startRow, startCol, targetRow, targetCol, gs, {
        ignoredPieceId: piece.id
      });
      if (!los.hasLos) return false;
    }

    if (!gs.movePulses) gs.movePulses = [];
    gs.movePulses.push({ startRow, startCol, targetRow, targetCol, team: piece.team, life: 1.0 });
    updatePiecePosition(piece, targetRow, targetCol, gs);
  }

  checkSpecialTerrains(piece, piece.row, piece.col, gs);
  consumeCore(piece, piece.row, piece.col, gs);

  if (gs.pendingHitAndRun?.pieceId === piece.id) {
    gs.pendingHitAndRun = null;
    actionTaken();
    return true;
  }

  if (
    defender &&
    piece.key === "snowIcebladeDuelist" &&
    !gs.gameOver &&
    (piece.currentHp === undefined || piece.currentHp > 0)
  ) {
    const maxDist = (piece.isVeteran || piece.isVeteranWintersEdge) ? 1.55 : 1.05;
    const prevPending = gs.pendingHitAndRun;
    gs.pendingHitAndRun = { pieceId: piece.id, team: piece.team, maxDist };
    const repositionMoves = getValidMoves(piece, gs);
    if (repositionMoves.length > 0) {
      gs.selectedPiece = piece;
      setCurrentState(GameState.PIECE_SELECTED, gs);
      emit(gs, { type: "SHOW_ABILITY_PANEL", pieceId: piece.id });
      flash("Hit and Run: Select a highlighted empty square to reposition (or click Duelist to stay).", "snow", gs);
      return false;
    }
    gs.pendingHitAndRun = prevPending || null;
  }

  if (
    ashbladeScoredKill &&
    !gs.gameOver &&
    (piece.currentHp === undefined || piece.currentHp > 0)
  ) {
    const maxDist = (piece.isVeteran || piece.isVeteranExecutionersMomentum) ? 2.55 : 1.55;
    const prevPending = gs.pendingHitAndRun;
    gs.pendingHitAndRun = { pieceId: piece.id, team: piece.team, maxDist };
    const disengageMoves = getValidMoves(piece, gs);
    if (disengageMoves.length > 0) {
      gs.selectedPiece = piece;
      setCurrentState(GameState.PIECE_SELECTED, gs);
      emit(gs, { type: "SHOW_ABILITY_PANEL", pieceId: piece.id });
      flash("Fade Into Ash: Select a highlighted empty square to disengage (or click Ashblade to stay).", "ash", gs);
      return false;
    }
    gs.pendingHitAndRun = prevPending || null;
  }

  actionTaken();
  return true;
}

function paintTerritoryPath(piece, startRow, startCol, endRow, endCol, gs = gameState) {
  ensureSets(gs);
  if (!gs.territoryTrails) gs.territoryTrails = [];
  if (!gs.territoryCaptureTurn) gs.territoryCaptureTurn = {};

  const dist = Math.hypot(endCol - startCol, endRow - startRow);
  const effCtrl = piece ? getEffectiveControl(piece, gs) : 1;
  const radius = Math.max(0.75, effCtrl);
  const team = piece ? piece.team : 'snow';
  const steps = dist === 0 ? 0 : Math.max(1, Math.ceil(dist / 0.5));
  const newPoints = [];

  for (let i = 0; i <= steps; i++) {
    const t = steps === 0 ? 0 : i / steps;
    const r = startRow + (endRow - startRow) * t;
    const c = startCol + (endCol - startCol) * t;

    const isRedundant = gs.territoryTrails.some(oldT => {
      if (oldT.team !== team || oldT.radius < radius) return false;
      const dx = oldT.col - c;
      const dy = oldT.row - r;
      return (dx * dx + dy * dy) < 0.04;
    });

    if (!isRedundant) {
      newPoints.push({
        row: r,
        col: c,
        radius: radius,
        team: team,
        time: Date.now()
      });
    }

    const minR = Math.max(0, Math.floor(r - radius));
    const maxR = Math.min(9, Math.ceil(r + radius));
    const minC = Math.max(0, Math.floor(c - radius));
    const maxC = Math.min(9, Math.ceil(c + radius));

    for (let gr = minR; gr <= maxR; gr++) {
      for (let gc = minC; gc <= maxC; gc++) {
        const dx = gr - r;
        const dy = gc - c;
        if ((dx * dx + dy * dy) <= radius * radius) {
          const pos = `${gr},${gc}`;
          if (team === 'snow') {
            gs.snowTerritory.add(pos);
            gs.ashTerritory.delete(pos);
          } else {
            gs.ashTerritory.add(pos);
            gs.snowTerritory.delete(pos);
          }
          gs.territoryCaptureTurn[pos] = gs.turnCount;
        }
      }
    }
  }

  // Prune overlapping same-team and other-team trail circles for incredible performance!
  if (newPoints.length > 0) {
    const radiusSqOther = radius * radius;
    const radiusSqSame = (radius * 0.5) * (radius * 0.5);
    gs.territoryTrails = gs.territoryTrails.filter(oldT => {
      const radiusSq = oldT.team !== team ? radiusSqOther : radiusSqSame;
      for (let i = 0; i < newPoints.length; i++) {
        const np = newPoints[i];
        const dx = oldT.col - np.col;
        const dy = oldT.row - np.row;
        if ((dx * dx + dy * dy) <= radiusSq) {
          return false;
        }
      }
      return true;
    });
  }

  // Push new points to trails AFTER pruning so they don't self-prune
  gs.territoryTrails.push(...newPoints);

  // Hard cap to prevent runaway array growth causing massive network and render lag
  if (gs.territoryTrails.length > 500) {
    gs.territoryTrails = gs.territoryTrails.slice(-500);
  }
}

function updatePiecePosition(p, r, c, gs = gameState) {
  const startR = p.row;
  const startC = p.col;
  if (Math.hypot(r - startR, c - startC) > 0.05) {
    p.movedThisTurn = true;
  }
  p.row = r;
  p.col = c;
  bumpBoardVersion(gs);
  invalidateStatCache(gs);
  markVoronoiDirty(gs);
  paintTerritoryPath(p, startR, startC, r, c, gs);
}

// ============================================================================
// SYSTEM UTILITIES (Selection, Creation, Turn Management)
// ============================================================================
export function selectPiece(piece, gs = gameState) {
  if (!gs.gameStarted) return false;
  if (
    (!gs.testMode && piece.team !== gs.currentTurn) ||
    isState(GameState.ASCENSION_CHOICE, gs)
  )
    return;
  if (gs.testMode && piece.team !== gs.currentTurn) {
    gs.currentTurn = piece.team;
  }
  gs.selectedPiece = piece;
  gs.invalidAbilityAttempts = 0;
  setCurrentState(GameState.PIECE_SELECTED, gs);
  emit(gs, { type: "SHOW_ABILITY_PANEL", pieceId: piece.id });
}

export function deselectPiece(gs = gameState) {
  if (gs.selectedPiece) emit(gs, { type: "HIDE_ABILITY_PANEL" });
  gs.selectedPiece = null;
  gs.abilityContext = null;
  gs.invalidAbilityAttempts = 0;
  setCurrentState(GameState.AWAITING_PIECE_SELECTION, gs);
}

export function createPiece(r, c, key, team, gs = gameState) {
  const properties = C.PIECE_TYPES[key] || {};
  const stats = properties.stats || { hp: 5, def: 1, strength: 2, range: 1, agility: 2 };
  let ability;
  if (properties.ability?.name) {
    const abilityKey = properties.ability.key || properties.ability.name;
    if (abilityKey === "Siphon")
      ability = { ...properties.ability, key: abilityKey, cooldown: 0 };
    else {
      const baseAbility = C.ABILITIES[abilityKey] || {};
      ability = {
        ...properties.ability,
        ...baseAbility,
        key: abilityKey,
        cooldown: 0
      };
    }
  }
  const veteranAbility = properties.veteranAbility || {};
  const pieceId = (gs && gs.pieceIdCounter !== undefined) ? gs.pieceIdCounter++ : (gameState.pieceIdCounter !== undefined ? gameState.pieceIdCounter++ : 0);
  const piece = {
    id: pieceId,
    team,
    name: properties.name || key,
    row: r,
    col: c,
    key,
    maxHp: stats.hp,
    currentHp: stats.hp,
    def: stats.def,
    strength: stats.strength,
    range: stats.range,
    agility: stats.agility,
    control: stats.control || 0.1,
    ability: ability ? { ...ability } : undefined,
    veteranAbility: { ...veteranAbility },
    boosts: properties.boosts || {},
    shrineBoost: 0,
    anchorBoost: 0,
    isPhasing: false,
    isTrapped: false,
    isSteadfast: false,
    hasPermanentSteadfast: false,
    hasPriestsWard: false,
    isRampaging: false,
    isAcrobat: false,
    isElementalHarmony: false,
    isVeteran: false,
    vanquishes: 0,
    secondaryAbilityKey: veteranAbility.key || null,
    secondaryAbilityCooldown: 0,
    isVeteranWispEnhancement: false
  };
  return piece;
}


export function despawnPiece(piece, gs = gameState) {
  if (!piece || piece.key !== "snowIceWisp") return;
  handlePieceCapture(piece, null, gs);
  flash("The Ice Wisp dissipates.", "snow", gs);
  deselectPiece(gs);
  updateBoardMap(gs);
  checkTerritoryThresholds(gs);
}

export function promoteToVeteran(piece, gs = gameState) {
  if (
    piece.isVeteran ||
    piece.key.includes("Tyrant") ||
    piece.key.includes("Lord") ||
    piece.key.includes("Wisp")
  )
    return false;
  piece.isVeteran = true;
  const vetAb = C.PIECE_TYPES[piece.key]?.veteranAbility;
  if (vetAb?.isPermanentUpgrade) {
    switch (vetAb.key) {
      case "WispEnhancement":
        piece.isVeteranWispEnhancement = true;
        (gs.pieces || []).forEach((w) => {
          if (w.key === "snowIceWisp" && w.team === piece.team && (w.currentHp === undefined || w.currentHp > 0)) {
            w.maxHp = (w.maxHp || 2) + 1;
            w.currentHp = (w.currentHp || 2) + 1;
            w.def = (w.def ?? 1) + 1;
            w.strength = Math.max(w.strength || 0, 1);
          }
        });
        break;
      case "SoulAnchor":
        piece.isVeteranSoulAnchor = true;
        break;
      case "RelentlessHarvest":
        piece.isVeteranRelentlessHarvest = true;
        break;
      case "VolcanicBastion":
        piece.isVeteranVolcanicBastion = true;
        break;
      case "GlacialFortress":
        if (piece.ability) piece.ability.isVeteranFortress = true;
        break;
      case "EyeOfTheBlizzard":
        piece.isVeteranEyeOfTheBlizzard = true;
        break;
      case "HeartOfTheInferno":
        piece.isVeteranHeartOfTheInferno = true;
        break;
      case "PermafrostPlating":
        piece.isVeteranPermafrostPlating = true;
        break;
      case "ExecutionersChill":
        piece.isVeteranExecutionersChill = true;
        break;
      case "WintersEdge":
        piece.isVeteranWintersEdge = true;
        break;
      case "BloodlustFrenzy":
        piece.isVeteranBloodlustFrenzy = true;
        break;
      case "EnlightenedFocus":
        piece.isVeteranEnlightenedFocus = true;
        break;
    }
  }
  if (piece.secondaryAbilityKey && vetAb && vetAb.cooldown)
    piece.secondaryAbilityCooldown = vetAb.cooldown;
  flash(
    `${C.PIECE_TYPES[piece.key].name} becomes a Veteran!`,
    piece.team,
    gs
  );
  return true;
}

// (Ultimate functions removed — leaders use standard ability system)

// ============================================================================
// SHRINE, ASCENSION & SACRIFICE
// ============================================================================
function handleShrineCapture(piece, defender, gs = gameState) {
  if (defender.key === "snowIceWisp") return;
  if (piece.shrineBoost === 0)
    piece.shrineBoost = C.ABILITY_VALUES.Shrine.powerBoost;
  if (!gs.shrineIsOverloaded) {
    if (
      ++gs.shrineChargeLevel >= C.ABILITY_VALUES.Shrine.overloadCharges
    ) {
      gs.shrineIsOverloaded = true;
      emit(gs, { type: "ANIMATION", name: "ShrineOverload" });
    }
  }
}

export function checkAscensionReady(gs = gameState) {
  if (!gs || !gs.pendingAscension) return false;

  // Return true ONLY if an ascension is pending and hasn't been chosen yet
  const isChosen = gs.factionPassives[gs.pendingAscension.team].ascension.isChosen;
  return !isChosen;
}

export function executeSacrifice(piece, gs = gameState) {
  if (
    !piece ||
    !piece.isTrapped ||
    gs.factionPassives[piece.team].ascension.isChosen
  )
    return false;
  if (piece.key === "snowFrostLord" || piece.key === "ashAshTyrant" || piece.key === "snowIceWisp") {
    return false;
  }
  flash(
    `Sacrificing ${C.PIECE_TYPES[piece.key].name} for Ascension!`,
    piece.team,
    gs
  );
  piece.isTrapped = false;
  deselectPiece(gs);
  gs.shrineIsOverloaded = false;
  gs.pendingAscension = {
    team: piece.team,
    sacrificedPieceId: piece.id,
    sacrificedPieceKey: piece.key
  };
  setCurrentState(GameState.ASCENSION_CHOICE, gs);
  emit(gs, { type: "SHOW_ASCENSION_POPUP" });
  return true;
}

export function executeAscensionChoice(choice, gs = gameState) {
  if (
    !gs.pendingAscension ||
    gs.factionPassives[gs.pendingAscension.team].ascension
      .isChosen
  )
    return false;
  const { team, sacrificedPieceId } = gs.pendingAscension;
  const result = _executeAscensionLogic(gs, choice);
  if (result) {
    const p = gs.pieces.find(x => x.id === sacrificedPieceId);
    handlePieceCapture(p, null, gs);
    resetShrine(gs);
    flash(
      `The ${team.toUpperCase()} faction gains Ascension!`,
      team,
      gs
    );
    bumpBoardVersion(gs);
    invalidateStatCache(gs);
    markVoronoiDirty(gs);
    updateVoronoiState(gs, true);
    updateBoardMap(gs);
    setCurrentState(GameState.AWAITING_PIECE_SELECTION, gs);
    emit(gs, { type: "HIDE_ABILITY_PANEL" });
    emit(gs, { type: "HIDE_ASCENSION_POPUP" });
    return true;
  }
  return false;
}

export function cancelAscensionChoice(gs = gameState) {
  if (!isState(GameState.ASCENSION_CHOICE, gs) || !gs.pendingAscension)
    return false;
  const pending = gs.pendingAscension;
  const piece = gs.pieces.find(
    (p) => p.id === pending.sacrificedPieceId
  );
  if (piece) {
    piece.isTrapped = true;
    gs.trappedPiece = piece.id;
    gs.shrineIsOverloaded = true;
    flash(
      `Ascension canceled. ${C.PIECE_TYPES[piece.key].name} remains trapped.`,
      pending.team,
      gs
    );
  }
  gs.pendingAscension = null;
  setCurrentState(GameState.AWAITING_PIECE_SELECTION, gs);
  emit(gs, { type: "HIDE_ABILITY_PANEL" });
  emit(gs, { type: "HIDE_ASCENSION_POPUP" });
  return true;
}

export function executeRelease(piece, gs = gameState) {
  if (!piece || !piece.isTrapped) return false;
  flash(
    `The ${C.PIECE_TYPES[piece.key].name} is released!`,
    piece.team,
    gs
  );
  piece.hp = Math.max(1, (piece.hp ?? 1) - 2);
  piece.strength = Math.max(0.5, (piece.strength ?? 0.5) - 1);
  piece.isRooted = true;
  piece.rootedFor = 3;
  piece.isTrapped = false;
  resetShrine(gs);
  deselectPiece(gs);
  updateBoardMap(gs);
  return true;
}

function applySacrificeBuff(team, gs = gameState) {
  const buffKey = team === "snow" ? "HoarfrostArmaments" : "InnerFurnace";
  const buff = C.ABILITY_VALUES[buffKey];
  gs.pieces.forEach((fp) => {
    if (fp.team === team)
      gs.temporaryBoosts.push({
        pieceId: fp.id,
        amount: buff.powerBoost,
        duration: buff.duration,
        name: buffKey
      });
  });
  flash(
    `The ${team === "snow" ? "Frost" : "Ash"
    } faction is empowered by ${buffKey}!`,
    team,
    gs
  );
}

function resetShrine(gs = gameState) {
  gs.shrineChargeLevel = 0;
  gs.shrineIsOverloaded = false;
  gs.trappedPiece = null;
  emit(gs, { type: "ANIMATION", name: "UpdateShrine", level: 0 });
}

export function consumeCore(piece, r, c, gs = gameState) {
  if (!gs || !gs.elementalCores) return;
  const coreIndex = gs.elementalCores.findIndex(
    (ec) => ec.row === r && ec.col === c
  );
  if (coreIndex === -1) return;
  const core = gs.elementalCores[coreIndex];
  gs.elementalCores.splice(coreIndex, 1);
  let msg = "";

  if (core.type === "ruby") {
    piece.rubyCores = piece.rubyCores || 0;
    if (piece.rubyCores < 2) {
      piece.strength = (piece.strength ?? 1) + 1;
      piece.rubyCores++;
      msg = `${C.PIECE_TYPES[piece.key].name} gained +1 Permanent Strength!`;
    } else {
      if (!gs.temporaryBoosts) gs.temporaryBoosts = [];
      gs.temporaryBoosts.push({
        pieceId: piece.id,
        amount: 1,
        duration: 2,
        name: "RubySurge"
      });
      msg = `${C.PIECE_TYPES[piece.key].name} gained +1 Power for 2 turns!`;
    }
  } else if (core.type === "topaz") {
    if (!piece.isVeteran && !isLeader(piece)) {
      promoteToVeteran(piece, gs);
      msg = `${C.PIECE_TYPES[piece.key].name} awakened as a Veteran!`;
    } else {
      const territory =
        piece.team === "snow" ? gs.snowTerritory : gs.ashTerritory;
      const oppTerritory =
        piece.team === "snow" ? gs.ashTerritory : gs.snowTerritory;
      const dirs = [
        [0, 1],
        [1, 0],
        [0, -1],
        [-1, 0],
        [1, 1],
        [-1, -1],
        [1, -1],
        [-1, 1]
      ];
      dirs.forEach(([dr, dc]) => {
        const nr = r + dr,
          nc = c + dc;
        if (
          nr >= 0 &&
          nr < C.ROWS &&
          nc >= 0 &&
          nc < C.COLS &&
          !(gs.voidSquares || []).some((v) => v.row === nr && v.col === nc)
        ) {
          if (territory) territory.add(`${nr},${nc}`);
          if (oppTerritory) oppTerritory.delete(`${nr},${nc}`);
          if (gs.territoryCaptureTurn) gs.territoryCaptureTurn[`${nr},${nc}`] = gs.turnCount;
        }
      });
      msg = `${C.PIECE_TYPES[piece.key].name} triggers a Territorial Burst!`;
    }
  } else if (core.type === "emerald") {
    if (!piece.hasPermanentAegis) {
      piece.hasPermanentAegis = true;
      msg = `${C.PIECE_TYPES[piece.key].name} gains Permanent Aegis!`;
    } else {
      if (!gs.temporaryBoosts) gs.temporaryBoosts = [];
      gs.temporaryBoosts.push({
        pieceId: piece.id,
        amount: 1,
        duration: 3,
        name: "AegisDefense",
        defensiveOnly: true
      });
      msg = `${C.PIECE_TYPES[piece.key].name} gains +1 Defense for 3 turns!`;
    }
  } else if (core.type === "sapphire") {
    piece.cooldownReduction = piece.cooldownReduction || 0;
    if (piece.cooldownReduction === 0) {
      piece.cooldownReduction = 1;
      if (piece.ability && piece.ability.cooldown > 0)
        piece.ability.cooldown = 0;
      if (piece.secondaryAbilityCooldown > 0)
        piece.secondaryAbilityCooldown = 0;
      msg = `${C.PIECE_TYPES[piece.key].name} is Overclocked!`;
    } else {
      (gs.pieces || []).forEach((p) => {
        if (p.team === piece.team) {
          if (p.ability && p.ability.cooldown > 0) p.ability.cooldown--;
          if (p.secondaryAbilityCooldown > 0) p.secondaryAbilityCooldown--;
        }
      });
      msg = `Global Sync! Faction cooldowns reduced!`;
    }
  }
  flash(msg, piece.team, gs);
}

// ============================================================================
// TURN MANAGEMENT & GAME LOOP
// ============================================================================
function syncRootedFlag(p) {
  if (!p) return;
  p.rootedFor = Math.max(0, Number(p.rootedFor) || 0);
  p.isRooted = p.rootedFor > 0;
}

export function cancelHitAndRun(gs = gameState) {
  if (!gs || !gs.pendingHitAndRun) return false;
  gs.pendingHitAndRun = null;
  gs.lastMoveIndicator = gs.selectedPiece
    ? { row: gs.selectedPiece.row, col: gs.selectedPiece.col, life: 1.0 }
    : gs.lastMoveIndicator;
  deselectPiece(gs);
  updateBoardMap(gs);
  checkTerritoryThresholds(gs);
  return true;
}

function startOfTurnUpkeep(team, gs = gameState) {
  if (!gs || !gs.pieces) return;
  gs.pieces.forEach((p) => {
    syncRootedFlag(p);
    if (p.isSteadfast && !p.hasPermanentSteadfast && !p.isCounterStance) {
      p.isSteadfast = false;
    }
    if (p.team === team) {
      p.isEntrenched = false;
      p.movedThisTurn = false;
      p.attackedThisTurn = false;
    }
  });

  // Ash Clone autonomous march (1 tile toward nearest living enemy at start of Ash turn)
  const expiredCloneIds = new Set();
  gs.pieces.forEach((p) => {
    if (!p || p.key !== "ashAshClone" || p.team !== team) return;
    if (typeof p.currentHp === "number" && p.currentHp <= 0) return;
    if (typeof p.cloneTurns === "number") {
      p.cloneTurns -= 1;
      if (p.cloneTurns <= 0) {
        expiredCloneIds.add(p.id);
        const owner = gs.pieces.find((u) => u && u.id === p.cloneOwnerId);
        if (owner?.ability?.key === "ShadowProjection") {
          owner.ability.cooldown = 4;
        }
        return;
      }
    }
    const enemies = gs.pieces.filter(
      (e) => e && e.team !== p.team && (e.currentHp === undefined || e.currentHp > 0)
    );
    if (enemies.length === 0) return;
    let nearest = enemies[0];
    let bestD = Math.hypot(nearest.row - p.row, nearest.col - p.col);
    for (let i = 1; i < enemies.length; i++) {
      const d = Math.hypot(enemies[i].row - p.row, enemies[i].col - p.col);
      if (d < bestD) {
        bestD = d;
        nearest = enemies[i];
      }
    }
    const stepR = p.row + Math.sign(nearest.row - p.row);
    const stepC = p.col + Math.sign(nearest.col - p.col);
    const rows = gs.boardRows || 10;
    const cols = gs.boardCols || 10;
    const occupied = gs.pieces.some(
      (u) => u && u.id !== p.id && Math.round(u.row) === stepR && Math.round(u.col) === stepC && (u.currentHp === undefined || u.currentHp > 0)
    );
    if (stepR >= 0 && stepR < rows && stepC >= 0 && stepC < cols && !occupied) {
      updatePiecePosition(p, stepR, stepC, gs);
    }
    // Tag-burn: if Clone is now adjacent to nearest enemy, deal tagBurnDamage
    if (Math.hypot(nearest.row - p.row, nearest.col - p.col) <= 1.55) {
      const tagDmg = p.tagBurnDamage ?? 0.5;
      applyAbilityDamage(nearest, tagDmg, gs, { bypassShields: false });
      flash(`Ash Clone tags ${C.PIECE_TYPES[nearest.key]?.name || 'Enemy'} for ${tagDmg} burn damage!`, p.team, gs);
    }
  });
  if (expiredCloneIds.size > 0) {
    gs.pieces = gs.pieces.filter((p) => p && !expiredCloneIds.has(p.id));
  }
}

function endOfTurnUpkeep(gs = gameState) {
  if (!gs || !gs.pieces) return;
  if (gs.pendingHitAndRun?.team === gs.currentTurn) {
    gs.pendingHitAndRun = null;
  }
  gs.pieces.forEach((p) => {
    // Clear transient visual flags every end-of-turn
    p.isPhasing = false;
    if (p.team === gs.currentTurn) {
      p.innerChillActive = !p.movedThisTurn;
      if (p.key === "ashFurnaceGolem" && !p.attackedThisTurn) {
        const hasNearbyEnemy = (gs.pieces || []).some(
          (e) =>
            e &&
            e.team !== p.team &&
            (e.currentHp === undefined || e.currentHp > 0) &&
            Math.hypot(e.row - p.row, e.col - p.col) <= 3.1
        );
        if (hasNearbyEnemy) {
          const maxHeat = (p.isVeteran || p.isVeteranPressurizedCore) ? 4 : 3;
          p.heat = Math.min(maxHeat, (p.heat || 0) + 1);
        }
      }
      if (p.key === "ashBloodWing" && !p.attackedThisTurn) {
        p.coiledCharges = Math.min(2, (p.coiledCharges || 0) + 1);
      }
      p.turnsOutOfCombat = (p.turnsOutOfCombat || 0) + 1;
      if (p.stuck > 0) p.stuck--;
      if (p.overloadBoost?.duration > 0) p.overloadBoost.duration--;
      if (p.rootedFor > 0) p.rootedFor--;
      // Active duration is tracked separately from the cooldown timer.
      if (p.helpFromAboveActiveTurns > 0) {
        p.helpFromAboveActiveTurns--;
        if (p.helpFromAboveActiveTurns <= 0) {
          p.hasHelpFromAboveActive = false;
          emit(gs, {
            type: 'ANIMATION',
            name: 'ShieldBreak',
            pieceId: p.id,
            r: p.row,
            c: p.col,
            faction: 'snow'
          });
        }
      }
      if (p.deathMeteorInvincibilityTurns > 0) {
        p.deathMeteorInvincibilityTurns--;
        if (p.deathMeteorInvincibilityTurns <= 0) {
          p.hasDeathMeteorInvincibility = false;
          emit(gs, {
            type: 'ANIMATION',
            name: 'ShieldBreak',
            pieceId: p.id,
            r: p.row,
            c: p.col,
            faction: 'ash'
          });
        }
      }
      // Ability cooldowns and durations decrement only on the piece's team's turn
      if (p.deathMeteorCooldown > 0) p.deathMeteorCooldown--;
      if (p.helpFromAboveCooldown > 0) p.helpFromAboveCooldown--;
      if (p.secondaryAbilityCooldown > 0) p.secondaryAbilityCooldown--;
      if (p.ability && p.ability.cooldown > 0) p.ability.cooldown--;
      if (p.ability && p.ability.active && p.ability.duration > 0) {
        p.ability.duration--;
        if (p.ability.duration <= 0) p.ability.active = false;
      }
    }
  });

  // Synchronize boolean state to the numeric duration for all pieces. This avoids
  // cases where UI/logic disagree about whether a piece is rooted after a turn flip.
  gs.pieces.forEach((p) => {
    syncRootedFlag(p);
  });

  const aliveIds = new Set(gs.pieces.map((p) => p.id));

  // Spawn magma shards when ObsidianPillarShield expires
  if (gs.shields) {
    gs.shields.forEach((s) => {
      if (s.name === 'ObsidianPillarShield') {
        const pId = s.pieceId;
        const p = gs.pieces.find((piece) => piece.id === pId);
        if (p && p.team === gs.currentTurn) {
          if (s.duration - 1 <= 0) {
            gs.specialTerrains = gs.specialTerrains || [];
            gs.specialTerrains.push({
              row: p.row,
              col: p.col,
              type: 'magmaShards',
              duration: 2,
              age: 0
            });
          }
        }
      }
    });
  }

  const filterByTurn = (arr, keepPermanent = false) =>
    (arr || []).filter((item) => {
      const pId = item.pieceId !== undefined ? item.pieceId : item.targetId;
      const p = gs.pieces.find((piece) => piece.id === pId);
      if (keepPermanent && item.permanent) {
        return aliveIds.has(pId);
      }
      if (p && p.team === gs.currentTurn) item.duration--;
      return item.duration > 0 && aliveIds.has(pId);
    });

  gs.temporaryBoosts = filterByTurn(gs.temporaryBoosts);
  gs.debuffs = filterByTurn(gs.debuffs);
  gs.markedPieces = filterByTurn(gs.markedPieces);
  gs.shields = filterByTurn(gs.shields, true);

  // Frost Archer Passive (Freezing Gale): Enemies ending their turn adjacent (Range <= 1.5) lose 0.3 Agility
  const liveFrostArchers = (gs.pieces || []).filter(
    (sf) => sf && sf.key === "snowFrostArcher" && !sf.isTrapped && (sf.currentHp === undefined || sf.currentHp > 0)
  );
  if (liveFrostArchers.length > 0) {
    for (const p of gs.pieces) {
      if (!p || p.team !== gs.currentTurn || p.team === "snow") continue;
      if (typeof p.currentHp === "number" && p.currentHp <= 0) continue;
      const adjFreeze = liveFrostArchers.some((sf) => Math.hypot(p.row - sf.row, p.col - sf.col) <= 1.55);
      if (adjFreeze) {
        gs.debuffs = gs.debuffs || [];
        const existingAura = gs.debuffs.find((d) => d.pieceId === p.id && d.name === "FreezingGaleAura");
        if (existingAura) {
          existingAura.duration = Math.max(existingAura.duration || 0, 2);
        } else {
          applyDebuffToPiece(p, "snow", {
            type: "debuffEntry",
            name: "FreezingGaleAura",
            amount: 0.3,
            duration: 2
          }, gs);
        }
      }
    }
  }

  // Scorch Priest Passive (Heat Wave): Enemies ending their turn adjacent (Range <= 1.5) take 0.5 unavoidable burn (1.0 Veteran)
  const liveScorchPriests = (gs.pieces || []).filter(
    (sp) => sp && sp.key === "ashScorchPriest" && !sp.isTrapped && (sp.currentHp === undefined || sp.currentHp > 0)
  );
  if (liveScorchPriests.length > 0) {
    let anyKilled = false;
    for (const p of gs.pieces) {
      if (!p || p.team !== gs.currentTurn || p.team === "ash") continue;
      if (typeof p.currentHp === "number" && p.currentHp <= 0) continue;
      const nearbyPriests = liveScorchPriests.filter((sp) => Math.hypot(p.row - sp.row, p.col - sp.col) <= 1.55);
      if (nearbyPriests.length > 0) {
        const hasVetPriest = nearbyPriests.some((sp) => sp.isVeteran || sp.isVeteranHeartOfTheInferno);
        const burnDmg = hasVetPriest ? 1.0 : 0.5;
        if (typeof p.currentHp === "number") {
          p.currentHp = Math.max(0, Math.round((p.currentHp - burnDmg) * 10) / 10);
          if (p.currentHp <= 0) anyKilled = true;
        }
        emit(gs, { type: "ANIMATION", name: "HeatWaveBurn", targetR: p.row, targetC: p.col, damage: burnDmg });
      }
    }
    if (anyKilled) {
      resolveDeaths(gs, null);
    }
  }

  // Out-of-combat shield regeneration for Crystalline Armor (3 turns) & Obsidian Bulwark (2 turns)
  if (gs.factionPassives?.snow?.ascension?.CrystallineArmor) {
    const hasActive = (gs.shields || []).some((s) => s.name === "CrystallineArmorShield" && s.hp > 0);
    if (!hasActive) {
      const holder = ensureCrystallineArmorHolder(gs, null, { grantIfMissing: false });
      if (holder && holder.team === gs.currentTurn && (holder.turnsOutOfCombat || 0) >= 3) {
        gs.shields = gs.shields || [];
        gs.shields.push({
          pieceId: holder.id,
          name: "CrystallineArmorShield",
          hp: 2,
          maxHp: 2,
          duration: 999,
          permanent: true,
          regenCooldown: 3
        });
      }
    }
  }
  if (gs.factionPassives?.ash?.ascension?.ObsidianBulwark) {
    const hasActive = (gs.shields || []).some((s) => s.name === "ObsidianBulwarkShield" && s.hp > 0);
    if (!hasActive) {
      const holder = ensureObsidianBulwarkHolder(gs, null, { grantIfMissing: false });
      if (holder && holder.team === gs.currentTurn && (holder.turnsOutOfCombat || 0) >= 2) {
        gs.shields = gs.shields || [];
        gs.shields.push({
          pieceId: holder.id,
          name: "ObsidianBulwarkShield",
          hp: 1,
          maxHp: 1,
          duration: 999,
          permanent: true,
          regenCooldown: 2,
          onBreak: "magmaShards"
        });
      }
    }
  }

  if (gs.glacialWalls) {
    gs.glacialWalls = gs.glacialWalls.filter((w) => {
      w.duration -= 1;
      if (w.duration <= 0) {
        emit(gs, {
          type: "ANIMATION",
          name: "WallShatter",
          r: w.row,
          c: w.col,
          wallType: w.type,
          points: w.points || null
        });
        if (w.type === 'obsidianPillar') {
          gs.specialTerrains = gs.specialTerrains || [];
          gs.specialTerrains.push({
            row: w.row,
            col: w.col,
            type: 'magmaShards',
            duration: 2,
            age: 0
          });
        }
        return false;
      }
      return true;
    });
  }
  if (gs.unstableGrounds) {
    gs.unstableGrounds = gs.unstableGrounds.filter((g) => {
      g.duration -= 1;
      return g.duration > 0;
    });
  }
  if (gs.specialTerrains) {
    gs.specialTerrains = gs.specialTerrains.filter((t) => {
      if (t.age !== undefined) t.age += 1;
      if (t.type === 'crater') return true; // Impassable crater stays forever!
      if (t.duration === 99) return true;
      t.duration -= 1;
      return t.duration > 0;
    });
  }
  if (gs.deathMeteors) {
    gs.deathMeteors = gs.deathMeteors.filter((m) => {
      m.duration = (m.duration === undefined) ? 6 : m.duration - 1;
      return m.duration > 0;
    });
  }
  if (gs.blizzardStorms) {
    const healedThisTurn = new Set();
    gs.blizzardStorms = gs.blizzardStorms.filter((s) => {
      s.duration -= 1;
      // Apply healing only on the caster's turn
      if (s.duration > 0 && gs.currentTurn === s.team) {
        gs.pieces.forEach(p => {
          if (p.team === s.team && p.currentHp > 0 && !healedThisTurn.has(p.id)) {
            const dist = Math.hypot(p.row - s.r, p.col - s.c);
            if (dist <= s.radius + 0.5) {
              const maxHp = p.maxHp || C.PIECE_TYPES[p.key]?.stats?.hp || 5;
              if (p.currentHp < maxHp) {
                const prevHp = p.currentHp;
                p.currentHp = Math.min(maxHp, Math.round((p.currentHp + (C.ABILITY_VALUES.AColdFarewell?.heal || 1)) * 10) / 10);
                if (p.currentHp > prevHp) {
                  healedThisTurn.add(p.id);
                  flash(`${C.PIECE_TYPES[p.key]?.name} healed by Blizzard Storm!`, p.team, gs);
                }
              }
            }
          }
        });
      }
      return s.duration > 0;
    });
  }

  if (gs.spikeRains) {
    gs.spikeRains = gs.spikeRains.filter((s) => {
      if (gs.currentTurn === s.team) {
        s.duration -= 1;
        if (s.duration > 0) {
          const creator = gs.pieces.find(c => c.id === s.creatorId) || { id: 'spike', team: s.team };
          gs.pieces.forEach(p => {
            if (C.cellIntersectsCircle(p.row, p.col, s.r, s.c, s.radius)) {
              if (p.team !== s.team) {
                const { actualDmg } = applyAbilityDamage(p, s.damage, gs);
                if (creator.id !== 'spike' && actualDmg > 0) {
                  creator.damageDealt = (creator.damageDealt || 0) + actualDmg;
                  if (!creator.isVeteran && creator.damageDealt >= (creator.maxHp || 5)) creator.readyForVeteranPromotion = true;
                }
              } else {
                p.currentHp = Math.min(p.maxHp || 5, Math.round((p.currentHp + s.heal) * 10) / 10);
              }
            }
          });
          resolveDeaths(gs, creator);
        }
      }
      return s.duration > 0;
    });
  }

  if (gs.glacialFractureZones) {
    gs.glacialFractureZones = gs.glacialFractureZones.filter((z) => {
      if (gs.currentTurn === z.team) {
        z.duration -= 1;
        if (z.duration > 0) {
          const creator = gs.pieces.find(c => c.id === z.creatorId) || { id: 'fracture', team: z.team, name: 'Glacial Fracture' };
          gs.pieces.forEach((p) => {
            if (p.team !== z.team && p.currentHp > 0 && Math.hypot(p.row - z.r, p.col - z.c) <= z.radius + 0.45) {
              applyAbilityDamage(p, z.damage, gs);
            }
          });
          resolveDeaths(gs, creator);
        }
      }
      return z.duration > 0;
    });
  }

  if (gs.reignOfFires) {
    gs.reignOfFires = gs.reignOfFires.filter((r) => {
      r.duration -= 1;
      return r.duration > 0;
    });
  }

  if (gs.frostfallBlessings) {
    gs.frostfallBlessings = gs.frostfallBlessings.filter((s) => {
      if (gs.currentTurn === s.team) {
        s.duration -= 1;
        if (s.duration > 0) {
          const creator = gs.pieces.find(c => c.id === s.creatorId) || { id: 'frost', team: s.team };
          gs.pieces.forEach(p => {
            if (C.cellIntersectsCircle(p.row, p.col, s.r, s.c, s.radius)) {
              if (p.team !== s.team) {
                const { actualDmg } = applyAbilityDamage(p, s.damage, gs);
                if (creator.id !== 'frost' && actualDmg > 0) {
                  creator.damageDealt = (creator.damageDealt || 0) + actualDmg;
                  if (!creator.isVeteran && creator.damageDealt >= (creator.maxHp || 5)) creator.readyForVeteranPromotion = true;
                }
              } else {
                // Leaders cannot heal from Frostfall Blessing
                if (!isLeader(p)) {
                  p.currentHp = Math.min(p.maxHp || 5, Math.round((p.currentHp + s.heal) * 10) / 10);
                }
              }
            }
          });
          resolveDeaths(gs, creator);
        }
      }
      return s.duration > 0;
    });
  }

  if (gs.fateLinks) {
    gs.fateLinks = gs.fateLinks.filter((fl) => {
      // Decrement duration only on the caster's faction turn so it lasts the full intended rounds
      const sourcePiece = gs.pieces.find(p => p.id === fl.sourceId);
      if (!sourcePiece?.team || gs.currentTurn === sourcePiece.team) {
        fl.duration -= 1;
      }
      return fl.duration > 0;
    });
  }

  if (gs.TheReapersTolls) {
    gs.TheReapersTolls = gs.TheReapersTolls.filter((mg) => {
      const harvester = gs.pieces.find(p => p.id === mg.harvesterId);
      // Decrement duration only on harvester's team turn
      if (!harvester?.team || gs.currentTurn === harvester.team) {
        mg.duration -= 1;
      }
      if (mg.duration <= 0) {
        // AshesToAshes passive: revert stats, then 30% chance to shatter for 1 damage
        const target = gs.pieces.find(p => p.id === mg.targetId);
        const harvester = gs.pieces.find(p => p.id === mg.harvesterId);
        // Revert stat steal
        if (target) {
          target.def = (target.def || 0) + (mg.defStolen || 0);
          target.agility = (target.agility || 1) + (mg.agiStolen || 0);
        }
        if (harvester) {
          harvester.def = Math.max(0, (harvester.def || 0) - (mg.defStolen || 0));
          harvester.agility = Math.max(0.1, (harvester.agility || 1) - (mg.agiStolen || 0));
        }
        // AshesToAshes shatter (30% base, 40% when Ash Reaper is Veteran)
        const shatterChance = (harvester?.isVeteran || harvester?.isVeteranRelentlessHarvest) ? 0.4 : 0.3;
        if (target && nextRandom(gs) < shatterChance) {
          applyAbilityDamage(target, 1, gs, { bypassShields: true });
          flash(`AshesToAshes! ${C.PIECE_TYPES[target.key]?.name || 'Unit'} shatters for 1 damage!`, 'ash', gs);
          emit(gs, { type: "ANIMATION", name: "AshesToAshesDamage", pieceId: target.id, r: target.row, c: target.col });
          resolveDeaths(gs, harvester);
        } else if (target || harvester) {
          emit(gs, { type: "ANIMATION", name: "AshesToAshesNormal", pieceId: target?.id || harvester?.id });
        }
        return false; // expire
      }
      return true;
    });
  }

  // Tick and revert Iceblade Duelist Shatterstrike Strength steals
  if (gs.shatterstrikeSteals && gs.shatterstrikeSteals.length > 0) {
    gs.shatterstrikeSteals = gs.shatterstrikeSteals.filter((st) => {
      if (!st) return false;
      const caster = gs.pieces.find((p) => p.id === st.casterId);
      const target = gs.pieces.find((p) => p.id === st.targetId);
      const ownerTeam = st.ownerTeam || caster?.team || "snow";
      if (gs.currentTurn === ownerTeam) {
        st.duration = (st.duration || 0) - 1;
      }
      if (!caster || caster.currentHp <= 0 || st.duration <= 0) {
        if (target && (target.currentHp === undefined || target.currentHp > 0)) {
          const restoreAmt = st.targetLoss ?? st.amount ?? 0.5;
          target.strength = Math.round(((target.strength ?? 1) + restoreAmt) * 10) / 10;
        }
        if (caster && (caster.currentHp === undefined || caster.currentHp > 0)) {
          const loseAmt = st.casterGain ?? st.amount ?? 0.5;
          caster.strength = Math.max(0.5, Math.round(((caster.strength ?? 2.5) - loseAmt) * 10) / 10);
        }
        return false;
      }
      return true;
    });
  }

  // Process any ability-triggered deaths queued this turn (skip if lethal passive already saved the target)
  if (gs.pendingCaptures && gs.pendingCaptures.length > 0) {
    gs.pendingCaptures.forEach(({ capturedId, attackerId }) => {
      const captured = gs.pieces.find(p => p.id === capturedId);
      const attacker = gs.pieces.find(p => p.id === attackerId);
      if (captured && (typeof captured.currentHp === "number" && captured.currentHp <= 0)) {
        resolveDeaths(gs, attacker);
      }
    });
    gs.pendingCaptures = [];
  }
}

export function switchTurn(gs = gameState) {
  const prevPieces = gs?.pieces || [];
  let prevState = (gs?.debuffs?.length || 0) + (gs?.temporaryBoosts?.length || 0) * 13 + (gs?.territoryTrails?.length || 0) * 97 + prevPieces.length * 1009;
  for (let i = 0; i < prevPieces.length; i++) {
    const p = prevPieces[i];
    if (p) prevState = (prevState * 31 + (p.stuck || 0) + (p.isTrapped ? 8 : 0) + (p.isVeteran ? 16 : 0) + (p.heat || 0) * 3 + Math.round((p.strength || 0) * 10) + Math.round((p.control || 0) * 100) + Math.round((p.currentHp ?? 0) * 10) * 5 + Math.round((p.row || 0) * 10) * 7 + Math.round((p.col || 0) * 10) * 11) | 0;
  }
  const pd = gs?.debuffs;
  if (pd) for (let i = 0; i < pd.length; i++) if (pd[i]) prevState = (prevState * 31 + (pd[i].pieceId | 0) + Math.round((pd[i].amount || 0) * 10)) | 0;
  const pb = gs?.temporaryBoosts;
  if (pb) for (let i = 0; i < pb.length; i++) if (pb[i]) prevState = (prevState * 31 + (pb[i].pieceId | 0) + Math.round((pb[i].amount || 0) * 10)) | 0;
  endOfTurnUpkeep(gs);
  if (gs && gs.gameOver) {
    updateVoronoiState(gs);
    return;
  }

  const nextTurn = gs.currentTurn === "snow" ? "ash" : "snow";
  startOfTurnUpkeep(nextTurn, gs);
  gs.currentTurn = nextTurn;
  if (nextTurn === "snow") gs.turnCount++;
  invalidateStatCache(gs);
  // Check if any upkeep actually mutated debuff/boost/stat state affecting Voronoi
  const nextPieces = gs?.pieces || [];
  let nextState = (gs?.debuffs?.length || 0) + (gs?.temporaryBoosts?.length || 0) * 13 + (gs?.territoryTrails?.length || 0) * 97 + nextPieces.length * 1009;
  for (let i = 0; i < nextPieces.length; i++) {
    const p = nextPieces[i];
    if (p) nextState = (nextState * 31 + (p.stuck || 0) + (p.isTrapped ? 8 : 0) + (p.isVeteran ? 16 : 0) + (p.heat || 0) * 3 + Math.round((p.strength || 0) * 10) + Math.round((p.control || 0) * 100) + Math.round((p.currentHp ?? 0) * 10) * 5 + Math.round((p.row || 0) * 10) * 7 + Math.round((p.col || 0) * 10) * 11) | 0;
  }
  const nd = gs?.debuffs;
  if (nd) for (let i = 0; i < nd.length; i++) if (nd[i]) nextState = (nextState * 31 + (nd[i].pieceId | 0) + Math.round((nd[i].amount || 0) * 10)) | 0;
  const nb = gs?.temporaryBoosts;
  if (nb) for (let i = 0; i < nb.length; i++) if (nb[i]) nextState = (nextState * 31 + (nb[i].pieceId | 0) + Math.round((nb[i].amount || 0) * 10)) | 0;
  if (nextState !== prevState) {
    markVoronoiDirty(gs);
  }
  checkTerritoryThresholds(gs);

  // Clear active selections and reset state so UI doesn't ghost during the next turn
  gs.wallPoints = [];
  deselectPiece(gs);
}

export function endGame(winningTeam, gs = gameState) {
  if (!gs) return;
  updateVoronoiState(gs);
  gs.gameOver = true;
  gs.winner = winningTeam;
  setCurrentState(GameState.GAME_OVER, gs);
  emit(gs, { type: "GAME_OVER", winningTeam });
}

export function resetGame(gs = gameState) {
  initGame(gs);
  try {
    resetShrine(gs);
  } catch (e) { }
  emit(gs, { type: "RESET_GAME" });
}

export function initGameState(initialState) {
  gameState = initialState;
  if (gameState) {
    ensureSets(gameState);
    updateVoronoiState(gameState);
  }
}

export function withGameState(gs, fn) {
  const prev = gameState;
  try {
    gameState = gs;
    if (gameState) {
      ensureSets(gameState);
      updateVoronoiState(gameState);
    }
    return fn();
  } finally {
    gameState = prev;
  }
}

export function initGame(gs = gameState) {
  if (!gs || typeof gs !== "object") {
    if (gs === gameState) {
      gameState = {};
      gs = gameState;
    } else {
      gs = {};
    }
  }
  const isTestMode = gs ? gs.testMode : false;
  // Ensure gameState object exists and required collections are initialized
  gs.pieceIdCounter = 0;
  gs.currentState = GameState.AWAITING_PIECE_SELECTION;
  gs.testMode = isTestMode;
  gs.events = [];
  gs.pieces = [];
  if (!gs.snowTerritory) gs.snowTerritory = new Set();
  else gs.snowTerritory.clear();
  if (!gs.ashTerritory) gs.ashTerritory = new Set();
  else gs.ashTerritory.clear();
  gs.territoryTrails = [];
  gs.gameStarted = false;
  gs.shrineChargeLevel = 0;
  gs.shrineIsOverloaded = false;
  gs.trappedPiece = null;
  gs.territoryCaptureTurn = {};
  gs.glacialWalls = [];
  gs.fateLinks = [];
  gs.moltenTethers = [];
  gs.markedPieces = [];
  gs.unstableGrounds = [];
  gs.specialTerrains = [];
  gs.shields = [];
  gs.frostfallBlessings = [];
  gs.blizzardStorms = [];
  gs.glacialFractureZones = [];
  gs.deathMeteors = []; // Scorched-earth markers from Ash Tyrant's Death Meteor passive
  gs.selectedPiece = null;
  gs.currentTurn = "snow";
  gs.turnCount = 1;
  gs.gameOver = false;
  gs.winner = null;
  gs.temporaryBoosts = [];
  gs.debuffs = [];
  gs.abilityContext = null;
  gs.voidScarSquares = [];
  gs.factionPassives = {
    snow: { ascension: {}, territory: {} },
    ash: { ascension: {}, territory: {} }
  };
  gs.pendingAscension = null;
  gs.ascensionHolders = {};
  gs.rngCounter = 0;
  gs.voidSquares = [];
  gs.elementalCores = [];
  stripRenderState(gs);
  bumpBoardVersion(gs);
  invalidateStatCache(gs);
  markVoronoiDirty(gs);

  setCurrentState(GameState.AWAITING_PIECE_SELECTION, gs);

  const snowSetup = C.SHAPES.bottomLayout;
  const ashSetup = C.SHAPES.topLayout;

  snowSetup.forEach(([r, c, pieceKey]) =>
    gs.pieces.push(createPiece(r, c, pieceKey, "snow", gs))
  );
  ashSetup.forEach(([r, c, pieceKey]) =>
    gs.pieces.push(createPiece(r, c, pieceKey, "ash", gs))
  );
  // Base territories are seeded entirely by the pieces' starting positions

  if (isTestMode) {
    const testKeys = [...Object.keys(UNIT_REGISTRY), "snowIceWeaver"];
    gs.pieces = gs.pieces.filter(p => testKeys.includes(p.key));
  }

  gs.pieces.forEach((p) => {
    paintTerritoryPath(p, p.row, p.col, p.row, p.col, gs);
  });

  updateVoronoiState(gs);

  emit(gs, { type: "INIT_BOARD" });
  updateBoardMap(gs);
  return gs;
}
