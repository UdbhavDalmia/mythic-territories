// SECTION: IMPORTS
import { applyAbilityDamage, getEffectiveStrengthSafe } from "../../combatHelpers.js";
import { getPieceAt } from "../../unitHelpers.js";

// SECTION: SHATTERSTRIKE VALUES
export const SHATTERSTRIKE_VALUES = {
  cooldown: 5,
  range: 1.5,
  strSteal: 0.5,
  duration: 2,
  veteranBonusDamage: 1
};

// SECTION: SHATTERSTRIKE ABILITY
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
    const { actualDmg } = applyAbilityDamage(enemy, dmg, gs);
    if (actualDmg <= 0) return;
    if (typeof enemy.currentHp === "number" && enemy.currentHp <= 0) return;

    const steal = SHATTERSTRIKE_VALUES.strSteal;
    const enemyStr = enemy.strength ?? 1;
    const nextEnemyStr = Math.max(0.5, Math.round((enemyStr - steal) * 10) / 10);
    const targetLoss = Math.round((enemyStr - nextEnemyStr) * 10) / 10;
    if (targetLoss <= 0) return;
    enemy.strength = nextEnemyStr;
    p.strength = Math.round(((p.strength ?? 2.5) + targetLoss) * 10) / 10;

    gs.shatterstrikeSteals = gs.shatterstrikeSteals || [];
    gs.shatterstrikeSteals.push({
      casterId: p.id,
      targetId: enemy.id,
      amount: targetLoss,
      casterGain: targetLoss,
      targetLoss,
      ownerTeam: p.team,
      duration: SHATTERSTRIKE_VALUES.duration
    });
  }
};
