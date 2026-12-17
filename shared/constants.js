/* ==========================================================================
   SECTION 1: CORE ENGINE METRICS
   Defines the fundamental grid math, tile types, and rendering dimensions 
   shared by both the logic engine and the client renderer.
   ========================================================================== */
import { UNIT_REGISTRY } from './units/registry.js';

export const CANVAS_SIZE = 920;
export const COLS = 10;
export const ROWS = 10;
export const CELL_SIZE = CANVAS_SIZE / COLS;
export const TILE_TYPES = {
  EMPTY: "empty",
  VOID: "void",
  ELEMENTAL_CORE: "core"
};
export const Teams = { ASH: "ash", SNOW: "snow" };
export const BOOST_NAMES = {};
export const RANGED_ATTACKER_KEYS = new Set([
  "snowGlacialMage",
  "snowIceWeaver",
  "snowFrostArcher",
  "ashMagmaShaper"
]);
export const isRangedAttacker = (pieceOrKey) => {
  const key = typeof pieceOrKey === "string" ? pieceOrKey : pieceOrKey?.key;
  if (key === "snowGlacierMonk" && typeof pieceOrKey === "object" && pieceOrKey?.isCounterStance) {
    return true;
  }
  return RANGED_ATTACKER_KEYS.has(key);
};

/* ==========================================================================
   SECTION 2: ASSET REGISTRIES
   Dictionaries mapping unit keys to their visual assets and color palettes. 
   The server ignores this, but the client reads it to render the board.
   ========================================================================== */
export const BOARD_IMAGE_KEYS = ["gameBackgroundSnow", "gameBackgroundAsh"];
export const IMAGES = {
  ashAshStrider: "units/blazeRunner.webp",
  ashAshTyrant: UNIT_REGISTRY.ashAshTyrant.image,
  ashBlazeboundBeast: "units/hellHound.webp",
  ashCinderScout: "units/cinderScout.webp",
  ashMagmaProwler: "units/magmaProwler.webp",
  ashMagmaSpitter: "units/magmaSpitter.webp",
  ashMagmaShaper: UNIT_REGISTRY.ashMagmaShaper.image,
  ashRiftForger: "units/riftForger.webp",
  ashAshReaper: UNIT_REGISTRY.ashAshReaper.image,
  ashScorchPriest: "units/scorchPriest.webp",
  gameBackgroundAsh: "images/bg-game2.webp",
  gameBackgroundSnow: "images/bg-game.webp",
  iceShardsProjectile: "images/iceShardsProjectile.webp",
  obsidianPillar: "images/obsidian-pillar.webp",
  snowIcebladeDuelist: UNIT_REGISTRY.snowIcebladeDuelist.image,
  snowGlacialMage: UNIT_REGISTRY.snowGlacialMage.image,
  snowFrostLord: UNIT_REGISTRY.snowFrostLord.image,
  snowPermafrostRavager: UNIT_REGISTRY.snowPermafrostRavager.image,
  snowGlacialBrute: UNIT_REGISTRY.snowGlacialBrute.image,
  snowGlacierMonk: UNIT_REGISTRY.snowGlacierMonk.image,
  snowIceWeaver: UNIT_REGISTRY.snowIceWeaver.image,
  snowIceWisp: UNIT_REGISTRY.snowIceWisp.image,
  snowYeti: UNIT_REGISTRY.snowYeti.image,
  snowFrostArcher: UNIT_REGISTRY.snowFrostArcher.image,
  snowSoulLinker: UNIT_REGISTRY.snowSoulLinker.image
};

/* ==========================================================================
   SECTION 3: GAMEPLAY TUNING & BALANCE METRICS
   Centralized numerical values for abilities, thresholds, and timers. 
   Tweak these to balance the game without hunting through logic functions.
   ========================================================================== */
export const TERRITORY_UNLOCK_THRESHOLD = 30;
export const ANCHOR_AURA_POWER = 1;
export const TERRITORY_PASSIVES = {
  ICY_HIGHWAYS: "IcyHighways",
  VOLATILE_CLAIM: "ScorchedEarth",
  DEBUFF_AMOUNT: 1
};
export const ULTIMATE_MIN_TURN = 5;

export function cellIntersectsCircle(r, c, targetR, targetC, radius) {
  // Support both continuous float unit coordinates and legacy grid tiles
  const cx = targetC + 0.5;
  const cy = targetR + 0.5;
  const unitCx = c + 0.5;
  const unitCy = r + 0.5;
  const dist = Math.hypot(unitCx - cx, unitCy - cy);
  // Unit body radius is ~0.45; if body overlaps the circle, it intersects
  return dist <= radius + 0.45;
}

