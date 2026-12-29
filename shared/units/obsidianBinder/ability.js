import { insideBoard } from '../../modes/battleConfig.js';
// SECTION: IMPORTS
import { applyAbilityDamage, applyDebuffToPiece } from "../../combatHelpers.js";
import { bumpBoardVersion, invalidateStatCache, markVoronoiDirty } from "../../stateCache.js";

// SECTION: MOLTEN TETHER VALUES
export const MOLTEN_TETHER_VALUES = {
  cooldown: 7,
  range: 3,
  linkRadius: 2.55,
  maxApart: 2.1,
  duration: 2,
  veteranDuration: 3,
  echoRatio: 0.5,
  veteranEchoRatio: 0.65,
  agiDebuff: 0.5,
  veteranAgiDebuff: 0.8,
  collisionDamage: 1.5,
  veteranCollisionDamage: 2.0,
  dazeDuration: 1,
  veteranDazeDuration: 2,
  snapDamage: 2.0,
  snapRootTurns: 1
};

// SECTION: MOLTEN TETHER ABILITY
export const MoltenTetherAbility = {
  name: "Molten Tether",
  cooldown: MOLTEN_TETHER_VALUES.cooldown,
  requiresTargeting: true,
  range: MOLTEN_TETHER_VALUES.range,
  targetType: "enemy",
  canBeBlocked: true,
  effect: (p, t, gs) => {
    const pieces = gs?.pieces || [];
    let target1 = null;
    for (let i = 0; i < pieces.length; i++) {
      const u = pieces[i];
      if (!u || u.team === p.team) continue;
      if (typeof u.currentHp === "number" && u.currentHp <= 0) continue;
      if (Math.round(u.row) === t.r && Math.round(u.col) === t.c) { target1 = u; break; }
    }
    if (!target1) return null;

    let target2 = null;
    let bestDist = Infinity;
    for (let i = 0; i < pieces.length; i++) {
      const u = pieces[i];
      if (!u || u.id === target1.id || u.team === p.team) continue;
      if (typeof u.currentHp === "number" && u.currentHp <= 0) continue;
      const dx = u.row - target1.row;
      const dy = u.col - target1.col;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= MOLTEN_TETHER_VALUES.linkRadius && d < bestDist) {
        bestDist = d;
        target2 = u;
      }
    }
    if (!target2) target2 = p;

    const isVet = Boolean(p.isVeteran || p.isVeteranSoulforgedLinks);
    if (target2.id !== p.id) {
      const rows = gs?.boardRows || 10;
      const cols = gs?.boardCols || 10;
      const midR = (target1.row + target2.row) / 2;
      const midC = (target1.col + target2.col) / 2;
      const pullTowardMid = (unit, other) => {
        const dr = Math.sign(midR - unit.row);
        const dc = Math.sign(midC - unit.col);
        if (dr === 0 && dc === 0) return;
        const pullR = unit.row + dr;
        const pullC = unit.col + dc;
        if (gs.battleFormat && !insideBoard(gs, pullR, pullC)) return;
        if (pullR < 0 || pullR >= rows || pullC < 0 || pullC >= cols) return;
        if (pullR === other.row && pullC === other.col) return;
        for (let i = 0; i < pieces.length; i++) {
          const u = pieces[i];
          if (!u || u.id === unit.id) continue;
          if (Math.round(u.row) === pullR && Math.round(u.col) === pullC && (u.currentHp === undefined || u.currentHp > 0)) {
            return;
          }
        }
        unit.row = pullR;
        unit.col = pullC;
      };
      // Pull BOTH enemies 1 tile toward their midpoint
      pullTowardMid(target1, target2);
      pullTowardMid(target2, target1);

      // Collision check: slam damage + Dazed if pulled adjacent
      if (Math.hypot(target1.row - target2.row, target1.col - target2.col) <= 1.55) {
        const colDmg = isVet ? MOLTEN_TETHER_VALUES.veteranCollisionDamage : MOLTEN_TETHER_VALUES.collisionDamage;
        const dazeTurns = isVet ? MOLTEN_TETHER_VALUES.veteranDazeDuration : MOLTEN_TETHER_VALUES.dazeDuration;
        applyAbilityDamage(target1, colDmg, gs);
        applyAbilityDamage(target2, colDmg, gs);
        applyDebuffToPiece(target1, p.team, { type: "dazed", duration: dazeTurns }, gs);
        applyDebuffToPiece(target2, p.team, { type: "dazed", duration: dazeTurns }, gs);
      }
    }

    const duration = isVet ? MOLTEN_TETHER_VALUES.veteranDuration : MOLTEN_TETHER_VALUES.duration;
    const echoRatio = isVet ? MOLTEN_TETHER_VALUES.veteranEchoRatio : MOLTEN_TETHER_VALUES.echoRatio;
    const agiDebuff = isVet ? MOLTEN_TETHER_VALUES.veteranAgiDebuff : MOLTEN_TETHER_VALUES.agiDebuff;

    gs.moltenTethers = gs.moltenTethers || [];
    gs.moltenTethers.push({
      casterId: p.id,
      team: p.team,
      unitAId: target1.id,
      unitBId: target2.id,
      duration,
      echoRatio,
      agiDebuff,
      maxApart: MOLTEN_TETHER_VALUES.maxApart
    });

    applyDebuffToPiece(target1, p.team, {
      type: "debuffEntry",
      name: "MoltenTetherAgi",
      amount: agiDebuff,
      duration
    }, gs);
    if (target2.id !== p.id) {
      applyDebuffToPiece(target2, p.team, {
        type: "debuffEntry",
        name: "MoltenTetherAgi",
        amount: agiDebuff,
        duration
      }, gs);
    }

    bumpBoardVersion(gs);
    invalidateStatCache(gs);
    markVoronoiDirty(gs);
    return { unitAId: target1.id, unitBId: target2.id, duration, echoRatio, agiDebuff };
  }
};
