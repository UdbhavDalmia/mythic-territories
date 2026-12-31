import { isQuick, boardFor, insideBoard } from './modes/battleConfig.js';
import { occupant } from './spatial.js';
// SECTION: IMPORTS
import * as C from "./constants.js";
import { UNIT_REGISTRY, isUnitInvulnerable, getUnitDynamicStats } from "./units/registry.js";
import { applyShieldAbsorption, applyAbilityDamage, registerStatHelpers } from "./combatHelpers.js";
import { ensureSpatialGrid, invalidateStatCache, markVoronoiDirty, getActiveSharedMoveCache, sharedMoveCacheSet, writableMoves } from "./stateCache.js";
import { isUnitRooted, isUnitDazed } from "./unitHelpers.js";

export { applyShieldAbsorption, applyAbilityDamage };

export function updateBoardMap(gs) {
  if (!gs || !gs.pieces) return;
  const board = {};
  for (const piece of gs.pieces) {
    if (!piece || typeof piece.row !== 'number' || typeof piece.col !== 'number') continue;
    const key = `${piece.row},${piece.col}`;
    board[key] = piece;
  }
  gs.boardMap = board;
}

registerStatHelpers({
  getEffectiveDefense: (piece, gs) => getEffectiveDefense(piece, gs),
  getEffectiveStrength: (piece, gs, opponent) => getEffectiveStrength(piece, gs, opponent),
  getEffectiveControl: (piece, gs) => getEffectiveControl(piece, gs)
});

const safe = (v, d = 0) => (typeof v === "number" ? v : d);

// SECTION: TERRITORY HELPERS
export function hasTerritory(territory, pos) {
  if (!territory) return false;
  if (typeof territory.has === 'function') {
    return territory.has(pos);
  }
  if (typeof territory.includes === 'function') {
    return territory.includes(pos);
  }
  return false;
}

// SECTION: SYNERGY TIERS
const SYNERGY_TIERS = {
  snowFrostLord: "apex",
  snowSoulLinker: "apex",
  snowGlacialMage: "apex",
  ashAshTyrant: "apex",
  ashAshReaper: "apex",
  ashObsidianBinder: "apex",
  snowFrostArcher: "vanguard",
  snowYeti: "vanguard",
  snowGlacialBrute: "vanguard",
  snowIceWeaver: "vanguard",
  ashScorchPriest: "vanguard",
  ashMagmaShaper: "vanguard",
  ashFurnaceGolem: "vanguard",
  ashSlagMortar: "vanguard",
  snowGlacierMonk: "light",
  snowIcebladeDuelist: "light",
  snowPermafrostRavager: "light",
  ashAshblade: "light",
  ashAshMimic: "light",
  ashBloodWing: "light",
  snowIceWisp: "summon",
  ashAshClone: "summon"
};

export function getSynergyTier(piece) {
  if (!piece) return "light";
  if (piece.isLeader === true) return "apex";
  const mapped = SYNERGY_TIERS[piece.key];
  if (mapped) return mapped;
  if (piece.key && (piece.key.includes("Lord") || piece.key.includes("Tyrant"))) {
    return "apex";
  }
  const typeStats = C.PIECE_TYPES[piece.key]?.stats;
  const baseHp = typeStats?.hp ?? piece.stats?.hp ?? piece.maxHp ?? 0;
  const baseStr = typeStats?.strength ?? piece.stats?.strength ?? piece.strength ?? 0;
  if (baseHp >= 10 || baseStr >= 4) return "apex";
  if (baseHp >= 7 || baseStr >= 3) return "vanguard";
  return "light";
}

export function isStrongPiece(piece) {
  if (!piece) return false;
  return getSynergyTier(piece) === "apex";
}

export function isWeakerPiece(piece) {
  if (!piece) return false;
  const tier = getSynergyTier(piece);
  return tier === "vanguard" || tier === "light";
}

// SECTION: FORMATION SYNERGY
export const ZERO_SYNERGY_BONUS = Object.freeze({ strBonus: 0, defBonus: 0, ctrlBonus: 0, weightMult: 1.0, radiusBonus: 0.0 });
const SYNERGY_BONUS_VANGUARD = Object.freeze({ strBonus: 1, defBonus: 1, ctrlBonus: 0.1, weightMult: 1.15, radiusBonus: 0.15 });
const SYNERGY_BONUS_COMBINED = Object.freeze({ strBonus: 1, defBonus: 1, ctrlBonus: 0.3, weightMult: 1.25, radiusBonus: 0.25 });
const SYNERGY_BONUS_SUPPORT = Object.freeze({ strBonus: 0, defBonus: 1, ctrlBonus: 0.2, weightMult: 1.18, radiusBonus: 0.18 });
const SYNERGY_BONUS_LIGHT_PACK = Object.freeze({ strBonus: 0, defBonus: 0, ctrlBonus: 0.2, weightMult: 1.15, radiusBonus: 0.15 });

// Reuse these bonuses across stat getters only while the board is unchanged.
export function getFormationSynergyBonuses(piece, gameState) {
  if (!piece || isQuick(gameState)) return ZERO_SYNERGY_BONUS;
  const tier = getSynergyTier(piece);
  if (tier === "apex" || tier === "summon") return ZERO_SYNERGY_BONUS;
  const pieces = gameState?.pieces;
  if (!pieces || !Array.isArray(pieces)) return ZERO_SYNERGY_BONUS;

  const pCol = typeof piece.col === "number" ? piece.col : 0;
  const pRow = typeof piece.row === "number" ? piece.row : 0;
  let apexCount = 0;
  let vanguardCount = 0;
  let lightCount = 0;
  const selfId = piece.id;
  const selfTeam = piece.team;
  for (let i = 0; i < pieces.length; i++) {
    const other = pieces[i];
    if (!other || other.id === selfId || other.team !== selfTeam) continue;
    if (typeof other.row !== "number" || typeof other.col !== "number") continue;
    if (other.currentHp !== undefined && other.currentHp <= 0) continue;
    const dr = other.row - pRow;
    if (dr > 2.5 || dr < -2.5) continue;
    const dc = other.col - pCol;
    if (dc > 2.5 || dc < -2.5) continue;
    const dSq = dr * dr + dc * dc;
    if (dSq <= 0.0001 || dSq > 6.25) continue;
    const allyTier = getSynergyTier(other);
    if (allyTier === "summon") continue;
    if (allyTier === "apex") apexCount++;
    else if (allyTier === "vanguard") vanguardCount++;
    else if (allyTier === "light") lightCount++;
  }
  return formationBonus(tier, apexCount, vanguardCount, lightCount);
}

// Use a single distance check for each pair of allies when evaluating a board.
// Scratch counts never escape this synchronous pass. The result references
// immutable bonuses, so a subsequent board cannot invalidate it.
const tiers = [];
const apexAllies = [];
const vanguardAllies = [];
const lightAllies = [];
export function boardFormationBonuses(pieces, gs) {
  if (isQuick(gs)) return new Array(pieces.length).fill(ZERO_SYNERGY_BONUS);
  const n = pieces.length;
  const result = new Array(n);
  for (let i = 0; i < n; i++) {
    const p = pieces[i];
    tiers[i] = getSynergyTier(p);
    apexAllies[i] = vanguardAllies[i] = lightAllies[i] = 0;
    if (!p || p.currentHp <= 0 || typeof p.row !== 'number' || typeof p.col !== 'number') {
      // Individual getters also support partial piece records.
      return pieces.map(piece => getFormationSynergyBonuses(piece, { pieces }));
    }
  }
  for (let i = 0; i < n; i++) {
    const p = pieces[i];
    const tier = tiers[i];
    if (tier !== 'summon') {
      for (let j = i + 1; j < n; j++) {
        const q = pieces[j];
        if (p.team !== q.team || p.id === q.id || tiers[j] === 'summon') continue;
        const dr = p.row - q.row;
        const dc = p.col - q.col;
        const dSq = dr * dr + dc * dc;
        if (dSq <= 0.0001 || dSq > 6.25) continue;
        if (tiers[j] === 'apex') apexAllies[i]++;
        else if (tiers[j] === 'vanguard') vanguardAllies[i]++;
        else lightAllies[i]++;
        if (tier === 'apex') apexAllies[j]++;
        else if (tier === 'vanguard') vanguardAllies[j]++;
        else lightAllies[j]++;
      }
    }
    result[i] = formationBonus(tier, apexAllies[i], vanguardAllies[i], lightAllies[i]);
  }
  return result;
}

function formationBonus(tier, apexCount, vanguardCount, lightCount) {
  if (tier === 'apex' || tier === 'summon') return ZERO_SYNERGY_BONUS;
  if (tier === "vanguard") {
    return (apexCount >= 1 || vanguardCount >= 2) ? SYNERGY_BONUS_VANGUARD : ZERO_SYNERGY_BONUS;
  }
  if (apexCount >= 1 && vanguardCount >= 1 && lightCount >= 1) return SYNERGY_BONUS_COMBINED;
  if (vanguardCount >= 1 && lightCount >= 1) return SYNERGY_BONUS_SUPPORT;
  if (lightCount >= 2) return SYNERGY_BONUS_LIGHT_PACK;
  return ZERO_SYNERGY_BONUS;
}