export function cellIntersectsSector(r, c, sourceR, sourceC, targetR, targetC, range, sectorAngleWidth = Math.PI / 3) {
  const cx = sourceC + 0.5;
  const cy = sourceR + 0.5;
  const tx = targetC + 0.5;
  const ty = targetR + 0.5;
  const unitX = c + 0.5;
  const unitY = r + 0.5;

  const dx = unitX - cx;
  const dy = unitY - cy;
  const dist = Math.hypot(dx, dy);

  if (dist > range + 0.45) return false;

  const theta = Math.atan2(ty - cy, tx - cx);
  let angle = Math.atan2(dy, dx);
  let diff = angle - theta;
  while (diff < -Math.PI) diff += Math.PI * 2;
  while (diff > Math.PI) diff -= Math.PI * 2;
  return Math.abs(diff) <= sectorAngleWidth / 2 + 0.2;
}

/* ==========================================================================
   SECTION 4: ENGINE HELPERS & TARGETING LOGIC
   Pure functions used heavily by abilities to validate board state.
   ========================================================================== */
export const getPieceAt = (r, c, pieces) => {
  if (!pieces) return null;
  const len = pieces.length;
  for (let i = 0; i < len; i++) {
    const p = pieces[i];
    if (!p) continue;
    const dr = p.row - r;
    if (dr > 0.7 || dr < -0.7) continue;
    const dc = p.col - c;
    if (dc > 0.7 || dc < -0.7) continue;
    if (dr * dr + dc * dc < 0.49) return p;
  }
  return null;
};
export const inBounds = (r, c) => r >= 0 && r < ROWS && c >= 0 && c < COLS;

/**
 * Determines whether there is an unobstructed continuous line of sight between
 * a source position and a target position.
 * Obstacles include: other live pieces, glacial walls / obsidian pillars,
 * void squares, and craters.
 * 
 * @param {number} fromR - Source row
 * @param {number} fromC - Source col
 * @param {number} toR - Target row
 * @param {number} toC - Target col
 * @param {Object} gameState - Current game state
 * @param {Object} [options] - Optional settings
 * @param {number} [options.ignoredPieceId] - ID of piece that should not block (e.g. caster)
 * @param {number} [options.targetPieceId] - ID of piece being targeted (should not block itself)
 * @param {boolean} [options.ignoreTargetPiece=true] - If true, any entity within 0.45 of target does not block
 * @returns {{ hasLos: boolean, blocker: Object|null, hitDistance: number|null, hitRow: number|null, hitCol: number|null }}
 */
