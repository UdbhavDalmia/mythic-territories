// SECTION: IMPORTS
import { applyDebuffToPiece } from "../../combatHelpers.js";
import { bumpBoardVersion, invalidateStatCache, markVoronoiDirty } from "../../stateCache.js";

// SECTION: MOLTEN TETHER VALUES
export const MOLTEN_TETHER_VALUES = {
  cooldown: 5,
  range: 3,
  linkRadius: 2.55,
  maxApart: 2.1,
  duration: 2,
  veteranDuration: 3,
  echoRatio: 0.5,
  veteranEchoRatio: 0.65,
  agiDebuff: 0.5,
  veteranAgiDebuff: 0.8,
  snapDamage: 2.0,
  snapRootTurns: 1
};

// SECTION: LOCAL HELPER
function getPieceAt(r, c, pieces = []) {
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p && Math.round(p.row) === r && Math.round(p.col) === c) return p;
  }
  return null;
}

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

    if (target2.id !== p.id) {
      const dr = Math.sign(target1.row - target2.row);
      const dc = Math.sign(target1.col - target2.col);
      const pullR = target2.row + dr;
      const pullC = target2.col + dc;
      const rows = gs?.boardRows || 10;
      const cols = gs?.boardCols || 10;
      let occupied = false;
      for (let i = 0; i < pieces.length; i++) {
        const u = pieces[i];
        if (!u) continue;
        if (Math.round(u.row) === pullR && Math.round(u.col) === pullC && (u.currentHp === undefined || u.currentHp > 0)) { occupied = true; break; }
      }
      if (pullR >= 0 && pullR < rows && pullC >= 0 && pullC < cols && !occupied && !(pullR === target1.row && pullC === target1.col)) {
        target2.row = pullR;
        target2.col = pullC;
      }
    }

    const isVet = Boolean(p.isVeteran || p.isVeteranSoulforgedLinks);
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
