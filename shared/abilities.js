/**
 * Master Ability Registry
 * Contains targeting logic and state-mutation execution effects for all active abilities.
 */
import {
  CANVAS_SIZE,
  CELL_SIZE,
  COLS,
  ROWS,
  PIECE_TYPES,
  TEAM_PIECES,
  cellIntersectsCircle,
  cellIntersectsSector,
  getPieceAt,
  inBounds,
  emit,
  applyDebuff
} from './constants.js';
import { applyDebuffToPiece } from './combatHelpers.js';

import { 
  FrostfallBlessingAbility, 
  FROSTFALL_BLESSING_VALUES, 
  HELP_FROM_ABOVE_VALUES 
} from './units/frostLord/index.js';
import { 
  ReignOfFireAbility,
  REIGN_OF_FIRE_VALUES 
} from './units/ashTyrant/index.js';
import { 
  GlacialFractureAbility,
  GLACIAL_FRACTURE_VALUES, 
  WISP_ENHANCEMENT_VALUES 
} from './units/glacialMage/index.js';
import { 
  FateLinkAbility,
  FATE_LINK_VALUES 
} from './units/soulLinker/index.js';
import { 
  ObsidianPillarAbility,
  OBSIDIAN_PILLAR_VALUES 
} from './units/magmaShaper/index.js';
import { 
  TheReapersTollAbility,
  THE_REAPERS_TOLL_VALUES 
} from './units/ashReaper/index.js';
import { 
  A_COLD_FAREWELL_VALUES, 
  SUMMON_ICE_WISP_VALUES 
} from './units/iceWisp/index.js';

export const ABILITY_VALUES = {
  ChillingAura: { cooldown: 4, duration: 3, powerDebuff: 1 },
  FrenziedDash: { range: 2, cooldown: 3 },
  FrigidPath: { range: 4, cooldown: 5, duration: 4 },
  FrostArmor: { duration: 3, cooldown: 4, powerBoost: 1 },
  GlacialWall: { cooldown: 6, duration: 6 },
  Hamstring: { range: 1, duration: 2, cooldown: 3 },
  HoarfrostArmaments: { duration: 4, powerBoost: 1 },
  HuntersRage: { duration: 3, cooldown: 4, powerBoost: 1 },
  InnerFurnace: { duration: 4, powerBoost: 1 },
  KindleArmor: { range: 1, duration: 3, cooldown: 3, powerBoost: 1 },
  LavaGlob: { cooldown: 10, range: 4, damage: 1, maxTargetPower: 2 },
  ObsidianPillar: OBSIDIAN_PILLAR_VALUES,
  MarkOfCinder: { cooldown: 4, range: 2, duration: 3, powerDebuff: 1 },
  PowerInfusion: { powerBoost: 4, duration: 5 },
  Pummel: { range: 1, cooldown: 3 },
  ScorchedRetreat: { range: 1, cooldown: 3 },
  SetSnare: { range: 2, cooldown: 4, duration: 3 },
  Shrine: { powerBoost: 1, overloadCharges: 2 },
  GlacialFracture: GLACIAL_FRACTURE_VALUES,
  AColdFarewell: A_COLD_FAREWELL_VALUES,
  SummonIceWisp: SUMMON_ICE_WISP_VALUES,
  UnstableGround: { cooldown: 4, range: 4, duration: 3, damage: 1 },
  FrostStomp: { cooldown: 3, duration: 1 },
  HardenedIce: { cooldown: 5, duration: 4 },
  GlacialBeacon: { cooldown: 4, range: 3, duration: 2 },
  FrostbiteCurse: { cooldown: 4, range: 2, duration: 2, powerDebuff: 1 },
  DistractingRoar: { cooldown: 2, range: 1, duration: 2, powerDebuff: 1 },
  IcyShift: { cooldown: 5, range: 2, duration: 2 },
  BlazeLunge: { cooldown: 4, range: 2 },
  VolatileCinder: { cooldown: 4, range: 3, damage: 1 },
  SoulfireBurst: { cooldown: 6, range: 3, damage: 1 },
  TacticalSwapAsh: { cooldown: 4, range: 2, duration: 2 },
  CinderSurge: { cooldown: 4, range: 1 },
  WispEnhancement: WISP_ENHANCEMENT_VALUES,
  GlacialFortress: { cooldown: 8, duration: 3 },
  VolatileForge: { places: 2 },
  MagmaAnchor: { powerBoost: 1 },
  SpikeRain: { cooldown: 11, duration: 5, range: 2.5, radius: 2, damage: 2, heal: 1 },
  HelpFromAbove: HELP_FROM_ABOVE_VALUES,
  FateLink: FATE_LINK_VALUES,
  TheReapersToll: THE_REAPERS_TOLL_VALUES,
  ReignOfFire: REIGN_OF_FIRE_VALUES,
  FrostfallBlessing: FROSTFALL_BLESSING_VALUES
};

