import { QUICK_LAYOUT, CLASSIC9_LAYOUT } from '../modes/battleConfig.js';
/**
 * shared/ai/evaluate.js
 *
 * Combines buildCtx(gs) + the 8 pure terms + PROFILES into a bounded [-1, 1]
 * evaluation from the perspective of `team` (default `gs.currentTurn`).
 *
 * Exports:
 *   - evaluate(gs, team, profile, opts) -> number in [-1, 1]
 *   - explain(gs, team, profile) -> per-term breakdown object
 */

import { EvaluationBoard } from './compactBoard.js';
import { buildCtx } from './ctx.js';
import { PIECE_TYPES } from '../constants.js';
import { isTerminal } from './engine.js';
import { PROFILES } from './profiles.js';
import { term as leaderPressure } from './terms/leaderPressure.js';
import { term as leaderDanger } from './terms/leaderDanger.js';
import { term as materialEHP } from './terms/materialEHP.js';
import { term as abilityReadiness } from './terms/abilityReadiness.js';
import { term as territory } from './terms/territory.js';
import { term as shrineAscension } from './terms/shrineAscension.js';
import { term as exposure } from './terms/exposure.js';
import { term as formation } from './terms/formation.js';

const TERM_ENTRIES = [
  ['leaderPressure', leaderPressure],
  ['leaderDanger', leaderDanger],
  ['materialEHP', materialEHP],
  ['abilityReadiness', abilityReadiness],
  ['territory', territory],
  ['shrineAscension', shrineAscension],
  ['exposure', exposure],
  ['formation', formation]
];

const rosters = shapes => [shapes.bottomLayout, shapes.topLayout].map(layout => ({
  count: layout.length,
  hp: layout.reduce((hp, [, , key]) => hp + (PIECE_TYPES[key]?.stats?.hp ?? 5), 0)
}));

const CLASSIC9_ROSTERS = rosters(CLASSIC9_LAYOUT);
const QUICK_ROSTERS = rosters(QUICK_LAYOUT);

function remainingMaterial(ctx, team, roster) {
  const indices = ctx.byTeam[team];
  let hp = 0;
  for (const index of indices) hp += ctx.units[index].hp;
  return (Math.min(1, hp / roster.hp) + Math.min(1, indices.length / roster.count)) / 2;
}

const scratchWeights = {
  leaderPressure: 0,
  leaderDanger: 0,
  materialEHP: 0,
  abilityReadiness: 0,
  territory: 0,
  shrineAscension: 0,
  exposure: 0,
  formation: 0
};

function assignWeights(target, base, lpMult, exMult, terMult, shrMult) {
  target.leaderPressure = base.leaderPressure * lpMult;
  target.leaderDanger = base.leaderDanger;
  target.materialEHP = base.materialEHP;
  target.abilityReadiness = base.abilityReadiness;
  target.territory = base.territory * terMult;
  target.shrineAscension = base.shrineAscension * shrMult;
  target.exposure = base.exposure * exMult;
  target.formation = base.formation;
  return target;
}

function weightsFor(ctx, profile, out = null) {
  const weights = profile.weights;
  if (!profile.adaptive) return weights;

  const starting = ctx.quick ? QUICK_ROSTERS : CLASSIC9_ROSTERS;
  const snow = remainingMaterial(ctx, 'snow', starting[0]);
  const ash = remainingMaterial(ctx, 'ash', starting[1]);
  // Use the weaker roster for the phase so a lopsided game also enters cleanup.
  // Both perspectives use the same weights, preserving a zero-sum evaluation.
  const weaker = Math.min(snow, ash);
  const stronger = Math.max(snow, ash);
  const phase = weaker * weaker * (3 - 2 * weaker);
  const imbalance = stronger > 0 ? 1 - weaker / stronger : 0;
  const target = out || { ...weights };
  const phaseBoost = 1 + (1 - phase) * (0.25 + 0.25 * imbalance);
  // Format-specific tuning: Classic 9x9 keeps the calibrated baseline weights
  // (preserving exact parity at phase=1). Quick (8x8) disables shrine overload,
  // ascension, and territory threshold unlocks in shared/logic.js, so zero
  // shrineAscension and trim territory while rewarding pressure and safety.
  if (ctx.quick) {
    return assignWeights(target, weights, 1.12 * phaseBoost, 1.15, phase * 0.35, 0);
  }
  return assignWeights(target, weights, phaseBoost, 1, phase, phase);
}

function resolveProfile(profileOrName) {
  if (profileOrName && typeof profileOrName === 'object' && profileOrName.weights) {
    return profileOrName;
  }
  return PROFILES[profileOrName] || PROFILES.balanced;
}

import { seededRng } from './helpers.js';

function seededNoise(seed) {
  return seededRng(seed ?? 1)() * 2 - 1;
}

function leaderReserve(ctx, side) {
  const leader = ctx.units[ctx.leaders[side]];
  if (!leader) return 0;
  const vulnerability = 1 - Math.min(1, leader.hp / Math.max(1, leader.maxHp));
  return (leader.protected ? 0.11 : leader.saveReady ? 0.075 : 0) * vulnerability;
}

