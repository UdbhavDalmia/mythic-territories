import * as C from '@shared/constants.js';

/**
 * Spawns The Reaper's Toll soul-scythe slash & stat-siphon particle stream.
 */
export function spawnTheReapersTollEffect(reaper, targetR, targetC, gameState) {
  if (!gameState) return;
  if (!gameState.reapersTollAnimations) gameState.reapersTollAnimations = [];

  const CS = C.CELL_SIZE;
  const rx = ((reaper?.col ?? targetC) + 0.5) * CS;
  const ry = ((reaper?.row ?? targetR) + 0.5) * CS;
  const tx = (targetC + 0.5) * CS;
  const ty = (targetR + 0.5) * CS;

  const wisps = Array.from({ length: 8 }, (_, idx) => ({
    delay: idx * 2,
    curveSign: idx % 2 === 0 ? 1 : -1,
    curveAmp: 14 + (idx % 3) * 8,
    size: 2.2 + (idx % 3) * 0.8,
    isGold: idx % 2 === 1
  }));

  gameState.reapersTollAnimations.push({
    rx,
    ry,
    tx,
    ty,
    ticks: 0,
    maxTicks: 46,
    wisps
  });
}

/**
 * Draws active Reaper's Toll siphon rings and cast scythe/wisp animations.
 */
export function drawTheReapersTollAnimations(ctx, gameState) {
  if (!ctx || !gameState) return;
  const CS = C.CELL_SIZE;
  const now = performance.now() * 0.003;

  // 1. Subtle persistent siphon indicators while TheReapersTolls debuffs/buffs remain active
  if (Array.isArray(gameState.TheReapersTolls) && Array.isArray(gameState.pieces)) {
    for (const toll of gameState.TheReapersTolls) {
      if (toll.duration !== undefined && toll.duration <= 0) continue;
      const harvester = gameState.pieces.find(
        p => p.id === toll.harvesterId && (typeof p.currentHp !== 'number' || p.currentHp > 0)
      );
      const target = gameState.pieces.find(
        p => p.id === toll.targetId && (typeof p.currentHp !== 'number' || p.currentHp > 0)
      );

      if (target) {
        const tx = (target.col + 0.5) * CS;
        const ty = (target.row + 0.5) * CS;
        const pulse = 0.55 + 0.25 * Math.sin(now * 2.2);
        ctx.save();
        ctx.strokeStyle = `rgba(220, 38, 38, ${0.42 * pulse})`;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(tx, ty, CS * 0.34, now * 0.6, now * 0.6 + Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (harvester) {
        const hx = (harvester.col + 0.5) * CS;
        const hy = (harvester.row + 0.5) * CS;
        const pulse = 0.55 + 0.25 * Math.cos(now * 2.2);
        ctx.save();
        ctx.strokeStyle = `rgba(251, 146, 60, ${0.45 * pulse})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(hx, hy, CS * 0.36, -now * 0.5, -now * 0.5 + Math.PI * 1.4);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // 2. Active cast animation: crimson scythe slash + siphoned soul wisps returning to Reaper
  if (!Array.isArray(gameState.reapersTollAnimations) || gameState.reapersTollAnimations.length === 0) return;

  for (let i = gameState.reapersTollAnimations.length - 1; i >= 0; i--) {
    const anim = gameState.reapersTollAnimations[i];
    anim.ticks++;

    if (anim.ticks >= anim.maxTicks) {
      gameState.reapersTollAnimations.splice(i, 1);
      continue;
    }

    const tNorm = anim.ticks / anim.maxTicks;
    const fade = tNorm > 0.72 ? Math.max(0, (1 - tNorm) / 0.28) : 1;

    // A. Crimson Scythe Crescent Slash at target (ticks 1..20)
    if (anim.ticks <= 22) {
      const slashProgress = Math.min(1, anim.ticks / 12);
      const slashFade = anim.ticks > 12 ? Math.max(0, (22 - anim.ticks) / 10) : 1;
      const radius = CS * (0.28 + 0.22 * slashProgress);
      const startAngle = -Math.PI * 0.85 + slashProgress * 0.5;
      const endAngle = startAngle + Math.PI * 1.05 * slashProgress;

      ctx.save();
      ctx.strokeStyle = `rgba(239, 68, 68, ${0.85 * slashFade})`;
      ctx.lineWidth = 5 * slashFade + 1.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(anim.tx, anim.ty, radius, startAngle, endAngle);
      ctx.stroke();

      ctx.strokeStyle = `rgba(254, 215, 170, ${0.9 * slashFade})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(anim.tx, anim.ty, radius * 0.96, startAngle + 0.1, endAngle);
      ctx.stroke();
      ctx.restore();
    }

    // B. Siphoned soul wisps arcing from target back to Ash Reaper
    const dx = anim.rx - anim.tx;
    const dy = anim.ry - anim.ty;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist;
    const ny = dx / dist;

    ctx.save();
    for (const w of anim.wisps) {
      const localTick = anim.ticks - w.delay;
      if (localTick < 0 || localTick > 28) continue;
      const p = localTick / 28;
      const ease = 1 - Math.pow(1 - p, 2);
      const arcOffset = Math.sin(p * Math.PI) * w.curveAmp * w.curveSign;
      const wx = anim.tx + dx * ease + nx * arcOffset;
      const wy = anim.ty + dy * ease + ny * arcOffset;
      const wAlpha = Math.sin(p * Math.PI) * fade;

      ctx.fillStyle = w.isGold
        ? `rgba(251, 191, 36, ${0.85 * wAlpha})`
        : `rgba(239, 68, 68, ${0.85 * wAlpha})`;
      ctx.beginPath();
      ctx.arc(wx, wy, w.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // C. Absorption pulse on the Ash Reaper as wisps arrive
    if (anim.ticks >= 20) {
      const absorbP = Math.min(1, (anim.ticks - 20) / 26);
      const absorbAlpha = Math.sin(absorbP * Math.PI);
      const pulseR = CS * (0.24 + absorbP * 0.24);
      ctx.save();
      ctx.strokeStyle = `rgba(251, 146, 60, ${0.75 * absorbAlpha})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(anim.rx, anim.ry, pulseR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
}

export const ashReaperEffects = {
  spawnTheReapersTollEffect,
  drawTheReapersTollAnimations
};
export default ashReaperEffects;
