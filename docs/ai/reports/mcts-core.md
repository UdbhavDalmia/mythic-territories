# P4a: MCTS Core Report

**Node Version:** `v26.14.0`  
**Machine:** Apple A18 Pro (6 cores)  
**Rules:** Real rules only (`testMode = false`).  
**Cache state:** Cold (fresh `cloneForSearch` + `applyAction` per expansion breakdown step).  
**Status:** Historical snapshot (originally uncommitted).

## 1. Files Created / Changed

- Created `shared/ai/mcts.js` — pure, deterministic, Web-Worker-safe MCTS core (`search(gs, opts)`).
- Created `test/ai/mcts-core.test.js` — win-in-one, forced-defense, determinism, time budget, and legality tests.
- Edited `client/src/components/lobby/ModeSelectModal.jsx` — enabled **Ancient Trials (AI)** button navigating to `GAME` with `{ mode: 'local', ai: '1' }` (explicitly requested by user).
- Created `docs/ai/reports/mcts-core.md` (originally `docs/ai_mcts.md`).

## 2. Benchmark (`leafMode: 'static'`, 200 distinct mid-game positions, turns 15–60)

- **Seeds:** `40000`–`40099` (real play, random legal moves)
- **MCTS budget:** `maxIterations = 16` per position (`3,200` total iterations)
- **Total MCTS time:** `12,182.2 ms`
- **Throughput:** **`262.7 iterations/sec`**

### Per-Step Cold Breakdown (ms)
| Step | Mean | Median | p95 |
|---|---:|---:|---:|
| `cloneForSearch` | 0.039 | 0.031 | 0.053 |
| `applyAction` | 0.287 | 0.271 | 0.436 |
| `legalActions` | 0.261 | 0.230 | 0.466 |
| `candidates` | 0.682 | 0.587 | 1.256 |
| `evaluate` | 0.062 | 0.046 | 0.084 |
| **Total** | **1.330** | **1.181** | **2.163** |

## 3. Open Issues / Notes

- `shared/ai/candidates.js` (read-only) calls `process.hrtime.bigint()` at line 34, which is a Node global; in a browser Web Worker it will need a `performance.now()` fallback.
- In `test/ai/mcts-core.test.js`, the win-in-one test sets `ashTyrant.deathMeteorCooldown = 99` so Ash Tyrant's Death Meteor lethal-intercept passive doesn't keep it alive at 1 HP.
