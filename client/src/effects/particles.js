// SECTION: IMPORTS
import * as C from '@shared/constants.js';
import { boardFor } from '@shared/modes/battleConfig.js';
import { initCastAnimations } from '../services/spriteAnimator.js';
import { clampDtScale } from './units/helpers.js';

// SECTION: CONSTANTS
export const MAX_BATTLE_PARTICLES = 180;

// SECTION: ATTACK TEXTS
export function drawAttackTexts(ctx, gameState, dt = 16.67) {
  if (!gameState?.attackTexts?.length) return;
  const dtScale = clampDtScale(dt);
  ctx.font = `bold ${C.CELL_SIZE * 0.25}px Arial`;
  ctx.textAlign = 'center';
  for (let i = gameState.attackTexts.length - 1; i >= 0; i--) {
    const t = gameState.attackTexts[i];
    t.alpha -= 0.03 * dtScale;
    if (t.alpha <= 0) {
      gameState.attackTexts.splice(i, 1);
      continue;
    }
    t.y += t.vy * dtScale;
    ctx.fillStyle = `rgba(255, 255, 255, ${t.alpha})`;
    const formattedText = String(t.text).replace(/-?\d+\.\d+/g, (m) => String(Number(parseFloat(m).toFixed(1))));
    ctx.fillText(formattedText, t.x, t.y);
  }
}

// SECTION: PARTICLE POOLS & TERRITORY CACHE
let snowParticlesPool = [];
let ashParticlesPool = [];

const cachedTerritory = {
  snow: { ref: null, count: -1, h1: 0, h2: 0, min: -1, end: -1, cells: [], set: new Set() },
  ash: { ref: null, count: -1, h1: 0, h2: 0, min: -1, end: -1, cells: [], set: new Set() }
};

// SECTION: TERRITORY SIGNATURES & EXTRACTION
function hashItem(h1, h2, value) {
  const str = typeof value === 'string'
    ? value
    : (Array.isArray(value) ? `${value[0]},${value[1]}` : (value && typeof value === 'object' ? `${value.row ?? value.r},${value.col ?? value.c}` : String(value)));
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 16777619) >>> 0;
    h2 = Math.imul(h2 + ch + 131, 2246822519) >>> 0;
  }
  // Separator avoids collisions like ['1,2', '3'] vs ['1', '23']
  h1 = Math.imul(h1 ^ 124, 16777619) >>> 0;
  h2 = Math.imul(h2 + 124, 2246822519) >>> 0;
  return [h1, h2];
}

function computeTerritoryDigest(territory) {
  let count = 0;
  let h1 = 2166136261;
  let h2 = 0x9e3779b1;
  if (!territory) return { count: 0, h1, h2 };

  if (typeof territory.size === 'number' && typeof territory[Symbol.iterator] === 'function') {
    for (const item of territory) {
      [h1, h2] = hashItem(h1, h2, item);
      count++;
    }
  } else if (Array.isArray(territory)) {
    for (let i = 0; i < territory.length; i++) {
      [h1, h2] = hashItem(h1, h2, territory[i]);
      count++;
    }
  } else if (typeof territory === 'object') {
    for (const key in territory) {
      if (Object.prototype.hasOwnProperty.call(territory, key)) {
        [h1, h2] = hashItem(h1, h2, key);
        count++;
      }
    }
  }
  return { count, h1, h2 };
}

function getTerritoryData(territory, team, gameState) {
  const cache = cachedTerritory[team];
  const { min, end } = boardFor(gameState);
  const { count, h1, h2 } = computeTerritoryDigest(territory);

  if (
    cache.ref === territory &&
    cache.count === count &&
    cache.h1 === h1 &&
    cache.h2 === h2 &&
    cache.min === min &&
    cache.end === end
  ) {
    return cache;
  }

  const cells = extractTerritoryCells(territory, min, end);
  const set = new Set();
  for (let i = 0; i < cells.length; i++) set.add(cells[i].key);
  cache.ref = territory;
  cache.count = count;
  cache.h1 = h1;
  cache.h2 = h2;
  cache.min = min;
  cache.end = end;
  cache.cells = cells;
  cache.set = set;
  return cache;
}

