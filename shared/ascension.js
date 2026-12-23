/* ==========================================================================
   SECTION 1: ASCENSION UPGRADE APPLICATION
   Applies the chosen Ascension upgrade to the gamestate or specific pieces.
   ========================================================================== */
import * as C from "./constants.js";

const isLeaderPiece = (p) =>
  !p || p.key === "snowFrostLord" || p.key === "ashAshTyrant";

const isWispPiece = (p) => !p || p.key === "snowIceWisp";

const comparePieceIds = (a, b) =>
  String(a.id).localeCompare(String(b.id), undefined, { numeric: true });

function upsertAscensionShield(gameState, shieldData) {
  gameState.shields = gameState.shields || [];
  const idx = gameState.shields.findIndex(
    (s) => s.pieceId === shieldData.pieceId && s.name === shieldData.name
  );
  if (idx !== -1) {
    gameState.shields[idx] = { ...gameState.shields[idx], ...shieldData };
  } else {
    gameState.shields.push(shieldData);
  }
}

export function applySiphonSurgeShield(gameState, excludedId = null) {
  if (!gameState?.pieces) return null;
  const frostLord = gameState.pieces.find(
    (p) => p.key === "snowFrostLord" && (p.currentHp === undefined || p.currentHp > 0)
  );
  if (!frostLord) return null;

  const candidates = gameState.pieces.filter((p) => {
    if (!p || p.team !== "snow" || p.id === excludedId) return false;
    if (isLeaderPiece(p) || isWispPiece(p)) return false;
    if (typeof p.currentHp === "number" && p.currentHp <= 0) return false;
    return Math.hypot(p.row - frostLord.row, p.col - frostLord.col) <= 3.05;
  });

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    const aHp = a.currentHp ?? C.PIECE_TYPES[a.key]?.stats?.hp ?? 7;
    const bHp = b.currentHp ?? C.PIECE_TYPES[b.key]?.stats?.hp ?? 7;
    if (aHp !== bHp) return aHp - bHp;
    return comparePieceIds(a, b);
  });

  const target = candidates[0];
  upsertAscensionShield(gameState, {
    pieceId: target.id,
    name: "SiphonSurgeShield",
    hp: 1,
    maxHp: 1,
    duration: 999,
    permanent: true
  });
  return target;
}

export function ensureCrystallineArmorHolder(gameState, excludedId = null, { grantIfMissing = true } = {}) {
  if (!gameState?.pieces) return null;
  gameState.ascensionHolders = gameState.ascensionHolders || {};
  const existingId = gameState.ascensionHolders.crystallineArmorId;
  const existingOwner = existingId
    ? gameState.pieces.find((p) => p.id === existingId && p.id !== excludedId && (p.currentHp === undefined || p.currentHp > 0))
    : null;
  if (existingOwner) return existingOwner;

  const candidates = gameState.pieces.filter((p) => {
    if (!p || p.team !== "snow" || p.id === excludedId) return false;
    if (isLeaderPiece(p) || isWispPiece(p)) return false;
    if (typeof p.currentHp === "number" && p.currentHp <= 0) return false;
    return true;
  });
  if (candidates.length === 0) {
    gameState.ascensionHolders.crystallineArmorId = null;
    return null;
  }

  candidates.sort((a, b) => {
    const aDef = a.def ?? C.PIECE_TYPES[a.key]?.stats?.def ?? 0;
    const bDef = b.def ?? C.PIECE_TYPES[b.key]?.stats?.def ?? 0;
    if (bDef !== aDef) return bDef - aDef;
    const aHp = a.maxHp ?? C.PIECE_TYPES[a.key]?.stats?.hp ?? 0;
    const bHp = b.maxHp ?? C.PIECE_TYPES[b.key]?.stats?.hp ?? 0;
    if (bHp !== aHp) return bHp - aHp;
    return comparePieceIds(a, b);
  });

  const holder = candidates[0];
  gameState.ascensionHolders.crystallineArmorId = holder.id;
  holder.turnsOutOfCombat = holder.turnsOutOfCombat || 0;
  if (grantIfMissing) {
    upsertAscensionShield(gameState, {
      pieceId: holder.id,
      name: "CrystallineArmorShield",
      hp: 2,
      maxHp: 2,
      duration: 999,
      permanent: true,
      regenCooldown: 3
    });
  }
  return holder;
}

