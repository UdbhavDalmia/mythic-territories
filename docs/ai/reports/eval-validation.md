# V1: Evaluation Validation Report (Post `TEAM_MAX_EHP` Fix)

**Script:** `sim/eval_validate.mjs`  
**Command:** `EVAL_WORKERS=$(node -e "console.log(require('os').cpus().length)") node --import ./test/helpers/registerHooks.js sim/eval_validate.mjs`  
**Node Version:** `v26.14.0`  
**Rules:** Real rules only (`testMode = false`).  
**Cache state:** Cold (fresh `cloneForSearch(gs)` before each `evaluate()`).  
**Sample:** 600 contact positions (250 `approach_vs_approach` seeds 30000+, 100 `approach_vs_greedy1ply` seeds 31000+, 250 `random_vs_random` seeds 32000+).  
**Labels:** 16 seeded rollouts per position (approach policy both sides, **240 plies max**). **100.0% terminal rollout rate**; **506 / 600** decisive (`snowShare <= 0.25` or `>= 0.75`).  
**Runtime:** 194.5s across 6 workers.

## 1. Root Cause Fixed (`shared/ai/ctx.js`)

`computeRosterMaxEhp()` and `buildCtx()` read `UNIT_REGISTRY[key]?.stats` instead of `C.PIECE_TYPES[key]?.stats`, falling back to `hp = 5, def = 0` (`TEAM_MAX_EHP = 50` for both teams instead of `123.79` / `111.75`). Both teams clamped to `1.0` on 100% of positions, zeroing `materialEHP`. Fixed both references in `shared/ai/ctx.js`.

## 2. Gates (Before vs After)

| Gate | Status | Before | After | Target | Margin |
|---|---|---|---|---|---|
| `balanced` decisive-label accuracy | **PASS** | `53.7%` (n=54) | **`71.7%`** `[68.0%, 75.7%]` (n=506) | `>= 70.0%` | **`+1.7pp`** |
| `balanced` Spearman correlation | **FAIL** | `-0.1254` | `-0.0602` | `>= 0.4000` | `-0.4602` |

## 3. Profile Results (Pure Terminal Labels, 506/600 decisive)

| Profile | Total n | Decisive n | Accuracy (95% CI) | Spearman | Avg Cold `evaluate()` µs |
|---|---:|---:|---|---:|---:|
| `balanced` | 600 | 506 | **71.7%** `[68.0%, 75.7%]` | `-0.0602` | 271.1 |
| `aggressor` | 600 | 506 | **71.1%** `[67.2%, 75.1%]` | `-0.0476` | 366.3 |
| `turtle` | 600 | 506 | **70.8%** `[66.8%, 74.7%]` | `-0.1116` | 223.9 |

## 4. Ablation (`balanced`, using `explain()` contributions)

| Removed Term | Accuracy (Δ) | Spearman (Δ) | `diff === 0` % (Before → After) | Flag |
|---|---|---|---|---|
| `-leaderPressure` | 71.7% (+0.0pp) | `-0.0655` (-0.0053) | 98.5% → 98.5% | — |
| `-materialEHP` | 68.2% (**-3.6pp**) | `-0.2016` (**-0.1414**) | **100.0% → 47.5%** | (strongest positive term) |
| `-abilityReadiness` | 72.9% (+1.2pp) | `-0.0191` (+0.0411) | 44.2% → 44.2% | **FLAG (>2pt)** |
| `-territory` | 61.9% (-9.9pp) | `0.1431` (**+0.2032**) | 4.3% → 4.3% | **FLAG (>2pt)** |
| `-shrineAscension` | 71.1% (-0.6pp) | `-0.0569` (+0.0033) | 9.8% → 9.8% | — |
| `-exposure` | 71.9% (+0.2pp) | `-0.0719` (-0.0117) | 37.5% → 37.5% | — |
| `-formation` | 70.2% (-1.6pp) | `-0.0761` (-0.0159) | 9.8% → 9.8% | — |

## 5. Next Tuning Targets (Not Modified Yet)

- **`territory`** (+0.2032 Spearman when removed, but -9.9pp accuracy) and **`abilityReadiness`** (+0.0411 Spearman, +1.2pp accuracy when removed).
- **`leaderPressure`** is still `diff === 0` on `98.5%` of contact positions.
- Note: `exposure` and `formation` are no longer flagged once `materialEHP` is fixed and rollouts terminate cleanly.
