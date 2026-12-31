import { boardFor } from '../modes/battleConfig.js';
/**
 * shared/ai/policyPrior.js
 *
 * Compact, faction-symmetric feature extractor & linear-softmax policy prior
 * for MCTS (#5). Runs in microseconds with zero allocations when passing a
 * reusable Float32Array buffer.
 *
 * Strictly opt-in in mcts.js (opts.useLearnedPrior === true, OFF by default).
 */
import * as C from '../constants.js';
import { alive, isLeader } from './helpers.js';

export const POLICY_SCHEMA_VERSION = 2;

export const FEATURE_NAMES = Object.freeze([
  'candPriorNorm',
  'isMove',
  'isAbility',
  'isAttack',
  'isKill',
  'hitsLeader',
  'isCasterLeader',
  'casterHpRatio',
  'distToEnemyLeaderNorm',
  'leaderSafetyDelta',
  'casterDangerAtDest',
  'alliesNearDest',
  'distMovedNorm',
  'turnProgress',
  'materialAdvantage',
  'isAbilityReadyUrgent',
  'isTargetDazed',
  'isCasterVeteran',
  'isLowHpTarget',
  'isCaptureOrFinish',
  'isCasterDazed',
  'hasEnemyOnAdjacent'
]);

export const NUM_FEATURES = FEATURE_NAMES.length;

// Neutral baseline weights until replaced by trained weights from self-play traces.
export const DEFAULT_LEARNED_WEIGHTS = new Float32Array([
  2.0, // candPriorNorm
  0.0, // isMove
  0.0, // isAbility
  0.0, // isAttack
  0.0, // isKill
  0.0, // hitsLeader
  0.0, // isCasterLeader
  0.0, // casterHpRatio
  0.0, // distToEnemyLeaderNorm
  0.0, // leaderSafetyDelta
  0.0, // casterDangerAtDest
  0.0, // alliesNearDest
  0.0, // distMovedNorm
  0.0, // turnProgress
  0.0, // materialAdvantage
  0.0, // isAbilityReadyUrgent
  0.0, // isTargetDazed
  0.0, // isCasterVeteran
  0.0, // isLowHpTarget
  0.0, // isCaptureOrFinish
  0.0, // isCasterDazed
  0.0  // hasEnemyOnAdjacent
]);

let activeWeights = DEFAULT_LEARNED_WEIGHTS;

export function setLearnedWeights(weights) {
  if (!weights || weights.length !== NUM_FEATURES) {
    throw new Error(`Expected ${NUM_FEATURES} policy prior weights`);
  }
  activeWeights = weights instanceof Float32Array ? weights : Float32Array.from(weights);
}

export function getLearnedWeights() {
  return activeWeights;
}

export function resetLearnedWeights() {
  activeWeights = DEFAULT_LEARNED_WEIGHTS;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Summarize board-level values once per node so extracting features across all
 * candidate actions stays O(actions) with minimal work.
 */
export function buildPolicyContext(gs, side) {
  const pieces = gs?.pieces || [];
  let myLeader = null;
  let oppLeader = null;
  let myEhp = 0;
  let oppEhp = 0;
  const byId = new Map();
  const allies = [];
  const enemies = [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!p || !alive(p)) continue;
    byId.set(p.id, p);
    const hp = p.currentHp ?? p.maxHp ?? 5;
    const def = p.def ?? C.PIECE_TYPES[p.key]?.stats?.def ?? 0;
    const ehp = hp * (def + 6) / 6;
    if (p.team === side) {
      allies.push(p);
      myEhp += ehp;
      if (isLeader(p)) myLeader = p;
    } else {
      enemies.push(p);
      oppEhp += ehp;
      if (isLeader(p)) oppLeader = p;
    }
  }
  let myLeaderNearestEnemy = 12;
  if (myLeader) {
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const d = Math.hypot(e.row - myLeader.row, e.col - myLeader.col);
      if (d < myLeaderNearestEnemy) myLeaderNearestEnemy = d;
    }
  }
  return {
    byId,
    allies,
    enemies,
    myLeader,
    oppLeader,
    myLeaderNearestEnemy,
    turnProgress: clamp((gs?.turnCount || 0) / 120, 0, 1),
    materialAdvantage: clamp((myEhp - oppEhp) / 100, -1, 1)
  };
}

