// SECTION: IMPORTS
import { applyAbilityDamage, getEffectiveDefenseSafe } from "../../combatHelpers.js";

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
        let existing = null;
        for (let j = 0; j < gs.debuffs.length; j++) {
          const d = gs.debuffs[j];
          if (d && d.pieceId === u.id && d.name === "FireStormScorch") { existing = d; break; }
        }
        if (existing) {
          existing.duration = Math.max(existing.duration || 0, FIRE_STORM_VALUES.defShredDuration);
        } else {
          gs.debuffs.push({
            pieceId: u.id,
            name: "FireStormScorch",
            amount: FIRE_STORM_VALUES.defShredAmount,
            duration: FIRE_STORM_VALUES.defShredDuration,
            casterTeam: p.team
          });
        }
      }
    }

    const gridR = Math.round(tr);
    const gridC = Math.round(tc);
    if (gridR >= 0 && gridR < 10 && gridC >= 0 && gridC < 10) {
      gs.unstableGrounds = gs.unstableGrounds || [];
      let existingHazard = null;
      for (let i = 0; i < gs.unstableGrounds.length; i++) {
        const ug = gs.unstableGrounds[i];
        if (ug && ug.r === gridR && ug.c === gridC) { existingHazard = ug; break; }
      }
      if (existingHazard) {
        existingHazard.duration = Math.max(existingHazard.duration || 0, FIRE_STORM_VALUES.hazardDuration);
      } else {
        gs.unstableGrounds.push({
          r: gridR,
          c: gridC,
          duration: FIRE_STORM_VALUES.hazardDuration,
          team: p.team
        });
      }
    }
  }
};