export function hasLineOfSight(fromR, fromC, toR, toC, gameState, options = {}) {
  const { ignoredPieceId = null, targetPieceId = null, ignoreTargetPiece = true } = options;
  const dr = toR - fromR;
  const dc = toC - fromC;
  const totalDist = Math.hypot(dr, dc);

  // If source and target are essentially the same point, line of sight is clear
  if (totalDist < 0.15) {
    return { hasLos: true, blocker: null, hitDistance: null, hitRow: null, hitCol: null };
  }

  const uR = dr / totalDist;
  const uC = dc / totalDist;

  let closestBlocker = null;
  let minHitDist = Infinity;
  let hitR = null;
  let hitC = null;

  // 1. Check pieces as obstacles
  if (gameState && Array.isArray(gameState.pieces)) {
    const pLen = gameState.pieces.length;
    for (let i = 0; i < pLen; i++) {
      const p = gameState.pieces[i];
      if (!p || (typeof p.currentHp === 'number' && p.currentHp <= 0)) continue;
      if (ignoredPieceId !== null && p.id === ignoredPieceId) continue;
      if (targetPieceId !== null && p.id === targetPieceId) continue;

      const distToTarget = Math.hypot(p.row - toR, p.col - toC);
      if (ignoreTargetPiece && distToTarget < 0.45) continue;

      const wR = p.row - fromR;
      const wC = p.col - fromC;
      const t = wR * uR + wC * uC;
      if (t <= 0.1 || t >= totalDist - 0.1) continue;

      const perpDistSq = (wR * wR + wC * wC) - (t * t);
      const pieceRadius = 0.48;
      if (perpDistSq < pieceRadius * pieceRadius) {
        if (t < minHitDist) {
          minHitDist = t;
          hitR = fromR + uR * t;
          hitC = fromC + uC * t;
          closestBlocker = { type: 'piece', piece: p, row: p.row, col: p.col };
        }
      }
    }
  }

  // 2. Check Glacial Walls / Obsidian Pillars
  if (gameState && Array.isArray(gameState.glacialWalls)) {
    const wLen = gameState.glacialWalls.length;
    for (let i = 0; i < wLen; i++) {
      const w = gameState.glacialWalls[i];
      if (!w || (w.duration !== undefined && w.duration <= 0)) continue;

      if (w.type === 'glacialArc' && Array.isArray(w.points) && w.points.length >= 2) {
        for (let s = 0; s < w.points.length - 1; s++) {
          const a = w.points[s];
          const b = w.points[s + 1];
          const sR = b.row - a.row;
          const sC = b.col - a.col;
          const denom = dr * sC - dc * sR;
          if (Math.abs(denom) > 1e-6) {
            const diffR = a.row - fromR;
            const diffC = a.col - fromC;
            const rayFrac = (diffR * sC - diffC * sR) / denom;
            const segFrac = (diffR * dc - diffC * dr) / denom;
            if (rayFrac > 0.02 && rayFrac < 0.99 && segFrac >= -0.05 && segFrac <= 1.05) {
              const t = rayFrac * totalDist;
              if (t < minHitDist) {
                minHitDist = t;
                hitR = fromR + dr * rayFrac;
                hitC = fromC + dc * rayFrac;
                closestBlocker = { type: 'wall', wall: w, row: hitR, col: hitC };
              }
            }
          }
        }
        continue;
      }

      const wR = w.row - fromR;
      const wC = w.col - fromC;
      const t = wR * uR + wC * uC;
      if (t <= 0.1 || t >= totalDist - 0.1) continue;

      const perpDistSq = (wR * wR + wC * wC) - (t * t);
      const wallRadius = 0.48;
      if (perpDistSq < wallRadius * wallRadius) {
        if (t < minHitDist) {
          minHitDist = t;
          hitR = fromR + uR * t;
          hitC = fromC + uC * t;
          closestBlocker = { type: 'wall', wall: w, row: w.row, col: w.col };
        }
      }
    }
  }

  // 3. Check Void Squares
  if (gameState && Array.isArray(gameState.voidSquares)) {
    const vLen = gameState.voidSquares.length;
    for (let i = 0; i < vLen; i++) {
      const v = gameState.voidSquares[i];
      if (!v) continue;

      const wR = v.row - fromR;
      const wC = v.col - fromC;
      const t = wR * uR + wC * uC;
      if (t <= 0.1 || t >= totalDist - 0.1) continue;

      const perpDistSq = (wR * wR + wC * wC) - (t * t);
      const voidRadius = 0.48;
      if (perpDistSq < voidRadius * voidRadius) {
        if (t < minHitDist) {
          minHitDist = t;
          hitR = fromR + uR * t;
          hitC = fromC + uC * t;
          closestBlocker = { type: 'void', void: v, row: v.row, col: v.col };
        }
      }
    }
  }

  // 4. Check Craters (Special Terrains)
  if (gameState && Array.isArray(gameState.specialTerrains)) {
    const stLen = gameState.specialTerrains.length;
    for (let i = 0; i < stLen; i++) {
      const st = gameState.specialTerrains[i];
      if (!st || st.type !== 'crater') continue;

      const distToTarget = Math.hypot(st.row - toR, st.col - toC);
      if (ignoreTargetPiece && distToTarget < 0.45) continue;

      const wR = st.row - fromR;
      const wC = st.col - fromC;
      const t = wR * uR + wC * uC;
      if (t <= 0.1 || t >= totalDist - 0.1) continue;

      const perpDistSq = (wR * wR + wC * wC) - (t * t);
      const craterRadius = 0.48;
      if (perpDistSq < craterRadius * craterRadius) {
        if (t < minHitDist) {
          minHitDist = t;
          hitR = fromR + uR * t;
          hitC = fromC + uC * t;
          closestBlocker = { type: 'crater', terrain: st, row: st.row, col: st.col };
        }
      }
    }
  }

  if (closestBlocker) {
    return { hasLos: false, blocker: closestBlocker, hitDistance: minHitDist, hitRow: hitR, hitCol: hitC };
  }

  return { hasLos: true, blocker: null, hitDistance: null, hitRow: null, hitCol: null };
}

export function emit(gs, eventPayload) {
  if (!gs.events) gs.events = [];
  gs.events.push(eventPayload);
}

export function applyDebuff(gs, debuff) {
  if (!gs) return;
  if (typeof gs.tryInterceptDebuff === "function")
    return gs.tryInterceptDebuff(debuff);
  gs.debuffs = gs.debuffs || [];
  gs.debuffs.push(debuff);
}

/* ==========================================================================
   SECTION 5: ABILITY REGISTRY & VALUES
   Imported and re-exported from dedicated ./abilities.js module.
   ========================================================================== */
import { ABILITIES, ABILITY_VALUES } from './abilities.js';
export { ABILITIES, ABILITY_VALUES };


/* ==========================================================================
   SECTION 6: UNIT & FACTION REGISTRY
   Base power values, ability assignments, and cost/value metrics.
   ========================================================================== */
