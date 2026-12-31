import { boardFor, isQuick, shrineTiles } from '../modes/battleConfig.js';
/**
 * shared/ai/candidates.js
 *
 * Cheap, deterministic candidate scorer/pruner for the AI. Scores every legal
 * action without search and keeps about 12-16 actions per position.
 *
 * - Pure: never mutates `gs`, no Math.random, fully deterministic.
 * - Respects pending states (only the legal subset of `actions` is scored).
 * - Never trimmed: win-in-one moves, moves that stop the enemy's win-in-one
 *   (an enemy able to kill our Leader next turn), Sacrifice/Release,
 *   Ascension choices, Hit-and-Run decisions.
 *
 * Exports:
 *   candidates(gs, actions, opts) -> [{ action, prior }]
 *   actionSig(action) -> string
 *
 * The returned array carries a non-enumerable `stats` property ({ calls,
 * actions, kept, mustKeep, ms }) for callers that want per-call telemetry.
 */

import { cellIntersectsCircle as blessingShieldCovers } from '../units/frostLord/ability.js';
import { swarmDamage } from '../units/bloodWing/ability.js';
import { pillarValue, saveReady } from './tactics.js';
import { CompactBoard } from './compactBoard.js';
import * as C from '../constants.js';
import {
  computeCombatDamage,
  getEffectiveDefense,
  getEffectiveStrength,
  getPieceMoveRadius,
  getPieceAttackRadius,
  attackLimit
} from '../utils.js';
import { applyShieldAbsorption } from '../combatHelpers.js';
import { getAbilityModel } from './abilityModels.js';
import { selectCandidates } from './select.js';
import { alive, isLeader, nowMs, pointToSegDist, sumActiveShields } from './helpers.js';

// Integer offsets recur across the entire tree. Keep exact Math.hypot
// results for those offsets and never round a displaced unit to a cell.
const stride = Math.max(C.ROWS, C.COLS);
const distances = Float64Array.from({ length: stride * stride },
  (_, i) => Math.hypot(Math.floor(i / stride), i % stride));
function dist(r1, c1, r2, c2) {
  const dr = Math.abs(r1 - r2), dc = Math.abs(c1 - c2);
  return Number.isInteger(dr) && Number.isInteger(dc) && dr < stride && dc < stride
    ? distances[dr * stride + dc] : Math.hypot(dr, dc);
}

// SECTION: SCORING WEIGHTS
const W = {
  damageFrac: 1.0,   // expected damage as fraction of target remaining HP
  kill: 2.0,         // kill bonus
  leader: 1.0,       // hitting / threatening the enemy Leader
  shrine: 0.5,       // stepping on a shrine tile
  attackNext: 0.6,   // move reaches a square that attacks next turn
  kite: 0.5,         // ranged kite vs a melee enemy (edge of our range)
  retreat: 1.0,      // safe retreat for a threatened unit
  enemyReachPen: 0.4, // penalty per enemy that can reach the destination
  leaderExposedPen: 0.6, // moving our Leader
  threatenedPen: 0.5, // non-defensive move while our Leader is threatened
  abilityFlat: 0.10, // ability that does something (even non-damage)
  moveFlat: 0.04,
  despawn: 0.04,
  switchTurn: 0.01
};

const MIN_KEEP = 12;
const MAX_KEEP = 20;
const MAX_RETREATS = 2;

// SECTION: ACTION SIGNATURE (deterministic; used for cross-implementation comparison)
export function actionSig(action) {
  if (!action) return 'null';
  const d = action.data || {};
  let target = '';
  if (d.target) {
    const t = d.target;
    const t1 = t.target1 ? `|t1:${t.target1.r ?? ''},${t.target1.c ?? ''}:${t.target1.id ?? ''}:${t.target1.team ?? ''}` : '';
    target = `|t:${t.r ?? t.row ?? ''},${t.c ?? t.col ?? ''}:${t.id ?? ''}:${t.team ?? ''}${t1}`;
  }
  let steps = '';
  if (Array.isArray(action.steps)) {
    steps = '|steps:' + action.steps.map((s) => `${s.type}:${s.data?.r ?? ''},${s.data?.c ?? ''}:${s.data?.abilityKey ?? ''}`).join(';');
  }
  return `${action.type}|${d.pieceId ?? ''}|${d.r ?? d.row ?? ''},${d.c ?? d.col ?? ''}|${d.abilityKey ?? ''}|${d.choice ?? ''}${target}${steps}`;
}

const pieceHp = (p) => (p && typeof p.currentHp === 'number' ? p.currentHp : (p && p.maxHp) || 5);

const isUnitInvulnerable = (p) =>
  Boolean(p && ((p.key === 'snowFrostLord' && p.hasHelpFromAboveActive) || (p.key === 'ashAshTyrant' && p.hasDeathMeteorInvincibility)));

// SECTION: REACH / THREAT GEOMETRY
// Candidate scoring never recurses or returns the scratch board to callers.
const board = new CompactBoard();

// Trust legalActions() for line of sight; do not re-run C.hasLineOfSight inside scoring.
// Only enemy geometry affects nearest distance, exposure and the closest
// kiteable melee target. Cache those facts per destination, never a final
// score. Attacker stats, leader safety and damage are still checked live.
function destinationCache() {
  return { count: -1, geometry: new Float64Array(32 * 5),
    proximity: new Float64Array(100),
    valid: new Uint8Array(100), nearest: new Float64Array(100),
    kite: new Float64Array(100), reach: new Uint32Array(100) };
}
const destinations = { ash: destinationCache(), snow: destinationCache() };

function prepareDestinations(side, enemies, board) {
  const cache = side === 'ash' ? destinations.ash : destinations.snow;
  let positionsChanged = cache.count !== enemies.length;
  let changed = positionsChanged;
  if (cache.geometry.length < enemies.length * 5) cache.geometry = new Float64Array(enemies.length * 5);
  const g = cache.geometry;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i], k = i * 5;
    const move = board.moveRad.get(e.id) || 0;
    const attack = board.atkRad.get(e.id) || 0;
    const ranged = Number(Boolean(board.ranged.get(e.id)));
    if (g[k] === e.row && g[k+1] === e.col && g[k+2] === move &&
        g[k+3] === attack && g[k+4] === ranged) continue;
    if (g[k] !== e.row || g[k+1] !== e.col) positionsChanged = true;
    changed = true;
    g[k] = e.row;
    g[k+1] = e.col;
    g[k+2] = move;
    g[k+3] = attack;
    g[k+4] = ranged;
  }
  if (changed) cache.valid.fill(0);
  if (positionsChanged) cache.proximity.fill(-1);
  cache.count = enemies.length;
  return cache;
}

