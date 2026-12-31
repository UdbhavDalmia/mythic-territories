// SECTION: IMPORTS
import { applyAbilityDamage, applyDebuffToPiece } from "../../combatHelpers.js";
import { bumpBoardVersion, invalidateStatCache, markVoronoiDirty } from "../../stateCache.js";
import { claimTerritory, emitEvent, isAlivePiece } from "../../unitHelpers.js";

// SECTION: VALUES
export const A_COLD_FAREWELL_VALUES = {
  radius: 1.5,
  duration: 3,
  damage: 2,
  heal: 0.5,
  strengthBoost: 1,
  agilityDebuff: 0.4
};

export const SUMMON_ICE_WISP_VALUES = {
  cooldown: 4,
  range: 4
};

// SECTION: A COLD FAREWELL DEATH HANDLER
export function handleColdFarewellDeath(capturedPiece, attacker, gs, helpers = {}) {
  if (!capturedPiece || capturedPiece._coldFarewellHandled) return;
  capturedPiece._coldFarewellHandled = true;

  const rad = A_COLD_FAREWELL_VALUES.radius + (gs.factionPassives?.snow?.ascension?.WispShepherd ? 0.5 : 0);
  const radSq = rad * rad;
  gs.temporaryBoosts = gs.temporaryBoosts || [];
  gs.debuffs = gs.debuffs || [];
  const killedEnemies = [];

  const pieces = gs.pieces || [];
  const piecesLen = pieces.length;
  const cr = capturedPiece.row;
  const cc = capturedPiece.col;
  for (let i = 0; i < piecesLen; i++) {
    const p = pieces[i];
    if (!p || p.id === capturedPiece.id || typeof p.currentHp !== "number" || p.currentHp <= 0) continue;
    const dx = p.row - cr;
    const dy = p.col - cc;
    if (dx * dx + dy * dy > radSq) continue;

    if (p.team !== capturedPiece.team) {
      applyAbilityDamage(p, A_COLD_FAREWELL_VALUES.damage, gs);
      if (p.currentHp <= 0) {
        killedEnemies.push(p);
      } else {
        applyDebuffToPiece(p, capturedPiece.team, {
          type: "debuffEntry",
          name: "ColdFarewellAgi",
          amount: A_COLD_FAREWELL_VALUES.agilityDebuff,
          duration: A_COLD_FAREWELL_VALUES.duration
        }, gs);
        applyDebuffToPiece(p, capturedPiece.team, {
          type: "debuffEntry",
          name: "ColdFarewellControlLock",
          amount: 0,
          duration: A_COLD_FAREWELL_VALUES.duration
        }, gs);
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

  const emitFn = helpers.emit || emitEvent;
  const killedLen = killedEnemies.length;
  for (let i = 0; i < killedLen; i++) {
    const dead = killedEnemies[i];
    if (typeof helpers.onKill === "function") {
      helpers.onKill(dead, capturedPiece, gs);
    } else if (gs.pieces) {
      const pLen = gs.pieces.length;
      for (let j = pLen - 1; j >= 0; j--) {
        if (gs.pieces[j] && gs.pieces[j].id === dead.id) {
          gs.pieces.splice(j, 1);
          break;
        }
      }
      bumpBoardVersion(gs);
    }
    emitFn(gs, {
      type: "ANIMATION",
      name: "ShatterCapture",
      r: dead.row,
      c: dead.col,
      color: dead.team === "ash" ? "#ff4400" : "#00ccff"
    });
  }

  gs.blizzardStorms = gs.blizzardStorms || [];
  gs.blizzardStorms.push({
    r: cr,
    c: cc,
    duration: A_COLD_FAREWELL_VALUES.duration,
    radius: rad,
    team: capturedPiece.team
  });

  emitFn(gs, {
    type: "ANIMATION",
    name: "AColdFarewell",
    r: cr,
    c: cc
  });
}

// SECTION: A COLD FAREWELL ABILITY
export const AColdFarewellAbility = {
  name: "A Cold Farewell",
  cooldown: 0,
  requiresTargeting: false,
  effect: (p, t, gs) => {
    handleColdFarewellDeath(p, null, gs);
  }
};

// SECTION: SUMMON ICE WISP ABILITY
export const SummonIceWispAbility = {
  name: "Summon Ice Wisp",
  cooldown: SUMMON_ICE_WISP_VALUES.cooldown,
  range: SUMMON_ICE_WISP_VALUES.range,
  targetType: "empty",
  canBeBlocked: false,
  requiresTargeting: true,
  effect: (p, t, gs, createPiece) => {
    if (!createPiece) return;

    const team = p.team || "snow";
    let wispCount = 0;
    const pieces = gs.pieces || [];
    for (let i = 0; i < pieces.length; i++) {
      const x = pieces[i];
      if (x && x.key === "snowIceWisp" && x.team === team && isAlivePiece(x)) {
        wispCount++;
      }
    }
    if (wispCount >= 2) return;

    const wisp = createPiece(t.r, t.c, "snowIceWisp", team, gs);

    let hasVeteranMage = false;
    for (let i = 0; i < pieces.length; i++) {
      const m = pieces[i];
      if (m && m.team === team && m.key === "snowGlacialMage" && (m.isVeteran || m.isVeteranWispEnhancement) && isAlivePiece(m)) {
        hasVeteranMage = true;
        break;
      }
    }
    const hasWispEnhancement = Boolean(p.isVeteran || p.isVeteranWispEnhancement || hasVeteranMage);
    wisp.strength = 1;
    if (hasWispEnhancement) {
      wisp.maxHp = (wisp.maxHp || 2) + 1;
      wisp.currentHp = wisp.maxHp;
      wisp.def = (wisp.def ?? 1) + 1;
    }
    if (gs.factionPassives?.[team]?.ascension?.WispShepherd) {
      wisp.maxHp = (wisp.maxHp || 2) + 1;
      wisp.currentHp = wisp.maxHp;
    }
    gs.pieces.push(wisp);
    bumpBoardVersion(gs);
    invalidateStatCache(gs);
    markVoronoiDirty(gs);
    emitEvent(gs, { type: "ANIMATION", name: "SummonWisp", r: t.r, c: t.c, wispId: wisp.id });

    claimTerritory(t.r, t.c, team, gs);
  }
};
