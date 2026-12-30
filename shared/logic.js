import { OPENING_COOLDOWN, isBattleFormat, isQuick, boardFor, insideBoard, validBoardTarget, shrineTiles, territoryThreshold } from './modes/battleConfig.js';
// SECTION: IMPORTS
import * as C from "./constants.js";
import { isCaptureSuccessful, attackLimit, getValidMoves, applyAbilityDamage } from "./utils.js";
import {
  executeAscensionChoice as _executeAscensionLogic,
  applySiphonSurgeShield,
  ensureCrystallineArmorHolder,
  ensureObsidianBulwarkHolder
} from "./ascension.js";
import { computePowerDiagram, syncTerritorySetsFromVoronoi, syncTerritorySetsDirect } from "./voronoi.js";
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
import { UNIT_REGISTRY, handleUnitLethalBlow, handleUnitDeath } from "./units/registry.js";
import { executeGlacialFracture } from "./units/glacialMage/index.js";
import { executeGlacialWallPlacement } from "./units/iceWeaver/ability.js";
import { COUNTER_STANCE_VALUES } from "./units/glacierMonk/ability.js";
import { nextRandom, applyDebuffToPiece } from "./combatHelpers.js";

// SECTION: EXPORTS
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

// Search branches can share unchanged ability records with their parent.
// Detach on mutation. Live play keeps existing object identities.
function writableAbility(piece, gs) {
  if (gs.searchMode) piece.ability = { ...piece.ability };
  return piece.ability;
}

// SECTION: MODULE STATE
let gameState = {};

// SECTION: VORONOI STATE
export function updateVoronoiState(gs = gameState, force = false) {
  if (!gs || !gs.pieces) return;
  const hasState = gs.voronoiData && Array.isArray(gs.voronoiData.cells) && gs.snowTerritory && gs.ashTerritory;
  if (!force && hasState && !isVoronoiDirty(gs) && (gs.searchMode || !gs.voronoiData._directSync)) {
    return;
  }
  delete gs._estSnowCount;
  delete gs._estAshCount;
  if (gs.searchMode && !force) {
    // Fast exact path: populates identical snowTerritory/ashTerritory Sets without polygon clipping.
    syncTerritorySetsDirect(gs);
    gs.voronoiData = { cells: [], _directSync: true };
    clearVoronoiDirty(gs);
    return;
  }
  const voronoi = computePowerDiagram(gs.pieces, boardFor(gs).bounds, gs);
  gs.voronoiData = voronoi;
  syncTerritorySetsFromVoronoi(gs, voronoi);
  clearVoronoiDirty(gs);
}

// SECTION: GAME STATE ENUM & ACCESSORS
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

// SECTION: EVENT QUEUE
export function emit(gs = gameState, eventPayload) {
  if (!eventPayload && typeof gs === 'object' && gs?.type) {
    eventPayload = gs;
    gs = gameState;
  }
  if (!gs || gs.quiet) return;
  if (!gs.events) gs.events = [];
  gs.events.push(eventPayload);
}

const flash = (msg, team, gs = gameState) => {
  if (gs?.quiet) return;
  emit(gs, { type: "FLASH", message: msg, team });
};

// SECTION: TERRITORY THRESHOLDS
export function checkTerritoryThresholds(gs = gameState) {
  if (!gs || !gs.factionPassives) return;
  updateVoronoiState(gs);
  if (isQuick(gs)) return;
  const snowSize = (gs.searchMode && gs._estSnowCount !== undefined)
    ? gs._estSnowCount
    : (gs.snowTerritory ? (typeof gs.snowTerritory.size === 'number' ? gs.snowTerritory.size : gs.snowTerritory.length) : 0);
  const ashSize = (gs.searchMode && gs._estAshCount !== undefined)
    ? gs._estAshCount
    : (gs.ashTerritory ? (typeof gs.ashTerritory.size === 'number' ? gs.ashTerritory.size : gs.ashTerritory.length) : 0);
  gs.factionPassives.snow.territory.IcyHighways =
    snowSize >= territoryThreshold(gs, C.TERRITORY_UNLOCK_THRESHOLD);
  gs.factionPassives.ash.territory.ScorchedEarth =
    ashSize >= territoryThreshold(gs, C.TERRITORY_UNLOCK_THRESHOLD);
}

const isLeader = (piece) =>
  piece && (piece.key.includes("Lord") || piece.key.includes("Tyrant"));


// SECTION: SPECIAL TERRAINS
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

// SECTION: STATE NORMALIZATION
function ensureSets(gs = gameState) {
  if (Array.isArray(gs.snowTerritory)) gs.snowTerritory = new Set(gs.snowTerritory);
  if (Array.isArray(gs.ashTerritory)) gs.ashTerritory = new Set(gs.ashTerritory);
  if (!gs.searchMode && !gs.territoryTrails) gs.territoryTrails = [];
}

// SECTION: DEATH RESOLUTION
export function resolveDeaths(gs = gameState, defaultAttacker = null) {
  let deathResolved = true;
  while (deathResolved) {
    deathResolved = false;
    const dyingPiece = gs.pieces.find(p => typeof p.currentHp === "number" && p.currentHp <= 0);
    if (dyingPiece) {
      handlePieceCapture(dyingPiece, defaultAttacker, gs);
      deathResolved = true;
    }
  }
}

// SECTION: AOE LETHAL PASSIVES
export function applyAoeLethalPassives(piece, gs = gameState) {
  if (!piece || typeof piece.currentHp !== "number" || piece.currentHp > 0) return false;
  if (isQuick(gs)) return false;
  return handleUnitLethalBlow(piece, gs, {
    flash,
    emit,
    resolveDeaths,
    updatePiecePosition,
    ROWS: C.ROWS,
    COLS: C.COLS
  });
}