function buildScoringContext(gs, side, contextPriors) {
  const pieces = gs.pieces || [];
  const alivePieces = [];
  const allies = [];
  const enemies = [];
  const pieceById = new Map();
  board.reset();
  const { moveRad, atkRad, ranged, hpMap } = board;
  // Most pieces are never targeted. Cache only stats actually requested
  // while scoring this one immutable position.
  const defenses = new Map();
  let strengths;
  const defense = piece => {
    let value = defenses.get(piece);
    if (value === undefined) {
      value = getEffectiveDefense(piece, gs);
      defenses.set(piece, value);
    }
    return value;
  };
  const strength = piece => {
    strengths ??= new Map();
    let value = strengths.get(piece);
    if (value === undefined) {
      value = getEffectiveStrength(piece, gs);
      strengths.set(piece, value);
    }
    return value;
  };
  const invuln = new Set();
  const shieldHp = sumActiveShields(gs);

  let leader = null;
  let enemyLeader = null;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!alive(p)) continue;
    alivePieces.push(p);
    pieceById.set(p.id, p);
    hpMap.set(p.id, pieceHp(p));
    const move = getPieceMoveRadius(p, gs);
    moveRad.set(p.id, move);
    const isRng = C.isRangedAttacker(p);
    ranged.set(p.id, isRng);
    atkRad.set(p.id, attackLimit(p, gs, getPieceAttackRadius(p, gs, move)));
    if (isUnitInvulnerable(p)) invuln.add(p.id);
    board.place(p, alivePieces.length - 1);
    if (p.team === side) {
      allies.push(p);
      if (isLeader(p)) leader = p;
    } else {
      enemies.push(p);
      if (isLeader(p)) enemyLeader = p;
    }
  }

  // Lazy-memoized dmg[(atkId << 10) | defId] in a single flat Map per call
  // instead of nested Map-of-Maps allocations.
  const dmgTable = new Map();
  const ZERO_DMG = { dmg: 0, isFatal: false };
  const getDmg = (atkId, defId) => {
    const k = (Number.isInteger(atkId) && Number.isInteger(defId) && atkId >= 0 && atkId < 1024 && defId >= 0 && defId < 1024)
      ? ((atkId << 10) | defId)
      : `${atkId}:${defId}`;
    const cached = dmgTable.get(k);
    if (cached) return cached;
    const atk = pieceById.get(atkId);
    const def = pieceById.get(defId);
    if (!atk || !def || atk.team === def.team || invuln.has(defId)) {
      dmgTable.set(k, ZERO_DMG);
      return ZERO_DMG;
    }
    const raw = computeCombatDamage(atk, def, gs);
    const { remainingDmg } = applyShieldAbsorption(def, raw, gs, { mutate: false });
    const dHp = hpMap.get(defId);
    const entry = { dmg: remainingDmg, isFatal: remainingDmg >= dHp && !saveReady(def, gs) };
    dmgTable.set(k, entry);
    return entry;
  };

  const canReach = (e, targetR, targetC) => {
    const d = dist(e.row, e.col, targetR, targetC);
    return d <= (atkRad.get(e.id) || 0);
  };

  const enemyCanKillAt = (e, targetId, targetR, targetC) => {
    if (!canReach(e, targetR, targetC)) return false;
    return getDmg(e.id, targetId).isFatal;
  };

  const threatIds = new Set();
  if (leader) {
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (enemyCanKillAt(e, leader.id, leader.row, leader.col)) threatIds.add(e.id);
    }
  }
  const leaderThreatened = threatIds.size > 0;

  const unitThreatened = new Set();
  for (let i = 0; i < allies.length; i++) {
    const p = allies[i];
    for (let j = 0; j < enemies.length; j++) {
      if (enemyCanKillAt(enemies[j], p.id, p.row, p.col)) {
        unitThreatened.add(p.id);
        break;
      }
    }
  }

  const layout = boardFor(gs).layout;
  const enemyRoster = side === 'snow' ? layout.topLayout : layout.bottomLayout;
  const enemyFraction = Math.min(1, enemies.length / enemyRoster.length);
  const charge = Math.min(1, (gs.shrineChargeLevel || 0) / C.ABILITY_VALUES.Shrine.overloadCharges);
  const sa = shrineTiles(gs, C.SHAPES.shrineArea);
  const ascensionDone = isQuick(gs) || Boolean(gs?.factionPassives?.[side]?.ascension?.isChosen);
  return {
    side,
    alivePieces,
    destinations: prepareDestinations(side, enemies, board),
    shrineArea: sa,
    ascensionDone,
    allies,
    enemies,
    pieceById,
    moveRad,
    atkRad,
    ranged,
    defense,
    strength,
    invuln,
    shieldHp,
    hpMap,
    board,
    getDmg,
    canReach,
    enemyCanKillAt,
    leader,
    enemyLeader,
    threatIds,
    leaderThreatened,
    unitThreatened,
    contextPriors,
    shrineScale: contextPriors
      ? (0.25 + 0.75 * enemyFraction) * (1 + 0.25 * charge)
      : (enemies.length <= 3 ? 0.25 : 1),
    chaseScale: contextPriors && allies.length >= enemies.length
      ? 1 + 1.5 * (1 - enemyFraction)
      : 1
  };
}

function getPieceAtFast(r, c, ctx) {
  if (Number.isInteger(r) && Number.isInteger(c) && r >= 0 && r < 10 && c >= 0 && c < 10) {
    const index = ctx.board.occupancy[r * 10 + c];
    if (index >= 0) return ctx.alivePieces[index];
    if (!ctx.board.fractional) return null;
  }
  const pieces = ctx.alivePieces;
  let best = null;
  let bestDistSq = 0.49;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    const dr = p.row - r;
    if (dr > 0.7 || dr < -0.7) continue;
    const dc = p.col - c;
    if (dc > 0.7 || dc < -0.7) continue;
    const dSq = dr * dr + dc * dc;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = p;
      if (dSq === 0) return p;
    }
  }
  return best;
}

// Can any enemy kill `leader` (at lr, lc) next turn, excluding `killedIds`?
function leaderWillBeKilledFast(ctx, lr, lc, killedIds) {
  if (!ctx.leader) return true;
  const lid = ctx.leader.id;
  const enemies = ctx.enemies;
  const isSet = killedIds instanceof Set;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (killedIds !== null && killedIds !== undefined && (isSet ? killedIds.has(e.id) : e.id === killedIds)) continue;
    if (ctx.enemyCanKillAt(e, lid, lr, lc)) return true;
  }
  return false;
}