const NEUTRAL_SYNERGY_BY_TIER = {
  apex: Object.freeze({ tier: "apex", ...ZERO_SYNERGY_BONUS, allyCount: 0, hasStrongAlly: false, isWeaker: false, label: null }),
  summon: Object.freeze({ tier: "summon", ...ZERO_SYNERGY_BONUS, allyCount: 0, hasStrongAlly: false, isWeaker: false, label: null }),
  vanguard: Object.freeze({ tier: "vanguard", ...ZERO_SYNERGY_BONUS, allyCount: 0, hasStrongAlly: false, isWeaker: true, label: null }),
  light: Object.freeze({ tier: "light", ...ZERO_SYNERGY_BONUS, allyCount: 0, hasStrongAlly: false, isWeaker: true, label: null })
};

export function getFormationSynergy(piece, gameState) {
  const tier = getSynergyTier(piece);
  const neutral = NEUTRAL_SYNERGY_BY_TIER[tier] || NEUTRAL_SYNERGY_BY_TIER.light;
  if (isQuick(gameState)) return neutral;

  if (!piece || tier === "apex" || tier === "summon" || !gameState?.pieces || !Array.isArray(gameState.pieces)) {
    return neutral;
  }

  const pCol = typeof piece.col === "number" ? piece.col : 0;
  const pRow = typeof piece.row === "number" ? piece.row : 0;

  const pieces = gameState.pieces;
  let allyCount = 0;
  let apexCount = 0;
  let vanguardCount = 0;
  let lightCount = 0;
  const selfId = piece.id;
  const selfTeam = piece.team;
  for (let i = 0; i < pieces.length; i++) {
    const other = pieces[i];
    if (!other || other.id === selfId || other.team !== selfTeam) continue;
    if (typeof other.row !== "number" || typeof other.col !== "number") continue;
    if (other.currentHp !== undefined && other.currentHp <= 0) continue;
    const dr = other.row - pRow;
    if (dr > 2.5 || dr < -2.5) continue;
    const dc = other.col - pCol;
    if (dc > 2.5 || dc < -2.5) continue;
    const dSq = dr * dr + dc * dc;
    if (dSq <= 0.0001 || dSq > 6.25) continue;
    const allyTier = getSynergyTier(other);
    if (allyTier === "summon") continue;
    allyCount++;
    if (allyTier === "apex") apexCount++;
    else if (allyTier === "vanguard") vanguardCount++;
    else if (allyTier === "light") lightCount++;
  }
  if (allyCount === 0) {
    return neutral;
  }

  const hasStrongAlly = apexCount >= 1;

  if (tier === "vanguard") {
    if (apexCount >= 1 || vanguardCount >= 2) {
      return {
        tier,
        ...SYNERGY_BONUS_VANGUARD,
        allyCount,
        hasStrongAlly,
        isWeaker: true,
        label: apexCount >= 1 ? "Apex Escort" : "Vanguard Phalanx"
      };
    }
    return { ...neutral, allyCount, hasStrongAlly };
  }

  if (apexCount >= 1 && vanguardCount >= 1 && lightCount >= 1) {
    return {
      tier,
      ...SYNERGY_BONUS_COMBINED,
      allyCount,
      hasStrongAlly: true,
      isWeaker: true,
      label: "Combined Arms"
    };
  }

  if (vanguardCount >= 1 && lightCount >= 1) {
    return {
      tier,
      ...SYNERGY_BONUS_SUPPORT,
      allyCount,
      hasStrongAlly: false,
      isWeaker: true,
      label: "Vanguard Support"
    };
  }

  if (lightCount >= 2) {
    return {
      tier,
      ...SYNERGY_BONUS_LIGHT_PACK,
      allyCount,
      hasStrongAlly: false,
      isWeaker: true,
      label: "Light Pack"
    };
  }

  return { ...neutral, allyCount, hasStrongAlly };
}

// SECTION: EFFECTIVE STRENGTH
export function getEffectiveStrength(piece, gameState, opponent = null, formation = null, dynamicStats = undefined) {
  if (!piece || piece.stuck > 0 || piece.isTrapped) return 0;

  let str = safe(piece.strength, 1);
  if (dynamicStats === undefined) dynamicStats = getUnitDynamicStats(piece, gameState, opponent);
  if (dynamicStats?.strengthOverride !== undefined) {
    str = dynamicStats.strengthOverride;
  }

  if (
    opponent &&
    typeof opponent.currentHp === "number" &&
    opponent.currentHp > 0 &&
    opponent.currentHp <= (opponent.maxHp || 1) * 0.5 &&
    gameState?.factionPassives?.[piece.team]?.ascension?.ruthlessPursuit &&
    getSynergyTier(piece) === "light"
  ) {
    str += 0.5;
  }

  if (gameState) {
    const synergy = formation ?? getFormationSynergyBonuses(piece, gameState);
    if (synergy?.strBonus) {
      str += synergy.strBonus;
    }
  }

  str += safe(piece.shrineBoost) + safe(piece.anchorBoost);

  const boosts = gameState?.temporaryBoosts;
  if (boosts) {
    for (let i = 0; i < boosts.length; i++) {
      const b = boosts[i];
      if (!b || b.pieceId !== piece.id || b.stat === "def" || b.name === "AegisDefense" ||
          b.name === "BloodlustAgi" || b.name === "CinderReflex") continue;
      str += safe(b.amount);
    }
  }

  if (dynamicStats?.strengthBonus) {
    str += dynamicStats.strengthBonus;
  }

  const debuffs = gameState?.debuffs || [];
  for (let i = 0; i < debuffs.length; i++) {
    const d = debuffs[i];
    if (!d || d.pieceId !== piece.id) continue;
    if (d.stat && d.stat !== "str" && d.stat !== "strength") continue;
    const name = d.name;
    if (
      name === "ColdFarewellAgi" ||
      name === "ColdFarewellControlLock" ||
      name === "Hamstrung" ||
      name === "FreezingGaleChill" ||
      name === "FreezingGaleAura" ||
      name === "BitingCrosswindAgi" ||
      name === "MoltenTetherAgi" ||
      name === "ShatterfangDef" ||
      name === "ArmorShredDef" ||
      name === "HeatWaveScorch" ||
      name === "FireStormScorch"
    ) {
      continue;
    }
    if (d.amount > 0) str -= safe(d.amount);
    else if (d.type === "frostbite" && d.strDebuff > 0) str -= safe(d.strDebuff);
  }

  if (
    gameState?.factionPassives?.[piece.team]?.ascension?.TargetedWeakness &&
    opponent?.id !== undefined && opponent?.id !== null
  ) {
    if (
      (gameState.debuffs || []).some((d) => d.pieceId === opponent.id) ||
      (gameState.markedPieces || []).some((m) => m.targetId === opponent.id) ||
      opponent.stuck > 0 ||
      opponent.isRooted
    )
      str += C.ANCHOR_AURA_POWER;
  }

  return Math.max(0, str);
}