/**
 * Extract a fixed 22-float feature vector for a single (state, action).
 * Pass a pre-allocated Float32Array(NUM_FEATURES) as `out` to avoid GC churn.
 */
export function extractActionFeatures(gs, side, action, basePrior = 0, ctx = null, out = null) {
  const f = out || new Float32Array(NUM_FEATURES);
  const c = ctx || buildPolicyContext(gs, side);

  const type = action?.type || '';
  const data = action?.data || null;
  const isMove = type === 'MOVE' ? 1 : 0;
  const isAbility = (type === 'ABILITY' || type === 'COMPOSITE') ? 1 : 0;
  const pieceId = data?.pieceId ?? action?.pieceId;
  const caster = pieceId !== undefined && pieceId !== null ? c.byId.get(pieceId) || null : null;

  let destR = caster ? caster.row : boardFor(gs).center;
  let destC = caster ? caster.col : boardFor(gs).center;
  if (isMove && data && typeof data.r === 'number' && typeof data.c === 'number') {
    destR = data.r;
    destC = data.c;
  } else if (isAbility && data?.target && typeof data.target.r === 'number' && typeof data.target.c === 'number') {
    destR = data.target.r;
    destC = data.target.c;
  }

  let isAttack = 0;
  let isKill = 0;
  let hitsLeader = 0;
  let isTargetDazed = 0;
  let isLowHpTarget = 0;
  let isCaptureOrFinish = 0;
  let hasEnemyOnAdjacent = 0;
  const casterStr = caster ? (caster.strength ?? C.PIECE_TYPES[caster.key]?.stats?.strength ?? 2) : 0;
  let enemiesNearDest = 0;
  for (let i = 0; i < c.enemies.length; i++) {
    const e = c.enemies[i];
    if (caster) {
      const cdr = e.row - caster.row;
      const cdc = e.col - caster.col;
      if (cdr * cdr + cdc * cdc <= 2.25) hasEnemyOnAdjacent = 1;
    }
    const dr = e.row - destR;
    const dc = e.col - destC;
    const dSq = dr * dr + dc * dc;
    if (dSq <= 6.25) enemiesNearDest++;
    if (dSq < 0.49) {
      isAttack = 1;
      if (isLeader(e)) hitsLeader = 1;
      if (e.isDazed || (e.dazedFor || 0) > 0) isTargetDazed = 1;
      const eHp = e.currentHp ?? e.maxHp ?? 5;
      const eMaxHp = e.maxHp ?? C.PIECE_TYPES[e.key]?.stats?.hp ?? 5;
      if (eHp / Math.max(1, eMaxHp) <= 0.45) isLowHpTarget = 1;
      if (eHp <= 2.5) isCaptureOrFinish = 1;
      if (casterStr > 0 && eHp <= casterStr + (isAbility ? 0.5 : 0)) isKill = 1;
    }
  }

  let alliesNearDest = 0;
  for (let i = 0; i < c.allies.length; i++) {
    const a = c.allies[i];
    if (caster && a.id === caster.id) continue;
    const dr = a.row - destR;
    const dc = a.col - destC;
    if (dr * dr + dc * dc <= 4.0) alliesNearDest++;
  }

  const isCasterLeader = caster && isLeader(caster) ? 1 : 0;
  const casterMaxHp = caster ? (caster.maxHp ?? C.PIECE_TYPES[caster.key]?.stats?.hp ?? 5) : 1;
  const casterHpRatio = caster ? clamp((caster.currentHp ?? casterMaxHp) / Math.max(1, casterMaxHp), 0, 1) : 0.5;
  const distToOppLeader = c.oppLeader ? Math.hypot(destR - c.oppLeader.row, destC - c.oppLeader.col) : 12;
  const distToEnemyLeaderNorm = clamp(1 - distToOppLeader / 12, 0, 1);

  let leaderSafetyDelta = 0;
  if (isCasterLeader && isMove && c.enemies.length > 0) {
    let minD = 12;
    for (let i = 0; i < c.enemies.length; i++) {
      const e = c.enemies[i];
      const d = Math.hypot(e.row - destR, e.col - destC);
      if (d < minD) minD = d;
    }
    leaderSafetyDelta = clamp((minD - c.myLeaderNearestEnemy) / 3, -1, 1);
  }

  const distMoved = caster && isMove ? Math.hypot(destR - caster.row, destC - caster.col) : 0;
  const isAbilityReadyUrgent = isAbility && (casterHpRatio < 0.45 || c.myLeaderNearestEnemy <= 2.5) ? 1 : 0;

  f[0] = clamp(basePrior, 0, 1);
  f[1] = isMove;
  f[2] = isAbility;
  f[3] = isAttack;
  f[4] = isKill;
  f[5] = hitsLeader;
  f[6] = isCasterLeader;
  f[7] = casterHpRatio;
  f[8] = distToEnemyLeaderNorm;
  f[9] = leaderSafetyDelta;
  f[10] = clamp(enemiesNearDest / 4, 0, 1);
  f[11] = clamp(alliesNearDest / 4, 0, 1);
  f[12] = clamp(distMoved / 4, 0, 1);
  f[13] = c.turnProgress;
  f[14] = c.materialAdvantage;
  f[15] = isAbilityReadyUrgent;
  f[16] = isTargetDazed;
  f[17] = caster && caster.isVeteran ? 1 : 0;
  f[18] = isLowHpTarget;
  f[19] = isCaptureOrFinish;
  f[20] = caster && (caster.isDazed || (caster.dazedFor || 0) > 0) ? 1 : 0;
  f[21] = hasEnemyOnAdjacent;
  return f;
}