function applyConversionBonus(score, ctx, team, opp, details = null) {
  const reserveDelta = leaderReserve(ctx, team) - leaderReserve(ctx, opp);
  let adjusted = score + reserveDelta;
  let quickDelta = 0;
  // In Quick there is no leader save. An army HP lead can vanish on
  // the very next action. Value the mover's strongest single reply only.
  if (ctx.quick) {
    const own = ctx.units[ctx.leaders[team]];
    const enemy = ctx.units[ctx.leaders[opp]];
    // Prefer preserving leader HP over trading it for non-leader material.
    if (own && enemy) quickDelta += 0.12 * (own.hp / Math.max(1, own.maxHp) - enemy.hp / Math.max(1, enemy.maxHp));
    const victim = ctx.leaders[ctx.side === team ? opp : team];
    const leader = ctx.units[victim];
    if (leader && !leader.protected && (leader.hp <= leader.maxHp * 0.5 || ctx.units.length <= 5)) {
      let danger = 0;
      for (const i of ctx.byTeam[ctx.side]) {
        const u = ctx.units[i];
        if (u.unableToAttack || ctx.dist(i, victim) > u.reach) continue;
        const damage = u.str * 6 / (leader.def + 6) - leader.shieldHp;
        danger = Math.max(danger, Math.min(1, damage / Math.max(0.1, leader.hp)));
      }
      quickDelta += (team === ctx.side ? 1 : -1) * 0.16 * danger * danger;
    }
    adjusted += quickDelta;
  }
  const ahead = adjusted > 0 ? team : opp;
  const behind = adjusted > 0 ? opp : team;
  const target = ctx.units[ctx.leaders[behind]];
  let bonus = 0;
  if (target && !target.protected && Math.abs(adjusted) > 0.08) {
    const targetHpRatio = target.maxHp > 0 ? target.hp / target.maxHp : 1;
    if (ctx.byTeam[behind].length <= 3 || targetHpRatio < 0.55) {
      // Reward bringing up to two finishers into range (coordinated pincer) so
      // a leading side converts advantages instead of shuffling a lone unit.
      // A ready save can punish an exposed leader, especially Death Meteor.
      let best = 0;
      let second = 0;
      for (const i of ctx.byTeam[ahead]) {
        const unit = ctx.units[i];
        if (unit.unableToAttack) continue;
        if (unit.isLeader && target.saveReady && !unit.saveReady && !unit.protected) continue;
        const gap = Math.max(0, ctx.dist(i, ctx.leaders[behind]) - unit.reach);
        const closeness = 1 / (1 + gap);
        if (closeness >= best) {
          second = best;
          best = closeness;
        } else if (closeness > second) {
          second = closeness;
        }
      }
      const pressure = second > 0 ? (0.7 * best + 0.3 * second) : best;
      const cap = target.saveReady ? 0.065 : 0.08;
      bonus = Math.sign(adjusted) * pressure * Math.min(cap, Math.abs(adjusted) * 0.25);
    }
  }
  const total = Math.max(-0.99, Math.min(0.99, adjusted + bonus));
  if (details) {
    details.base = score;
    details.leaderReserve = reserveDelta;
    details.quick = quickDelta;
    details.conversion = bonus;
    details.delta = total - score;
  }
  return total;
}

const scratch = new EvaluationBoard();

export function evaluate(gs, team = gs?.currentTurn || 'snow', profile = 'balanced', opts = null) {
  const term = isTerminal(gs);
  if (term.over) {
    if (!term.winner) return 0;
    return term.winner === team ? 1 : -1;
  }

  const prof = resolveProfile(profile);
  const opp = team === 'snow' ? 'ash' : 'snow';
  const ctx = buildCtx(gs, scratch);
  const w = weightsFor(ctx, prof, scratchWeights);

  let diff = 0;
  for (let i = 0; i < TERM_ENTRIES.length; i++) {
    const [k, fn] = TERM_ENTRIES[i];
    const weight = w[k] || 0;
    if (weight === 0) continue;
    const v = fn(ctx);
    diff += weight * (v[team] - v[opp]);
  }

  const scale = prof.scale > 0 ? prof.scale : 1;
  let score = applyConversionBonus(Math.tanh(diff / scale), ctx, team, opp);

  const noiseAmp = opts && typeof opts.noise === 'number' ? opts.noise : (prof.noise || 0);
  if (noiseAmp > 0) {
    const n = seededNoise(opts?.seed ?? 1) * noiseAmp;
    score += n;
    if (score > 1) score = 1;
    else if (score < -1) score = -1;
  }

  return score;
}

export function explain(gs, team = gs?.currentTurn || 'snow', profile = 'balanced') {
  const term = isTerminal(gs);
  const prof = resolveProfile(profile);
  const scale = prof.scale > 0 ? prof.scale : 1;
  if (term.over) {
    const total = !term.winner ? 0 : (term.winner === team ? 1 : -1);
    return {
      team,
      profile: prof.name || 'custom',
      terminal: true,
      winner: term.winner,
      scale,
      raw: null,
      total,
      adjustments: null,
      terms: {}
    };
  }

  const opp = team === 'snow' ? 'ash' : 'snow';
  const ctx = buildCtx(gs);
  const w = weightsFor(ctx, prof);
  const terms = {};
  let raw = 0;

  for (let i = 0; i < TERM_ENTRIES.length; i++) {
    const [k, fn] = TERM_ENTRIES[i];
    const weight = w[k] || 0;
    const v = fn(ctx);
    const tVal = v[team];
    const oVal = v[opp];
    const diff = tVal - oVal;
    const contribution = weight * diff;
    raw += contribution;
    terms[k] = {
      team: tVal,
      opp: oVal,
      diff,
      weight,
      contribution
    };
  }

  const adjustments = {};
  const total = applyConversionBonus(Math.tanh(raw / scale), ctx, team, opp, adjustments);
  return {
    team,
    profile: prof.name || 'custom',
    terminal: false,
    winner: null,
    scale,
    raw,
    total,
    adjustments,
    terms
  };
}
