import { ABILITIES, hasLineOfSight } from '../constants.js';
import { isQuick } from '../modes/battleConfig.js';
import { getPieceMoveRadius, attackLimit, computeCombatDamage } from '../utils.js';

export function saveReady(p, gs) {
  if (isQuick(gs)) return false;
  if (p.key === 'snowFrostLord') return !p.hasHelpFromAboveActive && !(p.helpFromAboveCooldown > 0);
  if (p.key === 'ashAshTyrant') return !p.hasDeathMeteorInvincibility && !(p.deathMeteorCooldown > 0);
  return false;
}

// Approximate incoming pressure while a short-lived shield can still help.
// Keep some value for ranged abilities and deterrence outside attack reach.
export function pillarValue(target, gs, duration = 1, pressure = null) {
  if (duration <= 0 || target.hasDeathMeteorInvincibility) return 0;
  let otherShield = 0;
  for (const s of gs.shields || []) {
    if (s.pieceId === target.id && s.duration !== 0 && s.name !== 'ObsidianPillarShield') otherShield += s.hp ?? 1;
  }
  let value = 0;
  for (const e of gs.pieces) {
    if (!e || e.team === target.team || e.currentHp <= 0 || e.isTrapped || e.stuck > 0 || e.dazedFor > 0 || (e.isDazed && e.dazedFor === undefined)) continue;
    const d = Math.hypot(target.row - e.row, target.col - e.col);
    if (d > 6) continue;
    const mobile = !e.rootedFor && !e.isRooted;
    const reach = attackLimit(e, gs);
    if (mobile && d <= reach &&
        hasLineOfSight(e.row, e.col, target.row, target.col, gs, {
          ignoredPieceId: e.id, targetPieceId: target.id, booleanOnly: true
        }).hasLos) {
      const incoming = computeCombatDamage(e, target, gs) - otherShield;
      if (incoming > 0) {
        if (!pressure) return 1;
        pressure.damage = Math.max(pressure.damage, incoming);
        value = 1;
      }
    }
    if (mobile && duration > 1 && d > reach && d <= reach + getPieceMoveRadius(e, gs)) value = Math.max(value, 0.5);
    const spell = ABILITIES[e.ability?.key];
    if (spell?.requiresTargeting && !e.ability.cooldown && spell.targetType !== 'friendly' &&
        d <= (spell.range ?? 0) + (spell.radius ?? 0)) value = Math.max(value, 0.25);
  }
  return value;
}
