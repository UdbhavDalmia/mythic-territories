# Q1: `candidates()` Never Empty Report

**Node Version:** `v26.14.0`  
**Rules:** Real rules only (`testMode = false`).  
**Files changed:** `shared/ai/candidates.js`, `test/ai/candidates-nonempty.test.js`, `docs/ai/reports/q1-candidates-nonempty.md`.

## 1. Fixes Applied (`shared/ai/candidates.js`)

1. **Empty-pool fallback after `-0.5` cutoff (from `candidates-empty-pool-fix.patch`):**  
   When `must.length + rest.length < Math.max(minKeep || 0, 12)`, fill up to `floor` with the highest-scoring remaining finite-score actions. Also recorded `preFallbackCount` in non-enumerable `stats`.
2. **Additional bug caught by the 2,000-game test:**  
   In the `gs.shrineIsOverloaded && gs.trappedPiece != null` early-return branch (line 747), when `trapped.team !== side` (or `trapped` was null/dead), `candidates()` returned `[]` early — causing **20 empty pools** across the first 2,000-game run (12 in `approach_vs_random`, 8 in `mcts40_vs_approach`). Guarded with `if (out.length > 0) return out;` so it falls through to normal scoring instead of returning `[]`.

## 2. 2,000-Game Verification Results

Command: `node --import ./test/helpers/registerHooks.js <scratch>/q1_2000_games.mjs` (6 workers, `maxPlies = 80`, elapsed `155.2s`).

| Mode | Games | Turns | Empty Pools (Before Fix 2) | Empty Pools (After Fix 2) | Turns `< 6` Before Fallback |
|---|---:|---:|---:|---:|---:|
| `approach_vs_random` (seeds 100000–100899) | 900 | 71,879 | 12 | **0** | 17 |
| `random_vs_random` (seeds 200000–200899) | 900 | 72,000 | 0 | **0** | 0 |
| `mcts40_vs_approach` (seeds 300000–300199) | 200 | 16,000 | 8 | **0** | 0 |
| **Total** | **2,000** | **159,879** | **20** | **0** | **17 (0.011%)** |

### Turns `< 6` Passing `-0.5` Cutoff Before Fallback (by Phase)
| Game Phase | Turns | `< 6` Before Fallback | Share |
|---|---:|---:|---:|
| `early (0-9)` | 20,000 | 0 | 0.000% |
| `mid (10-24)` | 30,000 | 0 | 0.000% |
| `late (25+)` | 109,879 | **17** | **0.015%** |

## 3. Gate

| Gate | Status | Measured | Target | Margin |
|---|---|---|---|---|
| 0 empty pools in 2,000 games | **PASS** | `0 / 159,879` turns | `0` | Exact |

## 4. Open Issues / Out of OWNS

- **Step 3 (assertion inside `search()`):** `shared/ai/mcts.js` is not listed in `OWNS` for Q1, so it was not modified. Adding an empty-root-pool throw/log guard inside `search()` should be done in a separate change owning `shared/ai/mcts.js`.
- Did **not** modify scoring, the `-0.5` cutoff for ordinary positions, or `MAX_KEEP`.
