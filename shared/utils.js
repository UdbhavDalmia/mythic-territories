/* ==========================================================================
   SECTION 1: POWER CALCULATION (LEGACY)
   Determines a unit's true combat strength by aggregating base stats, boosts,
   debuffs, terrain modifiers, and faction passives.
   Kept for badge rendering, AI scoring, and backwards-compatibility.
   ========================================================================== */
import * as C from "./constants.js";
import { UNIT_REGISTRY, isUnitInvulnerable, getUnitDynamicStats } from "./units/registry.js";
import { applyShieldAbsorption, applyAbilityDamage, registerStatHelpers } from "./combatHelpers.js";
import { ensureSpatialGrid, getCachedStat } from "./stateCache.js";

export { applyShieldAbsorption, applyAbilityDamage };

registerStatHelpers({
  getEffectiveDefense: (piece, gs) => getEffectiveDefense(piece, gs),
  getEffectiveStrength: (piece, gs, opponent) => getEffectiveStrength(piece, gs, opponent)
});

const safe = (v, d = 0) => (typeof v === "number" ? v : d);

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

export function getTerritorySize(territory) {
  if (!territory) return 0;
  if (typeof territory.size === 'number') {
    return territory.size;
  }
  if (typeof territory.length === 'number') {
    return territory.length;
  }
  return 0;
}

export function getEffectivePower(
  piece,
  gameState,
  opponent = null,
  combatRole = null
) {
  if (
    !piece ||
    piece.stuck > 0 ||
    piece.isTrapped ||
    piece.isCounterStance ||
    (piece.key === "snowIceWisp" && (piece.strength || 0) <= 0)
  )
    return 0;

  let basePower = safe(piece.strength);
  const powerDynamicStats = getUnitDynamicStats(piece, gameState);
  if (powerDynamicStats?.strengthOverride !== undefined) {
    basePower = powerDynamicStats.strengthOverride;
  }
  let base =
    basePower + safe(piece.shrineBoost) + safe(piece.anchorBoost);

  (gameState.temporaryBoosts || [])
    .filter((b) => b.pieceId === piece.id)
    .forEach((b) => {
      if (b.name === "AegisDefense" && combatRole !== "defending") return;
      base += safe(b.amount);
    });

  (gameState.debuffs || [])
    .filter((x) => x.pieceId === piece.id)
    .forEach((d) => {
      if (d.amount > 0) base -= safe(d.amount);
    });

  if (
    (gameState.unstableGrounds || []).some(
      (g) =>
        g.row === piece.row &&
        g.col === piece.col &&
        g.creator?.team !== piece.team
    )
  )
    base -= C.ABILITY_VALUES.UnstableGround?.damage || 0;
  if (
    piece.team !== "ash" &&
    gameState.factionPassives?.ash?.territory?.ScorchedEarth &&
    hasTerritory(gameState.ashTerritory, `${piece.row},${piece.col}`)
  )
    base -= C.TERRITORY_PASSIVES.DEBUFF_AMOUNT;

  if (
    combatRole === "defending" &&
    gameState.factionPassives[piece.team]?.ascension?.HomeFieldAdvantage
  ) {
    if (
      (piece.team === "snow" ? C.SHAPES.bottomLayout : C.SHAPES.topLayout).some(
        ([r, c]) => r === piece.row && c === piece.col
      )
    )
      base += 1;
  }

  if (
    combatRole === "attacking" &&
    gameState.factionPassives[piece.team]?.ascension?.TargetedWeakness &&
    opponent?.id
  ) {
    if (
      (gameState.debuffs || []).some((d) => d.pieceId === opponent.id) ||
      (gameState.markedPieces || []).some((m) => m.targetId === opponent.id) ||
      opponent.stuck > 0 ||
      opponent.isRooted
    )
      base += C.ANCHOR_AURA_POWER;
  }

  return Math.max(0, base);
}

/* ==========================================================================
   SECTION 1b: NEW RPG STAT FUNCTIONS & FORMATION SYNERGIES
   getEffectiveStrength / getEffectiveDefense build on the same modifier stack
   but use the piece's dedicated strength/def stats instead of the legacy power.
   dealDamage() is the single authoritative combat resolver (no RNG).
   ========================================================================== */

const SYNERGY_TIERS = {
  // Top 3 (Apex) per faction
  snowFrostLord: "apex",
  snowSoulLinker: "apex",
  snowGlacialMage: "apex",
  ashAshTyrant: "apex",
  ashAshReaper: "apex",
  ashObsidianBinder: "apex",
  // Middle 4 (Vanguard) per faction
  snowFrostArcher: "vanguard",
  snowYeti: "vanguard",
  snowGlacialBrute: "vanguard",
  snowIceWeaver: "vanguard",
  ashScorchPriest: "vanguard",
  ashMagmaShaper: "vanguard",
  ashFurnaceGolem: "vanguard",
  ashSlagMortar: "vanguard",
  // Bottom 3 (Light) per faction
  snowGlacierMonk: "light",
  snowIcebladeDuelist: "light",
  snowPermafrostRavager: "light",
  ashAshblade: "light",
  ashAshMimic: "light",
  ashBloodWing: "light",
  // Summons
  snowIceWisp: "summon",
  ashAshClone: "summon"
};

