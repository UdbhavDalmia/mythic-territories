// SECTION: IMPORTS
import { insideBoard } from "../../modes/battleConfig.js";
import { applyAbilityDamage, getEffectiveDefenseSafe } from "../../combatHelpers.js";
import { invalidateStatCache, markVoronoiDirty } from "../../stateCache.js";
import { getPieceAt, isAlivePiece } from "../../unitHelpers.js";
import { FURNACE_GOLEM_STATS } from "./constants.js";

// SECTION: FURNACE BEAM VALUES
export const FURNACE_BEAM_VALUES = {
  cooldown: 4,
  range: 99,
  baseDamage: 2,
  heatScale: 0.5,
  minDamage: 0.5,
  veteranHealPerHeat: 0.5
};

// SECTION: CORE RUPTURE VALUES
export const CORE_RUPTURE_VALUES = {
  radius: 1.5,
  minHeat: 2,
  baseDamage: 1.5,
  highHeatThreshold: 3,
  highHeatDamage: 2.0
};

// SECTION: HEAT VALUES
export const HEAT_VALUES = {
  maxBaseHeat: 3,
  maxVeteranHeat: 4,
  proximityRadius: 3.1,
  strengthPerHeat: 0.5
};

function inBeamBounds(gs, r, c) {
  if (gs?.battleFormat) return insideBoard(gs, r, c);
  const rows = gs?.boardRows || 10;
  const cols = gs?.boardCols || 10;
  return r >= 0 && r < rows && c >= 0 && c < cols;
}

// SECTION: BEAM TARGETS
export function getFurnaceBeamTargets(piece, gs) {
  if (!piece || (piece.heat || 0) < 1) return [];
  const targets = [];
  const dirs = [
    [-1, 0], [1, 0], [0, -1], [0, 1],
    [-1, -1], [-1, 1], [1, -1], [1, 1]
  ];
  const dirsLen = dirs.length;
  for (let d = 0; d < dirsLen; d++) {
    const dr = dirs[d][0];
    const dc = dirs[d][1];
    let r = piece.row + dr;
    let c = piece.col + dc;
    while (inBeamBounds(gs, r, c)) {
      targets.push({ r, c });
      r += dr;
      c += dc;
    }
  }
  return targets;
}

// SECTION: FURNACE BEAM ABILITY
export const FurnaceBeamAbility = {
  name: "Furnace Beam",
  cooldown: FURNACE_BEAM_VALUES.cooldown,
  requiresTargeting: true,
  range: FURNACE_BEAM_VALUES.range,
  targetType: "special",
  canBeBlocked: true,
  canUse: (p) => (p?.heat || 0) >= 1,
  specialTargeting: (p, t) => {
    if (!p || !t || (p.heat || 0) < 1) return false;
    const dr = Math.abs(t.r - p.row);
    const dc = Math.abs(t.c - p.col);
    return (dr > 0 || dc > 0) && (dr === 0 || dc === 0 || dr === dc);
  },
  getValidTargets: (p, gs) => getFurnaceBeamTargets(p, gs),
  effect: (p, target, gs, helpers = {}) => {
    const heat = p?.heat || 0;
    if (heat < 1 || !target) return;

    const dr = Math.sign(target.r - p.row);
    const dc = Math.sign(target.c - p.col);
    if (dr === 0 && dc === 0) return;

    const wildfireBonus = (p.team === "ash" && gs?.factionPassives?.ash?.ascension?.wildfire) ? 0.5 : 0;
    const rawDamage = FURNACE_BEAM_VALUES.baseDamage + FURNACE_BEAM_VALUES.heatScale * heat + wildfireBonus;

    const hitTargets = [];
    let r = p.row + dr;
    let c = p.col + dc;
    while (inBeamBounds(gs, r, c)) {
      const enemy = getPieceAt(r, c, gs?.pieces);
      if (enemy && enemy.team !== p.team && isAlivePiece(enemy)) {
        const def = Math.max(0, getEffectiveDefenseSafe(enemy, gs));
        const dmg = Math.max(
          FURNACE_BEAM_VALUES.minDamage,
          Math.round(rawDamage * (6 / (def + 6)) * 10) / 10
        );
        if (helpers.applyDamage) {
          helpers.applyDamage(enemy, dmg);
        } else {
          applyAbilityDamage(enemy, dmg, gs);
        }
        hitTargets.push({ r, c, pieceId: enemy.id, damage: dmg });
      }
      r += dr;
      c += dc;
    }

    const isVet = Boolean(p.isVeteran || p.isVeteranPressurizedCore);
    if (isVet) {
      const maxHp = p.maxHp ?? FURNACE_GOLEM_STATS.stats.hp;
      const heal = FURNACE_BEAM_VALUES.veteranHealPerHeat * heat;
      p.currentHp = Math.min(maxHp, Math.round(((p.currentHp ?? maxHp) + heal) * 10) / 10);
    }

    p.heat = 0;
    invalidateStatCache(gs);
    markVoronoiDirty(gs);
    return { dr, dc, rawDamage, hitTargets, heatSpent: heat };
  }
};