// SECTION: ABILITY SCORING (zero-clone model evaluation)
function scoreAbility(gs, side, action, ctx) {
  const { data } = action;
  const cp = ctx.pieceById.get(data.pieceId);
  if (!cp) {
    return { score: 0, mustKeep: false, hits: 0, signature: `ABILITY|${data.pieceId}|none`, targetType: null, kind: 'ABILITY', leaderSafeAfter: !ctx.leaderThreatened };
  }

  const abKey = data.abilityKey;
  const model = getAbilityModel(abKey, gs);
  const ability = C.ABILITIES[abKey];
  const targetType = ability ? ability.targetType : null;
  const tr = data.target ? (data.target.r ?? data.target.row ?? cp.row) : cp.row;
  const tc = data.target ? (data.target.c ?? data.target.col ?? cp.col) : cp.col;
  const isVet = Boolean(cp.isVeteran || (abKey === 'CinderSwarm' && cp.isVeteranCreepyHarvest));

  const wildfireBonus = (side === 'ash' && gs?.factionPassives?.ash?.ascension?.wildfire && (model.flatDamage || model.heatScaled) && (abKey === 'FireStorm' || abKey === 'FurnaceBeam' || abKey === 'CinderSwarm')) ? 0.5 : 0;

  let hits = 0;
  let dmgFrac = 0;
  let leaderHit = false;
  let leaderKilled = false;
  let hitList;
  let killedIds = null;
  let allyBuffs = 0;
  let shieldTarget = null;
  let shieldGain = 0;
  let score = W.abilityFlat;
  let enemyDebuffs = 0;
  let newWalls = 0;
  let newTethers = 0;
  let newGrounds = 0;

  const applyHit = (e, rawDmg) => {
    if (ctx.invuln.has(e.id) || rawDmg <= 0) return;
    const shield = ctx.shieldHp?.get(e.id) || 0;
    const actualDmg = Math.max(0, rawDmg - shield);
    const before = ctx.hpMap.get(e.id) || 1;
    const eDef = ctx.defense(e) || 0;
    const capped = Math.min(actualDmg, before);
    const ehpLoss = capped * (eDef + 6) / 6 + (isLeader(e) ? capped : 0);
    hits++;
    if (actualDmg > 0) {
      dmgFrac += ehpLoss;
      (hitList ??= []).push(`${e.id}:${Math.round(actualDmg * 10) / 10}`);
      if (isLeader(e)) leaderHit = true;
      if (actualDmg >= before && !saveReady(e, gs)) {
        if (!killedIds) killedIds = new Set();
        killedIds.add(e.id);
        if (isLeader(e)) leaderKilled = true;
      }
    }
    if (model.debuffPerTarget) enemyDebuffs++;
  };

  if (abKey === 'ObsidianPillar') {
    const tp = getPieceAtFast(tr, tc, ctx);
    if (!tp) {
      newWalls = 1;
    } else if (tp.team !== side) {
      applyHit(tp, (model.flatDamage || 1) + wildfireBonus);
    } else {
      const shieldHp = model.shieldHp + (isVet || cp.isVeteranVolcanicBastion ? 1 : 0);
      const curShield = gs.shields?.find(s => s.pieceId === tp.id && s.name === 'ObsidianPillarShield')?.hp ?? 0;
      const pressure = { damage: 0 };
      const threatScale = pillarValue(tp, gs, model.shieldTurns, pressure);
      if (curShield < shieldHp && threatScale > 0) {
        shieldTarget = tp;
        shieldGain = shieldHp - curShield;
        allyBuffs = threatScale;
        const tDef = ctx.defense(tp) || 0;
        // A speculative spell is worth less than immediate combat. Avoid
        // multiplying an uncertain shield by both defense and low HP.
        const gainShield = threatScale < 1 ? shieldGain * 0.25
          : Math.min(shieldGain, Math.max(0, pressure.damage - curShield));
        const curHp = ctx.hpMap.get(tp.id) ?? tp.currentHp ?? 1;
        const maxHp = (typeof tp.maxHp === 'number' && tp.maxHp > 0) ? tp.maxHp : Math.max(curHp, 1);
        const hpFrac = Math.max(0, Math.min(1, curHp / maxHp));
        const lowHpScale = hpFrac < 0.5 ? (1 + (0.5 - hpFrac) * 1.6) : 1.0;
        const leaderScale = isLeader(tp) && hpFrac < 0.75 ? 1.3 : 1.0;
        // Only reward a rescue if the strongest direct hit actually
        // crosses the lethal threshold without this extra shield.
        const lethal = pressure.damage >= curHp + curShield;
        if (lethal && pressure.damage < curHp + shieldHp) score += W.kill;
        dmgFrac += gainShield * (tDef + 6) / 6 * threatScale * lowHpScale * leaderScale;
      }
    }
  } else if (model.shape === 'single') {
    const tp = getPieceAtFast(tr, tc, ctx);
    if (tp && tp.team !== side) {
      if (model.usesCasterStr) {
        const base = (ctx.strength(cp) || 1) + (isVet ? (model.veteranBonusDamage || 0) : 0);
        applyHit(tp, base + wildfireBonus);
      } else if (model.flatDamage) {
        const flat = isVet && model.veteranFlatDamage !== null && model.veteranFlatDamage !== undefined ? model.veteranFlatDamage : model.flatDamage;
        applyHit(tp, flat + wildfireBonus);
      } else if (model.damageMult > 0) {
        const res = ctx.getDmg(cp.id, tp.id);
        applyHit(tp, res.dmg * model.damageMult);
      }
      if (model.tetherValue) newTethers = 1;
      if (model.debuffPerTarget && hits === 0) enemyDebuffs++;
      // Target-aware intelligence for stat-steal / tether / defense-ignoring abilities
      if (abKey === 'TheReapersToll') {
        const tDef = Math.max(0, ctx.defense(tp) || 0);
        const tHp = ctx.hpMap.get(tp.id) ?? 0;
        if (tHp > 0) {
          enemyDebuffs += Math.min(2.5, tDef * 0.65) + (isLeader(tp) ? 0.9 : 0) + Math.min(0.8, tHp / 10);
        }
      } else if (abKey === 'MoltenTether') {
        const linkRadSq = (model.radius || 2.55) * (model.radius || 2.55);
        let bestPartner = 0;
        let bestPartnerPiece = null;
        const enemies = ctx.enemies;
        for (let i = 0; i < enemies.length; i++) {
          const e2 = enemies[i];
          if (e2.id === tp.id) continue;
          const dr2 = e2.row - tp.row;
          const dc2 = e2.col - tp.col;
          if (dr2 * dr2 + dc2 * dc2 <= linkRadSq) {
            const pVal = 0.8 + (isLeader(e2) ? 0.9 : 0) + Math.min(0.6, (ctx.hpMap.get(e2.id) || 0) / 10);
            if (pVal > bestPartner) { bestPartner = pVal; bestPartnerPiece = e2; }
          }
        }
        newTethers = bestPartner > 0 ? (1 + bestPartner) : 0.4;
        // Credit pull-collision damage + Daze stun when both enemies link and collide
        if (bestPartnerPiece) {
          const colDmg = isVet && model.veteranCollisionDamage !== undefined ? model.veteranCollisionDamage : (model.collisionDamage || 1.5);
          applyHit(tp, colDmg);
          applyHit(bestPartnerPiece, colDmg);
          enemyDebuffs += isVet ? 2.4 : 1.6;
        }
      } else if (abKey === 'Shatterstrike') {
        const tStr = Math.max(0, tp.strength || 0);
        if (tStr >= 3) enemyDebuffs += Math.min(1.0, (tStr - 2) * 0.35);
      }
    }
  } else if (model.shape === 'cone') {
    // Exact cone geometry matching shared/units/ashTyrant/ability.js (ReignOfFire):
    // origin = caster (cp.row, cp.col), range = 2.5 + 0.45, arcSpread = PI / 6.
    const coneRange = (model.range ?? 2.5) + 0.45;
    const arcSpread = Math.PI / 6;
    const fireAngle = Math.atan2(tr - cp.row, tc - cp.col);
    const enemies = ctx.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const dr = e.row - cp.row;
      const dc = e.col - cp.col;
      const d = Math.hypot(dr, dc);
      if (d > coneRange) continue;
      let diff = Math.atan2(dr, dc) - fireAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > arcSpread) continue;
      const rawDmg = (model.flatDamage || 2) + wildfireBonus;
      applyHit(e, rawDmg);
    }
    if (model.hitsAllies && (model.allyDamage > 0 || model.allyStrengthBoost > 0)) {
      const allies = ctx.allies;
      const enemies = ctx.enemies;
      for (let i = 0; i < allies.length; i++) {
        const fr = allies[i];
        if (fr.id === cp.id) continue;
        const dr = fr.row - cp.row;
        const dc = fr.col - cp.col;
        const d = Math.hypot(dr, dc);
        if (d > coneRange) continue;
        let diff = Math.atan2(dr, dc) - fireAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) > arcSpread) continue;
        if (model.allyDamage > 0 && !ctx.invuln.has(fr.id)) {
          const fDef = ctx.defense(fr) || 0;
          const fCapped = Math.min(model.allyDamage, ctx.hpMap.get(fr.id) || 1);
          dmgFrac -= fCapped * (fDef + 6) / 6 + (isLeader(fr) ? fCapped : 0);
        }
        if (model.allyStrengthBoost > 0) {
          // Value +2 STR buff higher when the ally is already near an enemy to swing with it.
          let nearFight = false;
          for (let j = 0; j < enemies.length; j++) {
            if (dist(fr.row, fr.col, enemies[j].row, enemies[j].col) <= 3.5) {
              nearFight = true;
              break;
            }
          }
          allyBuffs += nearFight ? 0.85 : 0.45;
        }
      }
    }
    if (model.groundValue && (abKey !== 'FireStorm' || hits > 0) && (abKey !== 'GlacialFracture' || hits > 0)) newGrounds = 1;
  } else if (model.shape === 'circle') {
    const rad = isVet && model.veteranRadius ? model.veteranRadius : (model.radius || 0);
    // Zone pulses include the unit footprint, unlike Frost Shower.
    const radSq = abKey === 'FrostfallBlessing' || abKey === 'GlacialFracture'
      ? (rad + 0.45) ** 2 : rad * rad + 0.05;
    const enemies = ctx.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const dr = e.row - tr;
      const dc = e.col - tc;
      if (dr * dr + dc * dc > radSq) continue;
      let rawDmg = 0;
      if (model.flatDamage) {
        rawDmg = model.usesDef ? Math.max(0, model.flatDamage - (ctx.defense(e) || 0)) : model.flatDamage;
        rawDmg += wildfireBonus;
      } else if (model.damageMult > 0) {
        rawDmg = ctx.getDmg(cp.id, e.id).dmg * model.damageMult;
      }
      applyHit(e, rawDmg);
      if (abKey === 'FireStorm') {
        // Extra credit for shredding high-DEF targets so follow-up attacks hit harder.
        const eDef = ctx.defense(e) || 0;
        if (eDef >= 1.5) enemyDebuffs += Math.min(1.0, eDef * 0.25);
      }
    }
    if (model.groundValue && (abKey !== 'FireStorm' || hits > 0) && (abKey !== 'GlacialFracture' || hits > 0)) newGrounds = 1;
    if (model.hitsAllies && model.allyDamage > 0) {
      const allies = ctx.allies;
      for (let i = 0; i < allies.length; i++) {
        const fr = allies[i];
        if (ctx.invuln.has(fr.id)) continue;
        const dr = fr.row - tr;
        const dc = fr.col - tc;
        if (dr * dr + dc * dc > radSq) continue;
        const fDef = ctx.defense(fr) || 0;
        const fCapped = Math.min(model.allyDamage, ctx.hpMap.get(fr.id) || 1);
        dmgFrac -= fCapped * (fDef + 6) / 6 + (isLeader(fr) ? fCapped : 0);
      }
    }
  } else if (model.shape === 'line') {
    const rad = model.radius || 0.7;
    const enemies = ctx.enemies;
    if (model.heatScaled) {
      const heat = cp.heat || 0;
      const rawBeam = (model.baseDamage || 2) + (model.heatScale || 0.5) * heat + wildfireBonus;
      const dr = Math.sign(tr - cp.row);
      const dc = Math.sign(tc - cp.col);
      if (dr !== 0 || dc !== 0) {
        const endR = cp.row + dr * 9;
        const endC = cp.col + dc * 9;
        let beamHits = 0;
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (pointToSegDist(e.row, e.col, cp.row, cp.col, endR, endC) <= rad) {
            const def = Math.max(0, ctx.defense(e) || 0);
            const beamDmg = Math.max(model.minDamage || 0.5, Math.round(rawBeam * (6 / (def + 6)) * 10) / 10);
            applyHit(e, beamDmg);
            beamHits++;
          }
        }
        // Conserve Heat on 1-Heat single non-lethal pokes; reward multi-hits and high-Heat beams.
        if (beamHits >= 2) dmgFrac += beamHits * 0.35;
        else if (heat === 1 && beamHits === 1 && !leaderHit && (!killedIds || killedIds.size === 0)) {
          dmgFrac -= 0.4;
        }
      }
    } else if (model.gridStepLine) {
      const flat = isVet && model.veteranFlatDamage !== null && model.veteranFlatDamage !== undefined ? model.veteranFlatDamage : (model.flatDamage || 0);
      const healPerHit = isVet && model.veteranHealPerHit !== null && model.veteranHealPerHit !== undefined ? model.veteranHealPerHit : (model.healPerHit || 0);
      const dr = Math.sign(tr - cp.row);
      const dc = Math.sign(tc - cp.col);
      if (dr !== 0 || dc !== 0) {
        const rows = gs?.boardRows || 10;
        const cols = gs?.boardCols || 10;
        const maxR = (model.range || 2.5) + 0.1;
        let r = cp.row + dr;
        let c = cp.col + dc;
        let lineHits = 0;
        while (r >= 0 && r < rows && c >= 0 && c < cols && Math.hypot(r - cp.row, c - cp.col) <= maxR) {
          for (let i = 0; i < enemies.length; i++) {
            const e = enemies[i];
            if (Math.round(e.row) === r && Math.round(e.col) === c) {
              applyHit(e, flat + wildfireBonus);
              lineHits += 1;
              break;
            }
          }
          r += dr;
          c += dc;
        }
        if (lineHits > 0 && healPerHit > 0) {
          const maxHp = cp.maxHp ?? 7;
          const curHp = ctx.hpMap.get(cp.id) ?? maxHp;
          const actualHeal = Math.min(maxHp - curHp, lineHits * healPerHit);
          if (actualHeal > 0) {
            const cpDef = ctx.defense(cp) || 0;
            dmgFrac += actualHeal * (cpDef + 6) / 6;
          }
        }
      }
    } else {
      const flat = isVet && model.veteranFlatDamage !== null && model.veteranFlatDamage !== undefined ? model.veteranFlatDamage : (model.flatDamage || 0);
      const healPerHit = isVet && model.veteranHealPerHit !== null && model.veteranHealPerHit !== undefined ? model.veteranHealPerHit : (model.healPerHit || 0);
      const dR = tr - cp.row;
      const dC = tc - cp.col;
      const segLen = Math.hypot(dR, dC);
      const rayLen = model.range || 2.6;
      const endR = segLen > 1e-6 ? cp.row + (dR / segLen) * rayLen : tr;
      const endC = segLen > 1e-6 ? cp.col + (dC / segLen) * rayLen : tc;
      let lineHits = 0;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (pointToSegDist(e.row, e.col, cp.row, cp.col, endR, endC) <= rad) {
          const damage = abKey === 'CinderSwarm' ? swarmDamage(flat, e, gs) : flat;
          applyHit(e, damage + wildfireBonus);
          lineHits++;
        }
      }
      if (lineHits > 0 && healPerHit > 0) {
        const maxHp = cp.maxHp ?? 8.5;
        const curHp = ctx.hpMap.get(cp.id) ?? maxHp;
        const actualHeal = Math.min(maxHp - curHp, lineHits * healPerHit);
        if (actualHeal > 0) {
          const cpDef = ctx.defense(cp) || 0;
          dmgFrac += actualHeal * (cpDef + 6) / 6;
        }
      }
    }
  } else if (model.shape === 'wall') {
    if (model.wallValue) newWalls = 1;
    if (model.groundValue && (abKey !== 'FireStorm' || hits > 0) && (abKey !== 'GlacialFracture' || hits > 0)) newGrounds = 1;
  } else if (model.shape === 'self') {
    allyBuffs = 1;
  }


  // Wisp summon value (GlacialFracture / SummonIceWisp): add wisp EHP when below cap
  // (GlacialFracture only summons when it actually hits an enemy).
  if (model.summonWisp && (abKey !== 'GlacialFracture' || hits > 0)) {
    let wispCount = 0;
    for (let i = 0; i < ctx.allies.length; i++) {
      if (ctx.allies[i].key === 'snowIceWisp') wispCount++;
    }
    if (wispCount < (model.wispCap ?? 2)) {
      const casterDist = dist(cp.row, cp.col, tr, tc);
      // Prefer targets closer to caster (matching executeGlacialFracture's closestToMage placement)
      score += (model.wispEhp ?? 2.3333) + Math.max(0, 1 - casterDist / 4) * 0.1;
    }
  }

  // Protection value: injured allies within reach of target for blessings/shields.
  let allyProtection = 0;
  if (abKey === 'FrostfallBlessing' && isQuick(gs)) {
    // Quick shields the lowest HP ratio (including the caster), but heals
    // a non-leader independently. Preserve roster order for tied ratios.
    let lowest = Infinity;
    let healRatio = 1;
    for (const fr of ctx.allies) {
      const ratio = fr.currentHp / (fr.maxHp || 5);
      if (ratio < lowest && blessingShieldCovers(fr.row, fr.col, tr, tc, model.radius)) {
        lowest = ratio;
        shieldTarget = fr;
      }
      if (!isLeader(fr) && ratio < healRatio && C.cellIntersectsCircle(fr.row, fr.col, tr, tc, model.radius)) {
        healRatio = ratio;
        allyProtection = Math.min(0.5, fr.maxHp - fr.currentHp);
      }
    }
    if (shieldTarget && !gs.shields?.some(s => s.pieceId === shieldTarget.id && s.name === 'FrostShield')) {
      shieldGain = 1;
      if (ctx.unitThreatened.has(shieldTarget.id)) allyProtection += 1;
      else if (ctx.enemies.some(e => ctx.canReach(e, shieldTarget.row, shieldTarget.col))) allyProtection += 0.5;
    }
  } else if (model.allyProtection && abKey !== 'ObsidianPillar') {
    const ourAlive = ctx.allies.length;
    for (let i = 0; i < ourAlive; i++) {
      const fr = ctx.allies[i];
      if (fr.id === data.pieceId) continue;
      if (dist(fr.row, fr.col, tr, tc) <= 2 && fr.currentHp < fr.maxHp) allyProtection += 1;
    }
    if (abKey === 'FrostfallBlessing') allyProtection = Math.min(2, allyProtection);
    allyProtection /= Math.max(1, ourAlive);
  }

  if (hits > 0 || dmgFrac !== 0) score += dmgFrac * W.damageFrac;
  score += (killedIds ? killedIds.size : 0) * W.kill;
  if (leaderHit) score += W.leader;
  score += allyProtection * W.damageFrac;
  score += Math.min(1.5, allyBuffs) * 0.25;
  if (abKey === 'ReignOfFire' && hits === 0) {
    // Do not waste ReignOfFire purely buffing allies when an enemy is right in melee range.
    const enemies = ctx.enemies;
    for (let i = 0; i < enemies.length; i++) {
      if (dist(cp.row, cp.col, enemies[i].row, enemies[i].col) <= 1.6) {
        score -= 0.45;
        break;
      }
    }
  }
  score += enemyDebuffs * 0.15;
  score += newWalls * (model.wallValue ?? 0.2) + newTethers * 0.2 + newGrounds * (model.groundValue ?? 0.2);
  const hasCombatEffect = hits > 0 || allyProtection > 0 || allyBuffs > 0 || enemyDebuffs > 0 || newWalls > 0 || newTethers > 0 || newGrounds > 0;
  let nearbyEnemy = false;
  if (!hasCombatEffect) {
    const enemies = ctx.enemies;
    for (let i = 0; i < enemies.length; i++) {
      if (dist(cp.row, cp.col, enemies[i].row, enemies[i].col) <= 4.5) {
        nearbyEnemy = true;
        break;
      }
    }
  }
  if (ctx.contextPriors) {
    score += W.abilityFlat * (hasCombatEffect ? 0.5 : nearbyEnemy ? 0 : -0.6);
  }
  if (model.effectValue && hits === 0 && enemyDebuffs === 0 && newWalls === 0 && newTethers === 0 && newGrounds === 0) {
    if (abKey === 'CounterStance') {
      // Respect Broken Focus: enemies within 1.5 tiles suppress Counter-Stance DEF/reflect.
      let minEnemyDist = Infinity;
      const enemies = ctx.enemies;
      for (let i = 0; i < enemies.length; i++) {
        const d = dist(cp.row, cp.col, enemies[i].row, enemies[i].col);
        if (d < minEnemyDist) minEnemyDist = d;
      }
      if (minEnemyDist <= 1.5) score += model.effectValue * 0.15;
      else if (minEnemyDist <= 3.5) score += model.effectValue * 1.1;
      else score += model.effectValue * 0.2;
    } else if (abKey === 'ShadowProjection') {
      let closeEnemy = false;
      const enemies = ctx.enemies;
      for (let i = 0; i < enemies.length; i++) {
        if (dist(cp.row, cp.col, enemies[i].row, enemies[i].col) <= 3.5) {
          closeEnemy = true;
          break;
        }
      }
      score += closeEnemy ? model.effectValue : model.effectValue * 0.2;
    } else {
      score += nearbyEnemy ? model.effectValue : model.effectValue * 0.15;
    }
  }
  if (isLeader(cp) && (hasCombatEffect || nearbyEnemy)) score += 0.08;

  if (hits === 0 && allyProtection === 0) {
    // Reuse only the geometric contribution. Damage, buffs, safety and
    // target legality can change on otherwise identical enemy layouts.
    const tile = Number.isInteger(tr) && Number.isInteger(tc) && tr >= 0 && tr < 10 && tc >= 0 && tc < 10
      ? tr * 10 + tc : -1;
    const proximity = ctx.destinations.proximity;
    let prox = tile >= 0 ? proximity[tile] : -1;
    if (prox < 0) {
      prox = 0;
      const enemies = ctx.enemies;
      for (let i = 0; i < enemies.length; i++) {
        const d = dist(tr, tc, enemies[i].row, enemies[i].col);
        if (d <= 3) prox += 1 - d / 3;
      }
      if (tile >= 0) proximity.fill(prox, tile, tile + 1);
    }
    if (nearbyEnemy || hasCombatEffect) {
      const allies = ctx.allies;
      for (let i = 0; i < allies.length; i++) {
        const d = dist(cp.row, cp.col, allies[i].row, allies[i].col);
        if (d <= 2) prox += 0.25;
      }
    }
    score += Math.min(prox, 1) * 0.15;
  }

  if (abKey === 'ObsidianPillar' && !newWalls && !hits && !allyBuffs) score = -0.9;

  const signature =
    `${abKey}|${targetType}|${shieldTarget?.id ?? ''}|${hitList ? hitList.sort().join(',') : ''}|${allyBuffs}|${enemyDebuffs}|${newWalls}|${newTethers}|${newGrounds}`;

  let leaderSafeAfter = !ctx.leaderThreatened;
  if (ctx.leaderThreatened && ctx.leader) {
    leaderSafeAfter = !leaderWillBeKilledFast(ctx, ctx.leader.row, ctx.leader.col, killedIds);
    if (!leaderSafeAfter && shieldTarget === ctx.leader && shieldGain > 0) {
      leaderSafeAfter = true;
      for (const id of ctx.threatIds) {
        if (!killedIds?.has(id) && ctx.getDmg(id, ctx.leader.id).dmg >= ctx.leader.currentHp + shieldGain) {
          leaderSafeAfter = false;
          break;
        }
      }
    }
  }

  return {
    score,
    mustKeep: leaderKilled,
    hits,
    hasTacticalEffect: hasCombatEffect || nearbyEnemy,
    signature,
    targetType,
    kind: 'ABILITY',
    leaderSafeAfter
  };
}