export const PIECE_TYPES = {
  ashAshStrider: {
    name: "Ash Strider",
    power: 1,
    stats: { hp: 6, def: 1, strength: 2, range: 1, agility: 4, control: 0.1 },
    ability: { name: "Scorched Retreat", key: "ScorchedRetreat" },
    veteranAbility: {
      key: "TacticalSwapAsh",
      cooldown: ABILITY_VALUES.TacticalSwapAsh.cooldown
    }
  },
  ashAshTyrant: UNIT_REGISTRY.ashAshTyrant.stats,
  ashBlazeboundBeast: {
    name: "Blazebound Beast",
    power: 3,
    stats: { hp: 10, def: 3, strength: 3, range: 1, agility: 3, control: 0.1 },
    ability: { name: "Hunter's Rage", key: "HuntersRage" },
    veteranAbility: {
      key: "BlazeLunge",
      cooldown: ABILITY_VALUES.BlazeLunge.cooldown
    }
  },
  ashCinderScout: {
    name: "Cinder Scout",
    power: 2,
    stats: { hp: 6, def: 1, strength: 2, range: 1, agility: 4, control: 0.1 },
    ability: { name: "Kindle Armor", key: "KindleArmor" },
    veteranAbility: {
      key: "CinderSurge",
      cooldown: ABILITY_VALUES.CinderSurge.cooldown
    }
  },
  ashMagmaProwler: {
    name: "Magma Prowler",
    power: 3,
    stats: { hp: 8, def: 2, strength: 3, range: 1, agility: 3, control: 0.1 },
    ability: { name: "Frenzied Dash", key: "FrenziedDash" },
    veteranAbility: { name: "Frenzied Dash", key: "FrenziedDash" },
  },
  ashMagmaSpitter: {
    name: "Magma Spitter",
    power: 5,
    stats: { hp: 6, def: 0, strength: 5, range: 4, agility: 2, control: 0.1 },
    ability: { name: "Lava Glob", key: "LavaGlob" },
    veteranAbility: {
      key: "VolatileCinder",
      cooldown: ABILITY_VALUES.VolatileCinder.cooldown
    }
  },
  ashMagmaShaper: UNIT_REGISTRY.ashMagmaShaper.stats,
  ashRiftForger: {
    name: "Rift Forger",
    power: 2,
    stats: { hp: 7, def: 1, strength: 2, range: 2, agility: 2.4, control: 0.6 },
    ability: { name: "Unstable Ground", key: "UnstableGround" },
    veteranAbility: {
      key: "RiftBurst",
      cooldown: ABILITY_VALUES.RiftBurst?.cooldown ?? 5
    }
  },
  ashAshReaper: UNIT_REGISTRY.ashAshReaper.stats,
  ashScorchPriest: {
    name: "Scorch Priest",
    power: 2,
    stats: { hp: 7, def: 1, strength: 2, range: 2, agility: 2, control: 0.1 },
    ability: { name: "Mark of Cinder", key: "MarkOfCinder" },
    veteranAbility: {
      key: "SoulfireBurst",
      cooldown: ABILITY_VALUES.SoulfireBurst.cooldown
    }
  },
  snowIcebladeDuelist: UNIT_REGISTRY.snowIcebladeDuelist.stats,
  snowGlacialMage: UNIT_REGISTRY.snowGlacialMage.stats,
  snowPermafrostRavager: UNIT_REGISTRY.snowPermafrostRavager.stats,
  snowFrostLord: UNIT_REGISTRY.snowFrostLord.stats,
  snowGlacialBrute: UNIT_REGISTRY.snowGlacialBrute.stats,
  snowGlacierMonk: UNIT_REGISTRY.snowGlacierMonk.stats,
  snowIceWeaver: UNIT_REGISTRY.snowIceWeaver.stats,
  snowIceWisp: UNIT_REGISTRY.snowIceWisp.stats,
  snowYeti: UNIT_REGISTRY.snowYeti.stats,
  snowFrostArcher: UNIT_REGISTRY.snowFrostArcher.stats,
  snowSoulLinker: UNIT_REGISTRY.snowSoulLinker.stats
};

export const PIECE_VALUES = {
  ashAshStrider: 150,
  ashAshTyrant: UNIT_REGISTRY.ashAshTyrant.value,
  ashBlazeboundBeast: 300,
  ashCinderScout: 150,
  ashMagmaProwler: 300,
  ashMagmaSpitter: 500,
  ashMagmaShaper: UNIT_REGISTRY.ashMagmaShaper.value,
  ashRiftForger: 250,
  ashAshReaper: UNIT_REGISTRY.ashAshReaper.value,
  ashScorchPriest: 450,
  snowIcebladeDuelist: UNIT_REGISTRY.snowIcebladeDuelist.value,
  snowGlacialMage: UNIT_REGISTRY.snowGlacialMage.value,
  snowPermafrostRavager: UNIT_REGISTRY.snowPermafrostRavager.value,
  snowFrostLord: UNIT_REGISTRY.snowFrostLord.value,
  snowGlacialBrute: UNIT_REGISTRY.snowGlacialBrute.value,
  snowGlacierMonk: UNIT_REGISTRY.snowGlacierMonk.value,
  snowIceWeaver: UNIT_REGISTRY.snowIceWeaver.value,
  snowIceWisp: UNIT_REGISTRY.snowIceWisp.value,
  snowYeti: UNIT_REGISTRY.snowYeti.value,
  snowFrostArcher: UNIT_REGISTRY.snowFrostArcher.value,
  snowSoulLinker: UNIT_REGISTRY.snowSoulLinker.value
};

