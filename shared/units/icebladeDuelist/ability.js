/**
 * Iceblade Duelist Abilities
 * - Active: Shatterstrike (Ignores 100% Defence, deals Strength damage, steals 0.5 Strength for 2 turns)
 */

import { applyAbilityDamage, getEffectiveStrengthSafe } from "../../combatHelpers.js";

export const SHATTERSTRIKE_VALUES = {
  cooldown: 5,
  range: 1.5,
  strSteal: 0.5,
  duration: 2,
  veteranBonusDamage: 1
};

function getPieceAt(r, c, pieces = []) {
  return pieces.find((p) => Math.hypot(p.row - r, p.col - c) < 0.7) || null;
}

/**
 * Active Ability: Shatterstrike
 * Strikes an adjacent enemy using Iceblade Duelist's effective Strength ignoring 100% of enemy Defence,
 * (+1 bonus damage when Veteran: Winter's Edge) and steals 0.5 Strength from the target for 2 turns.
 */
export const ShatterstrikeAbility = {
  name: "Shatterstrike",
  cooldown: SHATTERSTRIKE_VALUES.cooldown,
  requiresTargeting: true,
  range: SHATTERSTRIKE_VALUES.range,
  targetType: "enemy",
  canBeBlocked: true,
  effect: (p, t, gs) => {
    const enemy = getPieceAt(t.r, t.c, gs.pieces);
    if (!enemy || enemy.team === p.team) return;

    const isVeteran = Boolean(p.isVeteran || p.isVeteranWintersEdge);
    const vetBonus = isVeteran ? SHATTERSTRIKE_VALUES.veteranBonusDamage : 0;
    const baseStr = getEffectiveStrengthSafe(p, gs, enemy);
    const dmg = Math.round((baseStr + vetBonus) * 10) / 10;
    applyAbilityDamage(enemy, dmg, gs, { sourcePiece: p });

    // Steal 0.5 Strength for 2 turns (record exact delta for reversible upkeep)
    const steal = SHATTERSTRIKE_VALUES.strSteal;
    const enemyStr = enemy.strength ?? 1;
    const nextEnemyStr = Math.max(0.5, Math.round((enemyStr - steal) * 10) / 10);
    const targetLoss = Math.round((enemyStr - nextEnemyStr) * 10) / 10;
    enemy.strength = nextEnemyStr;
    p.strength = Math.round(((p.strength ?? 2.5) + steal) * 10) / 10;

    gs.shatterstrikeSteals = gs.shatterstrikeSteals || [];
    gs.shatterstrikeSteals.push({
      casterId: p.id,
      targetId: enemy.id,
      amount: steal,
      casterGain: steal,
      targetLoss,
      ownerTeam: p.team,
      duration: SHATTERSTRIKE_VALUES.duration
    });
  }
};
