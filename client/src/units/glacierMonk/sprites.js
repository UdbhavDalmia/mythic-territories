/**
 * Glacier Monk (snowGlacierMonk) sprite sheets & state poses.
 * Assets live under /units/sprites/glacierMonk/ (mirroring /sounds/units/glacierMonk/).
 */

const BASE = '/units/sprites/glacierMonk';

export const glacierMonkSprites = {
  idle: {
    src: `${BASE}/idle.webp`,
  },
  move: {
    src: `${BASE}/move.webp`,
    cols: 3,
    rows: 3,
    frameCount: 9,
    fps: 6,
    loop: true,
  },
  alert: {
    src: `${BASE}/alert.webp`,
    radius: 2.2,
  },
  toAlert: {
    src: `${BASE}/toAlert.webp`,
    cols: 3,
    rows: 3,
    frameCount: 9,
    fps: 18,
    loop: false,
  },
  counterStance: {
    src: `${BASE}/counterIdle.webp`,
  },
  counterStanceAlert: {
    src: `${BASE}/counterAlert.webp`,
  },
  toCounterStance: {
    src: `${BASE}/toCounterStance.webp`,
    cols: 4,
    rows: 4,
    frameCount: 16,
    fps: 16,
    loop: false,
  },
  rangedAttack: {
    src: `${BASE}/rangedAttack.webp`,
    cols: 4,
    rows: 4,
    frameCount: 16,
    fps: 28,
    loop: false,
  },
  meleeAttack: {
    src: `${BASE}/meleeAttack.webp`,
    cols: 4,
    rows: 4,
    frameCount: 16,
    fps: 24,
    loop: false,
  },
  death: {
    src: `${BASE}/death.webp`,
    cols: 4,
    rows: 4,
    frameCount: 16,
    fps: 16,
    loop: false,
  },
  projectile: {
    src: `${BASE}/projectile.webp`,
    cols: 2,
    rows: 2,
    frameCount: 4,
    fps: 12,
    loop: true,
  },
};
