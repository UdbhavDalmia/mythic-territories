# EvalCtx (`buildCtx`) Cold-Cache Report (T4b)

## Benchmark (`bench/ctx_bench.mjs`, n=1,000)
| Case | Mean (µs) | p50 (µs) | p95 (µs) | Gate | Status |
|---|---:|---:|---:|---:|---|
| Cold (`cloneForSearch` + `applyAction`) | **47.52** | 38.83 | 94.13 | ≤ 60 µs | PASS |
| Warm (repeated state) | 35.15 | 34.46 | 36.63 | — | — |

## Fields & Behavior
- **Shrine**: No single `shrinePos` field exists on `gs`. `C.SHAPES.shrineArea` is `[[4,4],[4,5],[5,4],[5,5]]` (center `row: 4.5, col: 4.5`). State fields used: `gs.shrineIsOverloaded` (boolean), `gs.trappedPiece` (piece `id` or `null`), `gs.factionPassives[team].ascension.isChosen` (boolean).
- **`synergyActive`**: Computed directly from precomputed `getSynergyTier` values per team, matching `getFormationSynergy`. Verified equal on 200 real positions in `test/unit/ai_ctx.test.js`.
- **Territory**: Uses `gs.snowTerritory.size` / `gs.ashTerritory.size` (`exact: true`) by default, or `gs._estSnowCount` / `gs._estAshCount` (`exact: false`) when `gs.searchMode` is set and both exist. Threshold is `C.TERRITORY_UNLOCK_THRESHOLD` (`30`).
- **Not implemented**: Monk Counter-Stance and Blood Wing Coiled Strike reach extras (ignored per spec); separate CPU profiler top-8 self-time breakdown.
