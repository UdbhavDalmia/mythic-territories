// SECTION: COUNTER-STANCE VALUES
export const COUNTER_STANCE_VALUES = {
  cooldown: 4,
  duration: 999,
  defBoost: 1.5,
  rangedAttackRange: 2.5,
  reflectDamage: 1,
  veteranReflectDamage: 1.5,
  veteranHeal: 1
};

// SECTION: COUNTER-STANCE ABILITY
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
      p.isSteadfast = Boolean(p.hasPermanentSteadfast);
      p.def = Math.max(0, Math.round(((p.def ?? 1.5) - COUNTER_STANCE_VALUES.defBoost) * 10) / 10);
      p.range = 1.5;
      const counterStances = gs.counterStances;
      if (Array.isArray(counterStances)) {
        for (let i = counterStances.length - 1; i >= 0; i--) {
          if (counterStances[i] && counterStances[i].pieceId === p.id) {
            counterStances.splice(i, 1);
            break;
          }
        }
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
      const maxHp = p.maxHp ?? 6.5;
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
