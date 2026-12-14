/**
 * Iceblade Duelist Abilities
 * - Active: Shatterstrike (Ignores 100% Defence, deals Strength damage, steals 0.5 Strength for 2 turns)
 */

export const SHATTERSTRIKE_VALUES = {
  cooldown: 5,
  range: 1.5,
  strSteal: 0.5,
  duration: 2
};

function getPieceAt(r, c, pieces = []) {
  return pieces.find((p) => Math.hypot(p.row - r, p.col - c) < 0.7) || null;
}

/**
 * Active Ability: Shatterstrike
 * Strikes an adjacent enemy using Iceblade Duelist's Strength ignoring 100% of enemy Defence,
 * and steals 0.5 Strength from the target for 2 turns.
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

    const dmg = p.strength ?? 2.5;
    const baseHp = enemy.currentHp ?? enemy.maxHp ?? 7;
    enemy.currentHp = Math.max(0, Math.round((baseHp - dmg) * 10) / 10);

    // Steal 0.5 Strength for 2 turns
    const steal = SHATTERSTRIKE_VALUES.strSteal;
    const enemyStr = enemy.strength ?? 1;
    enemy.strength = Math.max(0.5, Math.round((enemyStr - steal) * 10) / 10);
    p.strength = Math.round(((p.strength ?? 2.5) + steal) * 10) / 10;

    gs.shatterstrikeSteals = gs.shatterstrikeSteals || [];
    gs.shatterstrikeSteals.push({
      casterId: p.id,
      targetId: enemy.id,
      amount: steal,
      duration: SHATTERSTRIKE_VALUES.duration
    });
  }
};
