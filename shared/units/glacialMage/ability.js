// SECTION: IMPORTS
import { applyAbilityDamage } from "../../combatHelpers.js";

// SECTION: VALUES
export const GLACIAL_FRACTURE_VALUES = {
  cooldown: 9,
  range: 2.5,
  radius: 2,
  damage: 2,
  wispCap: 2,
  remnantDuration: 2
};

export const WISP_ENHANCEMENT_VALUES = {
  powerBoost: 1
};

// SECTION: LOCAL HELPERS
function inBounds(r, c) {
  return r >= 0 && r < 10 && c >= 0 && c < 10;
}

function emit(gs, event) {
  if (!gs || gs.quiet) return;
  if (!gs.events) gs.events = [];
  gs.events.push(event);
}

// SECTION: EXECUTE GLACIAL FRACTURE
export function executeGlacialFracture(piece, target, gameStateLocal, createPiece, helpers = {}) {
  const flash = helpers.flash || (() => {});
  const emitFn = helpers.emit || emit;
  const inBoundsFn = helpers.inBounds || inBounds;

  const rad = GLACIAL_FRACTURE_VALUES.radius;
  const radPlusSq = (rad + 0.45) * (rad + 0.45);

  // 1. Damage enemies within continuous radius
  const enemiesCaught = [];
  const pieces = gameStateLocal.pieces || [];
  const piecesLen = pieces.length;
  const tr = target.r;
  const tc = target.c;
  for (let i = 0; i < piecesLen; i++) {
    const p = pieces[i];
    if (!p || p.team === piece.team || typeof p.currentHp !== "number" || p.currentHp <= 0) continue;
    if ((p.key === 'snowFrostLord' && p.hasHelpFromAboveActive) || (p.key === 'ashAshTyrant' && p.hasDeathMeteorInvincibility)) continue;
    const dx = p.row - tr;
    const dy = p.col - tc;
    if (dx * dx + dy * dy > radPlusSq) continue;
    enemiesCaught.push(p);
    applyAbilityDamage(p, GLACIAL_FRACTURE_VALUES.damage, gameStateLocal);
  }

  // 1b. Create temporary AoE damage zone lasting remnantDuration turns
  gameStateLocal.glacialFractureZones = gameStateLocal.glacialFractureZones || [];
  gameStateLocal.glacialFractureZones.push({
    r: tr,
    c: tc,
    radius: rad,
    damage: 1,
    team: piece.team,
    creatorId: piece.id,
    duration: GLACIAL_FRACTURE_VALUES.remnantDuration
  });

  // 2. Convert nearby ground to snow territory
  const radFloor = Math.floor(rad + 0.5);
  const radCeil = Math.ceil(rad + 0.5);
  const radPlusHalfSq = (rad + 0.5) * (rad + 0.5);
  for (let r = -radFloor; r <= radCeil; r++) {
    for (let c = -radFloor; c <= radCeil; c++) {
      if (r * r + c * c > radPlusHalfSq) continue;
      const gridR = Math.round(target.r + r);
      const gridC = Math.round(target.c + c);
      if (!inBoundsFn(gridR, gridC)) continue;
      if (gameStateLocal.snowTerritory) gameStateLocal.snowTerritory.add(`${gridR},${gridC}`);
      if (gameStateLocal.ashTerritory) gameStateLocal.ashTerritory.delete(`${gridR},${gridC}`);
    }
  }

  // 3. Check wisp resonance limit
  let wispCount = 0;
  for (let i = 0; i < piecesLen; i++) {
    const p = pieces[i];
    if (p && p.key === "snowIceWisp" && p.team === piece.team && p.currentHp > 0) wispCount++;
  }
  if (wispCount >= GLACIAL_FRACTURE_VALUES.wispCap) {
    emitFn(gameStateLocal, { type: "ANIMATION", name: "GlacialFracture", pieceId: piece.id, targetR: tr, targetC: tc });
    flash("Glacial Mage Resonance Maxed: Fracture struck without extra Wisp.", "snow", gameStateLocal);
    return true;
  }

  // 4. Spawn Ice Wisp at optimal open location
  let bestTile = null;
  let maxDistSum = -1;
  let closestToMage = Infinity;
  const radFloor2 = Math.floor(rad);
  const radCeil2 = Math.ceil(rad);
  const radSq2 = rad * rad;

  for (let r = -radFloor2; r <= radCeil2; r++) {
    for (let c = -radFloor2; c <= radCeil2; c++) {
      if (r * r + c * c > radSq2) continue;
      const gridR = Math.round((target.r + r) * 10) / 10;
      const gridC = Math.round((target.c + c) * 10) / 10;

      let blocked = false;
      for (let i = 0; i < piecesLen; i++) {
        const p = pieces[i];
        if (!p) continue;
        if (Math.hypot(p.row - gridR, p.col - gridC) < 0.7) { blocked = true; break; }
      }
      if (blocked) continue;

      const walls = gameStateLocal.glacialWalls || [];
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        if (!w || (w.duration !== undefined && w.duration <= 0)) continue;
        if (w.type === "glacialArc" && Array.isArray(w.points)) {
          for (let s = 0; s < w.points.length; s++) {
            const pt = w.points[s];
            if (pt && Math.hypot(pt.row - gridR, pt.col - gridC) < 0.65) { blocked = true; break; }
          }
          if (blocked) break;
          continue;
        }
        if (Math.hypot(w.row - gridR, w.col - gridC) < 0.6) { blocked = true; break; }
      }
      if (blocked) continue;

      const voids = gameStateLocal.voidSquares || [];
      for (let i = 0; i < voids.length; i++) {
        const v = voids[i];
        if (v && Math.hypot(v.row - gridR, v.col - gridC) < 0.6) { blocked = true; break; }
      }
      if (blocked) continue;

      const terrains = gameStateLocal.specialTerrains || [];
      for (let i = 0; i < terrains.length; i++) {
        const st = terrains[i];
        if (st && st.type === "crater" && Math.round(st.row) === Math.round(gridR) && Math.round(st.col) === Math.round(gridC)) { blocked = true; break; }
      }
      if (blocked) continue;

      if (!inBoundsFn(Math.round(gridR), Math.round(gridC))) continue;

      if (enemiesCaught.length > 0) {
        let distSum = 0;
        for (let i = 0; i < enemiesCaught.length; i++) {
          const ep = enemiesCaught[i];
          distSum += Math.hypot(ep.row - gridR, ep.col - gridC);
        }
        if (distSum > maxDistSum) {
          maxDistSum = distSum;
          bestTile = { r: gridR, c: gridC };
        }
      } else {
        const distToMage = Math.hypot(piece.row - gridR, piece.col - gridC);
        if (distToMage < closestToMage) {
          closestToMage = distToMage;
          bestTile = { r: gridR, c: gridC };
        }
      }
    }
  }

  if (bestTile && createPiece) {
    const hasWispEnhancement = Boolean(piece.isVeteran || piece.isVeteranWispEnhancement);
    const newWisp = createPiece(bestTile.r, bestTile.c, "snowIceWisp", piece.team, gameStateLocal);
    if (hasWispEnhancement) {
      newWisp.strength = 1;
      newWisp.maxHp = (newWisp.maxHp || 2) + 1;
      newWisp.currentHp = newWisp.maxHp;
      newWisp.def = (newWisp.def ?? 1) + 1;
    }
    if (gameStateLocal.factionPassives?.[piece.team]?.ascension?.WispShepherd) {
      newWisp.maxHp = (newWisp.maxHp || 2) + 1;
      newWisp.currentHp = newWisp.maxHp;
    }
    gameStateLocal.pieces.push(newWisp);
    emitFn(gameStateLocal, { type: "ANIMATION", name: "GlacialFracture", pieceId: piece.id, targetR: tr, targetC: tc, wispId: newWisp.id });
  } else {
    emitFn(gameStateLocal, { type: "ANIMATION", name: "GlacialFracture", pieceId: piece.id, targetR: tr, targetC: tc });
  }
  return true;
}

// SECTION: GLACIAL FRACTURE ABILITY
export const GlacialFractureAbility = {
  name: "Glacial Fracture",
  cooldown: GLACIAL_FRACTURE_VALUES.cooldown,
  requiresTargeting: true,
  circularRange: true,
  range: GLACIAL_FRACTURE_VALUES.range,
  radius: GLACIAL_FRACTURE_VALUES.radius,
  targetType: "any",
  effect: (piece, target, gameState, createPiece) => {
    return executeGlacialFracture(piece, target, gameState, createPiece);
  }
};

// SECTION: FROST DUO DYNAMIC STATS
export function getGlacialMageDynamicStats(piece, gameState) {
  if (!piece || !gameState) return null;
  const pieces = gameState.pieces || [];
  let wispCount = 0;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p && p.key === "snowIceWisp" && p.team === piece.team && p.currentHp > 0) wispCount++;
  }
  return {
    strengthBonus: wispCount >= 2 ? 0.5 : 0,
    controlBonus: 0.2 * wispCount,
    agilityBonus: 0.2 * wispCount
  };
}