function scoreGlacialWall(gs, side, action, ctx) {
  const { pieceId } = action;
  let score = 0.25;
  const leader = ctx.leader;
  if (leader && Array.isArray(action.steps)) {
    for (let i = 0; i < action.steps.length; i++) {
      const d = action.steps[i]?.data;
      if (!d || d.r === null || d.r === undefined || d.c === null || d.c === undefined) continue;
      if (Math.max(Math.abs(d.r - leader.row), Math.abs(d.c - leader.col)) <= 1.5) {
        for (let j = 0; j < ctx.enemies.length; j++) {
          const e = ctx.enemies[j];
          if (dist(e.row, e.col, leader.row, leader.col) <= 4) {
            score += 0.4;
            return { score, mustKeep: false, signature: `GlacialWall|${pieceId}`, kind: 'ABILITY', leaderSafeAfter: !ctx.leaderThreatened };
          }
        }
      }
    }
  }
  return { score, mustKeep: false, signature: `GlacialWall|${pieceId}`, kind: 'ABILITY', leaderSafeAfter: !ctx.leaderThreatened };
}

function isTileOnShrine(tr, tc, sa) {
  if (tr < 2.5 || tr > 5.5 || tc < 2.5 || tc > 5.5) return false;
  for (let si = 0; si < sa.length; si++) {
    const dr = sa[si][0] - tr;
    const dc = sa[si][1] - tc;
    if (dr * dr + dc * dc <= 0.25) return true;
  }
  return false;
}