// SECTION: HANDLE PIECE CAPTURE (OPTIMIZED with piece map)
export function handlePieceCapture(capturedPiece, attacker = null, gs = gameState) {
  if (!capturedPiece) return false;

  if (applyAoeLethalPassives(capturedPiece, gs)) {
    return false;
  }

  if (gs.TheReapersTolls) {
    const pieceMap = new Map((gs.pieces || []).filter(Boolean).map(p => [p.id, p]));
    gs.TheReapersTolls = gs.TheReapersTolls.filter(mg => {
      if (mg.harvesterId === capturedPiece.id) {
        const target = pieceMap.get(mg.targetId);
        if (target) {
          target.def = (target.def || 0) + (mg.defStolen || 0);
          target.agility = (target.agility || 1) + (mg.agiStolen || 0);
        }
        return false;
      }
      if (mg.targetId === capturedPiece.id) {
        const harvester = pieceMap.get(mg.harvesterId);
        if (harvester) {
          harvester.def = Math.max(0, (harvester.def || 0) - (mg.defStolen || 0));
          harvester.agility = Math.max(0.1, (harvester.agility || 1) - (mg.agiStolen || 0));
        }
        return false;
      }
      return true;
    });
  }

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

  if (gs.fateLinks) {
    const matchingLinks = gs.fateLinks.filter(fl => fl.targetId === capturedPiece.id);
    if (matchingLinks.length > 0) {
      const pieceMap = new Map((gs.pieces || []).filter(Boolean).map(p => [p.id, p]));
      for (const link of matchingLinks) {
        const casterId = link.casterId ?? link.sourceId;
        const soulLinker = pieceMap.get(casterId);
        if (soulLinker && (soulLinker.currentHp === undefined || soulLinker.currentHp > 0)) {
          const maxHp = soulLinker.maxHp || C.PIECE_TYPES[soulLinker.key]?.stats?.hp || 9;
          const healAmt = (soulLinker.isVeteran || soulLinker.isVeteranSoulAnchor) ? 1.5 : 1;
          const missingHp = maxHp - soulLinker.currentHp;
          if (missingHp >= healAmt) {
            soulLinker.currentHp = Math.min(maxHp, soulLinker.currentHp + healAmt);
            flash(`Cold Snap! Soul Linker healed for ${healAmt} HP.`, soulLinker.team, gs);
          } else {
            if (missingHp > 0) {
              soulLinker.currentHp = maxHp;
            }
            gs.shields = gs.shields || [];
            const existingColdSnap = gs.shields.find(
              (s) => s && s.pieceId === soulLinker.id && s.name === 'FrostShield' && s.permanent
            );
            if (existingColdSnap) {
              existingColdSnap.hp = 1;
              existingColdSnap.maxHp = 1;
            } else {
              gs.shields.push({ pieceId: soulLinker.id, hp: 1, maxHp: 1, duration: 999, permanent: true, name: 'FrostShield' });
            }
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
    }
    gs.fateLinks = gs.fateLinks.filter(
      fl => fl.targetId !== capturedPiece.id && fl.sourceId !== capturedPiece.id && fl.casterId !== capturedPiece.id
    );
  }

  if (Array.isArray(gs.moltenTethers) && gs.moltenTethers.length > 0) {
    const snapped = gs.moltenTethers.filter(
      (mt) => mt && (mt.unitAId === capturedPiece.id || mt.unitBId === capturedPiece.id)
    );
    gs.moltenTethers = gs.moltenTethers.filter(
      (mt) => mt && mt.unitAId !== capturedPiece.id && mt.unitBId !== capturedPiece.id
    );
    const pieceMap = new Map((gs.pieces || []).filter(Boolean).map(p => [p.id, p]));
    for (const mt of snapped) {
      const partnerId = mt.unitAId === capturedPiece.id ? mt.unitBId : mt.unitAId;
      const partner = pieceMap.get(partnerId);
      if (partner && (partner.currentHp === undefined || partner.currentHp > 0) && partner.team !== mt.team) {
        applyAbilityDamage(partner, 2.0, gs, { bypassShields: true, noTetherEcho: true });
        applyDebuffToPiece(partner, mt.team, { type: "root", duration: 1 }, gs);
        flash(`Chain Snap! ${C.PIECE_TYPES[partner.key]?.name || 'Unit'} takes 2.0 damage and is Rooted!`, mt.team, gs);
      }
    }
  }

  // Clean up Glacier Monk Counter-Stance tracking if killed while stanced
  if (Array.isArray(gs.counterStances) && gs.counterStances.length > 0) {
    gs.counterStances = gs.counterStances.filter((cs) => cs && cs.pieceId !== capturedPiece.id);
  }

  // Ash Ascension: Volatile Ash (melee attacker takes 1.0 unavoidable damage on Ash death)
  if (
    capturedPiece.team === "ash" &&
    attacker &&
    attacker.team !== "ash" &&
    !C.isRangedAttacker(attacker) &&
    gs.factionPassives?.ash?.ascension?.volatileAsh &&
    (attacker.currentHp === undefined || attacker.currentHp > 0)
  ) {
    applyAbilityDamage(attacker, 1.0, gs, { bypassShields: true });
    flash(`Volatile Ash! ${C.PIECE_TYPES[attacker.key]?.name || 'Attacker'} takes 1.0 unavoidable damage!`, "ash", gs);
  }

  // Ash Ascension: Siphoning Embers (heal 1 HP on kill)
  if (
    attacker &&
    attacker.team === "ash" &&
    gs.factionPassives?.ash?.ascension?.siphoningEmbers &&
    (attacker.currentHp === undefined || attacker.currentHp > 0)
  ) {
    const maxHp = attacker.maxHp ?? C.PIECE_TYPES[attacker.key]?.stats?.hp ?? 6;
    attacker.currentHp = Math.min(maxHp, Math.round(((attacker.currentHp ?? maxHp) + 1) * 10) / 10);
  }

  handleUnitDeath(capturedPiece, attacker, gs, {
    flash,
    emit,
    applyDamage: (enemy, dmg, opts) => applyAbilityDamage(enemy, dmg, gs, opts),
    onKill: (dead, killer, state) => handlePieceCapture(dead, killer, state)
  });

  if (capturedPiece.key === "ashAshClone") {
    const owner = (gs.pieces || []).find((p) => p && p.id === capturedPiece.cloneOwnerId);
    if (owner?.ability?.key === "ShadowProjection") {
      writableAbility(owner, gs).cooldown = Math.max(owner.ability.cooldown || 0, 4);
    }
    if (attacker && attacker.team !== capturedPiece.team && (attacker.currentHp === undefined || attacker.currentHp > 0)) {
      const burnDmg = capturedPiece.backfireDamage ?? 1.0;
      applyAbilityDamage(attacker, burnDmg, gs, { bypassShields: true });
      applyDebuffToPiece(attacker, capturedPiece.team, { type: "dazed", duration: 1 }, gs);
      flash(`Backfire! ${C.PIECE_TYPES[attacker.key]?.name || 'Enemy'} is Dazed and takes ${burnDmg} burn damage!`, capturedPiece.team, gs);
    }
  }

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

  gs.pieces = gs.pieces.filter((p) => p.id !== capturedPiece.id);
  if (gs.shields) {
    gs.shields = gs.shields.filter((s) => s.pieceId !== capturedPiece.id);
  }

  if (capturedPiece.team === "snow" && gs.factionPassives?.snow?.ascension?.CrystallineArmor) {
    ensureCrystallineArmorHolder(gs);
  }
  if (capturedPiece.team === "ash" && gs.factionPassives?.ash?.ascension?.ObsidianBulwark) {
    ensureObsidianBulwarkHolder(gs);
  }

  if (capturedPiece.team === "ash" && gs.factionPassives?.snow?.ascension?.SiphonSurge) {
    const frostLord = gs.pieces.find((p) => p.key === "snowFrostLord" && (p.currentHp === undefined || p.currentHp > 0));
    if (frostLord && Math.hypot(capturedPiece.row - frostLord.row, capturedPiece.col - frostLord.col) <= 3.05) {
      const shielded = applySiphonSurgeShield(gs);
      if (shielded) {
        flash(`Siphon Surge! ${C.PIECE_TYPES[shielded.key]?.name || "Ally"} gains a Frost Shield.`, "snow", gs);
      }
    }
  }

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

  if (capturedPiece.key.includes("Lord") || capturedPiece.key.includes("Tyrant")) {
    endGame(attacker ? attacker.team : (capturedPiece.team === "snow" ? "ash" : "snow"), gs);
  }

  flash(`${C.PIECE_TYPES[capturedPiece.key]?.name || 'Unit'} was captured!`, attacker ? attacker.team : 'neutral', gs);
  return true;
}

// SECTION: ABILITY ACTIVATION
export function activateAbility(piece, unleashCostOrKey = 0, gs = gameState) {
  if (!piece || piece.isTrapped) return false;
  if ((piece.stuck || 0) > 0) {
    flash(
      "This unit cannot use abilities while stuck.",
      piece.team,
      gs
    );
    return false;
  }
  const isPieceDazed = (piece.dazedFor ?? 0) > 0 || (piece.isDazed && piece.dazedFor === undefined);
  if (isPieceDazed) {
    flash(`${C.PIECE_TYPES[piece.key]?.name || "Unit"} is Dazed and cannot act!`, "neutral", gs);
    return false;
  }
  const MOVEMENT_ABILITIES = new Set(["AvalancheCharge"]);
  const isPieceRooted = (piece.rootedFor ?? 0) > 0 || (piece.isRooted && piece.rootedFor === undefined);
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

  if (isPieceRooted && MOVEMENT_ABILITIES.has(abilityKeyToUse)) {
    flash("Cannot use movement abilities while Rooted.", piece.team, gs);
    return false;
  }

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

// SECTION: EXECUTE ABILITY
export function executeAbility(
  piece,
  target = null,
  abilityKey = null,
  gameStateLocal = gameState,
  isAiTurn = false
) {
  if (piece?.isTrapped) return false;
  if (gameStateLocal?.battleFormat && !validBoardTarget(gameStateLocal, target)) return false;
  const ability = C.ABILITIES[abilityKey];
  if (!ability) {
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
  const hpBeforeAbility = gameStateLocal.factionPassives?.ash?.ascension?.sharedAgony && piece.team === 'ash'
    ? new Map(gameStateLocal.pieces.filter(Boolean).map((p) => [p.id, p.currentHp]))
    : null;

  const targetPiece = target ? C.getPieceAt(target.r, target.c, gameStateLocal.pieces) : null;
  let blocked = false;

  if (targetPiece?.hasPriestsWard && ability.canBeBlocked) {
    targetPiece.hasPriestsWard = false;
    flash(`${C.PIECE_TYPES[targetPiece.key].name}'s Ward blocked ${ability.name}!`, targetPiece.team, gameStateLocal);
    blocked = true;
  } else if (targetPiece?.hasPermanentAegis && ability.canBeBlocked) {
    flash(`${C.PIECE_TYPES[targetPiece.key].name}'s Aegis blocked ${ability.name}!`, targetPiece.team, gameStateLocal);
    blocked = true;
  }

  if (!blocked) {
    const oldRow = piece.row, oldCol = piece.col;

    if (abilityKey === "GlacialFracture") {
      const success = executeGlacialFracture(piece, target, gameStateLocal, (r, c, k, t) => createPiece(r, c, k, t, gameStateLocal), { flash, emit, inBounds: (r, c) => insideBoard(gameStateLocal, r, c) });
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
      if (abilityKey === "FrostfallBlessing" && target) {
        emit(gameStateLocal, { type: "ANIMATION", name: "FrostfallBlessing", pieceId: piece.id, targetR: target.r, targetC: target.c });
      } else if (abilityKey === "ReignOfFire" && target) {
        emit(gameStateLocal, { type: "ANIMATION", name: "ReignOfFire", pieceId: piece.id, targetR: target.r, targetC: target.c });
      } else if (abilityKey === "TheReapersToll" && target) {
        emit(gameStateLocal, { type: "ANIMATION", name: "TheReapersToll", pieceId: piece.id, targetR: target.r, targetC: target.c });
      }
    }
    const unitName = piece.name || C.PIECE_TYPES[piece.key]?.name || "Unit";
    const abName = ability.name || abilityKey;
    emit(gameStateLocal, { type: "BATTLE_LOG", message: `${unitName} unleashed ${abName}!`, team: piece.team });
  }

  gameStateLocal.pieces.forEach((p) => {
    const oldPos = oldPositions.find((op) => op.id === p.id);
    if (oldPos && (oldPos.r !== p.row || oldPos.c !== p.col)) {
      if (p.id === piece.id && Math.hypot(oldPos.r - p.row, oldPos.c - p.col) > 0.05) {
        p.movedThisTurn = true;
      }
      checkSpecialTerrains(p, p.row, p.col, gameStateLocal);
      const isShrine = shrineTiles(gameStateLocal, C.SHAPES.shrineArea).some(([sr, sc]) => sr === p.row && sc === p.col);
      if (isShrine && gameStateLocal.shrineIsOverloaded && (gameStateLocal.trappedPiece === null || gameStateLocal.trappedPiece === undefined) && !p.isTrapped) {
        p.isTrapped = true;
        gameStateLocal.trappedPiece = p.id;
      }
    }
  });

  if (piece.ability?.key === abilityKey) {
    const baseCd = ability.cooldown || 0;
    writableAbility(piece, gameStateLocal).cooldown = baseCd > 0 ? Math.max(1, baseCd - (piece.cooldownReduction || 0)) : 0;
  } else if (piece.secondaryAbilityKey === abilityKey) {
    const baseCd = ability.cooldown || 0;
    piece.secondaryAbilityCooldown = baseCd > 0 ? Math.max(1, baseCd - (piece.cooldownReduction || 0)) : 0;
  } else if (typeof ability.cost === "number") {
    piece.charges = Math.max(0, (piece.charges || 0) - ability.cost);
  }

  if (gameStateLocal.pieces.some((p) => p.id === piece.id)) {
    consumeCore(piece, piece.row, piece.col, gameStateLocal);
  }

  if (hpBeforeAbility) {
    const debuffs = gameStateLocal.debuffs || [];
    const pieces = gameStateLocal.pieces || [];
    for (const enemy of pieces) {
      if (!enemy || enemy.team === piece.team) continue;
      const before = hpBeforeAbility.get(enemy.id);
      if (typeof before !== 'number' || typeof enemy.currentHp !== 'number' || enemy.currentHp >= before) continue;
      const isDebuffed = debuffs.some((d) => d && d.pieceId === enemy.id && (d.duration === undefined || d.duration > 0));
      if (!isDebuffed) continue;
      const adj = pieces.find((other) => other && other.id !== enemy.id && other.team !== piece.team && (other.currentHp === undefined || other.currentHp > 0) && Math.hypot(other.row - enemy.row, other.col - enemy.col) <= 1.55);
      if (adj) {
        applyAbilityDamage(adj, 0.5, gameStateLocal, { bypassShields: false });
      }
    }
  }

  resolveDeaths(gameStateLocal, piece);
  if (!isAiTurn) deselectPiece(gameStateLocal);
  checkTerritoryThresholds(gameStateLocal);
  return true;
}

// SECTION: HANDLE ABILITY CLICK
export function handleAbilityClick(row, col, gs = gameState) {
  const board = boardFor(gs);
  if (!insideBoard(gs, Math.floor(row), Math.floor(col))) return false;
  const gridR = Math.floor(row);
  const gridC = Math.floor(col);

  if (
    isState(GameState.WALL_PLACEMENT_FIRST, gs) ||
    isState(GameState.WALL_PLACEMENT_SECOND, gs) ||
    isState(GameState.WALL_PLACEMENT_THIRD, gs)
  )
    return handleGlacialWall(row, col, gs);

  if (isState(GameState.ABILITY_TARGETING, gs)) {
    if (!gs.abilityContext) return false;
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
      const contR = Math.max(board.min, Math.min(board.max, row - 0.5));
      const contC = Math.max(board.min, Math.min(board.max, col - 0.5));
      return executeAbility(piece, { r: contR, c: contC }, abilityKey, gs);
    }

    const targetPiece = findClickedPiece(row, col);
    const targetCoords = targetPiece ? { r: targetPiece.row, c: targetPiece.col } : { r: gridR, c: gridC };
    return executeAbility(piece, targetCoords, abilityKey, gs);
  }
  return false;
}

// SECTION: INVALID ABILITY ATTEMPT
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

// SECTION: GLACIAL WALL
function handleGlacialWall(rawRow, rawCol, gs = gameState) {
  return executeGlacialWallPlacement(rawRow, rawCol, gs, {
    C,
    GameState,
    isState,
    setCurrentState,
    flash,
    deselectPiece,
    emit,
    onInvalidPlacement: (reason) => handleInvalidAbilityAttempt(gs, reason)
  });
}

// SECTION: TARGET VALIDATION
export function isTargetValid(piece, target, ability, gameStateLocal = gameState) {
  if (!target) return !ability?.requiresTargeting;
  if (gameStateLocal?.battleFormat && !validBoardTarget(gameStateLocal, target)) return false;
  const { r, c } = target;
  if (!Number.isFinite(r) || !Number.isFinite(c) || r < 0 || r >= C.ROWS || c < 0 || c >= C.COLS) return false;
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

  const isSkyAbility = ['FrostfallBlessing', 'Frostfall Blessing', 'ReignOfFire', 'Reign of Fire', 'GlacialFracture', 'Glacial Fracture'].includes(ability.key || ability.name) || ability.canBeBlocked === false;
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

// SECTION: MOVE PIECE (OPTIMIZED)
export function movePiece(piece, targetRow, targetCol, isHighwayMove = false, gs = gameState) {
  if (gs?.battleFormat && !insideBoard(gs, targetRow, targetCol)) return false;
  if (!gs.gameStarted) return false;
  if (gs.gameOver || !piece || piece.team !== gs.currentTurn) return false;
  const isPieceDazed = (piece.dazedFor ?? 0) > 0 || (piece.isDazed && piece.dazedFor === undefined);
  if (isPieceDazed) {
    if (!gs.quiet) {
      emit(gs, {
        type: "TOAST_ERROR",
        message: `${C.PIECE_TYPES[piece.key]?.name || "Unit"} is Dazed and cannot move or attack!`
      });
    }
    return false;
  }
  if (
    (piece.rootedFor ?? 0) > 0 ||
    (piece.isRooted && piece.rootedFor === undefined) ||
    (piece.stuck || 0) > 0 ||
    piece.isTrapped
  )
    return false;

  ensureSets(gs);

  const startRow = piece.row;
  const startCol = piece.col;

  if (gs.pendingHitAndRun) {
    if (gs.pendingHitAndRun.pieceId !== piece.id) {
      return false;
    }
    const maxDist = gs.pendingHitAndRun.maxDist ?? 1.5;
    if (Math.hypot(targetRow - startRow, targetCol - startCol) > maxDist + 0.35) {
      return false;
    }
  }

  const occupyingPiece = (gs.pieces || []).find(
    (p) => p && p.id !== piece.id && (p.currentHp === undefined || p.currentHp > 0) &&
      Math.hypot(p.col - targetCol, p.row - targetRow) < 0.7
  );

  if (occupyingPiece && (occupyingPiece.team === piece.team || gs.pendingHitAndRun)) {
    return false;
  }

  const defender = occupyingPiece;
  let jump = false;
  if (defender && gs.battleFormat && !gs.testMode) {
    const beyondReach = Math.hypot(defender.row - startRow, defender.col - startCol) > attackLimit(piece, gs);
    if (beyondReach || piece.isAcrobat || isHighwayMove) {
      const special = getValidMoves(piece, gs).find(m => (m.isAcrobatJump || m.isIcyHighway) &&
        m.row === defender.row && m.col === defender.col);
      if (beyondReach && !special) return false;
      jump = Boolean(special?.isAcrobatJump);
      isHighwayMove = Boolean(special?.isIcyHighway);
    }
  }
  if (piece.isCounterStance && !defender) {
    if (!gs.quiet) emit(gs, { type: "TOAST_ERROR", message: "Cannot move while in Counter-Stance!" });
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

  targetRow = finalTargetRow;
  targetCol = finalTargetCol;

  let ashbladeScoredKill = false;

  const actionTaken = () => {
    if (!gs.searchMode && !gs.quiet) gs.lastMoveIndicator = { row: piece.row, col: piece.col, life: 1.0 };
    deselectPiece(gs);
    checkTerritoryThresholds(gs);
  };

  const isMovingToShrine = shrineTiles(gs, C.SHAPES.shrineArea).some(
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
      actionTaken();
      return true;
    }
  }

  if (defender && defender.team !== piece.team) {
    if (!jump && !isHighwayMove && piece.key !== "ashSlagMortar") {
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
    } else if (piece.key === "ashSlagMortar") {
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
    } else if (piece.key === "ashObsidianBinder") {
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
            const maxHp = piece.maxHp ?? 7;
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
            (gs.trappedPiece === null || gs.trappedPiece === undefined)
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
          const { min, max } = boardFor(gs);
          const stopR = Math.max(min, Math.min(max, defender.row + uy * 1.15));
          const stopC = Math.max(min, Math.min(max, defender.col + ux * 1.15));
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
      if ((gs.pieces || []).some((p) => typeof p.currentHp === "number" && p.currentHp <= 0)) {
        resolveDeaths(gs, piece);
      }
    }

    if (piece.key === "ashSlagMortar") {
      const splashDmg = (piece.isVeteran || piece.isVeteranHeavyPayload) ? 1.2 : 0.8;
      (gs.pieces || []).forEach((enemy) => {
        if (
          enemy &&
          enemy.id !== defender.id &&
          enemy.team !== piece.team &&
          (enemy.currentHp === undefined || enemy.currentHp > 0) &&
          Math.hypot(enemy.row - targetRow, enemy.col - targetCol) <= 1.55
        ) {
          applyAbilityDamage(enemy, splashDmg, gs, { bypassShields: false });
        }
      });
      resolveDeaths(gs, piece);
    }

    // Ash Ascension: Shrapnel Shells (ranged Ash units deal 0.5 splash to 1 adjacent enemy)
    if (
      piece.team === "ash" &&
      C.isRangedAttacker(piece) &&
      (piece.range ?? C.PIECE_TYPES[piece.key]?.stats?.range ?? 1) >= 2.5 &&
      gs.factionPassives?.ash?.ascension?.shrapnelShells
    ) {
      const adj = (gs.pieces || []).find(
        (e) =>
          e &&
          e.id !== defender.id &&
          e.team !== piece.team &&
          (e.currentHp === undefined || e.currentHp > 0) &&
          Math.hypot(e.row - targetRow, e.col - targetCol) <= 1.55
      );
      if (adj) {
        applyAbilityDamage(adj, 0.5, gs, { bypassShields: false });
        resolveDeaths(gs, piece);
      }
    }

    // Ash Ascension: Afterburn (Ash Tyrant & melee Ash allies gain +0.5 STR next attack after taking damage)
    const tookDamage = attackWasFatal || (typeof defender.currentHp === "number" && typeof defenderHpBefore === "number" && defender.currentHp < defenderHpBefore);
    if (
      tookDamage &&
      defender.team === "ash" &&
      gs.factionPassives?.ash?.ascension?.afterburn &&
      (defender.currentHp === undefined || defender.currentHp > 0) &&
      (defender.key === "ashAshTyrant" || !C.isRangedAttacker(defender))
    ) {
      gs.temporaryBoosts = gs.temporaryBoosts || [];
      const hasAfterburn = gs.temporaryBoosts.some((b) => b && b.pieceId === defender.id && b.name === "AfterburnBoost");
      if (!hasAfterburn) {
        gs.temporaryBoosts.push({
          pieceId: defender.id,
          amount: 0.5,
          duration: 2,
          name: "AfterburnBoost"
        });
      }
    }

    // Consume AfterburnBoost after attacker swings
    if (Array.isArray(gs.temporaryBoosts)) {
      gs.temporaryBoosts = gs.temporaryBoosts.filter((b) => !(b && b.pieceId === piece.id && b.name === "AfterburnBoost"));
    }

    const monkDistracted = defender.key === "snowGlacierMonk" && defender.isCounterStance &&
      typeof defender.row === "number" && typeof defender.col === "number" &&
      Array.isArray(gs?.pieces) &&
      gs.pieces.some((e) => e && e.team !== defender.team && (e.currentHp === undefined || e.currentHp > 0) &&
        typeof e.row === "number" && typeof e.col === "number" &&
        Math.hypot(e.row - defender.row, e.col - defender.col) <= 1.55);
    if (monkDistracted) {
      flash("Counter-Stance disrupted! An enemy within melee range broke Glacier Monk's focus.", "ash", gs);
    } else if (
      defender.key === "snowGlacierMonk" &&
      defender.isCounterStance &&
      (defender.currentHp === undefined || defender.currentHp > 0) &&
      (piece.currentHp === undefined || piece.currentHp > 0)
    ) {
      const reflectAmt = (defender.isVeteran || defender.isVeteranEnlightenedFocus)
        ? COUNTER_STANCE_VALUES.veteranReflectDamage
        : COUNTER_STANCE_VALUES.reflectDamage;
      applyAbilityDamage(piece, reflectAmt, gs);
      const rootTurns = piece.team === gs.currentTurn ? 2 : 1;
      applyDebuffToPiece(piece, defender.team, { type: "root", duration: rootTurns }, gs);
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
            duration: 2,
            stackable: true
          }, gs);
        } else {
          existingShred.forEach(d => { d.duration = 2; });
        }
      }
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

    if (!gs.searchMode) {
      if (!gs.movePulses) gs.movePulses = [];
      gs.movePulses.push({ startRow, startCol, targetRow, targetCol, team: piece.team, life: 1.0 });
    }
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
    const maxDist = (piece.isVeteran || piece.isVeteranWintersEdge) ? 2.0 : 1.5;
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

// SECTION: UPDATE PIECE POSITION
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
}

// SECTION: SELECT / DESELECT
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
  const isPieceDazed = (piece.dazedFor ?? 0) > 0 || (piece.isDazed && piece.dazedFor === undefined);
  if (isPieceDazed && !gs.quiet) {
    emit(gs, {
      type: "TOAST_ERROR",
      message: `${C.PIECE_TYPES[piece.key]?.name || "Unit"} is Dazed and cannot move, attack, or cast abilities!`
    });
  }
}

export function deselectPiece(gs = gameState) {
  if (gs.selectedPiece) emit(gs, { type: "HIDE_ABILITY_PANEL" });
  gs.selectedPiece = null;
  gs.abilityContext = null;
  gs.invalidAbilityAttempts = 0;
  setCurrentState(GameState.AWAITING_PIECE_SELECTION, gs);
}

// SECTION: CREATE PIECE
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

// SECTION: DESPAWN / PROMOTE
export function despawnPiece(piece, gs = gameState) {
  if (!piece || piece.key !== "snowIceWisp") return;
  handlePieceCapture(piece, null, gs);
  flash("The Ice Wisp dissipates.", "snow", gs);
  deselectPiece(gs);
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
      case "GlacialWall":
      case "GlacialFortress":
        if (piece.ability) {
          writableAbility(piece, gs).isVeteranFortress = true;
          piece.ability.duration = 8;
        }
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

// SECTION: SHRINE / ASCENSION
function handleShrineCapture(piece, defender, gs = gameState) {
  if (defender.key === "snowIceWisp") return;
  if (piece.shrineBoost === 0)
    piece.shrineBoost = C.ABILITY_VALUES.Shrine.powerBoost;
  if (!isQuick(gs) && !gs.shrineIsOverloaded) {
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
  if (
    piece.key === "snowFrostLord" ||
    piece.key === "ashAshTyrant" ||
    piece.key === "snowIceWisp" ||
    piece.key === "ashAshClone"
  ) {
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
  piece.currentHp = Math.max(1, Math.round(((piece.currentHp ?? piece.maxHp ?? 5) - 2) * 10) / 10);
  piece.strength = Math.max(0.5, (piece.strength ?? 0.5) - 1);
  if (!piece.isSteadfast && !piece.hasPermanentSteadfast && piece.key !== "snowYeti") {
    piece.isRooted = true;
    piece.rootedFor = 3;
  }
  piece.isTrapped = false;
  invalidateStatCache(gs);
  markVoronoiDirty(gs);
  resetShrine(gs);
  deselectPiece(gs);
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

// SECTION: CONSUME CORE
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
      if (!gs.temporaryBoosts) gs.temporaryBoosts = [];
      gs.temporaryBoosts.push({
        pieceId: piece.id,
        amount: 1,
        duration: 2,
        name: "TopazTempo"
      });
      msg = `${C.PIECE_TYPES[piece.key].name} gains +1 Power for 2 turns!`;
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
        writableAbility(piece, gs).cooldown = 0;
      if (piece.secondaryAbilityCooldown > 0)
        piece.secondaryAbilityCooldown = 0;
      msg = `${C.PIECE_TYPES[piece.key].name} is Overclocked!`;
    } else {
      (gs.pieces || []).forEach((p) => {
        if (p.team === piece.team) {
          if (p.ability && p.ability.cooldown > 0) writableAbility(p, gs).cooldown--;
          if (p.secondaryAbilityCooldown > 0) p.secondaryAbilityCooldown--;
        }
      });
      msg = `Global Sync! Faction cooldowns reduced!`;
    }
  }
  flash(msg, piece.team, gs);
}

// SECTION: TURN MANAGEMENT
function syncRootedFlag(p) {
  if (!p) return;
  p.rootedFor = Math.max(0, Number(p.rootedFor) || 0);
  p.isRooted = p.rootedFor > 0;
}

function syncDazedFlag(p) {
  if (!p) return;
  p.dazedFor = Math.max(0, Number(p.dazedFor) || 0);
  p.isDazed = p.dazedFor > 0;
}

export function cancelHitAndRun(gs = gameState) {
  if (!gs || !gs.pendingHitAndRun) return false;
  gs.pendingHitAndRun = null;
  gs.lastMoveIndicator = gs.selectedPiece
    ? { row: gs.selectedPiece.row, col: gs.selectedPiece.col, life: 1.0 }
    : gs.lastMoveIndicator;
  deselectPiece(gs);
  checkTerritoryThresholds(gs);
  return true;
}

function startOfTurnUpkeep(team, gs = gameState) {
  if (!gs || !gs.pieces) return;
  gs.pieces.forEach((p) => {
    syncRootedFlag(p);
    syncDazedFlag(p);
    if (p.isSteadfast && !p.hasPermanentSteadfast && !p.isCounterStance) {
      p.isSteadfast = false;
    }
    if (p.team === team) {
      p.isEntrenched = false;
      p.movedThisTurn = false;
      p.attackedThisTurn = false;
    }
  });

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
          writableAbility(owner, gs).cooldown = 4;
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

    const occupied = gs.pieces.some(
      (u) => u && u.id !== p.id && Math.round(u.row) === stepR && Math.round(u.col) === stepC && (u.currentHp === undefined || u.currentHp > 0)
    );
    const blockedByVoid = (gs.voidSquares || []).some((v) => Math.round(v.row) === stepR && Math.round(v.col) === stepC);
    const blockedByCrater = (gs.specialTerrains || []).some((t) => t && t.type === 'crater' && Math.round(t.row) === stepR && Math.round(t.col) === stepC);
    const blockedByWall = (gs.glacialWalls || []).some((w) => {
      if (!w || (w.duration !== undefined && w.duration <= 0)) return false;
      if (w.type === "glacialArc" && Array.isArray(w.points) && w.points.length >= 2) {
        for (let wi = 0; wi < w.points.length - 1; wi++) {
          const a = w.points[wi];
          const b = w.points[wi + 1];
          const dx = b.c - a.c;
          const dy = b.r - a.r;
          const lenSq = dx * dx + dy * dy;
          let t = lenSq === 0 ? 0 : ((stepC - a.c) * dx + (stepR - a.r) * dy) / lenSq;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
          if (Math.hypot(stepC - (a.c + t * dx), stepR - (a.r + t * dy)) < 0.6) return true;
        }
        return false;
      }
      return Math.round(w.row) === stepR && Math.round(w.col) === stepC;
    });
    if (insideBoard(gs, stepR, stepC) && !occupied && !blockedByVoid && !blockedByCrater && !blockedByWall) {
      updatePiecePosition(p, stepR, stepC, gs);
    }
    if (Math.hypot(nearest.row - p.row, nearest.col - p.col) <= 1.55) {
      const tagDmg = p.tagBurnDamage ?? 0.5;
      applyAbilityDamage(nearest, tagDmg, gs, { bypassShields: false });
      flash(`Ash Clone tags ${C.PIECE_TYPES[nearest.key]?.name || 'Enemy'} for ${tagDmg} burn damage!`, p.team, gs);
      resolveDeaths(gs, p);
    }
  });
  if (expiredCloneIds.size > 0) {
    gs.pieces = gs.pieces.filter((p) => p && !expiredCloneIds.has(p.id));
    bumpBoardVersion(gs);
    invalidateStatCache(gs);
    markVoronoiDirty(gs);
  }
}

function endOfTurnUpkeep(gs = gameState) {
  if (!gs || !gs.pieces) return;
  if (gs.pendingHitAndRun?.team === gs.currentTurn) {
    gs.pendingHitAndRun = null;
  }
  gs.pieces.forEach((p) => {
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
          const nextHeat = Math.min(maxHeat, (p.heat || 0) + 1);
          if (nextHeat !== (p.heat || 0)) {
            p.heat = nextHeat;
            markVoronoiDirty(gs);
          }
        }
      }
      if (p.key === "ashBloodWing" && !p.attackedThisTurn) {
        p.coiledCharges = Math.min(2, (p.coiledCharges || 0) + 1);
      }
      p.turnsOutOfCombat = (p.turnsOutOfCombat || 0) + 1;
      if (p.stuck > 0) {
        p.stuck--;
        if (p.stuck === 0) markVoronoiDirty(gs);
      }
      if (p.overloadBoost?.duration > 0) {
        p.overloadBoost.duration--;
        if (p.overloadBoost.duration === 0) markVoronoiDirty(gs);
      }
      if (p.rootedFor > 0) p.rootedFor--;
      if (p.dazedFor > 0) p.dazedFor--;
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
      if (p.deathMeteorCooldown > 0) p.deathMeteorCooldown--;
      if (p.helpFromAboveCooldown > 0) p.helpFromAboveCooldown--;
      if (p.secondaryAbilityCooldown > 0) p.secondaryAbilityCooldown--;
      if (p.ability && (p.ability.cooldown > 0 || (p.ability.active && p.ability.duration > 0))) {
        const ab = writableAbility(p, gs);
        if (ab.cooldown > 0) ab.cooldown--;
        if (ab.active && ab.duration > 0) {
          ab.duration--;
          if (ab.duration <= 0) ab.active = false;
        }
      }
    }
  });

  gs.pieces.forEach((p) => {
    syncRootedFlag(p);
    syncDazedFlag(p);
  });

  if (gs.shields?.length) {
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
    !arr?.length ? (arr || []) : arr.filter((item) => {
      const pId = item.pieceId !== undefined ? item.pieceId : item.targetId;
      const p = gs.pieces.find((piece) => piece.id === pId);
      if (keepPermanent && item.permanent) {
        return Boolean(p);
      }
      const tickTeam = item.team ?? (p ? p.team : null);
      if (tickTeam && tickTeam === gs.currentTurn) item.duration--;
      return item.duration > 0 && Boolean(p);
    });

  const prevBoostsLen = gs.temporaryBoosts ? gs.temporaryBoosts.length : 0;
  const prevDebuffsLen = gs.debuffs ? gs.debuffs.length : 0;
  gs.temporaryBoosts = filterByTurn(gs.temporaryBoosts);
  gs.debuffs = filterByTurn(gs.debuffs);
  gs.markedPieces = filterByTurn(gs.markedPieces);
  gs.shields = filterByTurn(gs.shields, true);
  if (gs.temporaryBoosts.length !== prevBoostsLen || gs.debuffs.length !== prevDebuffsLen) {
    markVoronoiDirty(gs);
  }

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
        const { actualDmg } = applyAbilityDamage(p, burnDmg, gs, { bypassShields: true });
        if (actualDmg > 0 && typeof p.currentHp === "number" && p.currentHp <= 0) anyKilled = true;
        emit(gs, { type: "ANIMATION", name: "HeatWaveBurn", targetR: p.row, targetC: p.col, damage: burnDmg });
      }
    }
    if (anyKilled) {
      resolveDeaths(gs, null);
    }
  }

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

  if (gs.glacialWalls?.length) {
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
        bumpBoardVersion(gs);
        invalidateStatCache(gs);
        return false;
      }
      return true;
    });
  }
  if (gs.unstableGrounds?.length) {
    gs.unstableGrounds = gs.unstableGrounds.filter((g) => {
      g.duration -= 1;
      return g.duration > 0;
    });
  }
  if (gs.specialTerrains?.length) {
    gs.specialTerrains = gs.specialTerrains.filter((t) => {
      if (t.age !== undefined) t.age += 1;
      if (t.type === 'crater') return true;
      if (t.duration === 99) return true;
      t.duration -= 1;
      return t.duration > 0;
    });
  }
  if (gs.deathMeteors?.length) {
    gs.deathMeteors = gs.deathMeteors.filter((m) => {
      m.duration = (m.duration === undefined) ? 6 : m.duration - 1;
      return m.duration > 0;
    });
  }
  if (gs.blizzardStorms?.length) {
    const healedThisTurn = new Set();
    gs.blizzardStorms = gs.blizzardStorms.filter((s) => {
      s.duration -= 1;
      if (s.duration > 0 && gs.currentTurn === s.team) {
        gs.pieces.forEach(p => {
          if (p.team === s.team && p.currentHp > 0 && !healedThisTurn.has(p.id)) {
            const dist = Math.hypot(p.row - s.r, p.col - s.c);
            if (dist <= s.radius + 0.5) {
              const maxHp = p.maxHp || C.PIECE_TYPES[p.key]?.stats?.hp || 5;
              if (p.currentHp < maxHp) {
                const prevHp = p.currentHp;
                p.currentHp = Math.min(maxHp, Math.round((p.currentHp + (C.ABILITY_VALUES.AColdFarewell?.heal ?? 0.5)) * 10) / 10);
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

  if (gs.spikeRains?.length) {
    gs.spikeRains = gs.spikeRains.filter((s) => {
      s.duration -= 1;
      if (s.duration > 0) {
        const creator = gs.pieces.find(c => c.id === s.creatorId) || { id: 'spike', team: s.team };
        gs.pieces.forEach(p => {
          if (typeof p.currentHp === "number" && p.currentHp <= 0) return;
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
      return s.duration > 0;
    });
  }

  if (gs.glacialFractureZones?.length) {
    gs.glacialFractureZones = gs.glacialFractureZones.filter((z) => {
      // Give the opponent a turn to leave the remnant before its pulse.
      if (gs.currentTurn === z.team) return z.duration > 0;
      if (z.duration > 0) {
        const creator = gs.pieces.find(c => c.id === z.creatorId) || { id: 'fracture', team: z.team, name: 'Glacial Fracture' };
        gs.pieces.forEach((p) => {
          if (p.team !== z.team && p.currentHp > 0 && Math.hypot(p.row - z.r, p.col - z.c) <= z.radius + 0.45) {
            applyAbilityDamage(p, z.damage, gs);
          }
        });
        resolveDeaths(gs, creator);
        z.duration -= 1;
      }
      return z.duration > 0;
    });
  }

  if (gs.reignOfFires?.length) {
    gs.reignOfFires = gs.reignOfFires.filter((r) => {
      r.duration -= 1;
      return r.duration > 0;
    });
  }

  if (gs.frostfallBlessings?.length) {
    gs.frostfallBlessings = gs.frostfallBlessings.filter((s) => {
      s.duration -= 1;
      if (s.duration > 0) {
        const creator = gs.pieces.find(c => c.id === s.creatorId) || { id: 'frost', team: s.team };
        const healCandidates = [];
        gs.pieces.forEach(p => {
          if (typeof p.currentHp === "number" && p.currentHp <= 0) return;
          if (C.cellIntersectsCircle(p.row, p.col, s.r, s.c, s.radius)) {
            if (p.team !== s.team) {
              const { actualDmg } = applyAbilityDamage(p, s.damage, gs);
              if (creator.id !== 'frost' && actualDmg > 0) {
                creator.damageDealt = (creator.damageDealt || 0) + actualDmg;
                if (!creator.isVeteran && creator.damageDealt >= (creator.maxHp || 5)) creator.readyForVeteranPromotion = true;
              }
            } else if (gs.currentTurn === s.team && !isLeader(p)) {
              const maxHp = p.maxHp || 5;
              if ((p.currentHp ?? maxHp) < maxHp) {
                healCandidates.push({ p, ratio: (p.currentHp ?? maxHp) / maxHp });
              }
            }
          }
        });
        // Heal the most-injured non-Leader allies on the owner's turn
        if (gs.currentTurn === s.team && healCandidates.length > 0) {
          const maxHealed = s.maxAllies ?? 2;
          if (healCandidates.length > maxHealed) {
            healCandidates.sort((a, b) => a.ratio - b.ratio);
            healCandidates.length = maxHealed;
          }
          for (let hi = 0; hi < healCandidates.length; hi++) {
            const hp = healCandidates[hi].p;
            hp.currentHp = Math.min(hp.maxHp || 5, Math.round((hp.currentHp + s.heal) * 10) / 10);
          }
        }
        resolveDeaths(gs, creator);
      }
      return s.duration > 0;
    });
  }

  if (gs.fateLinks?.length) {
    gs.fateLinks = gs.fateLinks.filter((fl) => {
      fl.duration -= 1;
      return fl.duration > 0;
    });
  }

  if (Array.isArray(gs.moltenTethers) && gs.moltenTethers.length > 0) {
    gs.moltenTethers = gs.moltenTethers.filter((mt) => {
      if (!mt) return false;
      mt.duration -= 1;
      return mt.duration > 0;
    });
  }

  if (gs.TheReapersTolls?.length) {
    gs.TheReapersTolls = gs.TheReapersTolls.filter((mg) => {
      mg.duration -= 1;
      if (mg.duration <= 0) {
        const target = gs.pieces.find(p => p.id === mg.targetId);
        const harvester2 = gs.pieces.find(p => p.id === mg.harvesterId);
        if (target) {
          target.def = (target.def || 0) + (mg.defStolen || 0);
          target.agility = (target.agility || 1) + (mg.agiStolen || 0);
        }
        if (harvester2) {
          harvester2.def = Math.max(0, (harvester2.def || 0) - (mg.defStolen || 0));
          harvester2.agility = Math.max(0.1, (harvester2.agility || 1) - (mg.agiStolen || 0));
        }
        invalidateStatCache(gs);
        markVoronoiDirty(gs);
        const shatterChance = (harvester2?.isVeteran || harvester2?.isVeteranRelentlessHarvest) ? 0.4 : 0.3;
        if (target && (typeof target.currentHp !== "number" || target.currentHp > 0) && nextRandom(gs) < shatterChance) {
          applyAbilityDamage(target, 1, gs, { bypassShields: true });
          flash(`AshesToAshes! ${C.PIECE_TYPES[target.key]?.name || 'Unit'} shatters for 1 damage!`, 'ash', gs);
          emit(gs, { type: "ANIMATION", name: "AshesToAshesDamage", pieceId: target.id, r: target.row, c: target.col });
          resolveDeaths(gs, harvester2);
        } else if (target || harvester2) {
          emit(gs, { type: "ANIMATION", name: "AshesToAshesNormal", pieceId: target?.id || harvester2?.id });
        }
        return false;
      }
      return true;
    });
  }

  if (gs.shatterstrikeSteals && gs.shatterstrikeSteals.length > 0) {
    gs.shatterstrikeSteals = gs.shatterstrikeSteals.filter((st) => {
      if (!st) return false;
      const caster = gs.pieces.find((p) => p.id === st.casterId);
      const target = gs.pieces.find((p) => p.id === st.targetId);
      st.duration = (st.duration || 0) - 1;
      if (!caster || caster.currentHp <= 0 || st.duration <= 0) {
        if (target && (target.currentHp === undefined || target.currentHp > 0)) {
          const restoreAmt = st.targetLoss ?? st.amount ?? 0.5;
          target.strength = Math.round(((target.strength ?? 1) + restoreAmt) * 10) / 10;
        }
        if (caster && (caster.currentHp === undefined || caster.currentHp > 0)) {
          const loseAmt = st.casterGain ?? st.amount ?? 0.5;
          caster.strength = Math.max(0.5, Math.round(((caster.strength ?? 2.5) - loseAmt) * 10) / 10);
        }
        invalidateStatCache(gs);
        markVoronoiDirty(gs);
        return false;
      }
      return true;
    });
  }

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
  checkTerritoryThresholds(gs);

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
  initGame(gs, gs.battleFormat);
  try {
    resetShrine(gs);
  } catch { /* ignore */ }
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

export function initGame(gs = gameState, format = 'classic9') {
  if (!isBattleFormat(format)) throw new RangeError('Unknown battle format');
  if (!gs || typeof gs !== "object") {
    if (gs === gameState) {
      gameState = {};
      gs = gameState;
    } else {
      gs = {};
    }
  }
  gs.battleFormat = format;
  gs.pieceIdCounter = 0;
  gs.currentState = GameState.AWAITING_PIECE_SELECTION;
  gs.testMode ??= false;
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
  gs.TheReapersTolls = [];
  gs.reignOfFires = [];
  gs.spikeRains = [];
  gs.wallPoints = [];
  gs.pendingCaptures = [];
  gs.shatterstrikeSteals = [];
  gs.counterStances = [];
  gs.pendingHitAndRun = null;
  gs.invalidAbilityAttempts = 0;
  gs.lastMoveIndicator = null;
  gs.movePulses = [];
  gs.markedPieces = [];
  gs.unstableGrounds = [];
  gs.specialTerrains = [];
  gs.shields = [];
  gs.frostfallBlessings = [];
  gs.blizzardStorms = [];
  gs.glacialFractureZones = [];
  gs.deathMeteors = [];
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

  const { bottomLayout: snowSetup, topLayout: ashSetup } = boardFor(gs).layout;

  snowSetup.forEach(([r, c, pieceKey]) =>
    gs.pieces.push(createPiece(r, c, pieceKey, "snow", gs))
  );
  ashSetup.forEach(([r, c, pieceKey]) =>
    gs.pieces.push(createPiece(r, c, pieceKey, "ash", gs))
  );

  // Cooldowns tick at the end of the owning side's turn. Summons and
  // scripted positions created outside deployment keep their own readiness.
  for (const piece of gs.pieces) {
    if (piece.ability) piece.ability.cooldown = OPENING_COOLDOWN;
  }
  updateVoronoiState(gs);

  emit(gs, { type: "INIT_BOARD" });
  return gs;
}