// SECTION: EFFECTIVE DEFENSE
export function getEffectiveDefense(piece, gameState, formation = null) {
  if (!piece || piece.isTrapped) return 0;

  let def = safe(piece.def, 0);

  if (gameState) {
    const synergy = formation ?? getFormationSynergyBonuses(piece, gameState);
    if (synergy?.defBonus) {
      def += synergy.defBonus;
    }
  }

  def += safe(piece.shrineBoost) + safe(piece.anchorBoost);

  const _tbDef = gameState?.temporaryBoosts;
  if (_tbDef && _tbDef.length > 0) {
    for (let i = 0; i < _tbDef.length; i++) {
      const b = _tbDef[i];
      if (b.pieceId === piece.id && (b.name === "AegisDefense" || b.name === "CinderReflex")) def += safe(b.amount);
    }
  }

  if (
    piece.key === "snowIceWeaver" &&
    (piece.isVeteran || piece.ability?.isVeteranFortress) &&
    (gameState?.glacialWalls || []).some((w) => w.type === "glacialArc" && (w.duration === undefined || w.duration > 0))
  ) {
    def += 1;
  }

  if (
    piece.key === "snowYeti" &&
    (piece.isVeteran || piece.isVeteranPermafrostPlating)
  ) {
    def += 1;
  }

  if (piece.key === "snowGlacierMonk" && piece.innerChillActive) {
    def += 0.5;
  }
  if (
    piece.key === "snowGlacierMonk" &&
    piece.isCounterStance &&
    typeof piece.row === "number" &&
    typeof piece.col === "number" &&
    Array.isArray(gameState?.pieces)
  ) {
    const distracted = gameState.pieces.some(
      (e) => e && e.team !== piece.team && (e.currentHp === undefined || e.currentHp > 0) &&
        typeof e.row === "number" && typeof e.col === "number" &&
        Math.hypot(e.row - piece.row, e.col - piece.col) <= 1.55
    );
    if (distracted) {
      const entry = Array.isArray(gameState.counterStances)
        ? gameState.counterStances.find((cs) => cs && cs.pieceId === piece.id)
        : null;
      def = Math.max(0, def - (entry?.defBoost ?? 1));
    }
  }

  if (piece.team === "snow" && Array.isArray(gameState?.glacialWalls) && gameState.glacialWalls.length && Array.isArray(gameState?.pieces) && typeof piece.row === "number" && typeof piece.col === "number") {
    const hasAliveIceWeaver = gameState.pieces.some(
      (u) => u && u.key === "snowIceWeaver" && u.team === piece.team && (u.currentHp === undefined || u.currentHp > 0)
    );
    if (hasAliveIceWeaver) {
      const nearGlacialWall = gameState.glacialWalls.some((w) => {
        if (!w || w.type !== "glacialArc") return false;
        if (w.duration !== undefined && w.duration <= 0) return false;
        if (w.team && w.team !== piece.team) return false;
        if (Array.isArray(w.points)) {
          return w.points.some((pt) => Math.hypot(pt.row - piece.row, pt.col - piece.col) <= 1.55);
        }
        return typeof w.row === "number" && Math.hypot(w.row - piece.row, w.col - piece.col) <= 1.55;
      });
      if (nearGlacialWall) def += 0.5;
    }
  }

  for (const d of gameState?.debuffs || []) {
    if (!d || d.pieceId !== piece.id) continue;
    if (
      d.name === "ShatterfangDef" ||
      d.name === "ArmorShredDef" ||
      d.name === "HeatWaveScorch" ||
      d.name === "FireStormScorch"
    ) {
      def -= safe(d.amount);
    }
  }

  if (gameState?.pieces && piece.team === "ash") {
    const hasNearbyMagmaShaper = gameState.pieces.some(
      (other) =>
        other &&
        other.id !== piece.id &&
        other.team === "ash" &&
        other.key === "ashMagmaShaper" &&
        (other.currentHp === undefined || other.currentHp > 0) &&
        !other.isTrapped &&
        Math.hypot(other.row - piece.row, other.col - piece.col) <= 1.55
    );
    if (hasNearbyMagmaShaper) def += 1;
  }

  if (
    (gameState?.unstableGrounds || []).some(
      (g) =>
        (g.row ?? g.r) === Math.round(piece.row) &&
        (g.col ?? g.c) === Math.round(piece.col) &&
        (g.creatorTeam ?? g.creator?.team ?? g.team) !== piece.team
    )
  )
    def -= C.ABILITY_VALUES.UnstableGround?.damage || 0;

  if (gameState?.factionPassives?.[piece.team]?.ascension?.HomeFieldAdvantage) {
    if (
      (piece.team === "snow"
        ? boardFor(gameState).layout.bottomLayout
        : boardFor(gameState).layout.topLayout
      ).some(([r, c]) => Math.round(r) === Math.round(piece.row) && Math.round(c) === Math.round(piece.col))
    )
      def += 1;
  }

  return Math.max(0, def);
}

// SECTION: EFFECTIVE CONTROL
export function getEffectiveControl(piece, gameState, formation = null, dynamicStats = undefined) {
  if (!piece) return 0;
  let ctrl = typeof piece.control === "number" ? piece.control : 0.1;

  if (dynamicStats === undefined) dynamicStats = getUnitDynamicStats(piece, gameState);
  if (dynamicStats?.controlBonus) {
    ctrl += dynamicStats.controlBonus;
  }

  if (gameState) {
    const synergy = formation ?? getFormationSynergyBonuses(piece, gameState);
    if (synergy?.ctrlBonus) {
      ctrl += synergy.ctrlBonus;
    }
  }

  if (gameState?.factionPassives?.[piece.team]?.ascension?.GlacialSpread) {
    ctrl += 0.1;
  }

  if (gameState && gameState.debuffs) {
    const lock = gameState.debuffs.find(d => d.pieceId === piece.id && d.name === "ColdFarewellControlLock");
    if (lock) {
      return 0;
    }
  }

  return Math.max(0, Math.round(ctrl * 100) / 100);
}

// SECTION: EFFECTIVE AGILITY
export function getEffectiveAgility(piece, gameState, dynamicStats = undefined) {
  let agi = typeof piece.agility === "number" ? piece.agility : 2;

  if (dynamicStats === undefined) dynamicStats = getUnitDynamicStats(piece, gameState);
  if (dynamicStats?.agilityBonus) {
    agi += dynamicStats.agilityBonus;
  }

  if (gameState?.factionPassives?.[piece.team]?.ascension?.GlacialSpread) {
    agi += 0.1;
  }

  if (
    piece.team === "ash" &&
    gameState?.factionPassives?.ash?.ascension?.phantomVanguard &&
    getSynergyTier(piece) === "light"
  ) {
    agi += 0.3;
  }

  if (
    piece.team === "ash" &&
    gameState?.factionPassives?.ash?.ascension?.nightLunge &&
    (piece.key === "ashAshTyrant" || getSynergyTier(piece) === "light")
  ) {
    agi += 0.1;
  }

  if (gameState && Array.isArray(gameState.temporaryBoosts)) {
    for (const boost of gameState.temporaryBoosts) {
      if (boost && boost.pieceId === piece.id && boost.name === "BloodlustAgi") {
        agi += safe(boost.amount);
      }
    }
  }

  const debuffs = gameState && Array.isArray(gameState.debuffs) ? gameState.debuffs : [];
  for (let i = 0; i < debuffs.length; i++) {
    const debuff = debuffs[i];
    if (!debuff || debuff.pieceId !== piece.id) continue;
    const name = debuff.name;
    if (
      name === "ColdFarewellAgi" ||
      name === "FreezingGaleChill" ||
      name === "FreezingGaleAura" ||
      name === "BitingCrosswindAgi" ||
      name === "MoltenTetherAgi"
    ) {
      agi -= safe(debuff.amount);
    } else if (debuff.type === "frostbite" && debuff.agiDebuff > 0) {
      agi -= safe(debuff.agiDebuff);
    }
  }

  return Math.max(0, Math.round(agi * 100) / 100);
}

// SECTION: COMBAT DAMAGE
function shouldIgnoreDefenseExecutionersEdge(attacker, defender, gameState) {
  if (!attacker || !defender || !gameState?.factionPassives?.[attacker.team]?.ascension?.ExecutionersEdge) {
    return false;
  }
  const baseStr = C.PIECE_TYPES[attacker.key]?.stats?.strength ?? attacker.strength ?? 1;
  // Preserve the original recipients after their base Strength rose to 2.5+.
  if (baseStr !== 1 && baseStr !== 2 && attacker.key !== 'ashSlagMortar' && attacker.key !== 'ashBloodWing' && attacker.key !== 'ashAshMimic') return false;
  const maxHp = defender.maxHp ?? C.PIECE_TYPES[defender.key]?.stats?.hp ?? 5;
  const defHp = typeof defender.currentHp === "number" ? defender.currentHp : maxHp;
  return defHp <= maxHp * 0.5;
}