// SECTION: EXTRACT TERRITORY CELLS
function extractTerritoryCells(territory, min = 0, end = 9) {
  const result = [];
  const visited = new Set();
  if (!territory) return result;

  const pushItem = (item) => {
    let r, c;
    if (typeof item === 'string') {
      const comma = item.indexOf(',');
      if (comma === -1) return;
      r = Number(item.slice(0, comma));
      c = Number(item.slice(comma + 1));
    } else if (Array.isArray(item) && item.length >= 2) {
      r = Number(item[0]);
      c = Number(item[1]);
    } else {
      return;
    }
    if (!Number.isNaN(r) && !Number.isNaN(c) && r >= min && r < end && c >= min && c < end) {
      const key = `${r},${c}`;
      if (!visited.has(key)) {
        visited.add(key);
        result.push({ r, c, key });
      }
    }
  };

  if (typeof territory.size === 'number' && typeof territory[Symbol.iterator] === 'function') {
    for (const item of territory) pushItem(item);
  } else if (Array.isArray(territory)) {
    for (let i = 0; i < territory.length; i++) pushItem(territory[i]);
  } else if (typeof territory === 'object') {
    for (const key in territory) {
      if (Object.prototype.hasOwnProperty.call(territory, key)) pushItem(key);
    }
  }

  return result;
}

function clampBattleParticles(gameState) {
  const list = gameState?.battleParticles;
  if (list && list.length > MAX_BATTLE_PARTICLES) {
    list.splice(0, list.length - MAX_BATTLE_PARTICLES);
  }
}