const glacialWallTargeting = (p, t, gs) => {
  if (!inBounds(t.r, t.c)) return false;
  return (
    Math.max(Math.abs(p.row - t.r), Math.abs(p.col - t.c)) === 1 &&
    !getPieceAt(t.r, t.c, gs.pieces) &&
    !(gs.voidSquares || []).some((v) => v.row === t.r && v.col === t.c) &&
    !(gs.glacialWalls || []).some((w) => w.row === t.r && w.col === t.c)
  );
};

const unstableGroundEffect = (p, t, gs) => {
  gs.unstableGrounds.push({
    row: t.r,
    col: t.c,
    duration: ABILITY_VALUES.UnstableGround.duration,
    creator: p
  });
  if (!p.ability?.isVeteranForge) return;
  let placedCount = 0;
  for (const [dr, dc] of [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1]
  ]) {
    if (placedCount >= ABILITY_VALUES.VolatileForge.places - 1) break;
    const r2 = t.r + dr,
      c2 = t.c + dc;
    if (
      inBounds(r2, c2) &&
      !getPieceAt(r2, c2, gs.pieces) &&
      !gs.unstableGrounds.some((g) => g.row === r2 && g.col === c2) &&
      !gs.glacialWalls.some((w) => w.row === r2 && w.col === c2) &&
      !(gs.voidSquares || []).some((v) => v.row === r2 && v.col === c2)
    ) {
      gs.unstableGrounds.push({
        row: r2,
        col: c2,
        duration: ABILITY_VALUES.UnstableGround.duration,
        creator: p
      });
      placedCount++;
    }
  }
};

/* ==========================================================================
   SECTION 5: ABILITY REGISTRY
   The master list of all active abilities. Contains targeting logic and 
   the state-mutation effects applied when an ability is triggered.
   ========================================================================== */
