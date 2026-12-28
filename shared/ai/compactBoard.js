// Scratch columns for synchronous candidate scoring. No references to game
// objects are retained. Unusual IDs use a sparse side table without coercion.
class Column {
  constructor(Type) {
    this.data = new Type(128);
    this.extra = new Map();
  }
  set(id, value) {
    if (Number.isInteger(id) && id >= 0 && id < this.data.length) this.data[id] = value;
    else this.extra.set(id, value);
  }
  get(id) {
    return Number.isInteger(id) && id >= 0 && id < this.data.length ? this.data[id] : this.extra.get(id);
  }
  clear() {
    this.data.fill(0);
    this.extra.clear();
  }
}

export class CompactBoard {
  occupancy = new Int32Array(100);
  hpMap = new Column(Float64Array);
  moveRad = new Column(Float64Array);
  atkRad = new Column(Float64Array);
  ranged = new Column(Uint8Array);
  fractional = false;

  reset() {
    this.occupancy.fill(-1);
    this.fractional = false;
    this.hpMap.clear();
    this.moveRad.clear();
    this.atkRad.clear();
    this.ranged.clear();
  }

  place(p, index) {
    if (!Number.isInteger(p.row) || !Number.isInteger(p.col)) {
      this.fractional = true;
    } else if (p.row >= 0 && p.row < 10 && p.col >= 0 && p.col < 10) {
      this.occupancy[p.row * 10 + p.col] = index;
    }
  }
}

// Simulation grids keep indices into their own state's piece list. Zero
// means empty, so even a piece in slot zero is truthy in occupancy checks.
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

// Dense slots, independent of unit IDs. Reused only during synchronous
// evaluation. Externally returned contexts own their buffers.
export class EvaluationBoard {
  occupied = new Uint8Array(100);
  data = new Float64Array(32 * 5);

  reset(size) {
    this.occupied.fill(0);
    if (size * 5 > this.data.length) this.data = new Float64Array(size * 5);
  }

  write(i, p, hp, str, def) {
    const k = 5 * i;
    this.data[k] = p.row;
    this.data[k + 1] = p.col;
    this.data[k + 2] = hp;
    this.data[k + 3] = str;
    this.data[k + 4] = def;
    const r = Math.round(p.row), c = Math.round(p.col);
    if (r >= 0 && r < 10 && c >= 0 && c < 10) this.occupied[r * 10 + c] = 1;
  }
}
