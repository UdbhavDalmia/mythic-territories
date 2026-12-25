# V1: Evaluation Validation Report

**Script:** `sim/eval_validate.mjs`  
**Command:** `EVAL_WORKERS=$(node -e "console.log(require('os').cpus().length)") node --import ./test/helpers/registerHooks.js sim/eval_validate.mjs`  
**Node Version:** `v26.14.0`  
**Rules:** Real rules only (`testMode = false`).  
**Cache state:** Cold (fresh `cloneForSearch(gs)` before each `evaluate()`).  
**Sample:** 600 contact positions (250 `approach_vs_approach` seeds 30000+, 100 `approach_vs_greedy1ply` seeds 31000+, 250 `random_vs_random` seeds 32000+).  
**Labels:** 16 seeded rollouts per position (approach policy both sides, 120 plies max). Decisive = `snowShare <= 0.25` or `>= 0.75` (**54 / 600** positions).  
**Runtime:** 143.4s across 6 workers.

## 1. Gates

| Gate | Status | Measured | Target | Margin |
|---|---|---|---|---|
| `balanced` Spearman correlation | **FAIL** | `-0.1254` | `>= 0.4000` | `-0.5254` |
| `balanced` decisive-label accuracy | **FAIL** | `53.7%` `[40.7%, 66.7%]` | `>= 70.0%` | `-16.3pp` |

## 2. Profile Results

| Profile | Total n | Decisive n | Accuracy (95% CI) | Spearman | Avg Cold `evaluate()` µs |
|---|---:|---:|---|---:|---:|
| `balanced` | 600 | 54 | 53.7% `[40.7%, 66.7%]` | `-0.1254` | 323.6 |
| `aggressor` | 600 | 54 | 53.7% `[40.7%, 66.7%]` | `-0.1382` | 184.8 |
| `turtle` | 600 | 54 | 53.7% `[40.7%, 66.7%]` | `-0.1323` | 288.6 |

## 3. Ablation (`balanced`, using `explain()` contributions)

| Removed Term | Accuracy (Δ) | Spearman (Δ) | `diff === 0` % | Flag |
|---|---|---|---|---|
| `-leaderPressure` | 53.7% (+0.0pp) | `-0.1201` (+0.0052) | 98.5% | — |
| `-materialEHP` | 53.7% (+0.0pp) | `-0.1254` (+0.0000) | **100.0%** | — |
| `-abilityReadiness` | 53.7% (+0.0pp) | `-0.1516` (-0.0262) | 44.2% | — |
| `-territory` | 53.7% (+0.0pp) | `0.0367` (**+0.1621**) | 4.3% | **FLAG (>2pt)** |
| `-shrineAscension` | 51.9% (-1.9pp) | `-0.1296` (-0.0042) | 9.8% | — |
| `-exposure` | 61.1% (**+7.4pp**) | `-0.1360` (-0.0107) | 37.5% | **FLAG (>2pt)** |
| `-formation` | 61.1% (**+7.4pp**) | `-0.1283` (-0.0029) | 9.8% | **FLAG (>2pt)** |

## 4. Key Findings / Surprises

- **`materialEHP` has `diff === 0` on 100.0% of the 600 sampled positions**, and **`leaderPressure` on 98.5%**. Because the two highest-weight terms are almost always identically zero in early/mid contact states, the evaluation score is effectively driven by `territory`, `exposure`, and `formation`.
- Removing `territory` improves Spearman by `+0.1621` (from `-0.1254` to `+0.0367`).
- Removing `exposure` or `formation` each improves decisive accuracy by `+7.4pp` (from `53.7%` to `61.1%`).
- Only 54/600 positions reached a decisive label (`<=25%` or `>=75%`) within 120 plies of approach-vs-approach rollouts; most rollouts timed out as draws (`snowShare = 0.5`).
- Did **not** edit `shared/ai/evaluate.js` or any term files.