export function ensureObsidianBulwarkHolder(gameState, excludedId = null, { grantIfMissing = true } = {}) {
  if (!gameState?.pieces) return null;
  gameState.ascensionHolders = gameState.ascensionHolders || {};
  const existingId = gameState.ascensionHolders.obsidianBulwarkId;
  const existingOwner = existingId
    ? gameState.pieces.find((p) => p.id === existingId && p.id !== excludedId && (p.currentHp === undefined || p.currentHp > 0))
    : null;
  if (existingOwner) return existingOwner;

  const tyrant = gameState.pieces.find(
    (p) => p.key === "ashAshTyrant" && (p.currentHp === undefined || p.currentHp > 0)
  );
  const anchorR = tyrant ? tyrant.row : 4.5;
  const anchorC = tyrant ? tyrant.col : 4.5;

  const candidates = gameState.pieces.filter((p) => {
    if (!p || p.team !== "ash" || p.id === excludedId) return false;
    if (isLeaderPiece(p)) return false;
    if (typeof p.currentHp === "number" && p.currentHp <= 0) return false;
    return true;
  });
  if (candidates.length === 0) {
    gameState.ascensionHolders.obsidianBulwarkId = null;
    return null;
  }

  candidates.sort((a, b) => {
    const distA = Math.hypot(a.row - anchorR, a.col - anchorC);
    const distB = Math.hypot(b.row - anchorR, b.col - anchorC);
    if (Math.abs(distA - distB) > 1e-4) return distA - distB;
    return comparePieceIds(a, b);
  });

  const holder = candidates[0];
  gameState.ascensionHolders.obsidianBulwarkId = holder.id;
  holder.turnsOutOfCombat = holder.turnsOutOfCombat || 0;
  if (grantIfMissing) {
    upsertAscensionShield(gameState, {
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
  return holder;
}

function applyUpgrade(gameState, team, upgradeKey, sacrificedPieceId = null) {
  gameState.factionPassives = gameState.factionPassives || {
    snow: { ascension: {}, territory: {} },
    ash: { ascension: {}, territory: {} }
  };
  gameState.factionPassives[team] = gameState.factionPassives[team] || { ascension: {}, territory: {} };
  gameState.factionPassives[team].ascension = gameState.factionPassives[team].ascension || {};
  gameState.factionPassives[team].ascension[upgradeKey] = true;

  const isSnow = team === "snow";
  const pieces = gameState.pieces || [];
  const findKey = (unitKey) =>
    pieces.find((p) => p.team === team && p.key === unitKey);

  const upgradeHandlers = {
    // ─── Reworked Unit Ascensions ────────────────────────────────────────────
    SiphonSurge: () => {
      applySiphonSurgeShield(gameState, sacrificedPieceId);
    },
    WispShepherd: () => {
      const lord = pieces.find((p) => p.key === "snowFrostLord");
      if (lord) {
        lord.secondaryAbilityKey = "SummonIceWisp";
        lord.secondaryAbilityCooldown = 0;
      }
      pieces.forEach((p) => {
        if (p.key === "snowIceWisp" && p.team === "snow" && (p.currentHp === undefined || p.currentHp > 0)) {
          p.maxHp = (p.maxHp || 2) + 1;
          p.currentHp = (p.currentHp || 2) + 1;
        }
      });
    },
    CrystallineArmor: () => {
      ensureCrystallineArmorHolder(gameState, sacrificedPieceId);
    },
    ObsidianBulwark: () => {
      ensureObsidianBulwarkHolder(gameState, sacrificedPieceId);
    },
    AvalancheVanguard: () => {
      gameState.pieces.forEach((p) => {
        if (!p || p.team !== "snow" || p.id === sacrificedPieceId) return;
        if (typeof p.currentHp === "number" && p.currentHp <= 0) return;
        const baseRange = p.range ?? C.PIECE_TYPES[p.key]?.stats?.range ?? 1;
        if (p.key === "snowFrostLord" || baseRange <= 1.5) {
          const baseStr = p.strength ?? C.PIECE_TYPES[p.key]?.stats?.strength ?? 1;
          p.strength = Math.round((baseStr + 0.5) * 10) / 10;
        }
      });
    },
    BrittleImpact: () => {
      gameState.factionPassives = gameState.factionPassives || { snow: { ascension: {} }, ash: { ascension: {} } };
      gameState.factionPassives.snow.ascension.brittleImpact = true;
    },
    EmberBlessing: () => {
      (gameState.pieces || []).forEach((p) => {
        if (!p || p.team !== "ash" || p.id === sacrificedPieceId) return;
        if (typeof p.currentHp === "number" && p.currentHp <= 0) return;
        const baseRange = p.range ?? C.PIECE_TYPES[p.key]?.stats?.range ?? 1;
        if (p.key === "ashAshTyrant" || baseRange >= 2.5) {
          const baseStr = p.strength ?? C.PIECE_TYPES[p.key]?.stats?.strength ?? 2;
          p.strength = Math.round((baseStr + 0.5) * 10) / 10;
        }
      });
    },
    Afterburn: () => {
      gameState.factionPassives.ash.ascension.afterburn = true;
    },
    VolatileAsh: () => {
      gameState.factionPassives.ash.ascension.volatileAsh = true;
    },
    RuthlessPursuit: () => {
      gameState.factionPassives.ash.ascension.ruthlessPursuit = true;
    },
    CinderReflex: () => {
      gameState.factionPassives.ash.ascension.cinderReflex = true;
    },
    SharedAgony: () => {
      gameState.factionPassives.ash.ascension.sharedAgony = true;
    },
    IronShackles: () => {
      gameState.factionPassives.ash.ascension.ironShackles = true;
    },
    ShrapnelShells: () => {
      gameState.factionPassives.ash.ascension.shrapnelShells = true;
    },
    Siegebreaker: () => {
      gameState.factionPassives.ash.ascension.siegebreaker = true;
    },
    PhantomVanguard: () => {
      gameState.factionPassives.ash.ascension.phantomVanguard = true;
    },
    Smokescreen: () => {
      gameState.factionPassives.ash.ascension.smokescreen = true;
    },
    NightLunge: () => {
      gameState.factionPassives.ash.ascension.nightLunge = true;
    },
    SiphoningEmbers: () => {
      gameState.factionPassives.ash.ascension.siphoningEmbers = true;
    },
    Wildfire: () => {
      gameState.factionPassives = gameState.factionPassives || { snow: { ascension: {} }, ash: { ascension: {} } };
      gameState.factionPassives.ash.ascension.wildfire = true;
    },
    FrostforgedArmor: () => {
      const candidates = (gameState.pieces || []).filter(
        (p) => p && p.team === "snow" && !isWispPiece(p) && p.id !== sacrificedPieceId && (p.currentHp === undefined || p.currentHp > 0)
      );
      candidates.sort((a, b) => {
        const aDef = a.def ?? C.PIECE_TYPES[a.key]?.stats?.def ?? 0;
        const bDef = b.def ?? C.PIECE_TYPES[b.key]?.stats?.def ?? 0;
        if (aDef !== bDef) return aDef - bDef;
        return comparePieceIds(a, b);
      });
      for (const ally of candidates.slice(0, 2)) {
        const baseDef = ally.def ?? C.PIECE_TYPES[ally.key]?.stats?.def ?? 0;
        ally.def = baseDef + 1;
      }
    },
    ShatteredGuard: () => {
      gameState.factionPassives = gameState.factionPassives || { snow: { ascension: {} }, ash: { ascension: {} } };
      gameState.factionPassives.snow.ascension.shatteredGuard = true;
    },
    TailwindOfWinter: () => {
      (gameState.pieces || []).forEach((p) => {
        if (!p || p.team !== "snow" || p.id === sacrificedPieceId || p.key === "snowFrostLord") return;
        if (typeof p.currentHp === "number" && p.currentHp <= 0) return;
        const baseRange = p.range ?? C.PIECE_TYPES[p.key]?.stats?.range ?? 1;
        if (baseRange >= 2.5) {
          const baseAgi = p.agility ?? C.PIECE_TYPES[p.key]?.stats?.agility ?? 1;
          p.agility = Math.round((baseAgi + 0.5) * 10) / 10;
          p.range = Math.round((baseRange + 0.5) * 10) / 10;
        }
      });
    },
    BitingCrosswind: () => {
      gameState.factionPassives = gameState.factionPassives || { snow: { ascension: {} }, ash: { ascension: {} } };
      gameState.factionPassives.snow.ascension.bitingCrosswind = true;
    },
    DuelistsReflex: () => {
      const candidates = (gameState.pieces || []).filter(
        (p) => p && p.team === "snow" && !isWispPiece(p) && p.id !== sacrificedPieceId && (p.currentHp === undefined || p.currentHp > 0)
      );
      candidates.sort((a, b) => {
        const aAgi = a.agility ?? C.PIECE_TYPES[a.key]?.stats?.agility ?? 1;
        const bAgi = b.agility ?? C.PIECE_TYPES[b.key]?.stats?.agility ?? 1;
        if (bAgi !== aAgi) return bAgi - aAgi;
        return comparePieceIds(a, b);
      });
      const top = candidates[0];
      if (top) {
        const baseAgi = top.agility ?? C.PIECE_TYPES[top.key]?.stats?.agility ?? 1;
        top.agility = Math.round((baseAgi + 0.4) * 10) / 10;
        top.ignoreDefAmount = (top.ignoreDefAmount || 0) + 1;
      }
    },
    CripplingEdge: () => {
      gameState.factionPassives = gameState.factionPassives || { snow: { ascension: {} }, ash: { ascension: {} } };
      gameState.factionPassives.snow.ascension.cripplingEdge = true;
    },
    FrozenFangs: () => {
      const candidates = (gameState.pieces || []).filter((p) => {
        if (!p || p.team !== "snow" || p.id === sacrificedPieceId || p.key === "snowFrostLord") return false;
        if (typeof p.currentHp === "number" && p.currentHp <= 0) return false;
        const baseRange = p.range ?? C.PIECE_TYPES[p.key]?.stats?.range ?? 1;
        return baseRange <= 1.5;
      });
      candidates.sort((a, b) => {
        const aStr = a.strength ?? C.PIECE_TYPES[a.key]?.stats?.strength ?? 1;
        const bStr = b.strength ?? C.PIECE_TYPES[b.key]?.stats?.strength ?? 1;
        if (aStr !== bStr) return aStr - bStr;
        return comparePieceIds(a, b);
      });
      for (const ally of candidates.slice(0, 2)) {
        const baseStr = ally.strength ?? C.PIECE_TYPES[ally.key]?.stats?.strength ?? 1;
        ally.strength = Math.round((baseStr + 0.5) * 10) / 10;
      }
    },
    ArmorShred: () => {
      gameState.factionPassives = gameState.factionPassives || { snow: { ascension: {} }, ash: { ascension: {} } };
      gameState.factionPassives.snow.ascension.armorShred = true;
    },
    MonasticWard: () => {
      (gameState.pieces || []).forEach((p) => {
        if (!p || p.team !== "snow" || p.id === sacrificedPieceId) return;
        if (typeof p.currentHp === "number" && p.currentHp <= 0) return;
        const baseRange = p.range ?? C.PIECE_TYPES[p.key]?.stats?.range ?? 1;
        if (p.key === "snowFrostLord" || baseRange >= 2.5) {
          const baseDef = p.def ?? C.PIECE_TYPES[p.key]?.stats?.def ?? 0;
          p.def = Math.round((baseDef + 0.5) * 10) / 10;
        }
      });
    },
    ChiResonance: () => {
      gameState.factionPassives = gameState.factionPassives || { snow: { ascension: {} }, ash: { ascension: {} } };
      gameState.factionPassives.snow.ascension.chiResonance = true;
    }
  };

  // Execute the handler if it exists; otherwise assume it's a pure passive handled elsewhere
  if (upgradeHandlers[upgradeKey]) upgradeHandlers[upgradeKey]();
  return true;
}

/* ==========================================================================
   SECTION 2: ASCENSION CHOICE EXECUTION
   Routes the player's choice (Path A or Path B) based on the sacrificed unit key or role.
   ========================================================================== */
export function executeAscensionChoice(gameState, choice) {
  if (
    !gameState?.pendingAscension ||
    gameState.factionPassives?.[gameState.pendingAscension.team]?.ascension
      ?.isChosen
  )
    return false;

  const { team, sacrificedPieceKey, sacrificedPieceId } = gameState.pendingAscension;

  const unitKeyMap = {
    snowSoulLinker: ["SiphonSurge", "ColdHarvest"],
    snowGlacialMage: ["WispShepherd", "GlacialSpread"],
    snowIceWeaver: ["CrystallineArmor", "PermafrostAnchor"],
    ashAshReaper: ["ExecutionersEdge", "SoulTax"],
    ashMagmaShaper: ["ObsidianBulwark", "VolcanicSlam"],
    ashScorchPriest: ["EmberBlessing", "Wildfire"],
    ashFurnaceGolem: ["Afterburn", "VolatileAsh"],
    ashAshblade: ["RuthlessPursuit", "CinderReflex"],
    ashObsidianBinder: ["SharedAgony", "IronShackles"],
    ashSlagMortar: ["ShrapnelShells", "Siegebreaker"],
    ashAshMimic: ["PhantomVanguard", "Smokescreen"],
    ashBloodWing: ["NightLunge", "SiphoningEmbers"],
    snowYeti: ["AvalancheVanguard", "BrittleImpact"],
    snowGlacialBrute: ["FrostforgedArmor", "ShatteredGuard"],
    snowFrostArcher: ["TailwindOfWinter", "BitingCrosswind"],
    snowIcebladeDuelist: ["DuelistsReflex", "CripplingEdge"],
    snowPermafrostRavager: ["FrozenFangs", "ArmorShred"],
    snowGlacierMonk: ["MonasticWard", "ChiResonance"]
  };

  const pair = sacrificedPieceKey && unitKeyMap[sacrificedPieceKey];
  if (!pair) return false;
  const upgradeKey = pair[choice === "PathA" ? 0 : 1];
  if (!upgradeKey) return false;

  if (applyUpgrade(gameState, team, upgradeKey, sacrificedPieceId)) {
    gameState.factionPassives[team].ascension.isChosen = true;
    gameState.pendingAscension = null;
    return true;
  }
  return false;
}
