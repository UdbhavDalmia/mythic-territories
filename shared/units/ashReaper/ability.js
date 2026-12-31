// SECTION: IMPORTS
import { applyDebuffToPiece } from "../../combatHelpers.js";
import { getPieceAt } from "../../unitHelpers.js";

// SECTION: THE REAPER'S TOLL VALUES
export const THE_REAPERS_TOLL_VALUES = {
  cooldown: 7,
  range: 3,
  duration: 4,
  baseDefSteal: 1,
  baseAgiSteal: 0.4,
  veteranAgiSteal: 0.6
};

// SECTION: THE REAPER'S TOLL ABILITY
export const TheReapersTollAbility = {
  name: "The Reaper's Toll",
  cooldown: THE_REAPERS_TOLL_VALUES.cooldown,
  requiresTargeting: true,
  range: THE_REAPERS_TOLL_VALUES.range,
  targetType: "enemy",
  canBeBlocked: true,
  effect: (p, t, gs) => {
    const tp = getPieceAt(t.r, t.c, gs.pieces);
    if (!tp) return;
    if (!applyDebuffToPiece(tp, p.team, { type: "debuffEntry", name: "ReapersTollMark", amount: 0, duration: THE_REAPERS_TOLL_VALUES.duration }, gs)) {
      return;
    }
    const baseDefSteal = THE_REAPERS_TOLL_VALUES.baseDefSteal;
    const baseAgiSteal = (p.isVeteran || p.isVeteranRelentlessHarvest)
      ? THE_REAPERS_TOLL_VALUES.veteranAgiSteal
      : THE_REAPERS_TOLL_VALUES.baseAgiSteal;
    const defSteal = Math.min(Math.max(0, tp.def ?? 0), baseDefSteal);
    const agiSteal = Math.round(Math.min(Math.max(0, (tp.agility ?? 1) - 0.1), baseAgiSteal) * 10) / 10;
    gs.TheReapersTolls = gs.TheReapersTolls || [];
    gs.TheReapersTolls.push({
      harvesterId: p.id,
      targetId: tp.id,
      duration: THE_REAPERS_TOLL_VALUES.duration,
      defStolen: defSteal,
      agiStolen: agiSteal
    });
    tp.def = Math.max(0, Math.round(((tp.def ?? 0) - defSteal) * 10) / 10);
    tp.agility = Math.max(0.1, Math.round(((tp.agility ?? 1) - agiSteal) * 10) / 10);
    p.def = Math.round(((p.def ?? 0) + defSteal) * 10) / 10;
    p.agility = Math.round(((p.agility ?? 1) + agiSteal) * 10) / 10;
  }
};
