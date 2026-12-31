// Simulation grids keep 1-based indices into their own state's piece list.
// Zero means empty, so even a piece in slot zero is truthy in occupancy checks.
export function allocateSimulationGrid(cache, capacity) {
  const n = Math.min(128, Math.max(32, capacity));
  const bytes = new ArrayBuffer(21 * n + 500);
  cache.obsR = new Float64Array(bytes, 0, n);
  cache.obsC = new Float64Array(bytes, 8 * n, n);
  cache.obsId = new Int32Array(bytes, 16 * n, n);
  cache.occGrid = new Uint32Array(bytes, 20 * n, 100);
  cache.obsKind = new Uint8Array(bytes, 20 * n + 400, n);
  cache.blockerGrid = new Uint8Array(bytes, 21 * n + 400, 100);
}

export function occupant(grid, index) {
  const entry = grid.occGrid[index];
  return grid.indexedPieces ? (entry ? grid.indexedPieces[entry - 1] : null) : entry;
}
