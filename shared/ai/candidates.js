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

import * as C from '../constants.js';
import * as Logic from '../logic.js';
import { applyGameAction } from '../actions.js';
import {
  previewDamage,
  getPieceMoveRadius,
  getPieceAttackRadius
} from '../utils.js';
import { cloneForSearch, isTerminal } from './engine.js';

const nowMs = () => Number(process.hrtime.bigint()) / 1e6;

const isLeader = (p) =>
  Boolean(p && (p.isLeader === true || (typeof p.key === 'string' && (p.key.includes('Lord') || p.key.includes('Tyrant')))));

const alive = (p) => p && (typeof p.currentHp !== 'number' || p.currentHp > 0);

const dist = (r1, c1, r2, c2) => Math.hypot(r1 - r2, c1 - c2);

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

// SECTION: REACH / THREAT GEOMETRY
// The engine computes attack damage at pre-move positions, so current
// geometry predicts what an enemy can do next turn.
function canAttackTarget(gs, enemy, target) {
  if (!enemy || !target || !alive(enemy) || !alive(target)) return false;
  const d = dist(enemy.row, enemy.col, target.row, target.col);
  const moveR = getPieceMoveRadius(enemy, gs);
  const canMelee = d <= moveR + 0.01;
  const canShoot = C.isRangedAttacker(enemy) && d <= getPieceAttackRadius(enemy, gs);
  if (!canMelee && !canShoot) return false;
  return C.hasLineOfSight(enemy.row, enemy.col, target.row, target.col, gs, {
    ignoredPieceId: enemy.id,
    targetPieceId: target.id,
    booleanOnly: true
  }).hasLos;
}

function enemyCanKillTarget(gs, enemy, target) {
  if (!canAttackTarget(gs, enemy, target)) return false;
  return previewDamage(enemy, target, gs).isFatal;
}

function ourLeader(gs, side) {
  const pieces = gs.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (alive(p) && p.team === side && isLeader(p)) return p;
  }
  return null;
}

// Enemies that can kill our leader next turn == enemy win-in-one threats.
function threatEnemies(gs, side, leader) {
  const out = [];
  if (!leader) return out;
  const pieces = gs.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const e = pieces[i];
    if (alive(e) && e.team !== side && enemyCanKillTarget(gs, e, leader)) out.push(e);
  }
  return out;
}

// Can any enemy kill `leader` (at leaderPos.r/c) next turn in `gsLike`?
// `killedIds` are enemies removed by our action.
function leaderWillBeKilled(gsLike, side, leaderPos, killedIds) {
  if (!leaderPos) return true;
  const killed = killedIds || null;
  const pieces = gsLike.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const e = pieces[i];
    if (!alive(e) || e.team === side) continue;
    if (killed && killed.has(e.id)) continue;
    const tmpLeader = {
      id: leaderPos.id,
      key: leaderPos.key,
      team: side,
      row: leaderPos.r,
      col: leaderPos.c,
      currentHp: leaderPos.hp,
      maxHp: leaderPos.maxHp,
      def: leaderPos.def,
      isVeteran: leaderPos.isVeteran,
      ignoreDefAmount: leaderPos.ignoreDefAmount
    };
    if (enemyCanKillTarget(gsLike, e, tmpLeader)) return true;
  }
  return false;
}

function snapshotEnemyHp(gs, side) {
  const map = new Map();
  const pieces = gs.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (alive(p) && p.team !== side) map.set(p.id, p.currentHp);
  }
  return map;
}

function keyed(gs, arrName, keep) {
  const out = [];
  const arr = gs[arrName] || [];
  for (let i = 0; i < arr.length; i++) {
    const x = arr[i];
    if (!x) continue;
    const p = x.piece ?? (gs.pieces || []).find((q) => q.id === x.pieceId);
    if (keep && !keep(p, x)) continue;
    out.push(`${x.pieceId ?? x.id}:${x.name ?? ''}:${Math.round((x.hp ?? 0) * 10)}`);
  }
  return out;
}

function debuffList(gs, side, enemiesOnly) {
  const out = [];
  const arr = gs.debuffs || [];
  for (let i = 0; i < arr.length; i++) {
    const d = arr[i];
    if (!d) continue;
    const p = (gs.pieces || []).find((q) => q.id === d.pieceId);
    if (!p || (enemiesOnly && p.team === side) || (!enemiesOnly && p.team !== side)) continue;
    out.push(`${d.pieceId}:${d.name}:${d.duration ?? 0}`);
  }
  return out;
}