/**
 * Blend baseline candidate priors with a linear-softmax policy over the
 * active (or supplied) weights. Returns a new normalized ranked array.
 */
export function blendLearnedPriors(gs, side, ranked, opts = {}) {
  if (!Array.isArray(ranked) || ranked.length <= 1) return ranked;
  const weights = opts.learnedWeights || activeWeights;
  if (!weights || weights.length !== NUM_FEATURES) return ranked;
  const alpha = typeof opts.learnedPriorAlpha === 'number' ? clamp(opts.learnedPriorAlpha, 0, 1) : 0.35;
  if (alpha <= 0) return ranked;

  const ctx = buildPolicyContext(gs, side);
  const feat = new Float32Array(NUM_FEATURES);
  const logits = new Float64Array(ranked.length);
  let maxLogit = -Infinity;

  for (let i = 0; i < ranked.length; i++) {
    const item = ranked[i];
    extractActionFeatures(gs, side, item.action, item.prior || 0, ctx, feat);
    let z = 0;
    for (let j = 0; j < NUM_FEATURES; j++) z += weights[j] * feat[j];
    logits[i] = z;
    if (z > maxLogit) maxLogit = z;
  }

  let expSum = 0;
  for (let i = 0; i < logits.length; i++) {
    const e = Math.exp(logits[i] - maxLogit);
    logits[i] = e;
    expSum += e;
  }
  if (expSum <= 0) return ranked;

  const out = new Array(ranked.length);
  let sum = 0;
  for (let i = 0; i < ranked.length; i++) {
    const learnedP = logits[i] / expSum;
    const baseP = Math.max(0, ranked[i].prior || 0);
    const blended = Math.max(1e-5, (1 - alpha) * baseP + alpha * learnedP);
    out[i] = { ...ranked[i], prior: blended };
    sum += blended;
  }
  if (sum > 0) {
    for (let i = 0; i < out.length; i++) out[i].prior /= sum;
  }
  return out;
}