export function getSynergyTier(piece) {
  if (!piece) return "light";
  if (piece.isLeader || (piece.key && (piece.key.includes("Lord") || piece.key.includes("Tyrant")))) {
    return "apex";
  }
  if (SYNERGY_TIERS[piece.key]) {
    return SYNERGY_TIERS[piece.key];
  }
  const typeStats = C.PIECE_TYPES[piece.key]?.stats;
  const baseHp = typeStats?.hp ?? piece.stats?.hp ?? piece.maxHp ?? 0;
  const baseStr = typeStats?.strength ?? piece.stats?.strength ?? piece.strength ?? 0;
  if (baseHp >= 10 || baseStr >= 4) return "apex";
  if (baseHp >= 7 || baseStr >= 3) return "vanguard";
  return "light";
}

/**
 * Determines whether a piece is in the Top 3 (Apex) tier.
 * Apex units do not gain formation bonuses from grouping.
 */
export function isStrongPiece(piece) {
  if (!piece) return false;
  return getSynergyTier(piece) === "apex";
}

/**
 * Determines whether a piece is eligible for formation synergy (Vanguard or Light, excluding Summons).
 */
export function isWeakerPiece(piece) {
  if (!piece) return false;
  const tier = getSynergyTier(piece);
  return tier === "vanguard" || tier === "light";
}

/**
 * Computes 3-tier formation synergy (Apex / Vanguard / Light, excluding Summons).
 * Radius: 2.5 tiles.
 * - Top 3 (Apex): 0 buffs.
 * - Middle 4 (Vanguard): +1 STR, +1 DEF, +0.1 Control when near >=1 Apex OR >=2 other Vanguards.
 * - Bottom 3 (Light):
 *   - Combined Arms (>=1 Apex, >=1 Vanguard, >=1 other Light): +1 STR, +1 DEF, +0.3 Control
 *   - Light + Vanguard (>=1 Vanguard, >=1 other Light): +1 DEF, +0.2 Control
 *   - All 3 Lights (>=2 other Lights): +0.2 Control
 */
export function getFormationSynergy(piece, gameState) {
  const tier = getSynergyTier(piece);
  const neutral = {
    tier,
    strBonus: 0,
    defBonus: 0,
    ctrlBonus: 0,
    weightMult: 1.0,
    radiusBonus: 0.0,
    allyCount: 0,
    hasStrongAlly: false,
    isWeaker: tier === "vanguard" || tier === "light",
    label: null
  };

  if (!piece || !gameState?.pieces || !Array.isArray(gameState.pieces)) {
    return neutral;
  }

  // Apex (Top 3) and Summons receive no Formation Synergy buffs
  if (tier === "apex" || tier === "summon") {
    return neutral;
  }

  const pCol = typeof piece.col === "number" ? piece.col : 0;
  const pRow = typeof piece.row === "number" ? piece.row : 0;

  // Search nearby living non-summon allies within 2.5 tile radius
  const nearbyAllies = gameState.pieces.filter((other) => {
    if (!other || other.id === piece.id || other.team !== piece.team) return false;
    if (getSynergyTier(other) === "summon") return false;
    if (typeof other.row !== "number" || typeof other.col !== "number") return false;
    if (other.currentHp !== undefined && other.currentHp <= 0) return false;

    const dist = Math.hypot(other.col - pCol, other.row - pRow);
    return dist > 0.01 && dist <= 2.5;
  });

  const allyCount = nearbyAllies.length;
  if (allyCount === 0) {
    return neutral;
  }

  let apexCount = 0;
  let vanguardCount = 0;
  let lightCount = 0;
  for (const ally of nearbyAllies) {
    const allyTier = getSynergyTier(ally);
    if (allyTier === "apex") apexCount++;
    else if (allyTier === "vanguard") vanguardCount++;
    else if (allyTier === "light") lightCount++;
  }

  const hasStrongAlly = apexCount >= 1;

  if (tier === "vanguard") {
    if (apexCount >= 1 || vanguardCount >= 2) {
      return {
        tier,
        strBonus: 1,
        defBonus: 1,
        ctrlBonus: 0.1,
        weightMult: 1.15,
        radiusBonus: 0.15,
        allyCount,
        hasStrongAlly,
        isWeaker: true,
        label: apexCount >= 1 ? "Apex Escort" : "Vanguard Phalanx"
      };
    }
    return { ...neutral, allyCount, hasStrongAlly };
  }

  // Bottom 3 (Light) — "min 1 light" does NOT count self
  if (apexCount >= 1 && vanguardCount >= 1 && lightCount >= 1) {
    return {
      tier,
      strBonus: 1,
      defBonus: 1,
      ctrlBonus: 0.3,
      weightMult: 1.25,
      radiusBonus: 0.25,
      allyCount,
      hasStrongAlly: true,
      isWeaker: true,
      label: "Combined Arms"
    };
  }

  if (vanguardCount >= 1 && lightCount >= 1) {
    return {
      tier,
      strBonus: 0,
      defBonus: 1,
      ctrlBonus: 0.2,
      weightMult: 1.18,
      radiusBonus: 0.18,
      allyCount,
      hasStrongAlly: false,
      isWeaker: true,
      label: "Vanguard Support"
    };
  }

  if (lightCount >= 2) {
    return {
      tier,
      strBonus: 0,
      defBonus: 0,
      ctrlBonus: 0.2,
      weightMult: 1.15,
      radiusBonus: 0.15,
      allyCount,
      hasStrongAlly: false,
      isWeaker: true,
      label: "Light Pack"
    };
  }

  return { ...neutral, allyCount, hasStrongAlly };
}

