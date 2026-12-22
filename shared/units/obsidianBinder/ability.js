/**
 * Obsidian Binder Abilities
 * - Active: Molten Tether (Range 3, Cooldown 4)
 *   Links target enemy to another enemy within 2.5 tiles (or Obsidian Binder if none) for 2 turns (3 Veteran).
 *   Yanks the second enemy 1 tile closer on cast, slows by -0.5 Agility (-0.8 Veteran),
 *   prevents moving >2 tiles apart, echoes 50% (65% Veteran) damage, and triggers Chain Snap
 *   (2.0 unavoidable damage + 1-turn Rooted) if either linked unit dies.
 */

export const MOLTEN_TETHER_VALUES = {
  cooldown: 4,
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

export const MoltenTetherAbility = {
  name: "Molten Tether",
  cooldown: MOLTEN_TETHER_VALUES.cooldown,
  requiresTargeting: true,
  range: MOLTEN_TETHER_VALUES.range,
  targetType: "enemy",
  canBeBlocked: true,
  effect: (p, t, gs) => {
    const pieces = gs?.pieces || [];
    const target1 = pieces.find(
      (u) =>
        u &&
        u.team !== p.team &&
        Math.round(u.row) === t.r &&
        Math.round(u.col) === t.c &&
        (u.currentHp === undefined || u.currentHp > 0)
    );
    if (!target1) return null;

    // Find nearest living enemy within 2.5 tiles of target1; fallback to Obsidian Binder
    let target2 = null;
    let bestDist = Infinity;
    for (const u of pieces) {
      if (!u || u.id === target1.id || u.team === p.team) continue;
      if (typeof u.currentHp === "number" && u.currentHp <= 0) continue;
      const d = Math.hypot(u.row - target1.row, u.col - target1.col);
      if (d <= MOLTEN_TETHER_VALUES.linkRadius && d < bestDist) {
        bestDist = d;
        target2 = u;
      }
    }
    if (!target2) target2 = p;

    // Yank target2 1 tile closer to target1 if target2 is an enemy
    if (target2.id !== p.id) {
      const dr = Math.sign(target1.row - target2.row);
      const dc = Math.sign(target1.col - target2.col);
      const pullR = target2.row + dr;
      const pullC = target2.col + dc;
      const rows = gs?.boardRows || 10;
      const cols = gs?.boardCols || 10;
      const occupied = pieces.some(
        (u) => u && Math.round(u.row) === pullR && Math.round(u.col) === pullC && (u.currentHp === undefined || u.currentHp > 0)
      );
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

    gs.debuffs = gs.debuffs || [];
    gs.debuffs.push({
      pieceId: target1.id,
      name: "MoltenTetherAgi",
      amount: agiDebuff,
      duration,
      team: p.team
    });
    if (target2.id !== p.id) {
      gs.debuffs.push({
        pieceId: target2.id,
        name: "MoltenTetherAgi",
        amount: agiDebuff,
        duration,
        team: p.team
      });
    }

    return { unitAId: target1.id, unitBId: target2.id, duration, echoRatio, agiDebuff };
  }
};