// SECTION: MOVE SCORING
function scoreMove(gs, side, action, ctx) {
  const { data } = action;
  const p = ctx.pieceById.get(data.pieceId);
  if (!p) return { score: W.moveFlat, mustKeep: false, kind: 'MOVE' };

  const r = data.r;
  const c = data.c;
  const defender = getPieceAtFast(r, c, ctx);
  const isAttack = Boolean(defender && defender.team !== side);
  const isLeaderPiece = isLeader(p);
  const threatened = ctx.unitThreatened.has(p.id);

  let score = W.moveFlat;
  let kind = 'MOVE';
  let addressesLeader = false;

  if (isAttack) {
    const { dmg, isFatal } = ctx.getDmg(p.id, defender.id);
    const dHp = ctx.hpMap.get(defender.id) || 1;
    const dDef = ctx.defense(defender) || 0;
    const capped = Math.min(dmg, dHp);
    const gainEhp = capped * (dDef + 6) / 6 + (isLeader(defender) ? capped : 0);
    score += gainEhp * W.damageFrac;
    const isDefLeader = isLeader(defender);
    if (isFatal) {
      score += W.kill;
      kind = 'ATTACK_KILL';
      if (isDefLeader) {
        score += W.leader;
        return { score, mustKeep: true, kind, pId: p.id, r, c, defenderId: defender.id, isAttack: true, isLeaderTarget: true };
      }
      if (ctx.threatIds.has(defender.id)) addressesLeader = true;
    } else if (isDefLeader) {
      score += W.leader * 0.5;
      if (ctx.threatIds.has(defender.id)) addressesLeader = true;
    } else if (ctx.threatIds.has(defender.id)) {
      addressesLeader = true;
    }
    // Reply term: enemy's best EHP gain against us after this attack
    let bestReply = 0;
    const pDef = ctx.defense(p) || 0;
    const pHp = ctx.hpMap.get(p.id) || 1;
    const replyR = C.isRangedAttacker(p) ? p.row : r;
    const replyC = C.isRangedAttacker(p) ? p.col : c;
    for (let i = 0; i < ctx.enemies.length; i++) {
      const e = ctx.enemies[i];
      if (isFatal && e.id === defender.id) continue;
      if (!ctx.canReach(e, replyR, replyC)) continue;
      const rDmg = Math.min(ctx.getDmg(e.id, p.id).dmg, pHp);
      const rEhp = rDmg * (pDef + 6) / 6 + (isLeaderPiece ? rDmg : 0);
      if (rEhp > bestReply) bestReply = rEhp;
    }
    score -= bestReply * 0.5;
    return { score, mustKeep: false, kind, pId: p.id, r, c, defenderId: defender.id, isAttack: true, isLeaderTarget: isDefLeader };
  }

  // Empty-square move: skip damage lookup entirely.
  // Only reward stepping onto the shrine if our ascension is NOT chosen yet,
  // the unit is not already on a shrine tile (stops (4,4)<->(4,5) ping-pong),
  // and scale down during endgame mop-up.
  if (!ctx.ascensionDone && !isTileOnShrine(p.row, p.col, ctx.shrineArea) && isTileOnShrine(r, c, ctx.shrineArea)) {
    score += W.shrine * ctx.shrineScale;
  }

  const enemies = ctx.enemies;
  const cache = ctx.destinations;
  const tile = Number.isInteger(r) && Number.isInteger(c) && r >= 0 && r < 10 && c >= 0 && c < 10
    ? r * 10 + c : -1;
  let bestDistSq = Infinity, kiteDistSq = Infinity, reach = 0;
  if (tile >= 0 && cache.valid[tile]) {
    bestDistSq = cache.nearest[tile];
    kiteDistSq = cache.kite[tile];
    reach = cache.reach[tile];
  } else {
    const g = cache.geometry;
    for (let k = 0; k < enemies.length * 5; k += 5) {
      const dr = r - g[k], dc = c - g[k+1];
      const dSq = dr * dr + dc * dc;
      const move = g[k+2], attack = g[k+3], ranged = g[k+4];
      if (dSq < bestDistSq) bestDistSq = dSq;
      if (!ranged && dSq > (move + 0.4) ** 2 && dSq < kiteDistSq) kiteDistSq = dSq;
      if (dSq <= attack * attack) reach++;
    }
    if (tile >= 0) {
      cache.valid[tile] = 1;
      cache.nearest[tile] = bestDistSq;
      cache.kite[tile] = kiteDistSq;
      cache.reach[tile] = reach;
    }
  }
  const pRng = ctx.ranged.get(p.id);
  const pAtk = ctx.atkRad.get(p.id) ?? 0;
  const attackNext = bestDistSq <= pAtk * pAtk;
  const kite = pRng && kiteDistSq <= pAtk * pAtk;
  if (attackNext) {
    const bestDist = Math.sqrt(bestDistSq);
    score += W.attackNext * (0.5 + 0.5 * Math.max(0, 1 - Math.min(bestDist, 4) / 4));
  }
  // Reward non-Leader units for closing distance to the enemy Leader (breaks endgame chasing stalls).
  const finish = ctx.enemyLeader && enemies.length <= 3 && !saveReady(ctx.enemyLeader, gs) &&
    !ctx.invuln.has(ctx.enemyLeader.id) && ctx.allies.length >= enemies.length;
  // In a smaller-board duel, both leaders otherwise avoid entering attack range.
  // Keep lethal threats and damage scoring intact, but prefer closing the gap.
  const duel = (gs.battleFormat === 'quick' || gs.battleFormat === 'classic9') && isLeaderPiece && ctx.allies.length === 1 && enemies.length === 1;
  if (ctx.enemyLeader && (duel || !isLeaderPiece || (finish && (!reach || saveReady(p, gs))))) {
    const dBefore = dist(p.row, p.col, ctx.enemyLeader.row, ctx.enemyLeader.col);
    const dAfter = dist(r, c, ctx.enemyLeader.row, ctx.enemyLeader.col);
    const gain = dBefore - dAfter;
    if (duel) {
      const unsafe = reach && ctx.enemyCanKillAt(ctx.enemyLeader, p.id, r, c);
      score += unsafe ? -W.kill : gain * 0.4;
    }
    else if (gain > 0) {
      score += Math.min(gain, 4) * (finish ? 0.18 : 0.06) * ctx.chaseScale;
    }
  }
  // During development, prefer a supported advance over an isolated
  // trade. Apply equally to both openers and leave forced replies alone.
  if (reach && gs.turnCount <= 3 && enemies.length >= 5 && !threatened && !isLeaderPiece) {
    const covered = ctx.allies.some(a => a !== p && !a.isTrapped && !a.stuck && !a.rootedFor &&
      !a.dazedFor && ctx.canReach(a, r, c));
    if (!covered) {
      score -= 0.35;
      // A ranged unit stepping into an immediate counterattack has no
      // guaranteed follow-up. Discount the largest unshielded reply.
      if (pRng && isQuick(gs)) {
        let loss = 0;
        const projected = { ...p, row: r, col: c };
        for (const e of enemies) {
          if (e.isTrapped || e.stuck || e.rootedFor || e.dazedFor || !ctx.canReach(e, r, c)) continue;
          if (!C.hasLineOfSight(e.row, e.col, r, c, gs, {
            ignoredPieceId: e.id, targetPieceId: p.id, booleanOnly: true
          }).hasLos) continue;
          const damage = computeCombatDamage(e, projected, gs);
          loss = Math.max(loss, applyShieldAbsorption(projected, damage, gs, { mutate: false }).remainingDmg);
        }
        score -= Math.min(1, loss / Math.max(0.1, p.currentHp));
      }
    }
  }
  if (kite) score += W.kite;
  score -= W.enemyReachPen * Math.min(reach, 3);

  if (isLeaderPiece) score -= W.leaderExposedPen;
  if (ctx.leaderThreatened && !addressesLeader && !isLeaderPiece) score -= W.threatenedPen;

  let safeRetreat = false;
  if (threatened) {
    safeRetreat = reach === 0;
    if (safeRetreat) {
      kind = 'RETREAT';
      score += W.retreat;
    }
  }

  return { score, mustKeep: false, kind, pId: p.id, r, c, safeRetreat, isAttack: false, isLeaderTarget: false };
}

