/**
 * Soul Linker Abilities
 * - Active: Fate Link (Two-target soul tether)
 */

export const FATE_LINK_VALUES = {
  cooldown: 7,
  range: 3,
  duration: 4
};

function getPieceAt(r, c, pieces = []) {
  return pieces.find(p => Math.hypot(p.row - r, p.col - c) < 0.7) || null;
}

function emit(gs, event) {
  if (!gs.events) gs.events = [];
  gs.events.push(event);
}

/**
 * Active Ability: Fate Link
 */
export const FateLinkAbility = {
  name: "Fate Link",
  cooldown: FATE_LINK_VALUES.cooldown,
  requiresTargeting: true,
  range: FATE_LINK_VALUES.range,
  targetType: "special",
  specialTargeting: (p, t, gs) => {
    const tp = getPieceAt(t.r, t.c, gs.pieces);
    if (!tp || tp.id === p.id) return false;
    if (gs.abilityContext && gs.abilityContext.abilityKey === 'FateLink' && gs.abilityContext.step === 1) {
      return true;
    }
    return tp.team !== p.team;
  },
  effect: (p, t, gs) => {
    const target2 = getPieceAt(t.r, t.c, gs.pieces);
    const target1 = t.target1 ? gs.pieces.find(pc => pc.id === t.target1.id) : null;
    if (target1 && target2) {
      const duration = FATE_LINK_VALUES.duration + (p?.isVeteran || p?.isVeteranSoulAnchor ? 1 : 0);
      gs.fateLinks = gs.fateLinks || [];
      gs.fateLinks.push({
        casterId: p.id,
        sourceId: target1.id,
        targetId: target2.id,
        duration
      });
      emit(gs, { type: "ANIMATION", name: "FateLinkCast", pieceId: p.id, casterId: p.id, sourceId: target1.id, targetId: target2.id });
    }
  }
};
