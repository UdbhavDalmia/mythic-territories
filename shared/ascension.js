// SECTION: IMPORTS
import * as C from "./constants.js";
import { boardFor } from "./modes/battleConfig.js";
import { invalidateStatCache, markVoronoiDirty } from "./stateCache.js";
import { isAlivePiece, isLeaderPiece } from "./unitHelpers.js";

// SECTION: HELPERS
const isWispPiece = (p) => !p || p.key === "snowIceWisp";

const comparePieceIds = (a, b) => {
  const idA = String(a.id);
  const idB = String(b.id);
  return idA < idB ? -1 : idA > idB ? 1 : 0;
};

function upsertAscensionShield(gameState, shieldData) {
  gameState.shields = gameState.shields || [];
  const idx = gameState.shields.findIndex(
    (s) => s && s.pieceId === shieldData.pieceId && s.name === shieldData.name
  );
  if (idx !== -1) {
    gameState.shields[idx] = { ...gameState.shields[idx], ...shieldData };
  } else {
    gameState.shields.push(shieldData);
  }
}

function markAscensionDirty(gameState) {
  invalidateStatCache(gameState);
  markVoronoiDirty(gameState);
}

// SECTION: SIPHON SURGE SHIELD
export function applySiphonSurgeShield(gameState, excludedId = null) {
  if (!gameState?.pieces) return null;
  const frostLord = gameState.pieces.find(
    (p) => p && p.team === "snow" && p.key === "snowFrostLord" && isAlivePiece(p)
  );
  if (!frostLord) return null;

  let best = null;
  let bestHp = Infinity;
  for (const p of gameState.pieces) {
    if (!p || p.team !== "snow" || p.id === excludedId) continue;
    if (isLeaderPiece(p) || isWispPiece(p)) continue;
    if (!isAlivePiece(p)) continue;
    if (Math.hypot(p.row - frostLord.row, p.col - frostLord.col) > 3.05) continue;
    const hp = p.currentHp ?? C.PIECE_TYPES[p.key]?.stats?.hp ?? 7;
    if (hp < bestHp || (hp === bestHp && best && comparePieceIds(p, best) < 0)) {
      best = p;
      bestHp = hp;
    }
  }

  if (!best) return null;
  upsertAscensionShield(gameState, {
    pieceId: best.id,
    name: "SiphonSurgeShield",
    hp: 1,
    maxHp: 1,
    duration: 999,
    permanent: true
  });
  markAscensionDirty(gameState);
  return best;
}

// SECTION: CRYSTALLINE ARMOR HOLDER
export function ensureCrystallineArmorHolder(gameState, excludedId = null, { grantIfMissing = true } = {}) {
  if (!gameState?.pieces) return null;
  gameState.ascensionHolders = gameState.ascensionHolders || {};
  const existingId = gameState.ascensionHolders.crystallineArmorId;
  const existingOwner = (existingId !== null && existingId !== undefined)
    ? gameState.pieces.find((p) => p && p.team === "snow" && p.id === existingId && p.id !== excludedId && isAlivePiece(p))
    : null;
  if (existingOwner) return existingOwner;

  let best = null;
  let bestDef = -Infinity;
  let bestHp = -Infinity;
  for (const p of gameState.pieces) {
    if (!p || p.team !== "snow" || p.id === excludedId) continue;
    if (isLeaderPiece(p) || isWispPiece(p)) continue;
    if (!isAlivePiece(p)) continue;
    const def = p.def ?? C.PIECE_TYPES[p.key]?.stats?.def ?? 0;
    const hp = p.maxHp ?? C.PIECE_TYPES[p.key]?.stats?.hp ?? 0;
    if (def > bestDef || (def === bestDef && hp > bestHp)) {
      best = p;
      bestDef = def;
      bestHp = hp;
    } else if (def === bestDef && hp === bestHp && best && comparePieceIds(p, best) < 0) {
      best = p;
    }
  }

  if (!best) {
    gameState.ascensionHolders.crystallineArmorId = null;
    markAscensionDirty(gameState);
    return null;
  }

  gameState.ascensionHolders.crystallineArmorId = best.id;
  best.turnsOutOfCombat = best.turnsOutOfCombat || 0;
  if (grantIfMissing) {
    upsertAscensionShield(gameState, {
      pieceId: best.id,
      name: "CrystallineArmorShield",
      hp: 2,
      maxHp: 2,
      duration: 999,
      permanent: true,
      regenCooldown: 3
    });
  }
  markAscensionDirty(gameState);
  return best;
}

