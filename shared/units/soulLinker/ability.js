// SECTION: IMPORTS
import { invalidateStatCache, markVoronoiDirty } from "../../stateCache.js";
import { emitEvent, getPieceAt, isAlivePiece } from "../../unitHelpers.js";

// SECTION: FATE LINK VALUES
export const FATE_LINK_VALUES = {
  cooldown: 7,
  range: 3,
  duration: 4,
  veteranDurationBonus: 1
};

// SECTION: FATE LINK ABILITY
export const FateLinkAbility = {
  name: "Fate Link",
  cooldown: FATE_LINK_VALUES.cooldown,
  requiresTargeting: true,
  range: FATE_LINK_VALUES.range,
  targetType: "special",
  specialTargeting: (p, t, gs) => {
    const tp = getPieceAt(t.r, t.c, gs.pieces);
    if (!tp || tp.id === p.id || !isAlivePiece(tp)) return false;
    if (gs.abilityContext && gs.abilityContext.abilityKey === 'FateLink' && gs.abilityContext.step === 1) {
      return true;
    }
    return tp.team !== p.team;
  },
  effect: (p, t, gs) => {
    const target2 = getPieceAt(t.r, t.c, gs.pieces);
    let target1 = null;
    if (t.target1) {
      for (let i = 0; i < (gs.pieces || []).length; i++) {
        const pc = (gs.pieces || [])[i];
        if (pc && pc.id === t.target1.id) { target1 = pc; break; }
      }
    }
    if (!target1 || !target2 || target1.id === target2.id || !isAlivePiece(target1) || !isAlivePiece(target2)) return;
    const duration = FATE_LINK_VALUES.duration + (p.isVeteran || p.isVeteranSoulAnchor ? FATE_LINK_VALUES.veteranDurationBonus : 0);
    gs.fateLinks = gs.fateLinks || [];
    gs.fateLinks.push({
      casterId: p.id,
      sourceId: target1.id,
      targetId: target2.id,
      duration
    });
    invalidateStatCache(gs);
    markVoronoiDirty(gs);
    emitEvent(gs, { type: "ANIMATION", name: "FateLinkCast", pieceId: p.id, casterId: p.id, sourceId: target1.id, targetId: target2.id });
  }
};