export function computeCombatDamage(attacker, defender, gameState) {
  const str = Math.max(0, getEffectiveStrength(attacker, gameState, defender));
  if (str <= 0) return 0;
  const ignoreDef = shouldIgnoreDefenseExecutionersEdge(attacker, defender, gameState);
  let def = ignoreDef ? 0 : Math.max(0, getEffectiveDefense(defender, gameState));
  if (!ignoreDef && attacker?.ignoreDefAmount) {
    def = Math.max(0, def - attacker.ignoreDefAmount);
  }
  const attackerAsc = gameState?.factionPassives?.[attacker?.team]?.ascension;
  if (!ignoreDef && (attackerAsc?.brittleImpact || attackerAsc?.BrittleImpact) && def >= 2) {
    def = Math.max(0, def - 1);
  }
  const hasCoords =
    typeof attacker.row === "number" &&
    typeof attacker.col === "number" &&
    typeof defender.row === "number" &&
    typeof defender.col === "number";
  const chebyshevDist = hasCoords
    ? Math.max(Math.abs(defender.row - attacker.row), Math.abs(defender.col - attacker.col))
    : 0;
  const isRanged = C.isRangedAttacker(attacker);
  const attackerRange = attacker?.range ?? C.PIECE_TYPES[attacker?.key]?.stats?.range ?? 1;
  const isRangedRange = isRanged || attackerRange > 1.5;
  const hasMomentum = !isRanged && chebyshevDist >= 2;
  const isPointBlank = isRanged && hasCoords && chebyshevDist <= 1;
  const agiDiff = Math.round((getEffectiveAgility(defender, gameState) - getEffectiveAgility(attacker, gameState)) * 10) / 10;
  const isGlancing = agiDiff >= 1.5;
  const multiplier =
    (hasMomentum ? 1.15 : 1) *
    (isPointBlank ? 0.85 : 1) *
    (isGlancing ? 0.85 : 1);
  let dmg = str * multiplier * (6 / (def + 6));

  if (defender?.key === "snowYeti" && isRangedRange) {
    dmg = Math.max(0.1, dmg - 1);
  }

  const defenderAsc = gameState?.factionPassives?.[defender?.team]?.ascension;
  if (defender?.team === "ash" && defenderAsc?.smokescreen && (isRanged || attackerRange >= 2.5)) {
    dmg = Math.max(0.1, dmg - 0.5);
  }

  const isDefenderRooted = Boolean(defender?.isRooted) || (defender?.rootedFor || 0) > 0;
  if (attacker?.key === "snowGlacialBrute") {
    const defMaxHp = defender?.maxHp ?? C.PIECE_TYPES[defender?.key]?.stats?.hp ?? 5;
    const defCurHp = typeof defender?.currentHp === "number" ? defender.currentHp : defMaxHp;
    if (isDefenderRooted || defCurHp < defMaxHp * 0.5) {
      dmg += (attacker.isVeteran || attacker.isVeteranExecutionersChill) ? 1.5 : 1;
    }
  }

  if ((attackerAsc?.shatteredGuard || attackerAsc?.ShatteredGuard) && isDefenderRooted) {
    dmg += 1;
  }

  const isDefenderTethered = (gameState?.moltenTethers || []).some(
    (mt) => mt && mt.duration > 0 && (mt.unitAId === defender?.id || mt.unitBId === defender?.id)
  );
  if (attackerAsc?.ironShackles && (isDefenderRooted || isDefenderTethered)) {
    dmg += 0.5;
  }

  if (
    attacker?.key === "snowPermafrostRavager" &&
    (attacker.isVeteran || attacker.isVeteranBloodlustFrenzy) &&
    (gameState?.debuffs || []).some(
      (d) => d && d.pieceId === defender?.id && (d.name === "ShatterfangDef" || d.name === "ArmorShredDef")
    )
  ) {
    dmg += 0.5;
  }

  // Ash Ascension: Siegebreaker (+1.0 bonus damage against shielded enemies)
  if (
    attacker?.team === "ash" &&
    attackerAsc?.siegebreaker &&
    Array.isArray(gameState?.shields) &&
    gameState.shields.some((s) => s && s.pieceId === defender?.id && (s.hp ?? 1) > 0)
  ) {
    dmg += 1.0;
  }

  return Math.max(0.1, Math.round(dmg * 10) / 10);
}

export { getPushbackDistance } from "./combatHelpers.js";

// SECTION: DEAL DAMAGE
export function dealDamage(attacker, defender, gameState) {
  if (!attacker || !defender) return 0;

  const dmg = computeCombatDamage(attacker, defender, gameState);

  if (typeof defender.currentHp !== "number") {
    const fallbackHp = C.PIECE_TYPES[defender.key]?.stats?.hp || 5;
    defender.maxHp = fallbackHp;
    defender.currentHp = fallbackHp;
  }

  attacker.turnsOutOfCombat = 0;
  defender.turnsOutOfCombat = 0;

  let actualDmg = Math.min(defender.currentHp, dmg);
  if (isUnitInvulnerable(defender, gameState)) {
    actualDmg = 0;
  }

  if (actualDmg > 0) {
    const shieldRes = applyShieldAbsorption(defender, actualDmg, gameState, { mutate: true });
    actualDmg = shieldRes.remainingDmg;
  }

  defender.currentHp = Math.max(0, Math.round((defender.currentHp - actualDmg) * 10) / 10);
  if (Math.abs(defender.currentHp - Math.round(defender.currentHp)) < 1e-4) {
    defender.currentHp = Math.round(defender.currentHp);
  }

  if (gameState.fateLinks && actualDmg > 0) {
    gameState.fateLinks.forEach(fl => {
      if (fl.sourceId === defender.id) {
        const boundEnemy = gameState.pieces.find(p => p.id === fl.targetId);
        if (boundEnemy && (typeof boundEnemy.currentHp !== "number" || boundEnemy.currentHp > 0) && !isUnitInvulnerable(boundEnemy, gameState)) {
          boundEnemy.turnsOutOfCombat = 0;
          boundEnemy.currentHp = Math.max(0, Math.round((boundEnemy.currentHp - actualDmg) * 10) / 10);
          if (Math.abs(boundEnemy.currentHp - Math.round(boundEnemy.currentHp)) < 1e-4) {
            boundEnemy.currentHp = Math.round(boundEnemy.currentHp);
          }
          if (boundEnemy.currentHp <= 0) {
            gameState.pendingCaptures = gameState.pendingCaptures || [];
            gameState.pendingCaptures.push({ capturedId: boundEnemy.id, attackerId: attacker.id });
          }
          if (!gameState.quiet) {
            gameState.events = gameState.events || [];
            gameState.events.push({
              type: "ANIMATION",
              name: "FateLinkMirror",
              sourceId: defender.id,
              targetId: boundEnemy.id
            });
          }
        }
      }
    });
  }

  // Obsidian Binder: Molten Tether echo damage (50% / 65% Veteran)
  if (actualDmg > 0 && Array.isArray(gameState.moltenTethers) && gameState.moltenTethers.length > 0) {
    for (const mt of gameState.moltenTethers) {
      if (!mt || (mt.duration !== undefined && mt.duration <= 0)) continue;
      if (mt.unitAId !== defender.id && mt.unitBId !== defender.id) continue;
      const partnerId = mt.unitAId === defender.id ? mt.unitBId : mt.unitAId;
      const partner = (gameState.pieces || []).find((p) => p && p.id === partnerId);
      if (!partner || partner.team === mt.team) continue;
      if (typeof partner.currentHp === "number" && partner.currentHp <= 0) continue;
      if (isUnitInvulnerable(partner, gameState)) continue;
      const echoRatio = mt.echoRatio ?? 0.5;
      const echoDmg = Math.max(0.1, Math.round(actualDmg * echoRatio * 10) / 10);
      partner.turnsOutOfCombat = 0;
      partner.currentHp = Math.max(0, Math.round((partner.currentHp - echoDmg) * 10) / 10);
      if (Math.abs(partner.currentHp - Math.round(partner.currentHp)) < 1e-4) {
        partner.currentHp = Math.round(partner.currentHp);
      }
      if (partner.currentHp <= 0) {
        gameState.pendingCaptures = gameState.pendingCaptures || [];
        gameState.pendingCaptures.push({ capturedId: partner.id, attackerId: attacker.id });
      }
    }
  }

  attacker.damageDealt = (attacker.damageDealt || 0) + actualDmg;
  if (actualDmg > 0) {
    invalidateStatCache(gameState);
    markVoronoiDirty(gameState);
  }

  return actualDmg;
}

// SECTION: IS CAPTURE SUCCESSFUL
export function isCaptureSuccessful(attacker, defender, gameState) {
  dealDamage(attacker, defender, gameState);
  return defender.currentHp <= 0;
}

// SECTION: PREVIEW DAMAGE
export function previewDamage(attacker, defender, gameState) {
  if (isUnitInvulnerable(defender, gameState)) {
    return { dmg: 0, isFatal: false };
  }
  const dmg = computeCombatDamage(attacker, defender, gameState);
  const { remainingDmg: actualDmg } = applyShieldAbsorption(defender, dmg, gameState, { mutate: false });

  const defHp =
    typeof defender.currentHp === "number"
      ? defender.currentHp
      : C.PIECE_TYPES[defender.key]?.stats?.hp || 5;
  return { dmg: actualDmg, isFatal: actualDmg >= defHp };
}

// SECTION: MOVE RADIUS
export function getPieceMoveRadius(piece, gameState) {
  if (!piece) return 2;

  if (piece.isCounterStance) {
    return 0;
  }

  if (gameState?.pendingHitAndRun?.pieceId === piece.id) {
    return gameState.pendingHitAndRun.maxDist ?? 1.5;
  }

  if (gameState?.testMode) {
    if (UNIT_REGISTRY[piece.key]) {
      return 10;
    }
    return 0;
  }

  return getEffectiveAgility(piece, gameState);
}

export function getPieceAttackRadius(piece, gameState, moveRadius, stats) {
  if (!piece) return 0;
  if (!C.isRangedAttacker(piece)) {
    const base = moveRadius ?? getPieceMoveRadius(piece, gameState);
    const dynamicStats = stats === undefined ? getUnitDynamicStats(piece, gameState) : stats;
    return Math.max(0, base + (dynamicStats?.rangeBonus || 0) - 0.1);
  }
  if (piece.key === "snowGlacierMonk" && piece.isCounterStance) {
    return Math.max(2.5, piece.range ?? 2.5) - 0.4;
  }
  return (piece.range ?? C.PIECE_TYPES[piece.key]?.stats?.range ?? 2) - 0.4;
}