export const TEAM_PIECES = {
  ash: {
    Brawler: "ashBlazeboundBeast",
    Mage: "ashMagmaSpitter",
    Mystic: UNIT_REGISTRY.ashMagmaShaper.key,
    Priest: "ashScorchPriest",
    Shaper: "ashRiftForger",
    Siphoner: UNIT_REGISTRY.ashAshReaper.key,
    Skirmisher: "ashAshStrider",
    Striker: "ashCinderScout",
    Tyrant: UNIT_REGISTRY.ashAshTyrant.key,
    Warrior: "ashMagmaProwler"
  },
  snow: {
    Brawler: UNIT_REGISTRY.snowYeti.key,
    Mage: UNIT_REGISTRY.snowGlacialMage.key,
    Mystic: UNIT_REGISTRY.snowGlacierMonk.key,
    Priest: UNIT_REGISTRY.snowFrostArcher.key,
    Shaper: UNIT_REGISTRY.snowIceWeaver.key,
    Siphoner: UNIT_REGISTRY.snowSoulLinker.key,
    Skirmisher: UNIT_REGISTRY.snowIcebladeDuelist.key,
    Striker: UNIT_REGISTRY.snowPermafrostRavager.key,
    Tyrant: UNIT_REGISTRY.snowFrostLord.key,
    Warrior: UNIT_REGISTRY.snowGlacialBrute.key
  }
};

/* ==========================================================================
   SECTION 7: MAP GENERATION & ASCENSION LOGIC
   Default starting layouts, territory parsing, and the dynamic buffs 
   granted by the Shrine Ascension system.
   ========================================================================== */
export const SHAPES = {
  bottomLayout: [
    [9, 0, "Tyrant"],
    [9, 1, "Siphoner"],
    [9, 2, "Brawler"],
    [9, 3, "Shaper"],
    [8, 0, "Mage"],
    [8, 1, "Priest"],
    [8, 2, "Skirmisher"],
    [7, 0, "Warrior"],
    [7, 1, "Striker"],
    [6, 0, "Mystic"]
  ],
  riftAreas: [],
  shrineArea: [
    [4, 4],
    [4, 5],
    [5, 4],
    [5, 5]
  ],
  topLayout: [
    [0, 9, "Tyrant"],
    [0, 8, "Brawler"],
    [0, 7, "Shaper"],
    [0, 6, "Priest"],
    [1, 9, "Mage"],
    [1, 8, "Siphoner"],
    [1, 7, "Skirmisher"],
    [2, 9, "Warrior"],
    [2, 8, "Striker"],
    [3, 9, "Mystic"]
  ]
};