export const ABILITIES = {
  SpikeRain: {
    name: "Spike Rain",
    cooldown: ABILITY_VALUES.SpikeRain.cooldown,
    range: ABILITY_VALUES.SpikeRain.range,
    targetType: "any",
    requiresTargeting: true,
    effect: (p, t, gs) => {
      if (!gs.spikeRains) gs.spikeRains = [];
      gs.spikeRains.push({
        creatorId: p.id,
        team: p.team,
        r: t.r,
        c: t.c,
        duration: ABILITY_VALUES.SpikeRain.duration,
        radius: ABILITY_VALUES.SpikeRain.radius,
        damage: ABILITY_VALUES.SpikeRain.damage,
        heal: ABILITY_VALUES.SpikeRain.heal
      });
    }
  },
  ChillingAura: {
    name: "Chilling Aura",
    cooldown: ABILITY_VALUES.ChillingAura.cooldown,
    requiresTargeting: false,
    effect: (p) => {
      p.ability.active = true;
      p.ability.duration = ABILITY_VALUES.ChillingAura.duration;
    }
  },
  FrenziedDash: {
    name: "Frenzied Dash",
    cooldown: ABILITY_VALUES.FrenziedDash.cooldown,
    range: ABILITY_VALUES.FrenziedDash.range,
    targetType: "special",
    requiresTargeting: true,
    specialTargeting: (p, t, gs) => {
      const dr = t.r - p.row,
        dc = t.c - p.col;
      if (getPieceAt(t.r, t.c, gs.pieces)) return false;
      const isRampage =
        p.key === TEAM_PIECES.ash.Warrior &&
        gs.factionPassives.ash.ascension.Rampage;
      if (
        (Math.abs(dr) === 2 && dc === 0) ||
        (Math.abs(dc) === 2 && dr === 0)
      ) {
        const midP = getPieceAt(p.row + dr / 2, p.col + dc / 2, gs.pieces);
        return (
          (isRampage ? !midP || midP.team === p.team : !midP) &&
          !gs.glacialWalls.some(
            (w) => w.row === p.row + dr / 2 && w.col === p.col + dc / 2
          )
        );
      }
      return false;
    },
    effect: (p, t, gs) => {
      p.row = t.r;
      p.col = t.c;
      const pos = `${t.r},${t.c}`;
      (p.team === "snow" ? gs.snowTerritory : gs.ashTerritory).add(pos);
      (p.team === "snow" ? gs.ashTerritory : gs.snowTerritory).delete(pos);
      gs.territoryCaptureTurn[pos] = gs.turnCount;
    }
  },
  FrigidPath: {
    name: "Frigid Path",
    cooldown: ABILITY_VALUES.FrigidPath.cooldown,
    range: ABILITY_VALUES.FrigidPath.range,
    targetType: "empty",
    canBeBlocked: false,
    requiresTargeting: true,
    effect: (p, t, gs) => {
      [
        { r: t.r, c: t.c - 1 },
        { r: t.r, c: t.c },
        { r: t.r, c: t.c + 1 }
      ].forEach((target) => {
        if (
          inBounds(target.r, target.c) &&
          !getPieceAt(target.r, target.c, gs.pieces) &&
          !gs.glacialWalls.some(
            (w) => w.row === target.r && w.col === target.c
          ) &&
          !(gs.voidSquares || []).some(
            (v) => v.row === target.r && v.col === target.c
          )
        ) {
          // Place icy ground but DO NOT claim it into snow territory here — ice is a temporary special terrain only
          gs.specialTerrains.push({
            row: target.r,
            col: target.c,
            type: "icyGround",
            duration:
              (ABILITY_VALUES.FrigidPath &&
                ABILITY_VALUES.FrigidPath.duration) ||
              3,
            age: 0
          });
        }
      });
    }
  },
  FrostArmor: {
    name: "Frost Armor",
    cooldown: ABILITY_VALUES.FrostArmor.cooldown,
    requiresTargeting: false,
    effect: (p, t, gs) =>
      gs.temporaryBoosts.push({
        pieceId: p.id,
        amount: ABILITY_VALUES.FrostArmor.powerBoost,
        duration: ABILITY_VALUES.FrostArmor.duration,
        name: "FrostArmor"
      })
  },
  GlacialWall: {
    name: "Glacial Wall",
    cooldown: ABILITY_VALUES.GlacialWall.cooldown,
    range: 1.5,
    requiresTargeting: true,
    targetType: "special",
    specialTargeting: glacialWallTargeting,
    effect: (p, t, gs) => {
      if (t)
        gs.glacialWalls.push({
          row: t.r,
          col: t.c,
          duration: ABILITY_VALUES.GlacialWall.duration
        });
    }
  },
  Hamstring: {
    name: "Hamstring",
    cooldown: ABILITY_VALUES.Hamstring.cooldown,
    range: ABILITY_VALUES.Hamstring.range,
    targetType: "enemy",
    canBeBlocked: true,
    requiresTargeting: true,
    effect: (p, t, gs) => {
      const tp = getPieceAt(t.r, t.c, gs.pieces);
      if (tp)
        applyDebuffToPiece(tp, p.team, {
          type: "debuffEntry",
          amount: 0,
          duration: ABILITY_VALUES.Hamstring.duration,
          name: "Hamstrung"
        }, gs);
    }
  },
  HuntersRage: {
    name: "Hunter's Rage",
    cooldown: ABILITY_VALUES.HuntersRage.cooldown,
    requiresTargeting: false,
    effect: (p, t, gs) =>
      gs.temporaryBoosts.push({
        pieceId: p.id,
        amount: ABILITY_VALUES.HuntersRage.powerBoost,
        duration: ABILITY_VALUES.HuntersRage.duration,
        name: "HuntersRage"
      })
  },
  KindleArmor: {
    name: "Kindle Armor",
    cooldown: ABILITY_VALUES.KindleArmor.cooldown,
    range: ABILITY_VALUES.KindleArmor.range,
    targetType: "friendly",
    canBeBlocked: false,
    requiresTargeting: true,
    effect: (p, t, gs) => {
      const tp = getPieceAt(t.r, t.c, gs.pieces);
      if (tp)
        gs.temporaryBoosts.push({
          pieceId: tp.id,
          amount: ABILITY_VALUES.KindleArmor.powerBoost,
          duration: ABILITY_VALUES.KindleArmor.duration,
          name: "KindleArmor"
        });
    }
  },
  LavaGlob: {
    name: "Lava Glob",
    cooldown: ABILITY_VALUES.LavaGlob.cooldown,
    range: ABILITY_VALUES.LavaGlob.range,
    targetType: "special",
    canBeBlocked: true,
    requiresTargeting: true,
    specialTargeting: (p, t, gs) => {
      const tp = getPieceAt(t.r, t.c, gs.pieces);
      if (!tp || tp.team === p.team) return false;
      return (
        gs.markedPieces.some((m) => m.targetId === tp.id) ||
        PIECE_TYPES[tp.key]?.power <=
        (gs.factionPassives.ash.ascension.lavaGlobPower ||
          ABILITY_VALUES.LavaGlob.maxTargetPower)
      );
    },
    effect: (p, t, gs) => {
      const tp = getPieceAt(t.r, t.c, gs.pieces);
      if (tp) {
        const dmg = ABILITY_VALUES.LavaGlob.damage;
        tp.power = Math.max(0, tp.power - dmg);
        if (typeof tp.currentHp === "number") {
          if (!(tp.key === 'snowFrostLord' && tp.hasHelpFromAboveActive)) {
            tp.currentHp = Math.max(0, Math.round((tp.currentHp - dmg) * 10) / 10);
          }
        }
      }
    }
  },
  ObsidianPillar: ObsidianPillarAbility,
  MarkOfCinder: {
    name: "Mark of Cinder",
    cooldown: ABILITY_VALUES.MarkOfCinder.cooldown,
    range: ABILITY_VALUES.MarkOfCinder.range,
    targetType: "enemy",
    canBeBlocked: true,
    requiresTargeting: true,
    effect: (p, t, gs) => {
      const tp = getPieceAt(t.r, t.c, gs.pieces);
      if (!tp) return;
      if (p.isElementalHarmony) {
        const dmg = ABILITY_VALUES.LavaGlob.damage;
        tp.power = Math.max(0, tp.power - dmg);
        if (typeof tp.currentHp === "number") {
          if (!(tp.key === 'snowFrostLord' && tp.hasHelpFromAboveActive)) {
            tp.currentHp = Math.max(0, Math.round((tp.currentHp - dmg) * 10) / 10);
          }
        }
      }
      applyDebuffToPiece(tp, p.team, {
        type: "marked",
        duration: ABILITY_VALUES.MarkOfCinder.duration
      }, gs);
    }
  },
  Pummel: {
    name: "Pummel",
    cooldown: ABILITY_VALUES.Pummel.cooldown,
    range: ABILITY_VALUES.Pummel.range,
    targetType: "enemy",
    canBeBlocked: true,
    requiresTargeting: true,
    effect: (p, t, gs) => {
      const tp = getPieceAt(t.r, t.c, gs.pieces);
      if (!tp) return;
      const pushR = t.r + (t.r - p.row) * 2,
        pushC = t.c + (t.c - p.col) * 2,
        stepR = t.r + (t.r - p.row),
        stepC = t.c + (t.c - p.col);
      const isValid = (r, c) =>
        inBounds(r, c) &&
        !getPieceAt(r, c, gs.pieces) &&
        !gs.glacialWalls.some((w) => w.row === r && w.col === c) &&
        !(gs.voidSquares || []).some((v) => v.row === r && v.col === c);
      let finalR = tp.row,
        finalC = tp.col;
      if (isValid(stepR, stepC) && isValid(pushR, pushC)) {
        finalR = pushR;
        finalC = pushC;
      } else if (isValid(stepR, stepC)) {
        finalR = stepR;
        finalC = stepC;
        const blocker = getPieceAt(pushR, pushC, gs.pieces);
        if (blocker && blocker.team !== p.team) {
          applyDebuffToPiece(blocker, p.team, { type: "daze", duration: 2 }, gs);
        } else if (blocker && !blocker.isSteadfast) {
          blocker.isDazed = true;
          blocker.dazedFor = 2;
        }
      } else {
        const blocker = getPieceAt(stepR, stepC, gs.pieces);
        if (blocker && blocker.team !== p.team) {
          applyDebuffToPiece(blocker, p.team, { type: "daze", duration: 2 }, gs);
        } else if (blocker && !blocker.isSteadfast) {
          blocker.isDazed = true;
          blocker.dazedFor = 2;
        }
      }

      if (finalR !== tp.row || finalC !== tp.col) {
        tp.row = finalR;
        tp.col = finalC;
        const pos = `${finalR},${finalC}`;
        (tp.team === "snow" ? gs.snowTerritory : gs.ashTerritory).add(pos);
        (tp.team === "snow" ? gs.ashTerritory : gs.snowTerritory).delete(pos);
        gs.territoryCaptureTurn[pos] = gs.turnCount;
      }
      applyDebuffToPiece(tp, p.team, { type: "daze", duration: 2 }, gs);
    }
  },
  ScorchedRetreat: {
    name: "Scorched Retreat",
    type: "utility",
    range: 1,
    requiresTargeting: true,
    targetType: "special",
    specialTargeting: (p, t, gs) => {
      const backDir = p.team === "snow" ? 1 : -1;
      return (
        t.r === p.row + backDir &&
        Math.abs(t.c - p.col) <= 1 &&
        !getPieceAt(t.r, t.c, gs.pieces) &&
        !gs.glacialWalls.some((w) => w.row === t.r && w.col === t.c)
      );
    },
    effect: (p, t, gs) => {
      const oR = p.row,
        oC = p.col;
      p.row = t.r;
      p.col = t.c;
      const pos = `${t.r},${t.c}`;
      (p.team === "snow" ? gs.snowTerritory : gs.ashTerritory).add(pos);
      (p.team === "snow" ? gs.ashTerritory : gs.snowTerritory).delete(pos);
      gs.territoryCaptureTurn[pos] = gs.turnCount;
      gs.unstableGrounds = gs.unstableGrounds || [];
      if (!gs.unstableGrounds.some((g) => g.row === oR && g.col === oC))
        gs.unstableGrounds.push({
          row: oR,
          col: oC,
          duration: 2,
          isBurningGround: true
        });
    }
  },
  SetSnare: {
    name: "Set Snare",
    type: "utility",
    range: 2,
    cooldown: 4,
    requiresTargeting: true,
    targetType: "empty",
    effect: (p, t, gs) => {
      gs.specialTerrains = gs.specialTerrains || [];
      gs.specialTerrains.push({
        type: "snare",
        row: t.r,
        col: t.c,
        team: p.team,
        duration: 99,
        age: 0
      });
    }
  },
  GlacialFracture: GlacialFractureAbility,
  SummonIceWisp: {
    name: "Summon Ice Wisp",
    cooldown: ABILITY_VALUES.SummonIceWisp.cooldown,
    range: ABILITY_VALUES.SummonIceWisp.range,
    targetType: "empty",
    canBeBlocked: false,
    requiresTargeting: true,
    effect: (p, t, gs, createPiece) => {
      const wisp = createPiece(t.r, t.c, "snowIceWisp", "snow");
      wisp.power = Math.max(
        gs.factionPassives?.snow?.ascension?.wispPower || 0,
        p.isVeteranWispEnhancement
          ? ABILITY_VALUES.WispEnhancement.powerBoost
          : 0
      );
      gs.pieces.push(wisp);
      const pos = `${t.r},${t.c}`;
      gs.snowTerritory.add(pos);
      gs.ashTerritory.delete(pos);
      gs.territoryCaptureTurn[pos] = gs.turnCount;
    }
  },
  UnstableGround: {
    name: "Unstable Ground",
    cooldown: ABILITY_VALUES.UnstableGround.cooldown,
    range: ABILITY_VALUES.UnstableGround.range,
    targetType: "empty",
    canBeBlocked: false,
    requiresTargeting: true,
    effect: unstableGroundEffect
  },
  FrostStomp: {
    name: "Frost Stomp",
    cooldown: ABILITY_VALUES.FrostStomp.cooldown,
    requiresTargeting: true,
    range: 1,
    targetType: "enemy",
    canBeBlocked: true,
    effect: (p, t, gs) => {
      const tp = getPieceAt(t.r, t.c, gs.pieces);
      if (tp) {
        applyDebuffToPiece(tp, p.team, {
          type: "daze",
          duration: ABILITY_VALUES.FrostStomp.duration * 2
        }, gs);
      }
    }
  },
  HardenedIce: {
    name: "Hardened Ice",
    cooldown: ABILITY_VALUES.HardenedIce.cooldown,
    requiresTargeting: true,
    range: 1,
    targetType: "friendly",
    effect: (p, t, gs) => {
      const tp = getPieceAt(t.r, t.c, gs.pieces);
      if (tp) {
        tp.isSteadfast = true;
        applyDebuff(gs, {
          pieceId: tp.id,
          amount: 0,
          duration: ABILITY_VALUES.HardenedIce.duration,
          name: "HardenedIce"
        });
      }
    }
  },
  GlacialFortress: {
    name: "Glacial Wall (Fortress)",
    cooldown: ABILITY_VALUES.GlacialFortress.cooldown,
    requiresTargeting: true,
    range: 1,
    targetType: "special",
    specialTargeting: glacialWallTargeting,
    effect: () => { }
  },
  GlacialBeacon: {
    name: "Glacial Beacon",
    cooldown: ABILITY_VALUES.GlacialBeacon.cooldown,
    requiresTargeting: true,
    range: ABILITY_VALUES.GlacialBeacon.range,
    targetType: "empty",
    effect: (p, t, gs) =>
      gs.specialTerrains.push({
        row: t.r,
        col: t.c,
        type: "beacon",
        duration: ABILITY_VALUES.GlacialBeacon.duration * 2
      })
  },
  FrostbiteCurse: {
    name: "Frostbite Curse",
    cooldown: ABILITY_VALUES.FrostbiteCurse.cooldown,
    requiresTargeting: true,
    range: ABILITY_VALUES.FrostbiteCurse.range,
    targetType: "any",
    canBeBlocked: true,
    effect: (p, t, gs) => {
      const tp = getPieceAt(t.r, t.c, gs.pieces);
      if (!tp) return;
      const bIdx = gs.temporaryBoosts.findIndex(
        (b) => b.pieceId === tp.id && b.amount > 0
      );
      if (bIdx !== -1) {
        gs.temporaryBoosts.splice(bIdx, 1);
        applyDebuffToPiece(tp, p.team, {
          type: "debuffEntry",
          amount: ABILITY_VALUES.FrostbiteCurse.powerDebuff,
          duration: ABILITY_VALUES.FrostbiteCurse.duration * 2,
          name: "FrostbiteCurse"
        }, gs);
      }
    }
  },
  DistractingRoar: {
    name: "Distracting Roar",
    cooldown: ABILITY_VALUES.DistractingRoar.cooldown,
    requiresTargeting: true,
    range: ABILITY_VALUES.DistractingRoar.range,
    targetType: "enemy",
    canBeBlocked: true,
    effect: (p, t, gs) => {
      const tp = getPieceAt(t.r, t.c, gs.pieces);
      if (tp)
        applyDebuffToPiece(tp, p.team, {
          type: "debuffEntry",
          amount: ABILITY_VALUES.DistractingRoar.powerDebuff,
          duration: ABILITY_VALUES.DistractingRoar.duration,
          name: "DistractingRoar"
        }, gs);
    }
  },
  IcyShift: {
    name: "Icy Shift",
    cooldown: ABILITY_VALUES.IcyShift.cooldown,
    requiresTargeting: true,
    range: ABILITY_VALUES.IcyShift.range,
    targetType: "any",
    effect: () => { }
  },
  BlazeLunge: {
    name: "Blaze Lunge",
    cooldown: ABILITY_VALUES.BlazeLunge.cooldown,
    requiresTargeting: true,
    range: ABILITY_VALUES.BlazeLunge.range,
    targetType: "special",
    specialTargeting: (p, t, gs) => {
      if (getPieceAt(t.r, t.c, gs.pieces)) return false;
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const adj = getPieceAt(t.r + dr, t.c + dc, gs.pieces);
          if (adj && adj.team !== p.team) return true;
        }
      return false;
    },
    effect: (p, t, gs) => {
      p.row = t.r;
      p.col = t.c;
      const pos = `${t.r},${t.c}`;
      (p.team === "snow" ? gs.snowTerritory : gs.ashTerritory).add(pos);
      (p.team === "snow" ? gs.ashTerritory : gs.snowTerritory).delete(pos);
      gs.territoryCaptureTurn[pos] = gs.turnCount;
    }
  },
  VolatileForge: {
    name: "Volatile Forge",
    cooldown: ABILITY_VALUES.UnstableGround.cooldown,
    requiresTargeting: true,
    range: ABILITY_VALUES.UnstableGround.range,
    targetType: "empty",
    effect: unstableGroundEffect
  },
  VolatileCinder: {
    name: "Volatile Cinder",
    cooldown: ABILITY_VALUES.VolatileCinder.cooldown,
    requiresTargeting: true,
    range: ABILITY_VALUES.VolatileCinder.range,
    targetType: "enemy",
    canBeBlocked: true,
    specialTargeting: (p, t, gs) => {
      if (
        Math.max(Math.abs(p.row - t.r), Math.abs(p.col - t.c)) >
        ABILITY_VALUES.VolatileCinder.range
      )
        return false;
      const tp = getPieceAt(t.r, t.c, gs.pieces);
      return (
        tp &&
        tp.team !== p.team &&
        gs.markedPieces.some((m) => m.targetId === tp.id)
      );
    },
    effect: (p, t, gs) => {
      const tp = getPieceAt(t.r, t.c, gs.pieces);
      if (tp) {
        const dmg = ABILITY_VALUES.VolatileCinder.damage;
        tp.power = Math.max(0, tp.power - dmg);
        if (typeof tp.currentHp === "number") {
          if (!(tp.key === 'snowFrostLord' && tp.hasHelpFromAboveActive)) {
            tp.currentHp = Math.max(0, Math.round((tp.currentHp - dmg) * 10) / 10);
          }
        }
      }
    }
  },
  SoulfireBurst: {
    name: "Soulfire Burst",
    cooldown: ABILITY_VALUES.SoulfireBurst.cooldown,
    requiresTargeting: true,
    range: ABILITY_VALUES.SoulfireBurst.range,
    targetType: "special",
    specialTargeting: (p, t, gs) =>
      gs.unstableGrounds.some(
        (g) =>
          g.row === t.r &&
          g.col === t.c &&
          (g.isBurningGround || g.creator?.team === p.team)
      ),
    effect: (p, t, gs) => {
      const gr = gs.unstableGrounds.find((g) => g.row === t.r && g.col === t.c);
      if (!gr) return;
      const dmg = ABILITY_VALUES.SoulfireBurst.damage;
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) {
          const tp = getPieceAt(t.r + dr, t.c + dc, gs.pieces);
          if (tp) {
            tp.power = Math.max(0, tp.power - dmg);
            if (typeof tp.currentHp === "number") {
              if (!(tp.key === 'snowFrostLord' && tp.hasHelpFromAboveActive)) {
                tp.currentHp = Math.max(0, Math.round((tp.currentHp - dmg) * 10) / 10);
              }
            }
          }
        }
      gs.unstableGrounds = gs.unstableGrounds.filter((g) => g !== gr);
    }
  },
  TacticalSwapAsh: {
    name: "Tactical Swap",
    cooldown: ABILITY_VALUES.TacticalSwapAsh.cooldown,
    requiresTargeting: true,
    range: ABILITY_VALUES.TacticalSwapAsh.range,
    targetType: "friendly",
    effect: () => { }
  },
  CinderSurge: {
    name: "Cinder Surge",
    cooldown: ABILITY_VALUES.CinderSurge.cooldown,
    requiresTargeting: true,
    range: 1,
    targetType: "friendly",
    effect: (p, t, gs) => {
      const tp = getPieceAt(t.r, t.c, gs.pieces);
      if (tp) {
        tp.isDazed = false;
        tp.dazedFor = 0;
        tp.stuck = 0;
        gs.debuffs = (gs.debuffs || []).filter((d) => d.pieceId !== tp.id);
        gs.markedPieces = (gs.markedPieces || []).filter((m) => m.targetId !== tp.id);
      }
    }
  },
  FateLink: FateLinkAbility,
  TheReapersToll: TheReapersTollAbility,
  ReignOfFire: ReignOfFireAbility,
  FrostfallBlessing: FrostfallBlessingAbility
};
