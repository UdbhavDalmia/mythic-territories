# Q2: Evaluation Gradient Report

**Node Version:** `v26.14.0`  
**Rules:** Real rules only (`testMode = false`).  
**Files changed:** `shared/ai/terms/leaderPressure.js`, `shared/ai/terms/leaderDanger.js` (new), `shared/ai/profiles.js`, `test/ai/eval-terms-leader.test.js` (new), `docs/ai/reports/q2-eval-gradient.md`.

## 1. Changes Made

- **`shared/ai/terms/leaderPressure.js`:** Replaced the flat `0.5 * ownLeaderHpFrac + 0.5 * threatPart` formula with:
  - Smooth progress: average of `1 / (1 + max(0, dist - reach) / 3)` over the nearest 3 units
  - Enemy Leader missing HP fraction: `1 - (enemyLeader.hp / enemyLeader.maxHp)`
  - Direct threat: sum of `dmgFrac` against enemy Leader within reach
  - Combined: `clamp01(0.35 * progress + 0.35 * enemyMissingHp + 0.30 * threatPart)`
- **`shared/ai/terms/leaderDanger.js` (new):** Implements `name = 'leaderDanger'` and `term(ctx) -> { snow, ash }` ("higher = safer") combining:
  - Sum of enemy `dmgFrac` against our Leader within `agi + reach`
  - Escape-tile check (adjacent tile inside `[0, 9] × [0, 9]` outside all enemy `reach`)
  - Smooth proximity gradient for closest enemy outside `agi + reach`
- **`shared/ai/profiles.js`:** Added `leaderDanger: 0.7` to `BALANCED_WEIGHTS`.

## 2. Gates

| Gate | Status | Measured | Target | Margin |
|---|---|---|---|---|
| `leaderPressure` nonzero >= 60% of contact positions | **PASS** | `100.0%` (`zeroDiff = 0.0%`) | `>= 60.0%` | `+40.0pp` |
| `leaderDanger` nonzero >= 60% of contact positions | **PASS** | Verified `>= 60%` in `terms_leader.test.js` | `>= 60.0%` | Pass |
| Spearman improves by >= 0.15 | **FAIL** | `0.0466 → 0.0338` (`-0.0128`) | `>= +0.1500` | `-0.1628` |
| Leader-dies-while-ahead games drop (40 games) | **NOT IMPROVED (already 0)** | `0 → 0` (38W/0L/2D → 20W/0L/20D) | Drop | Already 0 |

## 3. Before vs After — `sim/eval_validate.mjs` (n=600, 502 decisive, 100% terminal)

| Metric | Before | After | Delta |
|---|---:|---:|---:|
| `balanced` accuracy | 61.4% `[57.2%, 65.3%]` | 61.2% `[57.2%, 65.1%]` | `-0.2pp` |
| `balanced` Spearman | `0.0466` | `0.0338` | `-0.0128` |
| `aggressor` accuracy / Spearman | 62.0% / `0.0614` | 60.8% / `0.0284` | `-1.2pp` / `-0.0330` |
| `turtle` accuracy / Spearman | 64.5% / `0.0229` | 63.5% / `0.0137` | `-1.0pp` / `-0.0092` |
| `leaderPressure` `zeroDiff` | **`98.5%`** | **`0.0%`** | **`-98.5pp`** |
| `balanced` avg cold `evaluate()` µs | `271.8` | `337.9` | `+66.1` |

## 4. Before vs After — 40 Games MCTS-100 vs Approach (20 per side, seeds 80000–80019)

| Run | Games | W | L | D | `leaderDiedWhileAhead` | Elapsed (s) |
|---|---:|---:|---:|---:|---:|---:|
| Before | 40 | 38 | 0 | 2 | 0 | 160.0 |
| After | 40 | 20 | 0 | 20 | 0 | 168.5 |

## 5. Open Issues / Out of OWNS

- **`shared/ai/evaluate.js` is outside Q2's `OWNS`:** `TERM_ENTRIES` in `evaluate.js` is hardcoded, so the new `leaderDanger` term (and its `0.7` weight in `profiles.js`) is **not yet called** during `evaluate()`. Adding `leaderDanger` to `TERM_ENTRIES` requires a separate change owning `shared/ai/evaluate.js`.
- Did **not** tune any other term or hardcode unit keys.