// SECTION: DRAW PARTICLES
// Ambient territory snow/ember particles are kept only for standalone drawParticles callers (e.g. unit tests);
// boardRenderer passes { skipAmbient: true } so it renders only its sprite-cached ambient pool.
export function drawParticles(ctx, gameState, dt = 16.67, options = {}) {
  if (!gameState || !ctx) return;
  const dtScale = clampDtScale(dt);

  if (!options?.skipAmbient) {
    const { cells: snowCells, set: snowSet } = getTerritoryData(gameState.snowTerritory, 'snow', gameState);
    const { cells: ashCells, set: ashSet } = getTerritoryData(gameState.ashTerritory, 'ash', gameState);

    const targetSnowCount = snowCells.length > 0 ? Math.min(Math.max(snowCells.length * 3, 8), 50) : 0;
    const targetAshCount = ashCells.length > 0 ? Math.min(Math.max(ashCells.length * 3, 8), 50) : 0;

    // 1. Snow Particles Update & Draw (strictly inside captured territory)
    if (snowCells.length === 0) {
      snowParticlesPool = [];
    } else {
      while (snowParticlesPool.length < targetSnowCount) {
        const cell = snowCells[Math.floor(Math.random() * snowCells.length)];
        snowParticlesPool.push({
          x: cell.c * C.CELL_SIZE + Math.random() * C.CELL_SIZE,
          y: cell.r * C.CELL_SIZE + Math.random() * C.CELL_SIZE,
          vx: (Math.random() - 0.5) * 0.3,
          vy: Math.random() * 0.35 + 0.25,
          radius: Math.random() * 1.5 + 1.2,
          baseAlpha: Math.random() * 0.35 + 0.45,
          alpha: 0,
          fadeIn: true,
          life: Math.floor(Math.random() * 80 + 80),
          maxLife: 160,
          swayOffset: Math.random() * Math.PI * 2
        });
      }
      if (snowParticlesPool.length > targetSnowCount) {
        snowParticlesPool.length = targetSnowCount;
      }
    }

    if (snowParticlesPool.length > 0) {
      if (!gameState.lowDetail) {
        ctx.shadowColor = '#66ccff';
        ctx.shadowBlur = 4;
      }
      for (let i = snowParticlesPool.length - 1; i >= 0; i--) {
        const p = snowParticlesPool[i];
        p.swayOffset += 0.04 * dtScale;
        p.x += (p.vx + Math.sin(p.swayOffset) * 0.25) * dtScale;
        p.y += p.vy * dtScale;
        p.life -= dtScale;

        if (p.fadeIn) {
          p.alpha = Math.min(p.baseAlpha, p.alpha + 0.04 * dtScale);
          if (p.alpha >= p.baseAlpha) p.fadeIn = false;
        } else if (p.life < 20) {
          p.alpha = Math.max(0, p.alpha - 0.03 * dtScale);
        }

        const cellR = Math.floor(p.y / C.CELL_SIZE);
        const cellC = Math.floor(p.x / C.CELL_SIZE);
        const inTerritory = snowSet.has(`${cellR},${cellC}`);

        if (!inTerritory || p.life <= 0 || p.alpha <= 0) {
          if (snowCells.length > 0) {
            const cell = snowCells[Math.floor(Math.random() * snowCells.length)];
            p.x = cell.c * C.CELL_SIZE + Math.random() * C.CELL_SIZE;
            p.y = cell.r * C.CELL_SIZE + Math.random() * 6;
            p.life = Math.floor(Math.random() * 80 + 80);
            p.alpha = 0;
            p.fadeIn = true;
          } else {
            snowParticlesPool.splice(i, 1);
            continue;
          }
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(180, 230, 255, ${p.alpha})`;
        ctx.fill();
      }
      ctx.shadowBlur = 0;
    }

    // 2. Ash Particles Update & Draw (strictly inside captured territory)
    if (ashCells.length === 0) {
      ashParticlesPool = [];
    } else {
      while (ashParticlesPool.length < targetAshCount) {
        const cell = ashCells[Math.floor(Math.random() * ashCells.length)];
        ashParticlesPool.push({
          x: cell.c * C.CELL_SIZE + Math.random() * C.CELL_SIZE,
          y: cell.r * C.CELL_SIZE + Math.random() * C.CELL_SIZE,
          vx: (Math.random() - 0.5) * 0.35,
          vy: -(Math.random() * 0.4 + 0.25),
          radius: Math.random() * 1.5 + 1.2,
          baseAlpha: Math.random() * 0.35 + 0.45,
          alpha: 0,
          fadeIn: true,
          life: Math.floor(Math.random() * 80 + 80),
          maxLife: 160,
          wobbleOffset: Math.random() * Math.PI * 2
        });
      }
      if (ashParticlesPool.length > targetAshCount) {
        ashParticlesPool.length = targetAshCount;
      }
    }

    if (ashParticlesPool.length > 0) {
      if (!gameState.lowDetail) {
        ctx.shadowColor = '#ff6622';
        ctx.shadowBlur = 4;
      }
      for (let i = ashParticlesPool.length - 1; i >= 0; i--) {
        const p = ashParticlesPool[i];
        p.wobbleOffset += 0.05 * dtScale;
        p.x += (p.vx + Math.cos(p.wobbleOffset) * 0.25) * dtScale;
        p.y += p.vy * dtScale;
        p.life -= dtScale;

        if (p.fadeIn) {
          p.alpha = Math.min(p.baseAlpha, p.alpha + 0.04 * dtScale);
          if (p.alpha >= p.baseAlpha) p.fadeIn = false;
        } else if (p.life < 20) {
          p.alpha = Math.max(0, p.alpha - 0.03 * dtScale);
        }

        const cellR = Math.floor(p.y / C.CELL_SIZE);
        const cellC = Math.floor(p.x / C.CELL_SIZE);
        const inTerritory = ashSet.has(`${cellR},${cellC}`);

        if (!inTerritory || p.life <= 0 || p.alpha <= 0) {
          if (ashCells.length > 0) {
            const cell = ashCells[Math.floor(Math.random() * ashCells.length)];
            p.x = cell.c * C.CELL_SIZE + Math.random() * C.CELL_SIZE;
            p.y = (cell.r + 1) * C.CELL_SIZE - Math.random() * 6;
            p.life = Math.floor(Math.random() * 80 + 80);
            p.alpha = 0;
            p.fadeIn = true;
          } else {
            ashParticlesPool.splice(i, 1);
            continue;
          }
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 120, 50, ${p.alpha})`;
        ctx.fill();
      }
      ctx.shadowBlur = 0;
    }

    // Sync with gameState arrays for backwards-compatibility
    gameState.snowParticles = snowParticlesPool;
    gameState.ashParticles = ashParticlesPool;
  }

  gameState.battleParticles = gameState.battleParticles || [];

  // 3. Battle Particles (capped to keep frame times flat under heavy effects)
  clampBattleParticles(gameState);
  for (let i = gameState.battleParticles.length - 1; i >= 0; i--) {
    const p = gameState.battleParticles[i];
    p.alpha -= 0.02 * dtScale;
    if (p.alpha <= 0.03) {
      gameState.battleParticles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dtScale;
    p.y += p.vy * dtScale;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${p.color},${p.alpha})`;
    ctx.fill();
  }
}

// SECTION: DRAW PROJECTILES
export function drawProjectiles(ctx, gameState, dt = 16.67) {
  if (!gameState?.projectiles?.length) return;
  const dtScale = clampDtScale(dt);
  const shadowBlurAmount = gameState.lowDetail ? 4 : 15;
  for (let i = gameState.projectiles.length - 1; i >= 0; i--) {
    const proj = gameState.projectiles[i];
    const targetX = proj.targetCol * C.CELL_SIZE + C.CELL_SIZE / 2;
    const targetY = proj.targetRow * C.CELL_SIZE + C.CELL_SIZE / 2;
    const dx = targetX - proj.x;
    const dy = targetY - proj.y;
    const dist = Math.hypot(dx, dy);
    const step = proj.speed * dtScale;

    if (dist < step) {
      proj.onHit(proj.target);
      gameState.projectiles.splice(i, 1);
      continue;
    }

    proj.x += (dx / dist) * step;
    proj.y += (dy / dist) * step;

    ctx.fillStyle = proj.color;
    ctx.shadowColor = proj.color;
    ctx.shadowBlur = shadowBlurAmount;
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, proj.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
}

// SECTION: DRAW SHOCKWAVES
export function drawShockwaves(ctx, gameState, dt = 16.67) {
  if (!gameState?.shockwaves?.length) return;
  if (gameState.shockwaves.length > 40) {
    gameState.shockwaves.splice(0, gameState.shockwaves.length - 40);
  }
  const dtScale = clampDtScale(dt);
  ctx.save();
  for (let i = gameState.shockwaves.length - 1; i >= 0; i--) {
    const wave = gameState.shockwaves[i];
    wave.radius += 3 * dtScale;
    wave.life -= (gameState.lowDetail ? 0.05 : 0.025) * dtScale;
    if (wave.life <= 0) {
      gameState.shockwaves.splice(i, 1);
      continue;
    }
    ctx.beginPath();
    ctx.arc(wave.x, wave.y, wave.radius, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${wave.color}, ${wave.life})`;
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  ctx.restore();
}

// SECTION: SPAWN HELPERS
export function initParticles(gameState) {
  snowParticlesPool = [];
  ashParticlesPool = [];
  for (const team of ['snow', 'ash']) {
    cachedTerritory[team].ref = null;
    cachedTerritory[team].count = -1;
    cachedTerritory[team].h1 = 0;
    cachedTerritory[team].h2 = 0;
    cachedTerritory[team].min = -1;
    cachedTerritory[team].end = -1;
    cachedTerritory[team].cells = [];
    cachedTerritory[team].set = new Set();
  }
  if (gameState) {
    gameState.snowParticles = snowParticlesPool;
    gameState.ashParticles = ashParticlesPool;
    gameState.battleParticles = [];
    gameState.shockwaves = [];
    gameState.shrineParticles = [];
    gameState.shrineArcs = [];
    gameState.frostfallShards = [];
    gameState.knownFrostfallBlessings = [];
    gameState.dyingFrostfallBlessings = [];
    gameState.frostfallBlessings = [];
    gameState.frostVignette = null;
    gameState.deathMeteorAnimations = [];
    gameState.deathMeteors = [];
    gameState.blizzardStorms = [];
    gameState.glacialFractureAnimations = [];
    gameState.aColdFarewellAnimations = [];
    gameState.farewellVignette = null;
    initCastAnimations(gameState);
  }
}

export function spawnBattleParticles(attacker, defender, gameState) {
  if (!gameState || !attacker || !defender) return;
  gameState.battleParticles = gameState.battleParticles || [];
  const color = attacker.team === 'snow' ? '150,200,255' : '255,100,80';
  const startX = attacker.col * C.CELL_SIZE + C.CELL_SIZE / 2;
  const startY = attacker.row * C.CELL_SIZE + C.CELL_SIZE / 2;
  const endX = defender.col * C.CELL_SIZE + C.CELL_SIZE / 2;
  const endY = defender.row * C.CELL_SIZE + C.CELL_SIZE / 2;
  const angle = Math.atan2(endY - startY, endX - startX);

  for (let i = 0; i < 15; i++) {
    const speed = Math.random() * 2 + 1;
    gameState.battleParticles.push({
      x: startX,
      y: startY,
      vx: Math.cos(angle) * speed + (Math.random() - 0.5),
      vy: Math.sin(angle) * speed + (Math.random() - 0.5),
      alpha: 1,
      radius: Math.random() * 3 + 2,
      color
    });
  }
  clampBattleParticles(gameState);
}

// SECTION: SPAWN MARK HIT PARTICLES
export function spawnMarkHitParticles(hitTarget, gameState) {
  if (!gameState || !hitTarget) return;
  gameState.battleParticles = gameState.battleParticles || [];
  const x = hitTarget.col * C.CELL_SIZE + C.CELL_SIZE / 2;
  const y = hitTarget.row * C.CELL_SIZE + C.CELL_SIZE / 2;
  for (let i = 0; i < 25; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = Math.random() * 3 + 1;
    gameState.battleParticles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      alpha: 1,
      radius: Math.random() * 2 + 1,
      color: '255, 100, 0'
    });
  }
  clampBattleParticles(gameState);
}
