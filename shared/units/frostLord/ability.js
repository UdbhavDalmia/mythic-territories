// SECTION: IMPORTS
import { isQuick } from "../../modes/battleConfig.js";
import { invalidateStatCache, markVoronoiDirty } from "../../stateCache.js";
import { emitEvent, isAlivePiece } from "../../unitHelpers.js";

// SECTION: FROSTFALL BLESSING VALUES
export const FROSTFALL_BLESSING_VALUES = {
  cooldown: 13,
  duration: 4, // The zone ticks after decrement, giving three pulses.
  range: 2.5,
  radius: 1.8,
  damage: 1.5,
  heal: 0.5,
  maxAllies: 2
};

// SECTION: HELP FROM ABOVE VALUES
export const HELP_FROM_ABOVE_VALUES = {
  cooldown: 15,
  activeDuration: 2,
  radius: 1.5,
  strengthBoost: 1
};

// SECTION: GEOMETRY
export function cellIntersectsCircle(cellR, cellC, circleR, circleC, radius) {
  const cx = circleC + 0.5;
  const cy = circleR + 0.5;
  const closestX = cellC < cx ? cellC + 1 : cellC > cx ? cellC : cx;
  const closestY = cellR < cy ? cellR + 1 : cellR > cy ? cellR : cy;
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy <= radius * radius;
}

// SECTION: FROSTFALL BLESSING ABILITY
export const FrostfallBlessingAbility = {
  name: "Frostfall Blessing",
  cooldown: FROSTFALL_BLESSING_VALUES.cooldown,
  requiresTargeting: true,
  circularRange: true,
  range: FROSTFALL_BLESSING_VALUES.range,
  radius: FROSTFALL_BLESSING_VALUES.radius,
  targetType: "any",
  effect: (p, t, gs) => {
    gs.frostfallBlessings = gs.frostfallBlessings || [];
    const radius = FROSTFALL_BLESSING_VALUES.radius;
    const maxAllies = isQuick(gs) ? 1 : FROSTFALL_BLESSING_VALUES.maxAllies;
    gs.frostfallBlessings.push({
      creatorId: p.id,
      team: p.team,
      r: t.r,
      c: t.c,
      duration: FROSTFALL_BLESSING_VALUES.duration,
      radius,
      damage: FROSTFALL_BLESSING_VALUES.damage,
      heal: FROSTFALL_BLESSING_VALUES.heal,
      maxAllies
    });

    gs.shields = gs.shields || [];
    const pieces = gs.pieces;
    if (pieces) {
      const shieldCandidates = [];
      const piecesLen = pieces.length;
      for (let i = 0; i < piecesLen; i++) {
        const ally = pieces[i];
        if (!ally || ally.team !== p.team) continue;
        if (typeof ally.currentHp === "number" && ally.currentHp <= 0) continue;
        if (!cellIntersectsCircle(ally.row, ally.col, t.r, t.c, radius)) continue;
        const maxHp = ally.maxHp || 5;
        shieldCandidates.push({ ally, ratio: (ally.currentHp ?? maxHp) / maxHp });
      }
      // Prioritize the lowest health ratio.
      if (shieldCandidates.length > maxAllies) {
        shieldCandidates.sort((a, b) => a.ratio - b.ratio);
        shieldCandidates.length = maxAllies;
      }
      for (let i = 0; i < shieldCandidates.length; i++) {
        const ally = shieldCandidates[i].ally;
        const sid = ally.id;
        let existing = null;
        for (let j = 0; j < gs.shields.length; j++) {
          const s = gs.shields[j];
          if (s && s.pieceId === sid && s.name === 'FrostShield') {
            existing = s;
            break;
          }
        }
        if (existing) {
          existing.duration = Math.max(existing.duration || 0, 2);
          existing.hp = existing.hp ?? 1;
          existing.maxHp = existing.maxHp ?? 1;
        } else {
          gs.shields.push({
            pieceId: sid,
            hp: 1,
            maxHp: 1,
            duration: 2,
            name: 'FrostShield'
          });
        }
      }
      if (shieldCandidates.length > 0) {
        invalidateStatCache(gs);
        markVoronoiDirty(gs);
      }
    }
  }
};

// SECTION: HELP FROM ABOVE PASSIVE
export function handleHelpFromAboveLethal(piece, gs, flashOrContext) {
  if (!piece || piece.key !== 'snowFrostLord') return false;
  if (isQuick(gs)) return false;
  const flash = typeof flashOrContext === 'function' ? flashOrContext : flashOrContext?.flash;

  if (piece.hasHelpFromAboveActive) {
    piece.currentHp = 1;
    return true;
  }

  if ((piece.helpFromAboveCooldown || 0) <= 0) {
    piece.currentHp = 1;
    piece.helpFromAboveCooldown = HELP_FROM_ABOVE_VALUES.cooldown;
    piece.hasHelpFromAboveActive = true;
    piece.helpFromAboveActiveTurns = HELP_FROM_ABOVE_VALUES.activeDuration;

    const rad = HELP_FROM_ABOVE_VALUES.radius;
    const radSq = rad * rad;
    const strBoost = HELP_FROM_ABOVE_VALUES.strengthBoost;
    const duration = HELP_FROM_ABOVE_VALUES.activeDuration;

    const pieces = gs.pieces;
    if (pieces) {
      gs.temporaryBoosts = gs.temporaryBoosts || [];
      const pr = piece.row;
      const pc = piece.col;
      const pid = piece.id;
      for (let i = 0; i < pieces.length; i++) {
        const p2 = pieces[i];
        if (!p2 || p2.team !== piece.team || p2.id === pid || !isAlivePiece(p2)) continue;
        const dx = p2.row - pr;
        const dy = p2.col - pc;
        if (dx * dx + dy * dy > radSq) continue;
        gs.temporaryBoosts.push({
          pieceId: p2.id,
          duration,
          amount: strBoost,
          name: 'HelpFromAboveStr'
        });
      }
    }

    invalidateStatCache(gs);
    markVoronoiDirty(gs);

    if (flash) {
      flash(`Help From Above! Frost Lord is shielded and bolsters nearby allies.`, piece.team, gs);
    }

    emitEvent(gs, {
      type: 'ANIMATION',
      name: 'GuardianSave',
      pieceId: piece.id,
      targetR: piece.row,
      targetC: piece.col
    });
    return true;
  }

  return false;
}

// SECTION: INVULNERABILITY CHECK
export function isHelpFromAboveInvulnerable(piece) {
  return !!(piece && piece.hasHelpFromAboveActive);
}

// SECTION: DYNAMIC STATS
export function getFrostLordDynamicStats(piece, _gameState) {
  if (piece && piece.hasHelpFromAboveActive) {
    return { strengthOverride: 3 };
  }
  return null;
}