function wallSnapshot(gs) {
  const out = [];
  const arr = gs.glacialWalls || [];
  for (let i = 0; i < arr.length; i++) { const w = arr[i]; if (w) out.push(`${Math.round(w.row)},${Math.round(w.col)}`); }
  return out;
}

function tetherSnapshot(gs) {
  const out = [];
  const arr = gs.moltenTethers || [];
  for (let i = 0; i < arr.length; i++) { const t = arr[i]; if (!t) continue; const a = Math.min(t.unitA?.id ?? t.unitAId ?? -1, t.unitB?.id ?? t.unitBId ?? -1); const b = Math.max(t.unitA?.id ?? t.unitAId ?? -1, t.unitB?.id ?? t.unitBId ?? -1); out.push(`${a}:${b}`); }
  return out;
}

function groundSnapshot(gs) {
  const out = [];
  const arr = gs.unstableGrounds || [];
  for (let i = 0; i < arr.length; i++) { const g = arr[i]; if (g) out.push(`${Math.round(g.row)},${Math.round(g.col)}`); }
  return out;
}

function diffCount(before, after) {
  const b = new Set(before);
  let n = 0;
  for (let i = 0; i < after.length; i++) if (!b.has(after[i])) n++;
  return n;
}

function boostSnapshot(gs, side, alliesOnly) {
  return keyed(gs, 'temporaryBoosts', alliesOnly ? (p) => p && p.team === side : () => true);
}

function shieldSnapshot(gs) {
  return keyed(gs, 'shields', () => true);
}

function debuffSnapshot(gs, side, enemiesOnly) {
  return debuffList(gs, side, enemiesOnly);
}

