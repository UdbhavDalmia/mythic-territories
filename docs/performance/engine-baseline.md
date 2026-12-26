# Engine Performance Baseline

- **Date:** 2026-12-23
- **Node Version:** `v26.14.0` (satisfies `package.json` requirement `>=24.0.0`)

## Real-Mode Baseline (`testMode=false`, `--policy=approach`, `--allMoves`)

Command: `npm run bench -- --games=20 --seed=7 --policy=approach --allMoves`

| Run | Overall (ms/turn) | Turns/sec | Early (1–20) | Mid (21–60) | Late (61+) |
|---|---:|---:|---:|---:|---:|
| Run 1 | 0.267 | 3743 | 0.246 | 0.312 | 0.240 |
| **Run 2 (median)** | **0.283** | **3538** | **0.270** | **0.324** | **0.255** |
| Run 3 | 0.293 | 3417 | 0.263 | 0.333 | 0.272 |

- **Turns played:** 2,208 (`20/20` games reached game-over within 150 turns, `0` errors)
- **Action success:** moves 2,086/2,282 (`91.4%`), attacks 691, abilities 112 ok / 384 failed / 1,188 ready but not tried, no-action turns 10

### Per-Operation Breakdown (Median Run — Run 2)

| Operation | Avg (µs) | Calls | % of Turn Time |
|---|---:|---:|---:|
| `move` | 145.1 | 1,498 | 34.8% |
| `legalActions(all)` | **79.9** | 2,188 | 28.0% |
| `attack` | 124.0 | 784 | 15.6% |
| `switchTurn` | 38.7 | 2,190 | 13.6% |
| `getValidMoves` | 7.9 | 2,440 | 3.1% |
| `ability` | 37.9 | 496 | 3.0% |

### Top 12 Self-Time Functions (`--policy=approach --allMoves`, 588 samples)

| Samples | % | Function |
|---:|---:|---|
| 68 | 11.6% | `syncTerritorySetsFromVoronoi` (`shared/voronoi.js:461`) |
| 66 | 11.2% | `getValidMoves` (`shared/utils.js:937`) |
| 41 | 7.0% | `(anonymous)` (`bench/engine_bench.mjs:251`) |
| 40 | 6.8% | `clipPolygonWithHalfPlane` (`shared/voronoi.js:92`) |
| 33 | 5.6% | `createBoundedPolygon` (`shared/voronoi.js:46`) |
| 32 | 5.4% | `(anonymous)` (`shared/voronoi.js:177`) |
| 26 | 4.4% | `getEffectiveControl` (`shared/utils.js:544`) |
| 26 | 4.4% | `updateVoronoiState` (`shared/logic.js:42`) |
| 21 | 3.6% | `(garbage collector)` |
| 19 | 3.2% | `computePowerDiagram` (`shared/voronoi.js:171`) |
| 17 | 2.9% | `getEffectiveStrength` (`shared/utils.js:334`) |
| 16 | 2.7% | `getFormationSynergy` (`shared/utils.js:204`) |

> **Why `attack` / `move` dominate in real mode:** `move` (`145.1 µs`) and `attack` (`124.0 µs`) trigger `checkTerritoryThresholds` → `updateVoronoiState` → `computePowerDiagram` + `syncTerritorySetsFromVoronoi`, accounting for ~39% of all sampled CPU time. During AI search, `estimateTerritoryScores` skips polygon clipping entirely.

---

## Previous Table — `testMode=true (not representative)`

Command: `npm run bench -- --games=20 --seed=7` (with `testMode=true`, where every unit gets `moveRadius=10`)

| Run | Overall (ms/turn) | Turns/sec | Early (1–20) | Mid (21–60) | Late (61+) |
|---|---:|---:|---:|---:|---:|
| Run 1 | 0.489 | 2043 | 0.650 | 0.503 | 0.386 |
| **Run 2 (median)** | **0.521** | **1919** | **0.687** | **0.534** | **0.415** |
| Run 3 | 0.542 | 1846 | 0.714 | 0.562 | 0.423 |