// SECTION: OBSIDIAN BULWARK HOLDER
export function ensureObsidianBulwarkHolder(gameState, excludedId = null, { grantIfMissing = true } = {}) {
  if (!gameState?.pieces) return null;
  gameState.ascensionHolders = gameState.ascensionHolders || {};
  const existingId = gameState.ascensionHolders.obsidianBulwarkId;
  const existingOwner = (existingId !== null && existingId !== undefined)
    ? gameState.pieces.find((p) => p && p.team === "ash" && p.id === existingId && p.id !== excludedId && isAlivePiece(p))
    : null;
  if (existingOwner) return existingOwner;

  const tyrant = gameState.pieces.find(
    (p) => p && p.team === "ash" && p.key === "ashAshTyrant" && isAlivePiece(p)
  );
  const center = boardFor(gameState).center;
  const anchorR = tyrant ? tyrant.row : center;
  const anchorC = tyrant ? tyrant.col : center;

  let best = null;
  let bestDist = Infinity;
  for (const p of gameState.pieces) {
    if (!p || p.team !== "ash" || p.id === excludedId) continue;
    if (isLeaderPiece(p)) continue;
    if (!isAlivePiece(p)) continue;
    const dist = Math.hypot(p.row - anchorR, p.col - anchorC);
    if (dist < bestDist || (Math.abs(dist - bestDist) <= 1e-4 && best && comparePieceIds(p, best) < 0)) {
      best = p;
      bestDist = dist;
    }
  }

  if (!best) {
    gameState.ascensionHolders.obsidianBulwarkId = null;
    markAscensionDirty(gameState);
    return null;
  }

  gameState.ascensionHolders.obsidianBulwarkId = best.id;
  best.turnsOutOfCombat = best.turnsOutOfCombat || 0;
  if (grantIfMissing) {
    upsertAscensionShield(gameState, {
      pieceId: best.id,
      name: "ObsidianBulwarkShield",
      hp: 1,
      maxHp: 1,
      duration: 999,
      permanent: true,
      regenCooldown: 2,
      onBreak: "magmaShards"
    });
  }
  markAscensionDirty(gameState);
  return best;
}

const ASCENSION_UPGRADE_MAP = Object.fromEntries(
  Object.entries(C.ASCENSION_CHOICES).map(([unitKey, cfg]) => [unitKey, [cfg.A.key, cfg.B.key]])
);

const UPGRADE_TEAM_MAP = new Map();
for (const [unitKey, [pathA, pathB]] of Object.entries(ASCENSION_UPGRADE_MAP)) {
  const team = unitKey.startsWith("snow") ? "snow" : unitKey.startsWith("ash") ? "ash" : null;
  if (team) {
    UPGRADE_TEAM_MAP.set(pathA, team);
    UPGRADE_TEAM_MAP.set(pathB, team);
  }
}

const VALID_UPGRADE_KEYS = new Set(UPGRADE_TEAM_MAP.keys());

