// SECTION: STATS & METADATA
export const SOUL_LINKER_STATS = {
  key: "snowSoulLinker",
  name: "Soul Linker",
  stats: { hp: 9, def: 2, strength: 3, range: 1.4, agility: 1.8, control: 0.9 },
  ability: { name: "Fate Link", key: "FateLink" },
  veteranAbility: {
    key: "SoulAnchor",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

// SECTION: ASSET & VALUE CONSTANTS
export const SOUL_LINKER_IMAGE = "units/soulLinker.webp";
export const SOUL_LINKER_VALUE = 700;
export const SOUL_LINKER_PASSIVE_DESCRIPTION =
  'Cold Snap — When the linked enemy dies, Soul Linker heals 2 HP (excess healing becomes a 1-HP Frost Shield).';

// SECTION: FATE LINK VALUES
export const FATE_LINK_VALUES = {
  cooldown: 7,
  range: 3,
  duration: 4
};

// SECTION: LOCAL HELPERS
function getPieceAt(r, c, pieces = []) {
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p && Math.hypot(p.row - r, p.col - c) < 0.7) return p;
  }
  return null;
}

function emit(gs, event) {
  if (!gs.events) gs.events = [];
  gs.events.push(event);
}

// SECTION: FATE LINK ABILITY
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
    let target1 = null;
    if (t.target1) {
      for (let i = 0; i < (gs.pieces || []).length; i++) {
        const pc = (gs.pieces || [])[i];
        if (pc && pc.id === t.target1.id) { target1 = pc; break; }
      }
    }
    if (target1 && target2) {
      const duration = FATE_LINK_VALUES.duration + (Boolean(p.isVeteran || p.isVeteranSoulAnchor) ? 1 : 0);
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