// Whether a MOVE stops the enemy's win-in-one: leader is threatened now and
// no enemy can kill it next turn after the move.
function movePreventsThreat(gs, side, action, ctx) {
  const { data } = action;
  const p = ctx.pieceById.get(data.pieceId);
  if (!p) return false;

  const defender = getPieceAtFast(data.r, data.c, ctx);
  let killedIds = null;
  if (defender && defender.team !== side && ctx.getDmg(p.id, defender.id).isFatal) {
    killedIds = defender.id;
  }

  const leaderMoved = isLeader(p);
  const lr = leaderMoved ? data.r : ctx.leader.row;
  const lc = leaderMoved ? data.c : ctx.leader.col;
  return !leaderWillBeKilledFast(ctx, lr, lc, killedIds);
}

export function candidates(gs, actions, opts = {}) {
  const log = Array.isArray(opts.log) ? opts.log : null;
  const skipStats = opts.skipStats && !log;
  const t0 = skipStats ? 0 : nowMs();
  const minKeep = typeof opts.minKeep === 'number' ? opts.minKeep : MIN_KEEP;
  const maxKeep = typeof opts.maxKeep === 'number' ? opts.maxKeep : MAX_KEEP;
  const side = gs.currentTurn;
  const list = Array.isArray(actions) ? actions : [];

  // ------------------------------------------------------------------
  // Pending states: only the legal subset exists; keep and rule-score all.
  // ------------------------------------------------------------------
  if (gs.pendingAscension) {
    const out = [];
    const sacrificed = gs.pendingAscension && (gs.pieces || []).find((p) => p.id === gs.pendingAscension.sacrificedPieceId);
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      const choice = (a.data && a.data.choice) || '';
      const prior = choice === 'PathA' ? 0.65 : 0.35;
      out.push({ action: a, prior });
      if (log) log.push({ kind: 'ASCENSION_CHOICE', action: a, prior, turn: gs.turnCount, reason: `ascension ${choice} for ${sacrificed?.key ?? '?'}` });
    }
    return out;
  }

  if (gs.pendingHitAndRun && gs.pendingHitAndRun.team === side) {
    const hrPiece = (gs.pieces || []).find((p) => alive(p) && p.id === gs.pendingHitAndRun.pieceId);
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.type === 'CANCEL_HIT_AND_RUN') {
        out.push({ action: a, prior: 0.05 });
        if (log) log.push({ kind: 'HIT_AND_RUN_CANCEL', action: a, prior: 0.05, turn: gs.turnCount, reason: 'decline disengage' });
        continue;
      }
      const {r, c} = a.data || {};
      let attackNext = false;
      for (const e of (gs.pieces || [])) {
        if (!alive(e) || e.team === side) continue;
        if (hrPiece && dist(r, c, e.row, e.col) <= attackLimit(hrPiece, gs)) { attackNext = true; break; }
      }
      const prior = attackNext ? 0.8 : 0.4;
      out.push({ action: a, prior });
      if (log) log.push({ kind: 'HIT_AND_RUN', action: a, prior, turn: gs.turnCount, reason: attackNext ? 'disengage onto threat' : 'safe reposition' });
    }
    const pSum = out.reduce((s, o) => s + o.prior, 0);
    if (pSum > 0) for (const o of out) o.prior /= pSum;
    return out;
  }

  if (gs.shrineIsOverloaded && gs.trappedPiece !== null && gs.trappedPiece !== undefined) {
    const trapped = (gs.pieces || []).find((p) => alive(p) && p.id === gs.trappedPiece && p.isTrapped);
    const out = [];
    if (trapped && trapped.team === side) {
      const value = C.PIECE_VALUES[trapped.key] ?? 250;
      const sacPrior = Math.min(0.9, Math.max(0.1, 1 - value / 750));
      const sac = list.find((a) => a.type === 'SACRIFICE');
      const rel = list.find((a) => a.type === 'RELEASE');
      if (sac) out.push({ action: sac, prior: sacPrior });
      if (rel) out.push({ action: rel, prior: 1 - sacPrior });
      if (log) {
        log.push({ kind: 'SACRIFICE', action: sac, prior: sacPrior, turn: gs.turnCount, reason: `sacrifice ${trapped.key} (value ${value}) for Ascension` });
        log.push({ kind: 'RELEASE', action: rel, prior: 1 - sacPrior, turn: gs.turnCount, reason: `release ${trapped.key}` });
      }
      if (out.length > 0) return out;
    }
  }

  // ------------------------------------------------------------------
  // Normal turn: build per-call scoring context (stats + dmg table), then score every action.
  // ------------------------------------------------------------------
  const ctx = buildScoringContext(gs, side, opts.contextPriors === true);
  const { leader, leaderThreatened, unitThreatened } = ctx;

  const scored = [];
  const abilityInfos = [];

  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    const {type} = a;

    if (type === 'MOVE') {
      const s = scoreMove(gs, side, a, ctx);
      s.index = i;
      scored.push(s);
      continue;
    }

    if (type === 'ABILITY') {
      const info = scoreAbility(gs, side, a, ctx);
      info.index = i;
      abilityInfos.push(info);
      scored.push(info);
      continue;
    }

    if (type === 'COMPOSITE') {
      const info = scoreGlacialWall(gs, side, a, ctx);
      info.index = i;
      info.hits = 0;
      abilityInfos.push(info);
      scored.push(info);
      continue;
    }

    if (type === 'DESPAWN') {
      scored.push({ score: W.despawn, mustKeep: false, index: i, kind: 'DESPAWN' });
      continue;
    }

    if (type === 'SWITCH_TURN') {
      scored.push({ score: W.switchTurn, mustKeep: false, index: i, kind: 'SWITCH_TURN' });
      continue;
    }

    scored.push({ score: 0, mustKeep: false, index: i, kind: type });
  }

  // ------------------------------------------------------------------
  // Must-keep: anything that stops the enemy's win-in-one (MOVE only;
  // abilities/walls computed leaderSafeAfter at scoring time).
  // ------------------------------------------------------------------
  if (leader && leaderThreatened) {
    for (const s of scored) {
      if (s.mustKeep) continue;
      const a = list[s.index];
      if (a.type !== 'MOVE') continue;
      if (movePreventsThreat(gs, side, a, ctx)) {
        s.mustKeep = true;
        s.score = Math.max(s.score, W.kill + W.leader);
      }
    }
    for (const info of abilityInfos) {
      if (!info.mustKeep && info.leaderSafeAfter) {
        info.mustKeep = true;
        info.score = Math.max(info.score, W.kill + W.leader);
      }
    }
  }

  // ------------------------------------------------------------------
  // Dedupe ALL abilities (including 'any', 'empty', 'special', and COMPOSITE
  // GlacialWall):
  // - Group by abilityKey (or signature fallback).
  // - Keep up to 3 targets per ready ability, ordered by model score and
  //   preferring distinct effect signatures.
  // - Always keep the best target of every ready ability in the pool (no
  //   hard negative cutoff that could drop e.g. ReignOfFire).
  // ------------------------------------------------------------------
  // Raw unfiltered scoring mode for sim/ calibration & measurement scripts
  if (opts.raw) {
    const out = scored
      .map((s) => ({
        action: list[s.index],
        prior: Math.max(s.score, s.mustKeep ? 1e-3 : 0),
        score: s.score,
        mustKeep: Boolean(s.mustKeep)
      }))
      .sort((a, b) => b.score - a.score);
    const stats = { calls: 1, actions: list.length, kept: out.length, mustKeep: out.filter((x) => x.mustKeep).length, preFallbackCount: out.length, ms: nowMs() - t0 };
    if (log) log.push({ kind: 'CANDIDATES_STATS', ...stats });
    Object.defineProperty(out, 'stats', { value: stats, enumerable: false, writable: false });
    return out;
  }

  if (abilityInfos.length > 0) {
    const byAbilityKey = new Map();
    for (let i = 0; i < abilityInfos.length; i++) {
      const info = abilityInfos[i];
      const act = list[info.index];
      const pId = act?.data?.pieceId ?? act?.pieceId ?? '';
      const abKey = act?.data?.abilityKey || act?.abilityKey || info.signature;
      const groupKey = `${pId}:${abKey}`;
      let group = byAbilityKey.get(groupKey);
      if (!group) {
        group = [];
        byAbilityKey.set(groupKey, group);
      }
      group.push(info);
    }
    const keptAbilitySet = new Set();
    for (const group of byAbilityKey.values()) {
      group.sort((a, b) => b.score - a.score || a.index - b.index);
      const seenSigs = new Set();
      let keptInGroup = 0;
      // Pass 1: best target per distinct effect signature, up to 3
      for (let i = 0; i < group.length && keptInGroup < 3; i++) {
        const info = group[i];
        if (!seenSigs.has(info.signature)) {
          seenSigs.add(info.signature);
          keptAbilitySet.add(info);
          keptInGroup++;
        }
      }
      // Pass 2: fill up to 3 with highest-scoring remaining targets
      for (let i = 0; i < group.length && keptInGroup < 3; i++) {
        const info = group[i];
        if (!keptAbilitySet.has(info)) {
          keptAbilitySet.add(info);
          keptInGroup++;
        }
      }
    }

    for (let i = 0; i < abilityInfos.length; i++) {
      const info = abilityInfos[i];
      const entry = scored[info.index];
      if (!entry || entry.mustKeep) continue;
      if (!keptAbilitySet.has(info)) {
        entry.score = -1;
      } else if (entry.score <= -0.5) {
        // Keep the best target of every ready ability in the pool for final trim.
        entry.score = Math.max(entry.score, -0.49);
      }
    }

    // ------------------------------------------------------------------
    // Always keep at most one best ready ability for our Leader when it has
    // a real tactical effect or nearby enemy, so idle corner buffs don't
    // crowd out chase moves.
    // ------------------------------------------------------------------
    let bestLeaderAb = null;
    for (let i = 0; i < abilityInfos.length; i++) {
      const info = abilityInfos[i];
      const entry = scored[info.index];
      if (!entry || entry.score <= -0.5) continue;
      if (!ctx.leaderThreatened && !info.hasTacticalEffect) continue;
      const a = list[info.index];
      const pId = a?.data?.pieceId ?? a?.pieceId;
      if (leader && pId === leader.id) {
        if (!bestLeaderAb || entry.score > bestLeaderAb.score) bestLeaderAb = entry;
      }
    }
    if (bestLeaderAb) bestLeaderAb.mustKeep = true;
  }

  // ------------------------------------------------------------------
  // Trim: use selectCandidates unless maxKeep >= 9999 requests the full pool.
  // ------------------------------------------------------------------
  const must = [];
  let rest = [];
  for (const entry of scored) {
    if (entry.mustKeep) must.push(entry);
    else if (entry.score > -0.5) rest.push(entry);
  }
  rest.sort((a, b) => b.score - a.score || a.index - b.index);
  const preFallbackCount = must.length + rest.length;
  {
    // Never let a fixed score cutoff empty the pool.
    const floor = Math.max(minKeep || 0, 12);
    if (must.length + rest.length < floor) {
      const extra = scored
        .filter((s) => !s.mustKeep && !(s.score > -0.5) && Number.isFinite(s.score))
        .sort((a, b) => b.score - a.score || a.index - b.index);
      rest = rest.concat(extra.slice(0, floor - must.length - rest.length));
    }
  }

  if (maxKeep < 9999) {
    const pool = new Array(must.length + rest.length);
    for (let i = 0; i < pool.length; i++) {
      const s = i < must.length ? must[i] : rest[i - must.length];
      s.action = list[s.index];
      s.prior = Math.max(s.score, s.mustKeep ? 1e-3 : 0);
      pool[i] = s;
    }
    // Non-mandatory entries are already descending, including any fallback tail.
    const out = selectCandidates(pool, { gs, A: 5, B_ab: 8, R: 5, minKeep, maxKeep, sortedRest: true, skipStats });
    if (Array.isArray(opts.outTail) && out.length < list.length) {
      const keptActions = new Set();
      for (let i = 0; i < out.length; i++) keptActions.add(out[i].action);
      const tailScored = scored.slice().sort((a, b) => b.score - a.score || a.index - b.index);
      for (let i = 0; i < tailScored.length; i++) {
        const a = list[tailScored[i].index];
        if (!keptActions.has(a)) opts.outTail.push(a);
      }
    }
    if (skipStats) return out;
    const stats = { calls: 1, actions: list.length, kept: out.length, mustKeep: must.length, preFallbackCount, ms: nowMs() - t0 };
    if (log) log.push({ kind: 'CANDIDATES_STATS', ...stats });
    Object.defineProperty(out, 'stats', { value: stats, enumerable: false, writable: false });
    return out;
  }

  const kept = [...must];
  const keptSet = new Set(kept);
  const moveCountByPiece = new Map();
  const deferredMoves = [];
  for (const s of rest) {
    if (kept.length >= maxKeep) break;
    const a = list[s.index];
    if (a && a.type === 'MOVE' && s.kind !== 'ATTACK') {
      const pId = a.data?.pieceId ?? s.pId;
      const cnt = moveCountByPiece.get(pId) || 0;
      if (cnt >= 1) { deferredMoves.push(s); continue; }
      moveCountByPiece.set(pId, cnt + 1);
    }
    kept.push(s);
    keptSet.add(s);
  }
  for (const s of deferredMoves) {
    if (kept.length >= maxKeep) break;
    if (!keptSet.has(s)) { kept.push(s); keptSet.add(s); }
  }

  let rIdx = 0;
  while (kept.length < minKeep && rIdx < rest.length) {
    if (!keptSet.has(rest[rIdx])) { kept.push(rest[rIdx]); keptSet.add(rest[rIdx]); }
    rIdx++;
  }

  // Keep 1-2 safe retreats for threatened units that lost out in the trim.
  if (unitThreatened.size > 0) {
    const byPiece = new Map();
    for (const s of kept) {
      if (s.kind === 'RETREAT') {
        const arr = byPiece.get(s.pId) || [];
        arr.push(s);
        byPiece.set(s.pId, arr);
      }
    }
    for (const pId of unitThreatened) {
      const have = (byPiece.get(pId) || []).length;
      if (have >= MAX_RETREATS) continue;
      const retreats = [];
      for (let i = 0; i < rest.length; i++) {
        const s = rest[i];
        if (s.kind === 'RETREAT' && s.pId === pId && !keptSet.has(s)) retreats.push(s);
      }
      retreats.sort((a, b) => b.score - a.score || a.index - b.index);
      for (let i = 0; i < MAX_RETREATS - have && i < retreats.length; i++) {
        kept.push(retreats[i]);
        keptSet.add(retreats[i]);
      }
    }
  }

  kept.sort((a, b) => a.index - b.index);

  // ------------------------------------------------------------------
  // Priors in 0..1, summing to 1.
  // ------------------------------------------------------------------
  const out = [];
  let sum = 0;
  for (const s of kept) {
    const prior = Math.max(s.score, 0);
    out.push({ action: list[s.index], prior });
    sum += prior;
  }
  if (out.length === 0) return out;
  if (sum <= 0) {
    const u = 1 / out.length;
    for (const o of out) o.prior = u;
    return out;
  }
  let acc = 0;
  for (let i = 0; i < out.length; i++) {
    const v = Math.max(out[i].prior / sum, 1e-4);
    if (i === out.length - 1) out[i].prior = Math.max(1e-4, 1 - acc);
    else { out[i].prior = v; acc += v; }
  }

  const stats = { calls: 1, actions: list.length, kept: out.length, mustKeep: must.length, ms: nowMs() - t0 };
  if (log) log.push({ kind: 'CANDIDATES_STATS', ...stats });

  Object.defineProperty(out, 'stats', { value: stats, enumerable: false, writable: false });
  return out;
}

export { candidates as default };