// Include the existing targeting tolerance and absorb rounding at fractional boundaries.
export function attackLimit(piece, gs, radius = getPieceAttackRadius(piece, gs)) {
  return radius + (C.isRangedAttacker(piece) ? 0.15 : 0.05) + 1e-9;
}

// SECTION: MOVE CACHE STATS
export const moveCacheStats = {
  hits: 0,
  misses: 0,
  globalSigClears: 0,
  reasonNoEntry: 0,
  reasonPosOrRadiusChanged: 0,
  reasonLocalBoxChanged: 0,
  reasonFlagsChanged: 0,
  reasonFractional: 0,
  reasonBypass: 0
};

export function resetMoveCacheStats() {
  moveCacheStats.hits = 0;
  moveCacheStats.misses = 0;
  moveCacheStats.globalSigClears = 0;
  moveCacheStats.reasonNoEntry = 0;
  moveCacheStats.reasonPosOrRadiusChanged = 0;
  moveCacheStats.reasonLocalBoxChanged = 0;
  moveCacheStats.reasonFlagsChanged = 0;
  moveCacheStats.reasonFractional = 0;
  moveCacheStats.reasonBypass = 0;
}

// SECTION: SCRATCH BUFFERS
const _mvBestDist = new Float64Array(100);
const _mvMoveGrid = new Uint8Array(100);
const _mvTrapGrid = new Uint8Array(100);
let _mvQR = new Int32Array(256);
let _mvQC = new Int32Array(256);
let _mvQD = new Float64Array(256);
const _mvLocWR = new Float64Array(128);
const _mvLocWC = new Float64Array(128);
const _mvLocWSq = new Float64Array(128);
const _mvLocOR = new Float64Array(128);
const _mvLocOC = new Float64Array(128);
const _mvLocId = new Int32Array(128);
const _mvLocKind = new Uint8Array(128);

function growMoveQueue() {
  const nextLen = _mvQR.length * 2;
  const nR = new Int32Array(nextLen);
  const nC = new Int32Array(nextLen);
  const nD = new Float64Array(nextLen);
  nR.set(_mvQR);
  nC.set(_mvQC);
  nD.set(_mvQD);
  _mvQR = nR;
  _mvQC = nC;
  _mvQD = nD;
}

function hashCombatStateForMoves(gs) {
  let ch = 13;
  const boosts = gs.temporaryBoosts;
  if (boosts?.length) {
    ch = (ch * 31 + boosts.length) | 0;
    for (let i = 0; i < boosts.length; i++) {
      const b = boosts[i];
      if (!b) continue;
      ch = (ch * 31 + (b.pieceId | 0) + Math.round((b.amount || 0) * 10) * 7 + (b.name ? b.name.charCodeAt(0) + b.name.length * 3 : 0)) | 0;
    }
  }
  const dbs = gs.debuffs;
  if (dbs?.length) {
    ch = (ch * 31 + dbs.length) | 0;
    for (let i = 0; i < dbs.length; i++) {
      const d = dbs[i];
      if (!d) continue;
      ch = (ch * 31 + (d.pieceId | 0) + Math.round(((d.amount || 0) + (d.strDebuff || 0)) * 10) * 11 + (d.name ? d.name.charCodeAt(0) + d.name.length * 5 : 0)) | 0;
    }
  }
  const sh = gs.shields;
  if (sh?.length) {
    ch = (ch * 31 + sh.length) | 0;
    for (let i = 0; i < sh.length; i++) {
      const s = sh[i];
      if (!s) continue;
      ch = (ch * 31 + (s.pieceId | 0) + Math.round((s.hp ?? 1) * 10) * 13) | 0;
    }
  }
  const mk = gs.markedPieces;
  if (mk?.length) {
    ch = (ch * 31 + mk.length) | 0;
    for (let i = 0; i < mk.length; i++) {
      if (mk[i]) ch = (ch * 31 + (mk[i].targetId | 0) * 17) | 0;
    }
  }
  const mt = gs.moltenTethers;
  if (mt?.length) {
    ch = (ch * 31 + mt.length) | 0;
    for (let i = 0; i < mt.length; i++) {
      const m = mt[i];
      if (m && (m.duration === undefined || m.duration > 0)) {
        ch = (ch * 31 + (m.unitAId | 0) * 19 + (m.unitBId | 0) * 23) | 0;
      }
    }
  }
  return ch;
}