export const ASCENSION_CHOICES = {
  // ─── Reworked Unit-Keyed Ascensions (Non-Leaders) ─────────────────────────
  snowSoulLinker: {
    unitName: "Soul Linker",
    A: {
      name: "Siphon Surge",
      team: {
        snow: "Lowest-HP Snow ally (excluding Frost Lord) within Range 3 of Frost Lord gains a 1-HP Frost Shield, refreshing whenever an enemy dies within Range 3 of Frost Lord."
      },
      key: "SiphonSurge"
    },
    B: {
      name: "Cold Harvest",
      passive: "Faction Passive: When an enemy unit dies, 1 random non-Leader, non-Wisp Snow teammate gains a 3-HP absorb shield.",
      key: "ColdHarvest"
    }
  },
  snowGlacialMage: {
    unitName: "Glacial Mage",
    A: {
      name: "Wisp Shepherd",
      team: {
        snow: "Frost Lord gains Summon Ice Wisp, and all Ice Wisps gain +1 HP and +0.5 explosion radius on A Cold Farewell."
      },
      key: "WispShepherd"
    },
    B: {
      name: "Glacial Spread",
      passive: "Faction Passive: All Snow units permanently gain +0.2 Agility and +0.3 Territory Control.",
      key: "GlacialSpread"
    }
  },
  snowIceWeaver: {
    unitName: "Ice Weaver",
    A: {
      name: "Crystalline Armor",
      team: {
        snow: "The highest-Defence Snow ally (excluding Frost Lord and Wisps) gains a 2-HP absorb shield that regenerates after 3 turns out of combat."
      },
      key: "CrystallineArmor"
    },
    B: {
      name: "Permafrost Anchor",
      passive: "Faction Passive: All Snow units gain a 10% chance to resist Ash team debuffs.",
      key: "PermafrostAnchor"
    }
  },
  ashAshReaper: {
    unitName: "Ash Reaper",
    A: {
      name: "Executioner's Edge",
      team: {
        ash: "All Ash units with base Strength 1 or 2 ignore enemy Defense when attacking targets at 50% or less max HP."
      },
      key: "ExecutionersEdge"
    },
    B: {
      name: "Soul Tax",
      passive: "Faction Passive: Enemies debuffed by Ash immediately take 1 unavoidable damage in all cases.",
      key: "SoulTax"
    }
  },
  ashMagmaShaper: {
    unitName: "Magma Shaper",
    A: {
      name: "Obsidian Bulwark",
      team: {
        ash: "The nearest surviving Ash ally (excluding Ash Tyrant) gains a 1-HP absorb shield that regenerates after 2 turns out of combat and drops Magma Shards on break."
      },
      key: "ObsidianBulwark"
    },
    B: {
      name: "Volcanic Slam",
      passive: "Faction Passive: Whenever an Ash unit moves at least 2 tiles and attacks, it has a 50% chance to Daze the target for 1 turn.",
      key: "VolcanicSlam"
    }
  },
  snowYeti: {
    unitName: "Yeti",
    A: {
      name: "Avalanche Vanguard",
      team: {
        snow: "Frost Lord and all melee Snow allies (Range ≤ 1.5) permanently gain +1 HP and +0.5 Strength."
      },
      key: "AvalancheVanguard"
    },
    B: {
      name: "Brittle Impact",
      passive: "Faction Passive: Whenever any Snow unit attacks an enemy with 2 or more Defence, the attack ignores 1 Defence.",
      key: "BrittleImpact"
    }
  },
  snowGlacialBrute: {
    unitName: "Glacial Brute",
    A: {
      name: "Frostforged Armor",
      team: {
        snow: "The two lowest-Defence surviving Snow allies gain +1 Defence permanently."
      },
      key: "FrostforgedArmor"
    },
    B: {
      name: "Shattered Guard",
      passive: "Faction Passive: Attacks by Snow units against Dazed enemies deal +1 bonus damage.",
      key: "ShatteredGuard"
    }
  },
  snowFrostArcher: {
    unitName: "Frost Archer",
    A: {
      name: "Tailwind of Winter",
      team: {
        snow: "All ranged Snow allies (Range ≥ 2.5, excluding Frost Lord) permanently gain +0.3 Agility and +0.5 Range."
      },
      key: "TailwindOfWinter"
    },
    B: {
      name: "Biting Crosswind",
      passive: "Faction Passive: All Snow ranged attacks (Range ≥ 2.5) apply -0.2 Agility for 2 turns on hit.",
      key: "BitingCrosswind"
    }
  },
  snowIcebladeDuelist: {
    unitName: "Iceblade Duelist",
    A: {
      name: "Duelist's Reflex",
      team: {
        snow: "The highest-Agility surviving Snow ally permanently gains +0.4 Agility and ignores 1 Defence on all attacks."
      },
      key: "DuelistsReflex"
    },
    B: {
      name: "Crippling Edge",
      passive: "Faction Passive: Enemies hit by Snow melee attacks (Range ≤ 1.5) lose 0.3 Strength for 1 turn (non-stacking).",
      key: "CripplingEdge"
    }
  },
  snowPermafrostRavager: {
    unitName: "Permafrost Ravager",
    A: {
      name: "Frozen Fangs",
      team: {
        snow: "The two lowest-Strength surviving Snow melee allies (Range ≤ 1.5, excluding Frost Lord) permanently gain +0.5 Strength."
      },
      key: "FrozenFangs"
    },
    B: {
      name: "Armor Shred",
      passive: "Faction Passive: Enemies hit by Snow melee attacks (Range ≤ 1.5) lose 0.5 Defence for 1 turn (non-stacking).",
      key: "ArmorShred"
    }
  },
  snowGlacierMonk: {
    unitName: "Glacier Monk",
    A: {
      name: "Monastic Ward",
      team: {
        snow: "Frost Lord and all ranged Snow allies (Range ≥ 2.5) permanently gain +0.5 Defence."
      },
      key: "MonasticWard"
    },
    B: {
      name: "Chi Resonance",
      passive: "Faction Passive: Whenever any Snow unit takes damage from an enemy attack, there is a 20% chance to reflect 1 damage back to the attacker.",
      key: "ChiResonance"
    }
  },

  // ─── Legacy Role-Keyed Ascensions (For Non-Reworked Units) ────────────────
  Shaper: {
    A: {
      name: "Master of Creation",
      team: {
        snow: "Leader gains Mini-Glacial Wall.",
        ash: "Leader gains Mini-Unstable Ground."
      },
      key: "MasterOfCreation"
    },
    B: {
      name: "Territorial Claim",
      passive: "Faction Passive: Capture +2 adjacent squares on kill.",
      key: "TerritorialClaim"
    }
  },
  Brawler: {
    A: {
      name: "Unstoppable Force",
      team: {
        snow: "Rampaging Yeti gains Steadfast (Immune to Daze, Stuck, Push/Pull).",
        ash: "Blazebound Beast gains Steadfast (Immune to Daze, Stuck, Push/Pull)."
      },
      key: "UnstoppableForce"
    },
    B: {
      name: "Vengeance",
      passive: "Faction Passive: Enemy is Marked for 2 turns on vanquish.",
      key: "Vengeance"
    }
  },
  Skirmisher: {
    A: {
      name: "Lethal Precision",
      team: {
        snow: "Arctic Trapper gains +1 Power.",
        ash: "Ash Strider Base Power becomes 2."
      },
      key: "LethalPrecision"
    },
    B: {
      name: "Hit and Run",
      passive:
        "Faction Passive: New capture grants Entrenched (wins combat tie).",
      key: "HitAndRun"
    }
  },
  Mystic: {
    A: {
      name: "Elemental Harmony",
      team: {
        snow: "Hoarfrost Mystic: Frigid Path leaves an extended frost hazard.",
        ash: "Scorch Priest / Magma Shaper: Mark of Cinder deals 1 damage on application."
      },
      key: "ElementalHarmony"
    },
    B: {
      name: "Arcane Attunement",
      passive: "Faction Passive: Siphoners may draw energy on friendly territory.",
      key: "ArcaneAttunement"
    }
  },
  Siphoner: {
    A: {
      name: "Arcane Attunement",
      team: {
        snow: "Soul Linker empowers allied defenses on link.",
        ash: "Ash Reaper empowers offensive pressure on toll."
      },
      key: "ArcaneAttunement"
    },
    B: {
      name: "Vengeance",
      passive: "Faction Passive: Enemy is Marked for 2 turns on vanquish.",
      key: "Vengeance"
    }
  },
  Mage: {
    A: {
      name: "Primal Power",
      team: {
        snow: "Glacial Mage: Summoned Ice Wisps start with 1 Power.",
        ash: "Magma Spitter: Lava Glob can target units up to Power 3."
      },
      key: "PrimalPower"
    },
    B: {
      name: "Magical Supremacy",
      passive: "Faction Passive: Lose combat tie: Banished, -1 Power, Dazed.",
      key: "MagicalSupremacy"
    }
  },
  Striker: {
    A: {
      name: "Acrobatic Tactics",
      team: {
        snow: "Frostbite Stalker is Acrobat (jumps over ally).",
        ash: "Cinder Scout: Acrobat (jumps over ally)."
      },
      key: "AcrobaticTactics"
    },
    B: {
      name: "Targeted Weakness",
      passive:
        "Faction Passive: Attack debuffed enemy gains +1 Power (Attacking only).",
      key: "TargetedWeakness"
    }
  },
  Warrior: {
    A: {
      name: "Rampage",
      team: {
        snow: "Glacial Brute: Gains Rampage offensive charge momentum.",
        ash: "Magma Prowler: Frenzied Dash jumps over allies."
      },
      key: "Rampage"
    },
    B: {
      name: "Home-Field Advantage",
      passive:
        "Faction Passive: Units defending on starting squares gain +1 Power.",
      key: "HomeFieldAdvantage"
    }
  },
  Priest: {
    A: {
      name: "Leader's Ward",
      team: {
        snow: "Frost Lord gains Priest's Ward (blocks first enemy ability).",
        ash: "Ash Tyrant gains Priest's Ward (blocks first enemy ability)."
      },
      key: "LeadersWard"
    },
    B: {
      name: "Martyrdom",
      passive:
        "Faction Passive: Vanquished unit Dazes the attacker for 2 turns.",
      key: "Martyrdom"
    }
  }
};