// SECTION: ABILITY SCORING (one clone + apply per ability action)
function scoreAbility(gs, side, action, ctx) {
  const {data} = action;
  const cp = (gs.pieces || []).find((p) => p.id === data.pieceId);
  if (!cp) return { score: 0, mustKeep: false, hits: 0, signature: `ABILITY|${data.pieceId}|none`, targetType: null, kind: 'ABILITY', leaderSafeAfter: !ctx.leaderThreatened };

  const beforeHp = snapshotEnemyHp(gs, side);
  const clone = cloneForSearch(gs);
  const cpiece = clone.pieces.find((p) => p.id === cp.id);
  let ok = false;
  try {
    Logic.withGameState(clone, () => {
      ok = Logic.executeAbility(cpiece, data.target ?? null, data.abilityKey, clone, true);
    });
  } catch (e) {
    ok = false;
  }
  if (!ok) return { score: 0, mustKeep: false, hits: 0, signature: `ABILITY|${data.pieceId}|fail`, targetType: null, kind: 'ABILITY', leaderSafeAfter: !ctx.leaderThreatened };

  const term = isTerminal(clone);
  const winInOne = term.over && term.winner === side;

  const beforeBoosts = boostSnapshot(gs, side, true);
  const beforeShields = shieldSnapshot(gs);
  const beforeDebuffs = debuffSnapshot(gs, side, true);
  const beforeWalls = wallSnapshot(gs);
  const beforeTethers = tetherSnapshot(gs);
  const beforeGrounds = groundSnapshot(gs);

  let score = W.abilityFlat;
  let hits = 0;
  let dmgFrac = 0;
  const hitList = [];
  const movedEnemyIds = [];
  const killedIds = new Set();
  let leaderHit = false;
  let leaderSafeAfter = !ctx.leaderThreatened;

  for (const e of ctx.enemies) {
    const before = beforeHp.get(e.id);
    if (before == null || before <= 0) continue;
    const aft = clone.pieces.find((x) => x.id === e.id);
    const after = aft && typeof aft.currentHp === 'number' ? aft.currentHp : 0;
    const dmg = Math.max(0, before - after);
    if (dmg > 0) {
      hits++;
      dmgFrac += dmg / before;
      hitList.push({ id: e.id, dmg: Math.round(dmg * 10) / 10 });
      if (isLeader(e)) leaderHit = true;
    }
    if (after <= 0 && before > 0) {
      killedIds.add(e.id);
      if (isLeader(e)) leaderHit = true;
    }
    if (aft && (aft.row !== e.row || aft.col !== e.col)) movedEnemyIds.push(e.id);
  }

  // Generic effect accounting: buffs on allies, debuffs on enemies, new walls /
  // grounds / tethers. This scores area and utility abilities by what they
  // actually changed on the board.
  const afterBoosts = boostSnapshot(clone, side, true);
  const afterShields = shieldSnapshot(clone);
  const afterDebuffs = debuffSnapshot(clone, side, true);
  const afterWalls = wallSnapshot(clone);
  const afterTethers = tetherSnapshot(clone);
  const afterGrounds = groundSnapshot(clone);

  const allyBuffs = diffCount(beforeBoosts, afterBoosts);
  const shieldDelta = diffCount(beforeShields, afterShields);
  const enemyDebuffs = diffCount(beforeDebuffs, afterDebuffs);
  const newWalls = diffCount(beforeWalls, afterWalls);
  const newTethers = diffCount(beforeTethers, afterTethers);
  const newGrounds = diffCount(beforeGrounds, afterGrounds);

  const ourAlive = (gs.pieces || []).filter((p) => alive(p) && p.team === side).length;
  // Protection value: allies within reach of the target whose HP is below max
  // (worth shielding/healing). A cheap footprint proxy for blessings.
  let allyProtection = 0;
  const pr = data.target ? (data.target.r ?? data.target.row ?? 0) : 0;
  const pc = data.target ? (data.target.c ?? data.target.col ?? 0) : 0;
  if (hits === 0) {
    for (const fr of gs.pieces || []) {
      if (!alive(fr) || fr.team !== side || fr.id === data.pieceId) continue;
      const d = dist(fr.row, fr.col, pr, pc);
      if (d <= 2 && fr.currentHp < fr.maxHp) allyProtection += 1;
    }
    allyProtection /= Math.max(1, ourAlive);
  }

  if (hits > 0) score += dmgFrac * W.damageFrac;
  score += killedIds.size * W.kill;
  if (leaderHit) score += W.leader;
  score += allyProtection * W.damageFrac;
  score += enemyDebuffs * 0.15;
  score += (newWalls + newTethers + newGrounds) * 0.2;

  if (isLeader(cp)) score += 0.08;
  // Purely positional zero-effect actions score by board proximity.
  let prox = 0;
  if (hits === 0 && allyProtection === 0 && enemyDebuffs === 0 && newWalls === 0 && newTethers === 0 && newGrounds === 0) {
    for (const e of ctx.enemies) {
      const d = dist(data.r ?? 0, data.c ?? 0, e.row, e.col);
      if (d <= 3) prox += 1 - d / 3;
    }
    const cp = (clone.pieces || []).find((x) => x.id === data.pieceId);
    if (cp) {
      for (const fr of clone.pieces || []) {
        if (alive(fr) && fr.team === side) {
          const d = dist(cp.row, cp.col, fr.row, fr.col);
          if (d <= 2) prox += 0.25;
        }
      }
    }
    score += Math.min(prox, 1) * 0.15;
  }

  const ability = C.ABILITIES[data.abilityKey];
  const targetType = ability ? ability.targetType : null;
  const signature =
    `${data.abilityKey}|${targetType}|${hitList.map((h) => `${h.id}:${h.dmg}`).sort().join(',')}|${[...movedEnemyIds].sort().join(',')}|${allyBuffs}|${enemyDebuffs}|${newWalls}|${newTethers}|${newGrounds}`;

  if (ctx.leaderThreatened && ctx.leader) {
    const l = clone.pieces.find((p) => p.id === ctx.leader.id);
    const leaderPos = l ? { id: l.id, r: l.row, c: l.col, hp: l.currentHp, maxHp: l.maxHp, def: l.def, isVeteran: l.isVeteran, ignoreDefAmount: l.ignoreDefAmount } : null;
    leaderSafeAfter = Boolean(leaderPos && !leaderWillBeKilled(clone, side, leaderPos, killedIds));
  }

  return {
    score,
    mustKeep: winInOne,
    hits,
    signature,
    targetType,
    kind: 'ABILITY',
    leaderSafeAfter
  };
}

