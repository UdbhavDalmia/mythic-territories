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
import { PIECE_TYPES, SHAPES } from '../constants.js';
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

const STARTING_ROSTERS = rosters(SHAPES);
const CLASSIC9_ROSTERS = rosters(CLASSIC9_LAYOUT);
const QUICK_ROSTERS = rosters(QUICK_LAYOUT);

function remainingMaterial(ctx, team, roster) {
  const indices = ctx.byTeam[team];
  let hp = 0;
  for (const index of indices) hp += ctx.units[index].hp;
  return (Math.min(1, hp / roster.hp) + Math.min(1, indices.length / roster.count)) / 2;
}

function weightsFor(ctx, profile) {
  const weights = profile.weights;
  if (!profile.adaptive) return weights;

  const starting = ctx.quick ? QUICK_ROSTERS : ctx.rows === 9 ? CLASSIC9_ROSTERS : STARTING_ROSTERS;
  const snow = remainingMaterial(ctx, 'snow', starting[0]);
  const ash = remainingMaterial(ctx, 'ash', starting[1]);
  // Use the weaker roster for the phase so a lopsided game also enters cleanup.
  // Both perspectives use the same weights, preserving a zero-sum evaluation.
  const weaker = Math.min(snow, ash);
  const stronger = Math.max(snow, ash);
  const phase = weaker * weaker * (3 - 2 * weaker);
  const imbalance = stronger > 0 ? 1 - weaker / stronger : 0;
  return {
    ...weights,
    territory: weights.territory * phase,
    shrineAscension: weights.shrineAscension * phase,
    leaderPressure: weights.leaderPressure * (1 + (1 - phase) * (0.25 + 0.25 * imbalance))
  };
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

function applyConversionBonus(score, ctx, team, opp) {
  const adjusted = score + leaderReserve(ctx, team) - leaderReserve(ctx, opp);
  const ahead = adjusted > 0 ? team : opp;
  const behind = adjusted > 0 ? opp : team;
  const target = ctx.units[ctx.leaders[behind]];
  let bonus = 0;
  if (target && !target.protected && ctx.byTeam[behind].length <= 3 && Math.abs(adjusted) > 0.08) {
    // Reward bringing a finisher into range. A ready save can punish
    // an exposed leader, especially inside Death Meteor's blast radius.
    let best = 0;
    for (const i of ctx.byTeam[ahead]) {
      const unit = ctx.units[i];
      if (unit.isLeader && target.saveReady && !unit.saveReady && !unit.protected) continue;
      const gap = Math.max(0, ctx.dist(i, ctx.leaders[behind]) - unit.reach);
      best = Math.max(best, 1 / (1 + gap));
    }
    bonus = Math.sign(adjusted) * best * Math.min(0.065, Math.abs(adjusted) * 0.25);
  }
  return Math.max(-0.99, Math.min(0.99, adjusted + bonus));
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
  const w = weightsFor(ctx, prof);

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

  return {
    team,
    profile: prof.name || 'custom',
    terminal: false,
    winner: null,
    scale,
    raw,
    total: applyConversionBonus(Math.tanh(raw / scale), ctx, team, opp),
    terms
  };
}
