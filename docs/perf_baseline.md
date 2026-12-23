# Engine Performance Baseline

- **Date:** 2026-12-23
- **Git Commit:** `e17a7b6` (working tree includes post-commit optimizations: removed `computeStatSignature` stat cache, per-piece move cache invalidation, shared `spatial` grid in LOS, integer-grid Dijkstra, and exact lazy Voronoi with 0 `--verify` mismatches)
- **Node Version:** `v26.14.0` (satisfies `package.json` requirement `>=24.0.0`)
- **Command:** `npm run bench -- --games=20 --seed=7`

## Summary (3 Runs)

| Run | Overall (ms/turn) | Turns/sec | Early (1–20) | Mid (21–60) | Late (61+) |
|---|---:|---:|---:|---:|---:|
| Run 1 | 0.489 | 2043 | 0.650 | 0.503 | 0.386 |
| **Run 2 (median)** | **0.521** | **1919** | **0.687** | **0.534** | **0.415** |
| Run 3 | 0.542 | 1846 | 0.714 | 0.562 | 0.423 |

- **Turns played:** 1900 (19/20 games reached game-over)
- **Action success:** moves 1567/1688 (92.8%), attacks 656, abilities 325 ok / 1356 failed, no-action turns 8, errors 0
- **Territory verification (`--verify`):** 0 mismatches

## Per-Operation Breakdown (Median Run — Run 2)

| Operation | Avg (µs) | Calls | % of Turn Time |
|---|---:|---:|---:|
| `getValidMoves` | 265.9 | 1793 | 48.2% |
| `move` | 179.5 | 959 | 17.4% |
| `attack` | 178.6 | 729 | 13.2% |
| `switchTurn` | 65.9 | 1884 | 12.5% |
| `ability` | 85.0 | 664 | 5.7% |

## Mid-Game Mode (`--startTurn=40`, 30 measured turns/game)

Command: `npm run bench -- --games=20 --seed=7 --startTurn=40`

- **Overall:** `0.524 ms/turn` (`1910 turns/sec`)
- **Turns measured:** 553 (5/20 games reached game-over within the window)
- **Action success:** moves 445/474 (93.9%), attacks 183, abilities 107 ok / 349 failed, no-action turns 1, errors 0
- **Phases:** mid (turns 21–60) `0.531 ms/turn` (382 turns), late (turns 61+) `0.506 ms/turn` (171 turns)

| Operation | Avg (µs) | Calls | % of Turn Time |
|---|---:|---:|---:|
| `getValidMoves` | 290.3 | 481 | 48.2% |
| `move` | 194.2 | 275 | 18.4% |
| `switchTurn` | 64.8 | 548 | 12.3% |
| `attack` | 177.8 | 199 | 12.2% |
| `ability` | 97.9 | 172 | 5.8% |
