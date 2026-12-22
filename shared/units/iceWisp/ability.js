/**
 * Ice Wisp Abilities & Passive Logic
 * - Passive: A Cold Farewell (Explosion upon capture/death)
 * - Active: Summon Ice Wisp (Summoning mechanic for Spawners)
 */

import { applyAbilityDamage } from "../../combatHelpers.js";

export const A_COLD_FAREWELL_VALUES = {
  radius: 1.5,
  duration: 4,
  damage: 2,
  heal: 1,
  strengthBoost: 1,
  agilityDebuff: 0.4
};

export const SUMMON_ICE_WISP_VALUES = {
  cooldown: 4,
  range: 4
};

function emit(gs, event) {
  if (!gs.events) gs.events = [];
  gs.events.push(event);
}

/**
 * Passive Trigger: A Cold Farewell
 * Executes when Ice Wisp is captured/destroyed
 */
export function handleColdFarewellDeath(capturedPiece, attacker, gs, helpers = {}) {
  if (!capturedPiece || capturedPiece._coldFarewellHandled) return;
  capturedPiece._coldFarewellHandled = true;

  const rad = A_COLD_FAREWELL_VALUES.radius + (gs.factionPassives?.snow?.ascension?.WispShepherd ? 0.5 : 0);
  gs.temporaryBoosts = gs.temporaryBoosts || [];
  gs.debuffs = gs.debuffs || [];
  const killedEnemies = [];

  if (gs.pieces) {
    gs.pieces.forEach(p => {
      if (p.id !== capturedPiece.id && p.currentHp > 0) {
        if (Math.hypot(p.row - capturedPiece.row, p.col - capturedPiece.col) <= rad) {
          if (p.team !== capturedPiece.team) {
            applyAbilityDamage(p, A_COLD_FAREWELL_VALUES.damage, gs);
            if (p.currentHp <= 0) {
              killedEnemies.push(p);
            } else {
              gs.debuffs.push({
                pieceId: p.id,
                duration: A_COLD_FAREWELL_VALUES.duration,
                amount: A_COLD_FAREWELL_VALUES.agilityDebuff,
                name: "ColdFarewellAgi"
              });
              gs.debuffs.push({
                pieceId: p.id,
                duration: 2,
                amount: 0,
                name: "ColdFarewellControlLock"
              }); // 2 turns = "their next move"
            }
          } else {
            gs.temporaryBoosts.push({
              pieceId: p.id,
              duration: A_COLD_FAREWELL_VALUES.duration,
              amount: A_COLD_FAREWELL_VALUES.strengthBoost,
              name: "ColdFarewellStr"
            });
          }
        }
      }
    });
  }

  const emitFn = helpers.emit || emit;
  killedEnemies.forEach((dead) => {
    if (typeof helpers.onKill === "function") {
      helpers.onKill(dead, capturedPiece, gs);
    } else if (gs.pieces) {
      gs.pieces = gs.pieces.filter((x) => x.id !== dead.id);
    }
    emitFn(gs, {
      type: "ANIMATION",
      name: "ShatterCapture",
      r: dead.row,
      c: dead.col,
      color: dead.team === "ash" ? "#ff4400" : "#00ccff"
    });
  });

  gs.blizzardStorms = gs.blizzardStorms || [];
  gs.blizzardStorms.push({
    r: capturedPiece.row,
    c: capturedPiece.col,
    duration: A_COLD_FAREWELL_VALUES.duration,
    radius: rad,
    team: capturedPiece.team
  });

  emitFn(gs, {
    type: "ANIMATION",
    name: "AColdFarewell",
    r: capturedPiece.row,
    c: capturedPiece.col
  });
}

/**
 * Active Ability: A Cold Farewell (manual detonation if invoked)
 */
export const AColdFarewellAbility = {
  name: "A Cold Farewell",
  cooldown: 0,
  requiresTargeting: false,
  effect: (p, t, gs) => {
    handleColdFarewellDeath(p, null, gs);
  }
};

/**
 * Ability: Summon Ice Wisp
 */
export const SummonIceWispAbility = {
  name: "Summon Ice Wisp",
  cooldown: SUMMON_ICE_WISP_VALUES.cooldown,
  range: SUMMON_ICE_WISP_VALUES.range,
  targetType: "empty",
  canBeBlocked: false,
  requiresTargeting: true,
  effect: (p, t, gs, createPiece) => {
    if (!createPiece) return;
    const currentWisps = (gs.pieces || []).filter(
      (x) => x.key === "snowIceWisp" && x.team === "snow" && (x.currentHp === undefined || x.currentHp > 0)
    );
    if (currentWisps.length >= 2) return;
    const wisp = createPiece(t.r, t.c, "snowIceWisp", "snow");
    const hasVeteranMage = (gs.pieces || []).some(
      (m) => m && m.team === "snow" && m.key === "snowGlacialMage" && (m.isVeteran || m.isVeteranWispEnhancement) && (m.currentHp === undefined || m.currentHp > 0)
    );
    const hasWispEnhancement = Boolean(p.isVeteranWispEnhancement || hasVeteranMage);
    const wispPower = Math.max(
      gs.factionPassives?.snow?.ascension?.wispPower || 0,
      hasWispEnhancement ? 1 : 0
    );
    wisp.strength = wispPower;
    wisp.strength = wispPower;
    if (hasWispEnhancement) {
      wisp.maxHp = (wisp.maxHp || 2) + 1;
      wisp.currentHp = wisp.maxHp;
      wisp.def = (wisp.def ?? 1) + 1;
    }
    if (gs.factionPassives?.snow?.ascension?.WispShepherd) {
      wisp.maxHp = (wisp.maxHp || 2) + 1;
      wisp.currentHp = wisp.maxHp;
    }
    gs.pieces.push(wisp);
    emit(gs, { type: "ANIMATION", name: "SummonWisp", r: t.r, c: t.c, wispId: wisp.id });
    const pos = `${t.r},${t.c}`;
    if (gs.snowTerritory) gs.snowTerritory.add(pos);
    if (gs.ashTerritory) gs.ashTerritory.delete(pos);
    if (gs.territoryCaptureTurn) gs.territoryCaptureTurn[pos] = gs.turnCount;
  }
};