export const ABILITY_DESCRIPTIONS = {
  ScorchedRetreat: 'Move 1 square backward and create an Unstable Ground hazard on the square you left.',
  HuntersRage: 'Gain +1 Power (attacking only) for 2 rounds.',
  KindleArmor: 'Grants an adjacent ally +1 Power (defending only) for 2 rounds.',
  SummonIceWisp: 'Summons an Ice Wisp (STR 0, HP 2, CTRL 0.4; STR 1 when Glacial Mage is Veteran) to an empty square within 4 squares.',
  Hamstring: 'An adjacent enemy cannot move diagonally for 1 round.',
  FrostArmor: 'Gain +1 Defense/Power (defending only) for 3 turns.',
  GlacialWall: 'Select 3 connected points (each within 1.5 tiles of the caster or previous point) to raise an impassable 6-turn ice wall arc (8 turns when Veteran).',
  FrenziedDash: 'Move 2 squares in a straight line to an empty square. Cannot capture.',
  LavaGlob: 'Deals 1 permanent damage to an enemy with base power 1 or 2, within 4 squares.',
  ObsidianPillar: 'Spawns an Obsidian Pillar: deals damage and pushback to enemies, works as cover, and forms an Obsidian Shield when targeting allies.',
  Pummel: 'Pushes an adjacent enemy back 1-2 squares and Dazes them.',
  UnstableGround: 'Make an empty square within 4 squares hazardous.',
  MarkOfCinder: 'Mark an enemy within 2 squares, reducing its power by 1. Lasts 3 turns.',
  ChillingAura: 'Activates an aura that reduces the power of adjacent enemies by 1. Lasts 3 turns.',
  DistractingRoar: 'Reduce effective power of an adjacent enemy by 1 for 1 round.',
  BlazeLunge: 'Move up to 2 squares in a straight line to an empty square adjacent to an enemy.',
  CinderSurge: 'Removes all debuffs from an adjacent friendly unit.',
  IcyShift: 'Swap positions with any unit within 2 squares; both are Dazed for 1 turn.',
  FrostStomp: 'Daze any adjacent enemy unit for 1 turn.',
  GlacialBeacon: 'Target empty square within 3; next enemy there is Dazed 1 turn.',
  VolatileCinder: 'Deals 1 permanent damage to an enemy within 3 squares Marked by Cinder.',
  HardenedIce: 'Grants an adjacent ally Steadfast for 2 full rounds.',
  SoulfireBurst: 'Detonates a nearby Unstable Ground, dealing 1 damage to adjacent units.',
  FrostfallBlessing: 'Blesses a target area (Range 2.5, Radius 2) for 5 turns: deals 2 damage/turn to enemies, heals non-Leader allies 1 HP/turn, and grants allies a 1-HP Frost Shield (2 turns) on cast.',
  ReignOfFire: 'Directional cone (Range 2.5) deals 2 damage to enemies; deals 1 damage to allies but grants them +2 Strength for 3 turns.',
  FateLink: 'Links an ally and an enemy (both within Range 3) for 4 turns: any damage the ally takes is also dealt directly to the enemy.',
  TheReapersToll: 'Steals 1 Defence and 0.4 Agility from an enemy (Range 3) for 4 turns, transferring the stats to self.',
  GlacialFracture: 'Blasts a target area (Range 2.5, Radius 2) for 2 damage, leaves a 3-turn frost zone (1 damage/turn to enemies), claims Frost territory, and summons 1 Ice Wisp away from hit enemies (max 2 Wisps).',
  GroundStomp: 'Stomps the target area (Radius 1.5), dealing 2 damage to enemies caught inside and applying Frostbite (-0.5 Strength, -0.3 Agility for 2 turns).',
  ChainOfDeath: 'Hurls a chained ice hook (Range 3.5), pulling the enemy adjacent to Glacial Brute, dealing 1 damage (1.5 Veteran), and Dazing them for 1 turn.',
  FrostShower: 'Rains ice arrows (Range 3.2, Radius 1.5; Radius 2.0 Veteran), dealing 4 base damage minus target Defence and claiming the center tile for Frost.',
  Shatterstrike: 'Strikes an adjacent enemy, ignoring 100% of enemy Defence (+1 bonus damage when Veteran) and stealing 0.5 Strength for 2 turns.',
  AvalancheCharge: 'Charges in a straight line (up to Range 4), smashing Glacial Walls and Obsidian Pillars, dealing 2 damage (2.5 Veteran), and knocking enemies aside 1 tile.',
  CounterStance: 'Toggle stance: levitates in place (cannot move, can still attack at range), gaining +2 Defence and push immunity (Steadfast). Attackers take 1.5 unavoidable damage (2.0 Veteran) and are Dazed for 1 turn. Cast again to exit.',
  PermafrostPlating: 'Veteran Passive: Yeti permanently gains +1 Defence.',
  WispEnhancement: 'Veteran Passive: Existing and summoned Ice Wisps gain +1 HP, +1 Defence, and 1 Strength (allowing attacks).',
  SoulAnchor: 'Veteran Passive: Fate Link lasts +1 turn (5 turns total) and Cold Snap heals +1 extra HP (3 HP total).',
  GlacialFortress: 'Veteran Passive: Ice Weaver gains +1 Defence while any Glacial Wall is active, and cast walls last 8 turns instead of 6.',
  ExecutionersChill: 'Veteran Passive: Predator\'s Instinct bonus damage increases to +1.5 and Chain of Death deals 1.5 damage.',
  EyeOfTheBlizzard: 'Veteran Passive: Frost Shower radius increases from 1.5 to 2.0 tiles.',
  WintersEdge: 'Veteran Passive: Shatterstrike deals +1 bonus damage and Hit and Run can step diagonally as well as orthogonally.',
  BloodlustFrenzy: 'Veteran Passive: Avalanche Charge deals 2.5 damage and grants +0.3 Agility per enemy hit for 2 turns; basic attacks deal +0.5 bonus damage against Defence-shredded targets.',
  EnlightenedFocus: 'Veteran Passive: Counter-Stance reflects 2.0 unavoidable damage and heals Glacier Monk for 1.5 HP when activated.'
};