// SECTION: GET VALID MOVES
export function getValidMoves(piece, gameState, options = {}) {
  const bypassMoveCache = Boolean(options?.bypassMoveCache);
  if (!piece || piece.stuck > 0 || isUnitRooted(piece) || isUnitDazed(piece) || piece.isTrapped) return [];
  const moves = [],
    boardMap = gameState.pieces || [],
    debuffs = gameState.debuffs || [];
  const isRestricted = debuffs.some(
    (d) => d.pieceId === piece.id && d.name === "Hamstrung"
  );
  const isIcyHighways =
    piece.team === "snow" &&
    gameState.factionPassives?.snow?.territory?.IcyHighways;
  const voids = gameState.voidSquares || [],
    walls = gameState.glacialWalls || [];
  const hazards = gameState.unstableGrounds || [];
  // A read-only batch of move queries can validate the grid once.
  const spatial = options?.spatial ?? ensureSpatialGrid(gameState);
  const moveRadius = getPieceMoveRadius(piece, gameState);

  const pendingHR = gameState?.pendingHitAndRun?.pieceId === piece.id ? (gameState.pendingHitAndRun.maxDist ?? 1.5) : -1;
  const isRanged = C.isRangedAttacker(piece);
  const mortarMinR = piece.key === "ashSlagMortar"
    ? ((piece.isVeteran || piece.isVeteranHeavyPayload) ? 1.2 : 1.5)
    : 0;
  const attackReach = getPieceAttackRadius(piece, gameState, moveRadius);
  const attackBudget = attackLimit(piece, gameState, attackReach);
  const reachRadius = Math.max(moveRadius, attackReach);
  const reachPad = piece.isAcrobat || isIcyHighways ? Math.max(reachRadius, 2.2) : reachRadius;
  const minBoxR = Math.max(0, Math.floor(piece.row - reachPad - 1));
  const maxBoxR = Math.min(C.ROWS - 1, Math.ceil(piece.row + reachPad + 1));
  const minBoxC = Math.max(0, Math.floor(piece.col - reachPad - 1));
  const maxBoxC = Math.min(C.COLS - 1, Math.ceil(piece.col + reachPad + 1));

  const board = boardFor(gameState);
  const edge = board.min;
  const globalMoveSig =
    board.cacheBit |
    (gameState?.testMode ? 1 : 0) |
    (gameState?.factionPassives?.ash?.territory?.ScorchedEarth ? 2 : 0) |
    (gameState?.factionPassives?.snow?.ascension?.TargetedWeakness ? 4 : 0) |
    (gameState?.factionPassives?.ash?.ascension?.TargetedWeakness ? 8 : 0) |
    (gameState?.factionPassives?.ash?.ascension?.smokescreen ? 16 : 0) |
    (gameState?.factionPassives?.ash?.ascension?.siegebreaker ? 32 : 0) |
    (gameState?.factionPassives?.ash?.ascension?.ironShackles ? 64 : 0) |
    (gameState?.factionPassives?.ash?.ascension?.ruthlessPursuit ? 128 : 0) |
    (gameState?.factionPassives?.ash?.ascension?.ExecutionersEdge ? 256 : 0) |
    ((gameState?.factionPassives?.snow?.ascension?.brittleImpact || gameState?.factionPassives?.snow?.ascension?.BrittleImpact) ? 512 : 0) |
    ((gameState?.factionPassives?.snow?.ascension?.shatteredGuard || gameState?.factionPassives?.snow?.ascension?.ShatteredGuard) ? 1024 : 0);
  let localSig = 0;
  let posKey = '';
  let flagsKey = '';
  let moveCacheKey = '';
  if (spatial) {
    if (spatial.globalMoveSig !== globalMoveSig) {
      if (spatial.moveCache.size > 0) moveCacheStats.globalSigClears++;
      spatial.globalMoveSig = globalMoveSig;
      writableMoves(spatial, true);
    }
    const localFractional = Boolean(spatial.hasFractionalPiece && !spatial.fractionalPieces);
    if (!bypassMoveCache && localFractional) {
      moveCacheStats.misses++;
      moveCacheStats.reasonFractional++;
    } else {
      const blk = spatial.blockerGrid;
      let h = 17;
      for (let r = minBoxR; r <= maxBoxR; r++) {
        const ro = r * 10;
        for (let c = minBoxC; c <= maxBoxC; c++) {
          const idx = ro + c;
          const op = occupant(spatial, idx);
          const b = blk[idx];
          if (op) {
            const opInv = (op.hasHelpFromAboveActive ? 1 : 0) | (op.hasDeathMeteorInvincibility ? 2 : 0) | (op.isCounterStance ? 4 : 0) | (op.isVeteran ? 8 : 0);
            h = (h * 31 + idx * 17 + (op.id | 0) + (op.team === 'ash' ? 1024 : 2048) + Math.round((op.currentHp ?? 0) * 10) * 7 + (op.def ?? 0) * 13 + opInv * 29) | 0;
          }
          if (b) h = (h * 31 + b + (idx << 3)) | 0;
        }
      }
      if (spatial.hasFractionalPiece && spatial.fractionalPieces) {
        const fps = spatial.fractionalPieces;
        for (let i = 0; i < fps.length; i++) {
          const fp = fps[i];
          if (fp && fp.row >= minBoxR - 1 && fp.row <= maxBoxR + 1 && fp.col >= minBoxC - 1 && fp.col <= maxBoxC + 1) {
            const fpInv = (fp.hasHelpFromAboveActive ? 1 : 0) | (fp.hasDeathMeteorInvincibility ? 2 : 0) | (fp.isCounterStance ? 4 : 0) | (fp.isVeteran ? 8 : 0);
            h = (h * 31 + (fp.id | 0) + Math.round(fp.row * 1000) * 17 + Math.round(fp.col * 1000) * 23 + (fp.team === 'ash' ? 1 : 2) * 1024 + fpInv * 29) | 0;
          }
        }
      }
      if (isIcyHighways) {
        const pr = piece.row, pc = piece.col;
        const st = gameState.snowTerritory;
        let th = hasTerritory(st, `${pr},${pc}`) ? 1 : 0;
        for (let d = 1; d <= 2; d++) {
          th = (th << 1) | (hasTerritory(st, `${pr - d},${pc}`) ? 1 : 0);
          th = (th << 1) | (hasTerritory(st, `${pr + d},${pc}`) ? 1 : 0);
          th = (th << 1) | (hasTerritory(st, `${pr},${pc - d}`) ? 1 : 0);
          th = (th << 1) | (hasTerritory(st, `${pr},${pc + d}`) ? 1 : 0);
        }
        h = (h * 31 + th) | 0;
      }
      for (let i = 0; i < hazards.length; i++) {
        const g = hazards[i];
        if (!g) continue;
        const gr = g.row ?? g.r;
        const gc = g.col ?? g.c;
        if (gr >= minBoxR && gr <= maxBoxR && gc >= minBoxC && gc <= maxBoxC) {
          const gTeam = g.creatorTeam ?? g.creator?.team ?? g.team;
          h = (h * 31 + (Math.round(gr) << 4) + Math.round(gc) + (gTeam === 'ash' ? 512 : 256)) | 0;
        }
      }
      const terrains = gameState.specialTerrains || [];
      for (let i = 0; i < terrains.length; i++) {
        const t = terrains[i];
        if (t && (t.type === 'beacon' || t.type === 'magmaShards' || t.type === 'crater')) {
          const tr = Math.round(t.row), tc = Math.round(t.col);
          if (tr >= minBoxR && tr <= maxBoxR && tc >= minBoxC && tc <= maxBoxC) {
            const typeTag = t.type === 'beacon' ? 1 : t.type === 'magmaShards' ? 2 : 3;
            h = (h * 31 + (tr << 4) + tc + typeTag * 19) | 0;
          }
        }
      }
      h = (h * 31 + hashCombatStateForMoves(gameState)) | 0;
      localSig = h;

      posKey = `${piece.row},${piece.col},${moveRadius},${attackReach}`;
      flagsKey = `${isRestricted ? 1 : 0},${isIcyHighways ? 1 : 0},${piece.isCounterStance ? 1 : 0},${piece.isAcrobat ? 1 : 0},${piece.isVeteran ? 1 : 0},${piece.strength ?? 0},${piece.shrineBoost || 0},${piece.anchorBoost || 0},${piece.heat || 0},${piece.coiledCharges || 0},${piece.ignoreDefAmount || 0},${piece.range ?? 0},${piece.agility ?? 0},${piece.hasHelpFromAboveActive ? 1 : 0},${pendingHR}`;
      moveCacheKey = `${posKey}|${flagsKey}|${localSig}`;
      if (!bypassMoveCache) {
        const cached = spatial.moveCache.get(piece.id);
        if (cached && cached.key === moveCacheKey) {
          moveCacheStats.hits++;
          return options?.readOnly ? cached.moves : cached.moves.slice();
        }
        const sharedCache = spatial.sharedMoveCache || getActiveSharedMoveCache();
        if (sharedCache) {
          const sharedKey = `${globalMoveSig}|${piece.id}|${moveCacheKey}`;
          const sharedMoves = sharedCache.get(sharedKey);
          if (sharedMoves) {
            moveCacheStats.hits++;
            writableMoves(spatial).set(piece.id, { key: moveCacheKey, posKey, flagsKey, moves: sharedMoves });
            return options?.readOnly ? sharedMoves : sharedMoves.slice();
          }
        }
        moveCacheStats.misses++;
        if (!cached) moveCacheStats.reasonNoEntry++;
        else if (cached.posKey !== posKey) moveCacheStats.reasonPosOrRadiusChanged++;
        else if (cached.flagsKey !== flagsKey) moveCacheStats.reasonFlagsChanged++;
        else moveCacheStats.reasonLocalBoxChanged++;
      } else {
        moveCacheStats.reasonBypass++;
      }
    }
  }

  const getCellPiece = (r, c) => {
    if (spatial && !spatial.hasFractionalPiece && Number.isInteger(r) && Number.isInteger(c) && r >= 0 && r < C.ROWS && c >= 0 && c < C.COLS) {
      return occupant(spatial, r * 10 + c);
    }
    return C.getPieceAt(r, c, boardMap);
  };

  const isFree = (r, c) => {
    if (!insideBoard(gameState, r, c)) return false;
    const gridR = Math.round(r);
    const gridC = Math.round(c);
    if (spatial && !spatial.hasFractionalPiece && gridR >= 0 && gridR < C.ROWS && gridC >= 0 && gridC < C.COLS) {
      return spatial.blockerGrid[gridR * 10 + gridC] === 0;
    }
    const hasCrater = (gameState.specialTerrains || []).some(t => t.type === 'crater' && Math.round(t.row) === gridR && Math.round(t.col) === gridC);
    return !walls.some((w) => w.row === gridR && w.col === gridC) &&
      !voids.some((v) => v.row === gridR && v.col === gridC) &&
      !hasCrater;
  };

  if (gameState?.pendingHitAndRun?.pieceId === piece.id) {
    const maxDist = gameState.pendingHitAndRun.maxDist ?? 1.5;
    const stepMoves = [];
    for (let r = Math.max(0, Math.floor(piece.row - maxDist)); r <= Math.min(C.ROWS - 1, Math.ceil(piece.row + maxDist)); r++) {
      for (let c = Math.max(0, Math.floor(piece.col - maxDist)); c <= Math.min(C.COLS - 1, Math.ceil(piece.col + maxDist)); c++) {
        if (r === piece.row && c === piece.col) continue;
        if (Math.hypot(r - piece.row, c - piece.col) > maxDist + 0.35) continue;
        if (!isFree(r, c) || getCellPiece(r, c)) continue;
        const los = C.hasLineOfSight(piece.row, piece.col, r, c, gameState, { ignoredPieceId: piece.id, spatial });
        if (los.hasLos) stepMoves.push({ row: r, col: c, isHitAndRunReposition: true });
      }
    }
    if (spatial && !bypassMoveCache) {
      writableMoves(spatial).set(piece.id, { key: moveCacheKey, posKey, flagsKey, moves: stepMoves });
      const sharedCache = spatial.sharedMoveCache || getActiveSharedMoveCache();
      if (sharedCache) sharedMoveCacheSet(sharedCache, `${globalMoveSig}|${piece.id}|${moveCacheKey}`, stepMoves);
    }
    return options?.readOnly ? stepMoves : stepMoves.slice();
  }

  if (piece.isCounterStance) {
    if (!C.isRangedAttacker(piece)) return [];
    const rangedTargets = [];
    (gameState.pieces || []).forEach((target) => {
      if (!target || target.team === piece.team) return;
      if (typeof target.currentHp === "number" && target.currentHp <= 0) return;
      const dTarget = Math.hypot(target.row - piece.row, target.col - piece.col);
      if (dTarget > attackBudget || (mortarMinR > 0 && dTarget <= mortarMinR)) return;
      if (previewDamage(piece, target, gameState).dmg <= 0) return;
      const los = C.hasLineOfSight(piece.row, piece.col, target.row, target.col, gameState, {
        ignoredPieceId: piece.id,
        targetPieceId: target.id,
        spatial
      });
      if (los.hasLos && insideBoard(gameState, Math.round(target.row), Math.round(target.col))) {
        rangedTargets.push({ row: Math.round(target.row), col: Math.round(target.col) });
      }
    });
    if (spatial && !bypassMoveCache) {
      writableMoves(spatial).set(piece.id, { key: moveCacheKey, posKey, flagsKey, moves: rangedTargets });
      const sharedCache = spatial.sharedMoveCache || getActiveSharedMoveCache();
      if (sharedCache) sharedMoveCacheSet(sharedCache, `${globalMoveSig}|${piece.id}|${moveCacheKey}`, rangedTargets);
    }
    return options?.readOnly ? rangedTargets : rangedTargets.slice();
  }

  const hostileTrapGrid = _mvTrapGrid;
  hostileTrapGrid.fill(0);
  for (let i = 0; i < hazards.length; i++) {
    const g = hazards[i];
    if (g && (g.creatorTeam ?? g.creator?.team ?? g.team) !== piece.team) {
      const gr = Math.round(g.row ?? g.r), gc = Math.round(g.col ?? g.c);
      if (gr >= 0 && gr < C.ROWS && gc >= 0 && gc < C.COLS) hostileTrapGrid[gr * 10 + gc] = 1;
    }
  }
  const specialTerrains = gameState.specialTerrains || [];
  for (let i = 0; i < specialTerrains.length; i++) {
    const t = specialTerrains[i];
    if (!t) continue;
    if ((t.type === "beacon" && piece.team !== "snow") || (t.type === "magmaShards" && piece.team === "snow")) {
      const gr = Math.round(t.row), gc = Math.round(t.col);
      if (gr >= 0 && gr < C.ROWS && gc >= 0 && gc < C.COLS) hostileTrapGrid[gr * 10 + gc] = 1;
    }
  }

  const hasArcWalls = Boolean(spatial && spatial.arcWalls && spatial.arcWalls.length > 0);
  const useFastLos = Boolean(spatial && !hasArcWalls && !spatial.obsOverflow);
  let locN = 0;
  const locWR = _mvLocWR;
  const locWC = _mvLocWC;
  const locWSq = _mvLocWSq;
  const locOR = _mvLocOR;
  const locOC = _mvLocOC;
  const locId = _mvLocId;
  const locKind = _mvLocKind;
  if (useFastLos) {
    const totalObs = spatial.obsCount;
    const selfId = piece.id | 0;
    const oR = spatial.obsR, oC = spatial.obsC, oId = spatial.obsId, oK = spatial.obsKind;
    const sr = piece.row, sc = piece.col;
    for (let i = 0; i < totalObs; i++) {
      if (oK[i] === 0 && oId[i] === selfId) continue;
      const wr = oR[i] - sr;
      const wc = oC[i] - sc;
      const wsq = wr * wr + wc * wc;
      if (wsq < 0.01) continue;
      locWR[locN] = wr;
      locWC[locN] = wc;
      locWSq[locN] = wsq;
      locOR[locN] = oR[i];
      locOC[locN] = oC[i];
      locId[locN] = oId[i];
      locKind[locN] = oK[i];
      locN++;
    }
  }
  const fastHasLos = (toR, toC, targetPieceId = -2147483648) => {
    const dr = toR - piece.row;
    const dc = toC - piece.col;
    const distSq = dr * dr + dc * dc;
    if (distSq < 0.0225) return true;
    if (distSq <= 2.05 && (!spatial.fractionalPieces || spatial.fractionalPieces.length === 0)) return true;
    const totalDist = Math.sqrt(distSq);
    const invD = 1 / totalDist;
    const uR = dr * invD;
    const uC = dc * invD;
    const maxT = totalDist - 0.1;
    const radSq = 0.2304;
    const tId = targetPieceId | 0;
    for (let i = 0; i < locN; i++) {
      const wR = locWR[i];
      const wC = locWC[i];
      const t = wR * uR + wC * uC;
      if (t <= 0.1 || t >= maxT) continue;
      if (locWSq[i] - t * t >= radSq) continue;
      const kind = locKind[i];
      if (kind === 0) {
        if (tId !== -2147483648 && locId[i] === tId) continue;
        const drt = locOR[i] - toR;
        const dct = locOC[i] - toC;
        if (drt * drt + dct * dct < 0.2025) continue;
      } else if (kind === 2) {
        const drt = locOR[i] - toR;
        const dct = locOC[i] - toC;
        if (drt * drt + dct * dct < 0.2025) continue;
      }
      return false;
    }
    return true;
  };

  const startR = piece.row;
  const startC = piece.col;
  const maxDistBudget = moveRadius + 0.05;
  const canAdjFirst = moveRadius >= 1;
  const useFastGrid = Boolean(
    spatial &&
    Number.isInteger(startR) && Number.isInteger(startC) &&
    startR >= 0 && startR < C.ROWS && startC >= 0 && startC < C.COLS
  );

  if (useFastGrid) {
    const blk = spatial.blockerGrid;
    const fps = spatial.fractionalPieces;
    const fpLen = fps ? fps.length : 0;
    const bestDist = _mvBestDist;
    bestDist.fill(Infinity);
    const startIdx = startR * 10 + startC;
    bestDist.fill(0, startIdx, startIdx + 1);
    const moveGrid = _mvMoveGrid;
    moveGrid.fill(0);
    let qR = _mvQR;
    let qC = _mvQC;
    let qD = _mvQD;
    qR[0] = startR;
    qC[0] = startC;
    qD[0] = 0;
    let qLen = 1;

    while (qLen > 0) {
      let minIdx = 0;
      let minD = qD[0];
      for (let i = 1; i < qLen; i++) {
        const d = qD[i];
        if (d < minD) { minD = d; minIdx = i; }
      }
      const currR = qR[minIdx];
      const currC = qC[minIdx];
      const currD = minD;
      qLen--;
      if (minIdx !== qLen) {
        qR[minIdx] = qR[qLen];
        qC[minIdx] = qC[qLen];
        qD[minIdx] = qD[qLen];
      }
      if (currD > bestDist[currR * 10 + currC]) continue;

      for (let dr = -1; dr <= 1; dr++) {
        const nr = currR + dr;
        if (nr < edge || nr >= board.end) continue;
        const nrOff = nr * 10;
        const isDiagR = dr !== 0;
        for (let dc = -1; dc <= 1; dc++) {
          if (!isDiagR && dc === 0) continue;
          const isDiag = isDiagR && dc !== 0;
          if (isRestricted && isDiag) continue;

          const nc = currC + dc;
          if (nc < edge || nc >= board.end) continue;
          const nIdx = nrOff + nc;
          if (blk[nIdx] !== 0) continue;

          const nextD = currD + (isDiag ? Math.SQRT2 : 1);
          if (!(currD === 0 && canAdjFirst) && nextD > maxDistBudget) continue;
          if (nextD >= bestDist[nIdx]) continue;

          if (isDiag && ((blk[nrOff + currC] & 1) !== 0 || (blk[currR * 10 + nc] & 1) !== 0)) continue;

          bestDist.fill(nextD, nIdx, nIdx + 1);
          let target = occupant(spatial, nIdx);
          if (!target && fpLen > 0) {
            for (let fi = 0; fi < fpLen; fi++) {
              const fp = fps[fi];
              const dfr = fp.row - nr;
              if (dfr > 0.7 || dfr < -0.7) continue;
              const dfc = fp.col - nc;
              if (dfc > 0.7 || dfc < -0.7) continue;
              if (dfr * dfr + dfc * dfc < 0.49) { target = fp; break; }
            }
          }
          if (!target) {
            const hasLos = useFastLos
              ? fastHasLos(nr, nc)
              : C.hasLineOfSight(startR, startC, nr, nc, gameState, { ignoredPieceId: piece.id, spatial, booleanOnly: true }).hasLos;
            if (hasLos) moveGrid.fill(1, nIdx, nIdx + 1);
            if (hostileTrapGrid[nIdx] === 0 && nextD < maxDistBudget) {
              if (qLen >= qR.length) {
                growMoveQueue();
                qR = _mvQR; qC = _mvQC; qD = _mvQD;
              }
              qR[qLen] = nr; qC[qLen] = nc; qD[qLen] = nextD; qLen++;
            }
          } else if (target.team !== piece.team) {
            if (Math.hypot(target.row - startR, target.col - startC) > attackBudget) continue;
            const isSlagMortar = piece.key === "ashSlagMortar";
            const hasLos = isSlagMortar
              ? true
              : (useFastLos
                ? fastHasLos(target.row, target.col, target.id)
                : C.hasLineOfSight(startR, startC, target.row, target.col, gameState, { ignoredPieceId: piece.id, targetPieceId: target.id, spatial, booleanOnly: true }).hasLos);
            if (hasLos && previewDamage(piece, target, gameState).dmg > 0) {
              moveGrid.fill(1, nIdx, nIdx + 1);
            }
          } else if (nextD < maxDistBudget) {
            if (qLen >= qR.length) {
              growMoveQueue();
              qR = _mvQR; qC = _mvQC; qD = _mvQD;
            }
            qR[qLen] = nr; qC[qLen] = nc; qD[qLen] = nextD; qLen++;
          }
        }
      }
    }

    if (isRanged) {
      const isSlagMortar = piece.key === "ashSlagMortar";
      const pcs = gameState.pieces || [];
      for (let i = 0; i < pcs.length; i++) {
        const target = pcs[i];
        if (!target || target.team === piece.team) continue;
        if (typeof target.currentHp === "number" && target.currentHp <= 0) continue;
        const tr = Math.round(target.row);
        const tc = Math.round(target.col);
        if (!insideBoard(gameState, tr, tc) || moveGrid[tr * 10 + tc] === 1) continue;
        const drt = target.row - startR;
        const dct = target.col - startC;
        const maxR = attackBudget;
        const dSqTarget = drt * drt + dct * dct;
        if (dSqTarget > maxR * maxR || (mortarMinR > 0 && dSqTarget <= mortarMinR * mortarMinR)) continue;
        const hasLos = isSlagMortar
          ? true
          : (useFastLos
            ? fastHasLos(target.row, target.col, target.id)
            : C.hasLineOfSight(startR, startC, target.row, target.col, gameState, { ignoredPieceId: piece.id, targetPieceId: target.id, spatial, booleanOnly: true }).hasLos);
        if (hasLos && previewDamage(piece, target, gameState).dmg > 0) {
          if (tr >= 0 && tr < C.ROWS && tc >= 0 && tc < C.COLS) moveGrid[tr * 10 + tc] = 1;
        }
      }
    }

    for (let r = 0; r < C.ROWS; r++) {
      const ro = r * 10;
      for (let c = 0; c < C.COLS; c++) {
        if (moveGrid[ro + c] === 1) {
          if (mortarMinR > 0) {
            const occ = getCellPiece(r, c);
            if (occ && occ.team !== piece.team && Math.hypot(occ.row - startR, occ.col - startC) <= mortarMinR) continue;
          }
          moves.push({ row: r, col: c });
        }
      }
    }
  } else {
    const queue = [{ r: startR, c: startC, d: 0 }];
    const bestDist = new Map([[`${startR},${startC}`, 0]]);
    const normalMovesMap = new Map();

    while (queue.length > 0) {
      let minIdx = 0;
      for (let i = 1; i < queue.length; i++) {
        if (queue[i].d < queue[minIdx].d) minIdx = i;
      }
      const [curr] = queue.splice(minIdx, 1);
      const currKey = `${curr.r},${curr.c}`;
      if (curr.d > (bestDist.get(currKey) ?? Infinity)) continue;

      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          if (isRestricted && dr !== 0 && dc !== 0) continue;
          const nr = curr.r + dr;
          const nc = curr.c + dc;
          const posKey = `${nr},${nc}`;
          if (nr < 0 || nr >= C.ROWS || nc < 0 || nc >= C.COLS) continue;
          if (!isFree(nr, nc)) continue;
          const stepCost = (dr !== 0 && dc !== 0) ? Math.SQRT2 : 1;
          const nextD = curr.d + stepCost;
          if (!(curr.d === 0 && canAdjFirst) && nextD > maxDistBudget) continue;
          if (nextD >= (bestDist.get(posKey) ?? Infinity)) continue;
          if (dr !== 0 && dc !== 0 && (walls.some((w) => w.row === nr && w.col === curr.c) || walls.some((w) => w.row === curr.r && w.col === nc))) continue;

          bestDist.set(posKey, nextD);
          const target = getCellPiece(nr, nc);
          if (!target) {
            const hasLos = useFastLos
              ? fastHasLos(nr, nc)
              : C.hasLineOfSight(startR, startC, nr, nc, gameState, { ignoredPieceId: piece.id, spatial, booleanOnly: true }).hasLos;
            if (hasLos) normalMovesMap.set(posKey, { row: nr, col: nc });
            const gr = Math.round(nr), gc = Math.round(nc);
            if (!(gr >= 0 && gr < C.ROWS && gc >= 0 && gc < C.COLS && hostileTrapGrid[gr * 10 + gc] === 1) && nextD < maxDistBudget) {
              queue.push({ r: nr, c: nc, d: nextD });
            }
          } else if (target.team !== piece.team) {
            if (Math.hypot(target.row - startR, target.col - startC) > attackBudget) continue;
            if (previewDamage(piece, target, gameState).dmg > 0) {
              const hasLos = useFastLos
                ? fastHasLos(target.row, target.col, target.id)
                : C.hasLineOfSight(startR, startC, target.row, target.col, gameState, { ignoredPieceId: piece.id, targetPieceId: target.id, spatial, booleanOnly: true }).hasLos;
              if (hasLos) normalMovesMap.set(posKey, { row: nr, col: nc });
            }
          } else if (nextD < maxDistBudget) {
            queue.push({ r: nr, c: nc, d: nextD });
          }
        }
      }
    }

    if (isRanged) {
      (gameState.pieces || []).forEach((target) => {
        if (!target || target.team === piece.team) return;
        if (typeof target.currentHp === "number" && target.currentHp <= 0) return;
        const dTarget = Math.hypot(target.row - startR, target.col - startC);
        if (dTarget > attackBudget || (mortarMinR > 0 && dTarget <= mortarMinR)) return;
        if (previewDamage(piece, target, gameState).dmg <= 0) return;
        const los = C.hasLineOfSight(startR, startC, target.row, target.col, gameState, { ignoredPieceId: piece.id, targetPieceId: target.id, spatial });
        if (los.hasLos) {
          const tr = Math.round(target.row), tc = Math.round(target.col);
          if (!insideBoard(gameState, tr, tc)) return;
          const key = `${tr},${tc}`;
          if (!normalMovesMap.has(key)) normalMovesMap.set(key, { row: tr, col: tc });
        }
      });
    }
    moves.push(...normalMovesMap.values());
  }

  if (!isRestricted && (piece.isAcrobat || isIcyHighways)) for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const r1 = piece.row + dr,
        c1 = piece.col + dc,
        r2 = r1 + dr,
        c2 = c1 + dc;

      if (
        piece.isAcrobat &&
        !isRestricted &&
        (Math.abs(dr) + Math.abs(dc) === 1 || Math.abs(dr) === Math.abs(dc)) &&
        r2 >= 0 &&
        r2 < C.ROWS &&
        c2 >= 0 &&
        c2 < C.COLS
      ) {
        const intP = C.getPieceAt(r1, c1, gameState.pieces);
        if (intP?.team === piece.team && isFree(r1, c1) && isFree(r2, c2)) {
          const tgt = C.getPieceAt(r2, c2, gameState.pieces);
          if (
            !tgt ||
            (tgt.team !== piece.team &&
              previewDamage(piece, tgt, gameState).dmg > 0)
          ) {
            const exists = moves.some((m) => m.row === r2 && m.col === c2);
            if (!exists) moves.push({ row: r2, col: c2, isAcrobatJump: true });
          }
        }
      }

      if (
        isIcyHighways &&
        !isRestricted &&
        Math.abs(dr) + Math.abs(dc) === 1 &&
        r2 >= 0 &&
        r2 < C.ROWS &&
        c2 >= 0 &&
        c2 < C.COLS
      ) {
        if (
          hasTerritory(gameState.snowTerritory, `${piece.row},${piece.col}`) &&
          hasTerritory(gameState.snowTerritory, `${r1},${c1}`) &&
          hasTerritory(gameState.snowTerritory, `${r2},${c2}`) &&
          !C.getPieceAt(r1, c1, gameState.pieces) &&
          isFree(r1, c1) &&
          r2 >= 0 &&
          r2 < C.ROWS &&
          c2 >= 0 &&
          c2 < C.COLS &&
          isFree(r2, c2)
        ) {
          const tgt = C.getPieceAt(r2, c2, gameState.pieces);
          if (
            !tgt ||
            (tgt.team !== piece.team &&
              previewDamage(piece, tgt, gameState).dmg > 0)
          ) {
            const exists = moves.some((m) => m.row === r2 && m.col === c2);
            if (!exists) moves.push({ row: r2, col: c2, isIcyHighway: true });
          }
        }
      }
    }

  if (spatial && !bypassMoveCache) {
    writableMoves(spatial).set(piece.id, { key: moveCacheKey, posKey, flagsKey, moves });
    const sharedCache = spatial.sharedMoveCache || getActiveSharedMoveCache();
    if (sharedCache) sharedMoveCacheSet(sharedCache, `${globalMoveSig}|${piece.id}|${moveCacheKey}`, moves);
  }
  return options?.readOnly ? moves : moves.slice();
}

// SECTION: STATE UTILITIES
export function preloadImages(sources, callback, options = {}) {
  const imgs = {};
  if (typeof Image === "undefined") {
    if (callback) callback(imgs);
    return;
  }
  const keys = Object.keys(sources || {});
  if (!keys.length) return callback ? callback(imgs) : undefined;
  const { fetchPriority = "auto" } = options;
  let loaded = 0;
  keys.forEach((k) => {
    const img = new Image();
    img.decoding = "async";
    img.fetchPriority = fetchPriority;
    img.src = sources[k];
    img.onload = () => {
      imgs[k] = img;
      if (++loaded === keys.length && callback) callback(imgs);
    };
    img.onerror = () => {
      imgs[k] = img;
      if (++loaded === keys.length && callback) callback(imgs);
    };
  });
}