function scoreGlacialWall(gs, side, action, ctx) {
  const {data, pieceId} = action;
  const clone = cloneForSearch(gs);
  const cpiece = clone.pieces.find((p) => p.id === pieceId);
  let ok = false;
  try {
    ok = Logic.withGameState(clone, () => {
      for (const step of action.steps || []) {
        const res = applyGameAction(clone, step.type, step.data || {});
        if (res.gameOver) break;
      }
      return true;
    });
  } catch (e) {
    ok = false;
  }
  if (!ok) return { score: 0, mustKeep: false, signature: `GlacialWall|${pieceId}|fail`, kind: 'ABILITY', leaderSafeAfter: !ctx.leaderThreatened };

  let score = 0.25;
  let mustKeep = false;
  const leader = ourLeader(clone, side);
  if (leader) {
    const walls = clone.glacialWalls || [];
    for (const w of walls) {
      const nearLeader = Math.max(Math.abs(w.row - leader.row), Math.abs(w.col - leader.col)) <= 1.5;
      if (!nearLeader) continue;
      let enemyNear = false;
      for (const p of clone.pieces || []) {
        if (alive(p) && p.team !== side && dist(p.row, p.col, leader.row, leader.col) <= 4) { enemyNear = true; break; }
      }
      if (enemyNear) {     score += 0.4; break; }
    }
    if (ctx.leaderThreatened) {
      const killedIds = new Set();
      ctx.enemies.forEach((e) => {
        const aft = clone.pieces.find((x) => x.id === e.id);
        if (!aft || (aft.currentHp ?? 0) <= 0) killedIds.add(e.id);
      });
      const leaderPos = { id: leader.id, r: leader.row, c: leader.col, hp: leader.currentHp, maxHp: leader.maxHp, def: leader.def, isVeteran: leader.isVeteran, ignoreDefAmount: leader.ignoreDefAmount };
      if (!leaderWillBeKilled(clone, side, leaderPos, killedIds)) mustKeep = true;
    }
  }
  return { score, mustKeep, signature: `GlacialWall|${pieceId}`, kind: 'ABILITY', leaderSafeAfter: mustKeep };
}

// SECTION: MOVE SCORING
function scoreMove(gs, side, action, ctx) {
  const {data} = action;
  const p = (gs.pieces || []).find((x) => x.id === data.pieceId);
  if (!p) return { score: W.moveFlat, mustKeep: false, kind: 'MOVE' };

  const r = data.r;
  const c = data.c;
  const defender = C.getPieceAt(r, c, gs.pieces);
  const isAttack = Boolean(defender && defender.team !== side && alive(defender));
  const isLeaderPiece = isLeader(p);
  const threatened = ctx.unitThreatened.has(p.id);

  let score = W.moveFlat;
  let kind = 'MOVE';
  let addressesLeader = false;

  if (isAttack) {
    const {dmg, isFatal} = previewDamage(p, defender, gs);
    const hp = Math.max(pieceHp(defender), 0.1);
    score += (dmg / hp) * W.damageFrac;
    if (isFatal) {
      score += W.kill;
      kind = 'ATTACK_KILL';
      if (isLeader(defender)) {
        score += W.leader;
        return { score, mustKeep: true, kind, pId: p.id, r, c, defenderId: defender.id }; // win in one
      }
      if (ctx.threatIds.has(defender.id)) addressesLeader = true;
    } else if (isLeader(defender)) {
      score += W.leader * 0.5;
      if (ctx.threatIds.has(defender.id)) addressesLeader = true;
    } else if (ctx.threatIds.has(defender.id)) {
      addressesLeader = true;
    }
    return { score, mustKeep: false, kind, pId: p.id, r, c, defenderId: defender.id };
  }

  // Empty-square move: positional rewards / penalties.
  const shrine = C.SHAPES.shrineArea.some(([sr, sc]) => Math.hypot(sc - c, sr - r) <= 0.5);
  if (shrine) score += W.shrine;

  let attackNext = false;
  let bestDist = Infinity;
  let kite = false;
  for (const e of ctx.enemies) {
    const d = dist(r, c, e.row, e.col);
    bestDist = Math.min(bestDist, d);
    const canReach = d <= getPieceMoveRadius(p, gs) + 0.01;
    const canShoot = C.isRangedAttacker(p) && d <= getPieceAttackRadius(p, gs);
    if (canReach || canShoot) attackNext = true;
    if (C.isRangedAttacker(p) && !C.isRangedAttacker(e) && d <= getPieceAttackRadius(p, gs) && d > getPieceMoveRadius(e, gs) + 0.4) kite = true;
  }
  if (attackNext) score += W.attackNext * (0.5 + 0.5 * Math.max(0, 1 - Math.min(bestDist, 4) / 4));
  if (kite) score += W.kite;

  let reach = 0;
  for (const e of ctx.enemies) {
    if (dist(e.row, e.col, r, c) <= getPieceMoveRadius(e, gs) + 0.01) reach++;
  }
  score -= W.enemyReachPen * Math.min(reach, 3);

  if (isLeaderPiece) score -= W.leaderExposedPen;

  if (ctx.leaderThreatened && !addressesLeader && !isLeaderPiece) score -= W.threatenedPen;

  let safeRetreat = false;
  if (threatened) {
    safeRetreat = ctx.enemies.every((e) => dist(e.row, e.col, r, c) > getPieceMoveRadius(e, gs) + 0.01);
    if (safeRetreat) {
      kind = 'RETREAT';
      score += W.retreat;
    }
  }

  return { score, mustKeep: false, kind, pId: p.id, r, c, safeRetreat };
}