export const PASSIVE_DESCRIPTIONS = {
  snowFrostLord: UNIT_REGISTRY.snowFrostLord.passiveDescription,
  ashAshTyrant: UNIT_REGISTRY.ashAshTyrant.passiveDescription,
  snowSoulLinker: UNIT_REGISTRY.snowSoulLinker.passiveDescription,
  ashAshReaper: UNIT_REGISTRY.ashAshReaper.passiveDescription,
  snowGlacialMage: UNIT_REGISTRY.snowGlacialMage.passiveDescription,
  snowIceWeaver: UNIT_REGISTRY.snowIceWeaver.passiveDescription,
  snowIceWisp: UNIT_REGISTRY.snowIceWisp.passiveDescription,
  snowYeti: UNIT_REGISTRY.snowYeti.passiveDescription,
  snowGlacialBrute: UNIT_REGISTRY.snowGlacialBrute.passiveDescription,
  snowFrostArcher: UNIT_REGISTRY.snowFrostArcher.passiveDescription,
  snowIcebladeDuelist: UNIT_REGISTRY.snowIcebladeDuelist.passiveDescription,
  snowPermafrostRavager: UNIT_REGISTRY.snowPermafrostRavager.passiveDescription,
  snowGlacierMonk: UNIT_REGISTRY.snowGlacierMonk.passiveDescription
};

export { UNIT_REGISTRY, getUnit } from './units/registry.js';

