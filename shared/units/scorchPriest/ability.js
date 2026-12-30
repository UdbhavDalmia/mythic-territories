import { insideBoard } from "../../modes/battleConfig.js";
// SECTION: IMPORTS
import { applyAbilityDamage, applyDebuffToPiece, getEffectiveDefenseSafe } from "../../combatHelpers.js";

// SECTION: FIRE STORM VALUES
export const FIRE_STORM_VALUES = {
  cooldown: 6,
  range: 3.2,
  radius: 1.5,
  veteranRadius: 2.0,
  baseDamage: 4,
  defShredAmount: 1,
  defShredDuration: 2,
  hazardDuration: 2
};

// SECTION: FIRE STORM ABILITY
export const FireStormAbility = {
  name: "Fire Storm",
  cooldown: FIRE_STORM_VALUES.cooldown,
  requiresTargeting: true,
  range: FIRE_STORM_VALUES.range,
  targetType: "any",
  canBeBlocked: true,
  effect: (p, t, gs) => {
    const radius =
      p.isVeteran || p.isVeteranHeartOfTheInferno
        ? FIRE_STORM_VALUES.veteranRadius
        : FIRE_STORM_VALUES.radius;
    const radiusSq = radius * radius;
    const tr = t.r;
    const tc = t.c;

    const wildfireBonus = gs?.factionPassives?.ash?.ascension?.wildfire ? 0.5 : 0;

    const pieces = gs.pieces || [];
    const piecesLen = pieces.length;
    gs.debuffs = gs.debuffs || [];

    for (let i = 0; i < piecesLen; i++) {
      const u = pieces[i];
      if (!u || u.team === p.team) continue;
      if (typeof u.currentHp === "number" && u.currentHp <= 0) continue;
      const dx = u.row - tr;
      const dy = u.col - tc;
      if (dx * dx + dy * dy > radiusSq + 0.05) continue;

      const def = getEffectiveDefenseSafe(u, gs);
      const dmg = Math.max(0, FIRE_STORM_VALUES.baseDamage - def) + wildfireBonus;
      applyAbilityDamage(u, dmg, gs);

      if (typeof u.currentHp === "number" && u.currentHp > 0) {
        applyDebuffToPiece(u, p.team, {
          type: "debuffEntry",
          name: "FireStormScorch",
          amount: FIRE_STORM_VALUES.defShredAmount,
          duration: FIRE_STORM_VALUES.defShredDuration
        }, gs);
      }
    }

    const gridR = Math.round(tr);
    const gridC = Math.round(tc);
    if (insideBoard(gs, gridR, gridC)) {
      gs.unstableGrounds = gs.unstableGrounds || [];
      let existingHazard = null;
      for (let i = 0; i < gs.unstableGrounds.length; i++) {
        const ug = gs.unstableGrounds[i];
        if (ug && (ug.row ?? ug.r) === gridR && (ug.col ?? ug.c) === gridC) { existingHazard = ug; break; }
      }
      if (existingHazard) {
        existingHazard.duration = Math.max(existingHazard.duration || 0, FIRE_STORM_VALUES.hazardDuration);
      } else {
        gs.unstableGrounds.push({
          row: gridR,
          col: gridC,
          duration: FIRE_STORM_VALUES.hazardDuration,
          creator: p,
          creatorTeam: p.team
        });
      }
    }
  }
};
