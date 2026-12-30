import { isQuick } from "../../modes/battleConfig.js";
// SECTION: IMPORTS
import { applyAbilityDamage, getEffectiveDefenseSafe } from "../../combatHelpers.js";

// SECTION: FROST SHOWER VALUES
export const FROST_SHOWER_VALUES = {
  cooldown: 6,
  range: 3.2,
  radius: 1.5,
  veteranRadius: 2.0,
  quickDamage: 3.8,
  baseDamage: 4
};

// SECTION: FROST SHOWER ABILITY
export const FrostShowerAbility = {
  name: "Frost Shower",
  cooldown: FROST_SHOWER_VALUES.cooldown,
  requiresTargeting: true,
  range: FROST_SHOWER_VALUES.range,
  targetType: "any",
  canBeBlocked: true,
  effect: (p, t, gs) => {
    const damage = isQuick(gs) ? FROST_SHOWER_VALUES.quickDamage : FROST_SHOWER_VALUES.baseDamage;
    const radius =
      p.isVeteran || p.isVeteranEyeOfTheBlizzard
        ? FROST_SHOWER_VALUES.veteranRadius
        : FROST_SHOWER_VALUES.radius;
    const radiusSq = radius * radius;
    const tr = t.r;
    const tc = t.c;

    const pieces = gs.pieces;
    const piecesLen = pieces ? pieces.length : 0;
    for (let i = 0; i < piecesLen; i++) {
      const u = pieces[i];
      if (!u || u.team === p.team) continue;
      if (typeof u.currentHp === "number" && u.currentHp <= 0) continue;
      const dx = u.row - tr;
      const dy = u.col - tc;
      if (dx * dx + dy * dy > radiusSq + 0.05) continue;

      const def = getEffectiveDefenseSafe(u, gs);
      const dmg = damage - def;
      applyAbilityDamage(u, dmg > 0 ? dmg : 0, gs);
    }

    const gridR = Math.round(tr);
    const gridC = Math.round(tc);
    const pos = `${gridR},${gridC}`;
    if (gs.snowTerritory && gs.ashTerritory) {
      (p.team === "snow" ? gs.snowTerritory : gs.ashTerritory).add(pos);
      (p.team === "snow" ? gs.ashTerritory : gs.snowTerritory).delete(pos);
    }
    if (gs.territoryCaptureTurn) {
      gs.territoryCaptureTurn[pos] = gs.turnCount;
    }
  }
};
