/**
 * Permafrost Ravager Abilities
 * - Active: Avalanche Charge (Bull-style straight-line charge: smashes walls/pillars, deals 2 dmg & knocks enemies aside)
 */

export const AVALANCHE_CHARGE_VALUES = {
  cooldown: 6,
  range: 4,
  damage: 2
};

function getPieceAt(r, c, pieces = []) {
  return pieces.find((p) => Math.hypot(p.row - r, p.col - c) < 0.7) || null;
}

function pointToSegmentDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/**
 * Active Ability: Avalanche Charge
 * Barrels in a straight line to the target tile, destroying any Glacial Walls or
 * Obsidian Pillars in its path, dealing 2 damage and knocking aside (1 tile perpendicular)
 * every enemy caught along the charge line.
 */
export const AvalancheChargeAbility = {
  name: "Avalanche Charge",
  cooldown: AVALANCHE_CHARGE_VALUES.cooldown,
  requiresTargeting: true,
  range: AVALANCHE_CHARGE_VALUES.range,
  targetType: "any",
  canBeBlocked: false,
  effect: (p, t, gs) => {
    const startR = p.row;
    const startC = p.col;
    const endR = t.r;
    const endC = t.c;

    // Destroy Glacial Walls and Obsidian Pillars along the charge line
    if (Array.isArray(gs.glacialWalls)) {
      gs.glacialWalls = gs.glacialWalls.filter(
        (w) => pointToSegmentDist(w.row, w.col, startR, startC, endR, endC) > 0.85
      );
    }
    if (Array.isArray(gs.obsidianPillars)) {
      gs.obsidianPillars = gs.obsidianPillars.filter(
        (op) => pointToSegmentDist(op.row, op.col, startR, startC, endR, endC) > 0.85
      );
    }

    // Hit and knock aside enemies along the charge line FIRST
    const dx = endC - startC;
    const dy = endR - startR;
    const len = Math.hypot(dy, dx) || 1;
    const perpR = -dx / len;
    const perpC = dy / len;

    const hitEnemies = (gs.pieces || []).filter(
      (u) =>
        u &&
        u.id !== p.id &&
        u.team !== p.team &&
        (u.currentHp === undefined || u.currentHp > 0) &&
        pointToSegmentDist(u.row, u.col, startR, startC, endR, endC) <= 0.85
    );

    gs.lastAvalancheKnocks = [];
    for (const enemy of hitEnemies) {
      const baseHp = enemy.currentHp ?? enemy.maxHp ?? 7;
      enemy.currentHp = Math.max(0, Math.round((baseHp - AVALANCHE_CHARGE_VALUES.damage) * 10) / 10);

      // Knock aside 1.4 units perpendicular so enemy lands clearly clear of Ravager
      const oldR = enemy.row;
      const oldC = enemy.col;
      const sideSign = (enemy.row - startR) * perpR + (enemy.col - startC) * perpC >= 0 ? 1 : -1;
      const destR = Math.round((enemy.row + perpR * sideSign * 1.4) * 100) / 100;
      const destC = Math.round((enemy.col + perpC * sideSign * 1.4) * 100) / 100;
      if (destR >= 0 && destR <= 9 && destC >= 0 && destC <= 9 && !getPieceAt(destR, destC, gs.pieces)) {
        enemy.row = destR;
        enemy.col = destC;
        const projT = Math.max(0, Math.min(1, ((oldR - startR) * dy + (oldC - startC) * dx) / ((dy * dy + dx * dx) || 1)));
        enemy.knockbackDelay = Math.round(Math.max(0.08, projT * 0.4) * 100) / 100;
        gs.lastAvalancheKnocks.push({ id: enemy.id, oldR, oldC, newR: destR, newC: destC, tAlong: projT });
      }
    }

    // Move Ravager to target tile if empty (or now cleared)
    if (!getPieceAt(endR, endC, gs.pieces)) {
      p.row = endR;
      p.col = endC;
    }
  }
};