// Whether a MOVE stops the enemy's win-in-one: leader is threatened now and
// no enemy can kill it next turn after the move.
function movePreventsThreat(gs, side, action, ctx) {
  const {data} = action;
  const p = (gs.pieces || []).find((x) => x.id === data.pieceId);
  if (!p) return false;

  const defender = C.getPieceAt(data.r, data.c, gs.pieces);
  const killedIds = new Set();
  if (defender && defender.team !== side && alive(defender)) {
    const {isFatal} = previewDamage(p, defender, gs);
    if (isFatal) killedIds.add(defender.id);
  }

  const leaderMoved = isLeader(p);
  const lr = leaderMoved ? data.r : ctx.leader.row;
  const lc = leaderMoved ? data.c : ctx.leader.col;
  const leaderPos = { id: ctx.leader.id, r: lr, c: lc, hp: ctx.leader.currentHp, maxHp: ctx.leader.maxHp, def: ctx.leader.def, isVeteran: ctx.leader.isVeteran, ignoreDefAmount: ctx.leader.ignoreDefAmount };
  return !leaderWillBeKilled(gs, side, leaderPos, killedIds);
}

export function candidates(gs, actions, opts = {}) {
  const t0 = nowMs();
  const log = Array.isArray(opts.log) ? opts.log : null;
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
        if (dist(r, c, e.row, e.col) <= (hrPiece ? getPieceMoveRadius(hrPiece, gs) : 0) + 0.01 || (C.isRangedAttacker(hrPiece) && dist(r, c, e.row, e.col) <= getPieceAttackRadius(hrPiece, gs))) { attackNext = true; break; }
      }
      const prior = attackNext ? 0.8 : 0.4;
      out.push({ action: a, prior });
      if (log) log.push({ kind: 'HIT_AND_RUN', action: a, prior, turn: gs.turnCount, reason: attackNext ? 'disengage onto threat' : 'safe reposition' });
    }
    const pSum = out.reduce((s, o) => s + o.prior, 0);
    if (pSum > 0) for (const o of out) o.prior /= pSum;
    return out;
  }

  if (gs.shrineIsOverloaded && gs.trappedPiece != null) {
    const trapped = (gs.pieces || []).find((p) => alive(p) && p.id === gs.trappedPiece && p.isTrapped);
    const out = [];
    if (trapped && trapped.team === side) {
      const value = C.PIECE_VALUES[trapped.key] ?? 5;
      const sacPrior = Math.min(0.9, Math.max(0.1, 0.5 + (10 - value) / 40));
      const sac = list.find((a) => a.type === 'SACRIFICE');
      const rel = list.find((a) => a.type === 'RELEASE');
      if (sac) out.push({ action: sac, prior: sacPrior });
      if (rel) out.push({ action: rel, prior: 1 - sacPrior });
      if (log) {
        log.push({ kind: 'SACRIFICE', action: sac, prior: sacPrior, turn: gs.turnCount, reason: `sacrifice ${trapped.key} (value ${value}) for Ascension` });
        log.push({ kind: 'RELEASE', action: rel, prior: 1 - sacPrior, turn: gs.turnCount, reason: `release ${trapped.key}` });
      }
    }
    return out;
  }

  // ------------------------------------------------------------------
  // Normal turn: score every action.
  // ------------------------------------------------------------------
  const leader = ourLeader(gs, side);
  const threatList = threatEnemies(gs, side, leader);
  const threatIds = new Set(threatList.map((e) => e.id));
  const leaderThreatened = threatList.length > 0;

  const unitThreatened = new Set();
  const pieces = gs.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!alive(p) || p.team !== side) continue;
    for (let j = 0; j < pieces.length; j++) {
      const e = pieces[j];
      if (!alive(e) || e.team === side) continue;
      if (enemyCanKillTarget(gs, e, p)) { unitThreatened.add(p.id); break; }
    }
  }

  const ctx = { side, enemies: pieces.filter((p) => alive(p) && p.team !== side), leader, threatIds, leaderThreatened, unitThreatened };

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
      scored.push({ score: info.score, mustKeep: info.mustKeep, index: i, kind: info.kind, signature: info.signature });
      continue;
    }

    if (type === 'COMPOSITE') {
      const info = scoreGlacialWall(gs, side, a, ctx);
      info.index = i;
      info.hits = 0;
      abilityInfos.push(info);
      scored.push({ score: info.score, mustKeep: info.mustKeep, index: i, kind: info.kind, signature: info.signature });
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
      if (s.mustKeep || s.index == null) continue;
      const a = list[s.index];
      if (a.type !== 'MOVE') continue;
      if (movePreventsThreat(gs, side, a, ctx)) {
        s.mustKeep = true;
        s.score = Math.max(s.score, W.kill + W.leader);
      }
    }
    for (const info of abilityInfos) {
      if (!info.mustKeep && info.leaderSafeAfter) {
        const entry = scored[info.index];
        if (entry && !entry.mustKeep) { entry.mustKeep = true; entry.score = Math.max(entry.score, W.kill + W.leader); }
      }
    }
  }

  // ------------------------------------------------------------------
  // Dedupe ALL abilities (including 'any', 'empty', 'special', and COMPOSITE
  // GlacialWall):
  // - Targets affecting at least one enemy: keep best target per effect signature.
  // - Purely positional / zero-hit targets: keep at most one per abilityKey.
  // ------------------------------------------------------------------
  const sigBest = new Map();
  const posBestByAbility = new Map();
  for (const info of abilityInfos) {
    if (info.hits === 0) {
      const abKey = list[info.index]?.data?.abilityKey || list[info.index]?.abilityKey || info.signature;
      const cur = posBestByAbility.get(abKey);
      if (!cur || info.score > cur.score) posBestByAbility.set(abKey, info);
    } else {
      const cur = sigBest.get(info.signature);
      if (!cur || info.score > cur.score) sigBest.set(info.signature, info);
    }
  }
  const keptPosSet = new Set(posBestByAbility.values());
  const keptEffSet = new Set(sigBest.values());

  for (const info of abilityInfos) {
    const entry = scored[info.index];
    if (!entry || entry.mustKeep) continue;
    if (info.hits === 0) {
      if (!keptPosSet.has(info)) entry.score = -1;
    } else {
      if (!keptEffSet.has(info)) entry.score = -1;
    }
  }

  // ------------------------------------------------------------------
  // Always keep at most one best ready ability for our Leader (e.g.
  // ReignOfFire / FrostfallBlessing) so high-mobility pieces can't crowd it out.
  // ------------------------------------------------------------------
  let bestLeaderAb = null;
  for (const info of abilityInfos) {
    const entry = scored[info.index];
    if (!entry || entry.score <= -0.5) continue;
    const a = list[info.index];
    const pId = a?.data?.pieceId ?? a?.pieceId;
    if (leader && pId === leader.id) {
      if (!bestLeaderAb || entry.score > bestLeaderAb.score) bestLeaderAb = entry;
    }
  }
  if (bestLeaderAb) bestLeaderAb.mustKeep = true;

  // ------------------------------------------------------------------
  // Trim: keep all must-keep, then diverse fill (at most 1 non-attack MOVE
  // per piece in the first pass so one mobile unit can't crowd out other
  // pieces' abilities/moves), then fill remaining slots by score.
  // ------------------------------------------------------------------
  const must = scored.filter((s) => s.mustKeep);
  const rest = scored.filter((s) => !s.mustKeep && s.score > -0.5);
  rest.sort((a, b) => b.score - a.score || a.index - b.index);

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
      const retreats = rest.filter((s) => s.kind === 'RETREAT' && s.pId === pId && !kept.includes(s));
      retreats.sort((a, b) => b.score - a.score || a.index - b.index);
      for (let i = 0; i < MAX_RETREATS - have && i < retreats.length; i++) kept.push(retreats[i]);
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
