import { isQuick } from '../modes/battleConfig.js';
import { getPieceMoveRadius, getPieceAttackRadius } from '../utils.js';

export function saveReady(p, gs) {
  if (isQuick(gs)) return false;
  if (p.key === 'snowFrostLord') return !p.hasHelpFromAboveActive && !(p.helpFromAboveCooldown > 0);
  if (p.key === 'ashAshTyrant') return !p.hasDeathMeteorInvincibility && !(p.deathMeteorCooldown > 0);
  return false;
}

// Approximate incoming pressure while a short-lived shield can still help.
// Keep some value for ranged abilities and deterrence outside attack reach.
export function pillarValue(target, gs, duration = 1) {
  if (duration <= 0 || target.hasDeathMeteorInvincibility) return 0;
  let value = 0;
  for (const e of gs.pieces) {
    if (!e || e.team === target.team || e.currentHp <= 0 || e.isTrapped || e.dazedFor > 0) continue;
    const d = Math.hypot(target.row - e.row, target.col - e.col);
    if (d > 6) continue;
    const move = getPieceMoveRadius(e, gs);
    const reach = Math.max(move, getPieceAttackRadius(e, gs));
    if (!e.stuck && !e.rootedFor && d <= reach + 0.01) return 1;
    if (duration > 1 && d <= reach + move) value = 0.5;
    if (e.ability?.key && !e.ability.cooldown && d <= 4.5) value = Math.max(value, 0.25);
  }
  return value;
}
