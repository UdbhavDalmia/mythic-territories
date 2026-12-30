// Board indices stay on the Classic grid. The outer ring is inactive in Quick.
export const OPENING_COOLDOWN = 2;

export const QUICK_LAYOUT = {
  bottomLayout: [
    [8, 4, 'snowFrostLord'], [8, 3, 'snowGlacierMonk'], [8, 6, 'snowFrostArcher'],
    [7, 4, 'snowYeti'], [7, 2, 'snowIcebladeDuelist'], [7, 7, 'snowGlacialBrute']
  ],
  topLayout: [
    [1, 5, 'ashAshTyrant'], [1, 6, 'ashAshReaper'], [1, 3, 'ashScorchPriest'],
    [2, 5, 'ashFurnaceGolem'], [2, 7, 'ashAshblade'], [2, 2, 'ashBloodWing']
  ]
};

// Internal storage and canvas coordinates retain their ten-cell stride.
// Only these two geometries are playable.
export const CLASSIC9_LAYOUT = {
  bottomLayout: [
    [8, 4, 'snowFrostLord'], [8, 2, 'snowSoulLinker'], [8, 6, 'snowFrostArcher'],
    [7, 4, 'snowYeti'], [7, 1, 'snowIcebladeDuelist'], [7, 7, 'snowGlacialBrute'],
    [7, 3, 'snowGlacierMonk'], [7, 5, 'snowGlacialMage']
  ],
  topLayout: [
    [0, 4, 'ashAshTyrant'], [0, 6, 'ashObsidianBinder'], [0, 2, 'ashScorchPriest'],
    [1, 4, 'ashFurnaceGolem'], [1, 7, 'ashAshblade'], [1, 1, 'ashAshReaper'],
    [1, 5, 'ashBloodWing'], [1, 3, 'ashMagmaShaper']
  ]
};

function geometry(size, min, layout, cacheBit) {
  const end = min + size;
  return Object.freeze({
    size, min, end, max: end - 1, center: min + (size - 1) / 2,
    layout, cacheBit, area: size * size,
    bounds: Object.freeze({ minX: min, minY: min, maxX: end, maxY: end })
  });
}

export const isBattleFormat = value => value === 'quick' || value === 'classic9';
const quick = geometry(8, 1, QUICK_LAYOUT, 2048);
const classic9 = geometry(9, 0, CLASSIC9_LAYOUT, 4096);
const cross = [[3, 4], [4, 5], [4, 3], [5, 4], [4, 4]];

export const isQuick = gs => gs?.battleFormat === 'quick';
export const boardFor = gs => isQuick(gs) ? quick : classic9;
export const shrineTiles = (gs, fallback) => boardFor(gs) === classic9 ? cross : fallback;
export const territoryThreshold = (gs, standard) => Math.ceil(standard * boardFor(gs).area / 100);

export function insideBoard(gs, r, c) {
  const { min, max } = boardFor(gs);
  return r >= min && r <= max && c >= min && c <= max;
}

export function validBoardTarget(gs, target) {
  return !target || (insideBoard(gs, target.r, target.c) &&
    (!target.target1 || insideBoard(gs, target.target1.r ?? target.target1.row, target.target1.c ?? target.target1.col)));
}
