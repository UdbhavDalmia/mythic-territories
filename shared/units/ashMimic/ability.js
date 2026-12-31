// SECTION: IMPORTS
import { bumpBoardVersion, invalidateStatCache, markVoronoiDirty } from "../../stateCache.js";

// SECTION: SHADOW PROJECTION VALUES
export const SHADOW_PROJECTION_VALUES = {
  cooldown: 4,
  range: 1.5,
  duration: 3,
  veteranDuration: 4,
  cloneHp: 3,
  cloneDef: 1,
  veteranCloneHp: 4,
  veteranCloneDef: 1.5,
  backfireDamage: 1.0,
  veteranBackfireDamage: 1.5,
  tagBurnDamage: 0.5,
  veteranTagBurnDamage: 1.0
};

// SECTION: SHADOW PROJECTION ABILITY
export const ShadowProjectionAbility = {
  name: "Shadow Projection",
  cooldown: SHADOW_PROJECTION_VALUES.cooldown,
  requiresTargeting: true,
  range: SHADOW_PROJECTION_VALUES.range,
  targetType: "empty",
  canBeBlocked: false,
  effect: (p, t, gs, createPieceFn) => {
    const isVet = Boolean(p.isVeteran || p.isVeteranDoubleVision);
    const hp = isVet ? SHADOW_PROJECTION_VALUES.veteranCloneHp : SHADOW_PROJECTION_VALUES.cloneHp;
    const def = isVet ? SHADOW_PROJECTION_VALUES.veteranCloneDef : SHADOW_PROJECTION_VALUES.cloneDef;
    const duration = isVet ? SHADOW_PROJECTION_VALUES.veteranDuration : SHADOW_PROJECTION_VALUES.duration;
    const backfireDamage = isVet ? SHADOW_PROJECTION_VALUES.veteranBackfireDamage : SHADOW_PROJECTION_VALUES.backfireDamage;

    const clone = createPieceFn
      ? createPieceFn(t.r, t.c, "ashAshClone", p.team)
      : {
          id: (() => {
            gs._cloneSeq = (gs._cloneSeq || 0) + 1;
            return `clone_${p.id}_${gs._cloneSeq}`;
          })(),
          key: "ashAshClone",
          name: "Ash Clone",
          team: p.team,
          row: t.r,
          col: t.c,
          strength: 0,
          range: 0,
          agility: 1.5,
          control: 0
        };

    clone.currentHp = hp;
    clone.maxHp = hp;
    clone.def = def;
    clone.isClone = true;
    clone.cloneTurns = duration;
    clone.cloneOwnerId = p.id;
    clone.backfireDamage = backfireDamage;
    clone.tagBurnDamage = isVet ? SHADOW_PROJECTION_VALUES.veteranTagBurnDamage : SHADOW_PROJECTION_VALUES.tagBurnDamage;

    gs.pieces = gs.pieces || [];
    gs.pieces.push(clone);
    bumpBoardVersion(gs);
    invalidateStatCache(gs);
    markVoronoiDirty(gs);
    return clone;
  }
};