/**
 * Returns the effective Strength of a piece after all modifiers.
 * Applies temporary boosts, debuffs, and faction passives.
 */
export function getEffectiveStrength(piece, gameState, opponent = null) {
  if (!piece || piece.stuck > 0 || piece.isTrapped) return 0;
  return getCachedStat(gameState, 'str', piece, opponent, () => computeEffectiveStrength(piece, gameState, opponent));
}

function computeEffectiveStrength(piece, gameState, opponent = null) {

  // Base from strength stat
  let str = safe(piece.strength, 1);
  const dynamicStats = getUnitDynamicStats(piece, gameState, opponent);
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

  // Formation Synergy for weaker units
  if (gameState) {
    const synergy = getFormationSynergy(piece, gameState);
    if (synergy?.strBonus) {
      str += synergy.strBonus;
    }
  }

  // Shrine and anchor boosts apply to all combat stats
  str += safe(piece.shrineBoost) + safe(piece.anchorBoost);

  // Temporary boosts
  (gameState.temporaryBoosts || [])
    .filter((b) => b.pieceId === piece.id)
    .forEach((b) => {
      if (
        b.name === "AegisDefense" ||
        b.name === "BloodlustAgi" ||
        b.name === "CinderReflex" ||
        b.stat === "def"
      )
        return; // DEF-only / AGI-only boosts don't affect STR
      str += safe(b.amount);
    });

  // Dynamic Unit Passive Stats (e.g. Frost Duo)
  if (dynamicStats?.strengthBonus) {
    str += dynamicStats.strengthBonus;
  }

  // Help From Above aura removed

  // Debuffs reduce strength (only STR/power and Frostbite debuffs, ignoring agility/DEF/control locks)
  (gameState.debuffs || [])
    .filter((x) =>
      x.pieceId === piece.id &&
      x.name !== "ColdFarewellAgi" &&
      x.name !== "ColdFarewellControlLock" &&
      x.name !== "Hamstrung" &&
      x.name !== "FreezingGaleChill" &&
      x.name !== "FreezingGaleAura" &&
      x.name !== "BitingCrosswindAgi" &&
      x.name !== "ShatterfangDef" &&
      x.name !== "ArmorShredDef"
    )
    .forEach((d) => {
      if (d.amount > 0) str -= safe(d.amount);
      else if (d.type === "frostbite" && d.strDebuff > 0) str -= safe(d.strDebuff);
    });

  // TargetedWeakness faction passive — bonus STR when attacking debuffed targets
  if (
    gameState?.factionPassives?.[piece.team]?.ascension?.TargetedWeakness &&
    opponent?.id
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

/**
 * Returns the effective Defense of a piece after all modifiers.
 */
export function getEffectiveDefense(piece, gameState) {
  if (!piece || piece.isTrapped) return 0;
  return getCachedStat(gameState, 'def', piece, null, () => computeEffectiveDefense(piece, gameState));
}

function computeEffectiveDefense(piece, gameState) {

  let def = safe(piece.def, 0);

  // Formation Synergy for weaker units
  if (gameState) {
    const synergy = getFormationSynergy(piece, gameState);
    if (synergy?.defBonus) {
      def += synergy.defBonus;
    }
  }

  // Shrine and anchor boosts also apply to defense
  def += safe(piece.shrineBoost) + safe(piece.anchorBoost);

  // AegisDefense specifically boosts defense
  (gameState?.temporaryBoosts || [])
    .filter((b) => b.pieceId === piece.id)
    .forEach((b) => {
      if (b.name === "AegisDefense") def += safe(b.amount);
    });

  // Ice Weaver Veteran (Glacial Fortress): +1 Defense while a Glacial Wall is active
  if (
    piece.key === "snowIceWeaver" &&
    (piece.isVeteran || piece.ability?.isVeteranFortress) &&
    (gameState?.glacialWalls || []).some((w) => w.type === "glacialArc" && (w.duration === undefined || w.duration > 0))
  ) {
    def += 1;
  }

  // Yeti Veteran (Permafrost Plating): +1 Defense permanently
  if (
    piece.key === "snowYeti" &&
    (piece.isVeteran || piece.isVeteranPermafrostPlating)
  ) {
    def += 1;
  }

  // Glacier Monk Passive (Inner Chill): +0.5 Defence if did not move on previous turn
  if (piece.key === "snowGlacierMonk" && piece.innerChillActive) {
    def += 0.5;
  }

  // Ice Weaver Passive (Glacial Resonance): friendly units within 1.5 tiles of active Glacial Wall gain +0.5 Defence
  if (piece.team === "snow" && Array.isArray(gameState?.glacialWalls) && typeof piece.row === "number" && typeof piece.col === "number") {
    const hasAliveIceWeaver = !gameState?.pieces?.length || gameState.pieces.some(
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

  // Shatterfang / ArmorShred / Scorch Priest debuffs reduce Defence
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

  // Magma Shaper Passive (Obsidian Bastion): Grants nearby allies (Rad 1.5) +1 Defense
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

  // Unstable Ground on own tile reduces effective defense
  if (
    (gameState?.unstableGrounds || []).some(
      (g) =>
        g.row === Math.round(piece.row) &&
        g.col === Math.round(piece.col) &&
        g.creator?.team !== piece.team
    )
  )
    def -= C.ABILITY_VALUES.UnstableGround?.damage || 0;

  // HomeFieldAdvantage adds bonus defense on starting squares
  if (gameState?.factionPassives?.[piece.team]?.ascension?.HomeFieldAdvantage) {
    if (
      (piece.team === "snow"
        ? C.SHAPES.bottomLayout
        : C.SHAPES.topLayout
      ).some(([r, c]) => Math.round(r) === Math.round(piece.row) && Math.round(c) === Math.round(piece.col))
    )
      def += 1;
  }

  return Math.max(0, def);
}

/**
 * Returns the effective Control of a piece after all modifiers.
 */
export function getEffectiveControl(piece, gameState) {
  if (!piece) return 0;
  return getCachedStat(gameState, 'ctrl', piece, null, () => computeEffectiveControl(piece, gameState));
}

function computeEffectiveControl(piece, gameState) {
  let ctrl = piece.control || 0.1;

  // Dynamic Unit Passive Stats (e.g. Frost Duo)
  const dynamicStats = getUnitDynamicStats(piece, gameState);
  if (dynamicStats?.controlBonus) {
    ctrl += dynamicStats.controlBonus;
  }

  // Formation Synergy for weaker units
  if (gameState) {
    const synergy = getFormationSynergy(piece, gameState);
    if (synergy?.ctrlBonus) {
      ctrl += synergy.ctrlBonus;
    }
  }

  // Glacial Spread Ascension: +0.1 Territory Control for Snow units
  if (gameState?.factionPassives?.[piece.team]?.ascension?.GlacialSpread) {
    ctrl += 0.1;
  }

  // Apply AColdFarewell Control Lock debuffs
  if (gameState && gameState.debuffs) {
    const lock = gameState.debuffs.find(d => d.pieceId === piece.id && d.name === "ColdFarewellControlLock");
    if (lock) {
      return 0; // Exactly 0
    }
  }

  return Math.max(0, Math.round(ctrl * 100) / 100);
}

function shouldIgnoreDefenseExecutionersEdge(attacker, defender, gameState) {
  if (!attacker || !defender || !gameState?.factionPassives?.[attacker.team]?.ascension?.ExecutionersEdge) {
    return false;
  }
  const baseStr = C.PIECE_TYPES[attacker.key]?.stats?.strength ?? attacker.strength ?? 1;
  if (baseStr !== 1 && baseStr !== 2) return false;
  const maxHp = defender.maxHp ?? C.PIECE_TYPES[defender.key]?.stats?.hp ?? 5;
  const defHp = typeof defender.currentHp === "number" ? defender.currentHp : maxHp;
  return defHp <= maxHp * 0.5;
}

/**
 * Computes deterministic combat damage using:
 * - fractional Strength (no integer rounding)
 * - Momentum (+15% damage for melee attackers charging >= 2 tiles)
 * - Point-Blank (-15% damage for ranged attackers firing at melee range <= 1)
 * - Glancing (-15% damage when defender agility exceeds attacker agility by >= 1.5)
 * - percentage Defense reduction: def / (def + 6), rounded to 0.1
 */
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

  // Thick Hide (Yeti passive): takes 1 less damage from ranged attacks (Range > 1.5)
  if (defender?.key === "snowYeti" && isRangedRange) {
    dmg = Math.max(0.1, dmg - 1);
  }

  // Smokescreen (Ash Mimic Option B Ascension): Ash units take 0.5 less damage from ranged attacks (Range >= 2.5)
  const defenderAsc = gameState?.factionPassives?.[defender?.team]?.ascension;
  if (defender?.team === "ash" && defenderAsc?.smokescreen && attackerRange >= 2.5) {
    dmg = Math.max(0.1, dmg - 0.5);
  }

  // Predator's Instinct (Glacial Brute passive): +1 bonus damage (+1.5 with Executioner's Chill Veteran)
  const isDefenderRooted = Boolean(defender?.isRooted) || (defender?.rootedFor || 0) > 0;
  if (attacker?.key === "snowGlacialBrute") {
    const defMaxHp = defender?.maxHp ?? C.PIECE_TYPES[defender?.key]?.stats?.hp ?? 5;
    const defCurHp = typeof defender?.currentHp === "number" ? defender.currentHp : defMaxHp;
    if (isDefenderRooted || defCurHp < defMaxHp * 0.5) {
      dmg += (attacker.isVeteran || attacker.isVeteranExecutionersChill) ? 1.5 : 1;
    }
  }

  // Shattered Guard (Glacial Brute Option B Ascension): +1 bonus damage vs Rooted enemies
  if ((attackerAsc?.shatteredGuard || attackerAsc?.ShatteredGuard) && isDefenderRooted) {
    dmg += 1;
  }

  // Iron Shackles (Obsidian Binder Option B Ascension): +0.5 bonus damage vs Rooted or Tethered enemies
  const isDefenderTethered = (gameState?.moltenTethers || []).some(
    (mt) => mt && mt.duration > 0 && (mt.unitAId === defender?.id || mt.unitBId === defender?.id)
  );
  if (attackerAsc?.ironShackles && (isDefenderRooted || isDefenderTethered)) {
    dmg += 0.5;
  }

  // Bloodlust Frenzy (Permafrost Ravager Veteran): +0.5 bonus damage against targets with shredded Defence
  if (
    attacker?.key === "snowPermafrostRavager" &&
    (attacker.isVeteran || attacker.isVeteranBloodlustFrenzy) &&
    (gameState?.debuffs || []).some(
      (d) => d && d.pieceId === defender?.id && (d.name === "ShatterfangDef" || d.name === "ArmorShredDef")
    )
  ) {
    dmg += 0.5;
  }

  return Math.max(0.1, Math.round(dmg * 10) / 10);
}

export { getPushbackDistance } from "./combatHelpers.js";

/**
 * Core combat resolver — deterministic, zero RNG (complies with shared-logic constraint).
 * Computes: damage = str * (6 / (def + 6)) rounded to 0.1
 * Deducts damage from defender.currentHp.
 * Returns damage dealt. Piece is NOT removed here — caller checks currentHp <= 0.
 */
export function dealDamage(attacker, defender, gameState) {
  if (!attacker || !defender) return 0;

  const dmg = computeCombatDamage(attacker, defender, gameState);

  // Guard against missing stat (pieces from old serialized states)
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

  // Passives triggering on Lethal Strike are now handled centrally in handlePieceCapture 
  // via applyAoeLethalPassives so they trigger identically across movement and AoE.

  if (actualDmg > 0) {
    const shieldRes = applyShieldAbsorption(defender, actualDmg, gameState, { mutate: true });
    actualDmg = shieldRes.remainingDmg;
  }

  defender.currentHp = Math.max(0, Math.round((defender.currentHp - actualDmg) * 10) / 10);
  if (Math.abs(defender.currentHp - Math.round(defender.currentHp)) < 1e-4) {
    defender.currentHp = Math.round(defender.currentHp);
  }

  // Fate Link: When the friendly (source) takes damage, mirror to the bound enemy
  if (gameState.fateLinks && actualDmg > 0) {
    gameState.fateLinks.forEach(fl => {
      if (fl.sourceId === defender.id) {
        const boundEnemy = gameState.pieces.find(p => p.id === fl.targetId);
        if (boundEnemy && !isUnitInvulnerable(boundEnemy, gameState)) {
          boundEnemy.currentHp = Math.max(0, Math.round((boundEnemy.currentHp - actualDmg) * 10) / 10);
          if (Math.abs(boundEnemy.currentHp - Math.round(boundEnemy.currentHp)) < 1e-4) {
            boundEnemy.currentHp = Math.round(boundEnemy.currentHp);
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
          // Note: if boundEnemy.currentHp <= 0, handlePieceCapture will fire
          // from isCaptureSuccessful's caller and Cold Snap will trigger there.
        }
      }
    });
  }

  attacker.damageDealt = (attacker.damageDealt || 0) + actualDmg;

  return dmg;
}



/* ==========================================================================
   SECTION 2: MOVEMENT & COMBAT VALIDATION
   Calculates all legal moves for a given piece and resolves combat outcomes.
   ========================================================================== */

/**
 * Determines if an attack attempt is successful.
 * With the HP system: applies dealDamage(), returns true only when HP <= 0.
 * Falls back to legacy power comparison for old serialized pieces.
 *
 * SIDE-EFFECT WARNING: Mutates defender.currentHp on every call.
 * Use previewDamage() for read-only UI predictions.
 */
export function isCaptureSuccessful(attacker, defender, gameState) {
  dealDamage(attacker, defender, gameState);
  return defender.currentHp <= 0;
}

/**
 * Read-only damage preview — does NOT mutate currentHp.
 * Used by the Tactical Predictor in the client mousemove handler.
 */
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

/**
 * Returns a piece's effective Agility stat after buffs and debuffs.
 */
export function getEffectiveAgility(piece, gameState) {
  if (!piece) return 2;
  return getCachedStat(gameState, 'agi', piece, null, () => computeEffectiveAgility(piece, gameState));
}

function computeEffectiveAgility(piece, gameState) {
  let agi = typeof piece.agility === "number" ? piece.agility : 2;

  // Apply Dynamic Unit Agility (e.g. Frost Duo bonus)
  const dynamicStats = getUnitDynamicStats(piece, gameState);
  if (dynamicStats?.agilityBonus) {
    agi += dynamicStats.agilityBonus;
  }

  // Glacial Spread Ascension: +0.1 Agility for Snow units
  if (gameState?.factionPassives?.[piece.team]?.ascension?.GlacialSpread) {
    agi += 0.1;
  }

  // Phantom Vanguard (Ash Mimic Option A Ascension): +0.3 Agility for Tier-1 Ash units
  if (
    piece.team === "ash" &&
    gameState?.factionPassives?.ash?.ascension?.phantomVanguard &&
    getSynergyTier(piece) === "light"
  ) {
    agi += 0.3;
  }

  // Night Lunge (Blood Wing Option A Ascension): +0.1 Agility for Ash Tyrant and Tier-1 Ash units
  if (
    piece.team === "ash" &&
    gameState?.factionPassives?.ash?.ascension?.nightLunge &&
    (piece.key === "ashAshTyrant" || getSynergyTier(piece) === "light")
  ) {
    agi += 0.1;
  }

  // Apply temporary Agility boosts (e.g. Bloodlust Frenzy)
  if (gameState && Array.isArray(gameState.temporaryBoosts)) {
    for (const boost of gameState.temporaryBoosts) {
      if (boost && boost.pieceId === piece.id && boost.name === "BloodlustAgi") {
        agi += safe(boost.amount);
      }
    }
  }

  // Apply Agility debuffs (Cold Farewell, Frostbite, Freezing Gale, Biting Crosswind)
  if (gameState && Array.isArray(gameState.debuffs)) {
    for (const debuff of gameState.debuffs) {
      if (!debuff || debuff.pieceId !== piece.id) continue;
      if (
        debuff.name === "ColdFarewellAgi" ||
        debuff.name === "FreezingGaleChill" ||
        debuff.name === "FreezingGaleAura" ||
        debuff.name === "BitingCrosswindAgi" ||
        debuff.name === "MoltenTetherAgi"
      ) {
        agi -= safe(debuff.amount);
      } else if (debuff.type === "frostbite" && debuff.agiDebuff > 0) {
        agi -= safe(debuff.agiDebuff);
      }
    }
  }

  return Math.max(0, Math.round(agi * 100) / 100);
}

/**
 * Returns a piece's BFS movement budget.
 * Now reads from the agility stat on the piece object (initialized by createPiece).
 * Falls back to the old key-pattern heuristic for backward-compat with old saves.
 */
export function getPieceMoveRadius(piece, gameState) {
  if (!piece) return 2;

  if (piece.isCounterStance) {
    return 0;
  }

  if (gameState?.pendingHitAndRun?.pieceId === piece.id) {
    return gameState.pendingHitAndRun.maxDist ?? 1.05;
  }

  if (gameState?.testMode) {
    if (UNIT_REGISTRY[piece.key]) {
      return 10;
    }
    return 0;
  }

  return getEffectiveAgility(piece, gameState);
}

/**
 * Returns a piece's attack reach in grid units.
 * Cleanly separates weapon range (for ranged attackers) from movement agility.
 */
export function getPieceAttackRadius(piece, gameState) {
  if (!piece) return 0;
  if (!C.isRangedAttacker(piece)) return getPieceMoveRadius(piece, gameState);
  if (piece.key === "snowGlacierMonk" && piece.isCounterStance) {
    return Math.max(2.5, typeof piece.range === "number" ? piece.range : 2.5);
  }
  return typeof piece.range === "number" ? piece.range : (C.PIECE_TYPES[piece.key]?.stats?.range || 2);
}

export function getValidMoves(piece, gameState) {
  if (!piece || piece.stuck > 0 || (piece.rootedFor ?? 0) > 0 || (piece.isRooted && piece.rootedFor === undefined) || piece.isTrapped) return [];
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
  const spatial = ensureSpatialGrid(gameState);
  const moveRadius = getPieceMoveRadius(piece, gameState);

  // Per-piece move cache keyed by position, agility, flags, and board version
  const pendingHR = gameState?.pendingHitAndRun?.pieceId === piece.id ? (gameState.pendingHitAndRun.maxDist ?? 1.05) : -1;
  const moveCacheKey = `${piece.row},${piece.col},${moveRadius},${isRestricted ? 1 : 0},${isIcyHighways ? 1 : 0},${piece.isCounterStance ? 1 : 0},${piece.isAcrobat ? 1 : 0},${pendingHR},${gameState?.testMode ? 1 : 0}`;
  const moveBoardSig = `${spatial ? spatial.spatialSig : ''}|${hazards.length}|${(gameState.specialTerrains || []).length}|${gameState.snowTerritory?.size || 0}`;
  if (spatial) {
    if (spatial.moveSig !== moveBoardSig) {
      spatial.moveSig = moveBoardSig;
      spatial.moveCache.clear();
    } else {
      const cached = spatial.moveCache.get(piece.id);
      if (cached && cached.key === moveCacheKey) {
        return cached.moves.slice();
      }
    }
  }

  const getCellPiece = (r, c) => {
    if (spatial && !spatial.hasFractionalPiece && Number.isInteger(r) && Number.isInteger(c) && r >= 0 && r < C.ROWS && c >= 0 && c < C.COLS) {
      return spatial.occGrid[r * 10 + c];
    }
    return C.getPieceAt(r, c, boardMap);
  };

  const isFree = (r, c) => {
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

  // Hit and Run pending reposition (Iceblade Duelist passive): only empty passable tiles within maxDist
  if (gameState?.pendingHitAndRun?.pieceId === piece.id) {
    const maxDist = gameState.pendingHitAndRun.maxDist ?? 1.05;
    const stepMoves = [];
    for (let r = Math.max(0, Math.floor(piece.row - maxDist)); r <= Math.min(C.ROWS - 1, Math.ceil(piece.row + maxDist)); r++) {
      for (let c = Math.max(0, Math.floor(piece.col - maxDist)); c <= Math.min(C.COLS - 1, Math.ceil(piece.col + maxDist)); c++) {
        if (r === piece.row && c === piece.col) continue;
        if (Math.hypot(r - piece.row, c - piece.col) > maxDist) continue;
        if (!isFree(r, c) || getCellPiece(r, c)) continue;
        const los = C.hasLineOfSight(piece.row, piece.col, r, c, gameState, { ignoredPieceId: piece.id });
        if (los.hasLos) stepMoves.push({ row: r, col: c, isHitAndRunReposition: true });
      }
    }
    if (spatial) spatial.moveCache.set(piece.id, { key: moveCacheKey, moves: stepMoves });
    return stepMoves.slice();
  }

  // Counter-Stance levitation (Glacier Monk): cannot move, can still make ranged basic attacks
  if (piece.isCounterStance) {
    if (!C.isRangedAttacker(piece)) return [];
    const attackRadius = getPieceAttackRadius(piece, gameState);
    const rangedTargets = [];
    (gameState.pieces || []).forEach((target) => {
      if (!target || target.team === piece.team) return;
      if (typeof target.currentHp === "number" && target.currentHp <= 0) return;
      if (Math.hypot(target.row - piece.row, target.col - piece.col) > attackRadius + 0.15) return;
      if (previewDamage(piece, target, gameState).dmg <= 0) return;
      const los = C.hasLineOfSight(piece.row, piece.col, target.row, target.col, gameState, {
        ignoredPieceId: piece.id,
        targetPieceId: target.id
      });
      if (los.hasLos) {
        rangedTargets.push({ row: Math.round(target.row), col: Math.round(target.col) });
      }
    });
    return rangedTargets;
  }

  // Returns true if landing here triggers an enemy trap (BFS halts expansion)
  const isHostileTrap = (r, c) => {
    const gridR = Math.round(r);
    const gridC = Math.round(c);
    const hasBeacon = (gameState.specialTerrains || []).some(
      (t) => t.type === "beacon" && piece.team !== "snow" && Math.round(t.row) === gridR && Math.round(t.col) === gridC
    );
    const hasMagmaShards = (gameState.specialTerrains || []).some(
      (t) => t.type === "magmaShards" && piece.team === "snow" && Math.round(t.row) === gridR && Math.round(t.col) === gridC
    );
    return hazards.some(
        (g) => g.row === gridR && g.col === gridC && g.creator?.team !== piece.team
      ) ||
      hasBeacon ||
      hasMagmaShards;
  };

  // 2. Weighted Dijkstra Pathfinding — budget driven by piece.agility stat
  const queue = [{ r: piece.row, c: piece.col, d: 0 }];
  const bestDist = new Map([[`${piece.row},${piece.col}`, 0]]);
  const normalMovesMap = new Map(); // posKey -> moveObject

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
        if (isRestricted && dr !== 0 && dc !== 0) continue; // diagonal restricted

        const nr = curr.r + dr;
        const nc = curr.c + dc;
        const posKey = `${nr},${nc}`;

        if (nr < 0 || nr >= C.ROWS || nc < 0 || nc >= C.COLS) continue;
        if (!isFree(nr, nc)) continue;

        const stepCost = (dr !== 0 && dc !== 0) ? Math.SQRT2 : 1;
        const nextD = curr.d + stepCost;
        const canReachAdjFirstStep = curr.d === 0 && moveRadius >= 1;
        if (!canReachAdjFirstStep && nextD > moveRadius + 0.05) continue;
        if (nextD >= (bestDist.get(posKey) ?? Infinity)) continue;

        // Diagonal movement wall corner check
        if (
          dr !== 0 &&
          dc !== 0 &&
          (walls.some((w) => w.row === nr && w.col === curr.c) ||
            walls.some((w) => w.row === curr.r && w.col === nc))
        )
          continue;

        bestDist.set(posKey, nextD);
        const target = getCellPiece(nr, nc);

        if (!target) {
          // Empty cell: landable only if direct line of sight from the moving piece is unobstructed (cannot move directly behind other pieces/obstacles)
          const los = C.hasLineOfSight(piece.row, piece.col, nr, nc, gameState, {
            ignoredPieceId: piece.id
          });
          if (los.hasLos) {
            normalMovesMap.set(posKey, { row: nr, col: nc });
          }

          // TRAP-STOP: hostile trap cells halt further expansion from this tile.
          // The unit CAN land here but cannot continue moving through.
          if (!isHostileTrap(nr, nc) && nextD < moveRadius + 0.05) {
            queue.push({ r: nr, c: nc, d: nextD });
          }
        } else if (target.team !== piece.team) {
          // Enemy cell: landable only if attack deals damage and has clear line of sight. Not passable.
          const preview = previewDamage(piece, target, gameState);
          if (preview.dmg > 0) {
            const los = C.hasLineOfSight(piece.row, piece.col, target.row, target.col, gameState, {
              ignoredPieceId: piece.id,
              targetPieceId: target.id
            });
            if (los.hasLos) {
              normalMovesMap.set(posKey, { row: nr, col: nc });
            }
          }
        } else if (nextD < moveRadius + 0.05) {
          // Ally cell: passable but NOT landable
          queue.push({ r: nr, c: nc, d: nextD });
        }
      }
    }
  }

  // Ranged attackers can also target enemies within their weapon attack radius with clear LOS
  if (C.isRangedAttacker(piece)) {
    const attackRadius = getPieceAttackRadius(piece, gameState);
    (gameState.pieces || []).forEach((target) => {
      if (!target || target.team === piece.team) return;
      if (typeof target.currentHp === "number" && target.currentHp <= 0) return;
      const dist = Math.hypot(target.row - piece.row, target.col - piece.col);
      if (dist > attackRadius + 0.15) return;
      const preview = previewDamage(piece, target, gameState);
      if (preview.dmg <= 0) return;
      const los = C.hasLineOfSight(piece.row, piece.col, target.row, target.col, gameState, {
        ignoredPieceId: piece.id,
        targetPieceId: target.id
      });
      if (los.hasLos) {
        const tr = Math.round(target.row);
        const tc = Math.round(target.col);
        const key = `${tr},${tc}`;
        if (!normalMovesMap.has(key)) {
          normalMovesMap.set(key, { row: tr, col: tc });
        }
      }
    });
  }

  // Add the normal BFS moves
  moves.push(...normalMovesMap.values());

  // 3. Special movement passives (Acrobat, Icy Highways)
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const r1 = piece.row + dr,
        c1 = piece.col + dc,
        r2 = r1 + dr,
        c2 = c1 + dc;

      // Acrobat leaps (jump over a friendly unit)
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

      // Icy Highways (Frost faction passive — slide along owned territory)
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

  if (spatial) {
    spatial.moveCache.set(piece.id, { key: moveCacheKey, moves });
  }
  return moves.slice();
}

/* ==========================================================================
   SECTION 3: STATE UTILITIES
   Helper functions for map management and asset loading.
   ========================================================================== */
export function updateBoardMap(gameState) {
  // OBSOLETE: We now use continuous floating-point coordinates.
  // Pieces are stored in the flat 1D array `gameState.pieces`.
  // Do not overwrite it with a 2D array!
}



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