// SECTION: ASCENSION UPGRADE APPLICATION
function applyUpgrade(gameState, team, upgradeKey, sacrificedPieceId = null) {
  if (team !== "snow" && team !== "ash") return false;
  if (
    typeof upgradeKey !== "string" ||
    upgradeKey === "__proto__" ||
    upgradeKey === "constructor" ||
    upgradeKey === "prototype" ||
    !VALID_UPGRADE_KEYS.has(upgradeKey) ||
    UPGRADE_TEAM_MAP.get(upgradeKey) !== team
  ) {
    return false;
  }

  gameState.factionPassives = gameState.factionPassives || {
    snow: { ascension: {}, territory: {} },
    ash: { ascension: {}, territory: {} }
  };
  const teamPassives = team === "snow"
    ? (gameState.factionPassives.snow = gameState.factionPassives.snow || { ascension: {}, territory: {} })
    : (gameState.factionPassives.ash = gameState.factionPassives.ash || { ascension: {}, territory: {} });
  teamPassives.ascension = teamPassives.ascension || {};
  teamPassives.ascension[upgradeKey] = true;

  const pieces = gameState.pieces || [];

  const upgradeHandlers = {
    SiphonSurge: () => {
      applySiphonSurgeShield(gameState, sacrificedPieceId);
    },
    WispShepherd: () => {
      const lord = pieces.find((p) => p && p.team === "snow" && p.key === "snowFrostLord" && isAlivePiece(p));
      if (lord && (!lord.secondaryAbilityKey || lord.secondaryAbilityKey === "SummonIceWisp")) {
        lord.secondaryAbilityKey = "SummonIceWisp";
        lord.secondaryAbilityCooldown = lord.secondaryAbilityCooldown ?? 0;
      }
      for (const p of pieces) {
        if (p && p.key === "snowIceWisp" && p.team === "snow" && isAlivePiece(p)) {
          p.maxHp = (p.maxHp || 2) + 1;
          p.currentHp = (p.currentHp || 2) + 1;
        }
      }
    },
    CrystallineArmor: () => {
      ensureCrystallineArmorHolder(gameState, sacrificedPieceId);
    },
    ObsidianBulwark: () => {
      ensureObsidianBulwarkHolder(gameState, sacrificedPieceId);
    },
    AvalancheVanguard: () => {
      for (const p of pieces) {
        if (!p || p.team !== "snow" || p.id === sacrificedPieceId) continue;
        if (typeof p.currentHp === "number" && p.currentHp <= 0) continue;
        const baseRange = p.range ?? C.PIECE_TYPES[p.key]?.stats?.range ?? 1;
        if (p.key === "snowFrostLord" || baseRange <= 1.5) {
          const baseStr = p.strength ?? C.PIECE_TYPES[p.key]?.stats?.strength ?? 1;
          p.strength = Math.round((baseStr + 0.5) * 10) / 10;
        }
      }
    },
    BrittleImpact: () => {
      gameState.factionPassives.snow.ascension.brittleImpact = true;
    },
    EmberBlessing: () => {
      for (const p of pieces) {
        if (!p || p.team !== "ash" || p.id === sacrificedPieceId) continue;
        if (typeof p.currentHp === "number" && p.currentHp <= 0) continue;
        const baseRange = p.range ?? C.PIECE_TYPES[p.key]?.stats?.range ?? 1;
        if (p.key === "ashAshTyrant" || baseRange >= 2.5) {
          const baseStr = p.strength ?? C.PIECE_TYPES[p.key]?.stats?.strength ?? 2;
          p.strength = Math.round((baseStr + 0.5) * 10) / 10;
        }
      }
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
      gameState.factionPassives.ash.ascension.wildfire = true;
    },
    FrostforgedArmor: () => {
      const candidates = [];
      for (const p of pieces) {
        if (p && p.team === "snow" && !isWispPiece(p) && p.id !== sacrificedPieceId && (p.currentHp === undefined || p.currentHp > 0)) {
          candidates.push(p);
        }
      }
      candidates.sort((a, b) => {
        const aDef = a.def ?? C.PIECE_TYPES[a.key]?.stats?.def ?? 0;
        const bDef = b.def ?? C.PIECE_TYPES[b.key]?.stats?.def ?? 0;
        if (aDef !== bDef) return aDef - bDef;
        return comparePieceIds(a, b);
      });
      for (let i = 0; i < Math.min(2, candidates.length); i++) {
        const ally = candidates[i];
        const baseDef = ally.def ?? C.PIECE_TYPES[ally.key]?.stats?.def ?? 0;
        ally.def = baseDef + 1;
      }
    },
    ShatteredGuard: () => {
      gameState.factionPassives.snow.ascension.shatteredGuard = true;
    },
    TailwindOfWinter: () => {
      for (const p of pieces) {
        if (!p || p.team !== "snow" || p.id === sacrificedPieceId || p.key === "snowFrostLord") continue;
        if (typeof p.currentHp === "number" && p.currentHp <= 0) continue;
        const baseRange = p.range ?? C.PIECE_TYPES[p.key]?.stats?.range ?? 1;
        if (baseRange >= 2.5) {
          const baseAgi = p.agility ?? C.PIECE_TYPES[p.key]?.stats?.agility ?? 1;
          p.agility = Math.round((baseAgi + 0.5) * 10) / 10;
          p.range = Math.round((baseRange + 0.5) * 10) / 10;
        }
      }
    },
    BitingCrosswind: () => {
      gameState.factionPassives.snow.ascension.bitingCrosswind = true;
    },
    DuelistsReflex: () => {
      const candidates = [];
      for (const p of pieces) {
        if (p && p.team === "snow" && !isWispPiece(p) && p.id !== sacrificedPieceId && (p.currentHp === undefined || p.currentHp > 0)) {
          candidates.push(p);
        }
      }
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
      gameState.factionPassives.snow.ascension.cripplingEdge = true;
    },
    FrozenFangs: () => {
      const candidates = [];
      for (const p of pieces) {
        if (!p || p.team !== "snow" || p.id === sacrificedPieceId || isWispPiece(p) || p.key === "snowFrostLord") continue;
        if (typeof p.currentHp === "number" && p.currentHp <= 0) continue;
        const baseRange = p.range ?? C.PIECE_TYPES[p.key]?.stats?.range ?? 1;
        if (baseRange <= 1.5) candidates.push(p);
      }
      candidates.sort((a, b) => {
        const aStr = a.strength ?? C.PIECE_TYPES[a.key]?.stats?.strength ?? 1;
        const bStr = b.strength ?? C.PIECE_TYPES[b.key]?.stats?.strength ?? 1;
        if (aStr !== bStr) return aStr - bStr;
        return comparePieceIds(a, b);
      });
      for (let i = 0; i < Math.min(2, candidates.length); i++) {
        const ally = candidates[i];
        const baseStr = ally.strength ?? C.PIECE_TYPES[ally.key]?.stats?.strength ?? 1;
        ally.strength = Math.round((baseStr + 0.5) * 10) / 10;
      }
    },
    ArmorShred: () => {
      gameState.factionPassives.snow.ascension.armorShred = true;
    },
    MonasticWard: () => {
      for (const p of pieces) {
        if (!p || p.team !== "snow" || p.id === sacrificedPieceId) continue;
        if (typeof p.currentHp === "number" && p.currentHp <= 0) continue;
        const baseRange = p.range ?? C.PIECE_TYPES[p.key]?.stats?.range ?? 1;
        if (p.key === "snowFrostLord" || baseRange >= 2.5) {
          const baseDef = p.def ?? C.PIECE_TYPES[p.key]?.stats?.def ?? 0;
          p.def = Math.round((baseDef + 0.5) * 10) / 10;
        }
      }
    },
    ChiResonance: () => {
      gameState.factionPassives.snow.ascension.chiResonance = true;
    }
  };

  if (Object.hasOwn(upgradeHandlers, upgradeKey)) upgradeHandlers[upgradeKey]();
  markAscensionDirty(gameState);
  return true;
}

// SECTION: ASCENSION CHOICE EXECUTION
export function executeAscensionChoice(gameState, choice) {
  if (
    !gameState?.pendingAscension ||
    gameState.factionPassives?.[gameState.pendingAscension.team]?.ascension
      ?.isChosen
  )
    return false;

  const { team, sacrificedPieceKey, sacrificedPieceId } = gameState.pendingAscension;

  const pair = sacrificedPieceKey && Object.hasOwn(ASCENSION_UPGRADE_MAP, sacrificedPieceKey)
    ? ASCENSION_UPGRADE_MAP[sacrificedPieceKey]
    : null;
  if (!pair) return false;
  if (choice !== "PathA" && choice !== "PathB") return false;
  const upgradeKey = pair[choice === "PathA" ? 0 : 1];
  if (!upgradeKey) return false;

  if (applyUpgrade(gameState, team, upgradeKey, sacrificedPieceId)) {
    gameState.factionPassives[team].ascension.isChosen = true;
    gameState.pendingAscension = null;
    return true;
  }
  return false;
}
