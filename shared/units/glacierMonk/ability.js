/**
 * Glacier Monk Abilities
 * - Active: Counter-Stance (Toggleable infinite levitate: cannot move, +2 Def & Steadfast, reflects damage + Daze)
 */

export const COUNTER_STANCE_VALUES = {
  cooldown: 4,
  duration: 999,
  defBoost: 2,
  rangedAttackRange: 2.5,
  reflectDamage: 1.5,
  veteranReflectDamage: 2,
  veteranHeal: 1.5
};

/**
 * Active Ability: Counter-Stance
 * Toggles infinite levitation (cannot move), gaining +2 Defence and Steadfast.
 * Any enemy attacking Glacier Monk takes 1.5 (2 if Veteran) unavoidable reflected damage
 * and is Dazed for 1 turn. Veteran also heals 1.5 HP on activation.
 * Cast again to exit Counter-Stance and regain movement.
 */
export const CounterStanceAbility = {
  name: "Counter-Stance",
  cooldown: COUNTER_STANCE_VALUES.cooldown,
  requiresTargeting: false,
  range: 0,
  targetType: "self",
  canBeBlocked: false,
  effect: (p, _t, gs) => {
    if (p.isCounterStance) {
      p.isCounterStance = false;
      p.counterStanceTurns = 0;
      const hasHardenedIce = (gs?.debuffs || []).some(
        (d) => d && d.pieceId === p.id && d.name === "HardenedIce" && d.duration > 0
      );
      p.isSteadfast = Boolean(p.hasPermanentSteadfast || hasHardenedIce);
      p.def = Math.max(0, Math.round(((p.def ?? 1.5) - COUNTER_STANCE_VALUES.defBoost) * 10) / 10);
      p.range = 1.5;
      if (Array.isArray(gs.counterStances)) {
        gs.counterStances = gs.counterStances.filter((cs) => cs.pieceId !== p.id);
      }
      return;
    }

    const isVet = Boolean(p.isVeteran || p.isVeteranEnlightenedFocus);
    p.isCounterStance = true;
    p.counterStanceTurns = COUNTER_STANCE_VALUES.duration;
    p.counterStanceHit = false;
    p.isSteadfast = true;
    p.def = Math.round(((p.def ?? 1.5) + COUNTER_STANCE_VALUES.defBoost) * 10) / 10;
    p.range = COUNTER_STANCE_VALUES.rangedAttackRange;

    if (isVet) {
      const maxHp = p.maxHp ?? 7;
      p.currentHp = Math.min(maxHp, Math.round(((p.currentHp ?? maxHp) + COUNTER_STANCE_VALUES.veteranHeal) * 10) / 10);
    }

    gs.counterStances = gs.counterStances || [];
    gs.counterStances.push({
      pieceId: p.id,
      duration: COUNTER_STANCE_VALUES.duration,
      defBoost: COUNTER_STANCE_VALUES.defBoost,
      reflectDamage: isVet ? COUNTER_STANCE_VALUES.veteranReflectDamage : COUNTER_STANCE_VALUES.reflectDamage
    });
  }
};
