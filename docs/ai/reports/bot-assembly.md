# P4d: Bot Assembly and Gates Report

**Node Version:** `v26.14.0`  
**Machine:** `Apple A18 Pro` (6 cores)  
**Rules:** Real rules only (`testMode = false`).  
**Status:** Historical snapshot (originally uncommitted).

## 1. Files Changed / Created

- Updated `shared/ai/bot.js` — assembles `LEVELS`/`resolveBudget` (`levels.js`), `PROFILES` (`profiles.js`), `rollout` (`rollout.js`), and `search` (`mcts.js`), preserving the `BOT INTERFACE`, deterministic seeded noise, and safe error fallback.
- Created `sim/bots/mcts.mjs` — simulator wrapper around `shared/ai/bot.js`.
- Created `docs/ai/reports/bot-assembly.md` (originally `docs/ai_p4_report.md`).

## 2. Harness Verification Results

Command: `P4D_GAMES=20 P4D_NORMAL_ITERS=16 P4D_HARD_ITERS=32 node --import ./test/helpers/registerHooks.js <scratch>/p4d_tournament.mjs`

| Matchup | Games | A Wins | B Wins | Draws | A Win% (decisive) | Snow Wins | Ash Wins | Illegal | Stuck | Over Cap | Elapsed (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `normal vs greedy1ply` | 20 | 2 | 0 | 18 | 100.0% | 2 | 0 | 1 | 0 | 1 | 146.5 |
| `hard vs normal` | — | — | — | — | NOT RUN | — | — | — | — | — | — |
| `normal vs approach` | — | — | — | — | NOT RUN | — | — | — | — | — | — |
| `balanced vs aggressor` (normal) | — | — | — | — | NOT RUN | — | — | — | — | — | — |
| `balanced vs turtle` (normal) | — | — | — | — | NOT RUN | — | — | — | — | — | — |
| `aggressor vs turtle` (normal) | — | — | — | — | NOT RUN | — | — | — | — | — | — |

## 3. Gates

| Gate | Status | Measured | Target | Margin |
|---|---|---|---|---|
| `normal` beats `greedy1ply` `>= 75%` (200 games) | **NOT MEASURED** (20-game pilot: 2–0, 18 draws) | 100.0% (n=2 decisive / 20 games) | `>= 75%` (n=200) | Underpowered pilot |
| `hard` beats `normal` `>= 60%` (200 games) | **NOT MEASURED** | — | `>= 60%` (n=200) | Not run |
| `0` illegal actions | **FAIL** | `1` in 20-game pilot | `0` | `+1` |
| `0` stuck games | **PASS** (pilot) | `0` in 20-game pilot | `0` | Exact |
| No move above time cap (`1.15x`) | **FAIL** | `1` in 20-game pilot | `0` | `+1` |

## 4. Reasons Full 200-Game Tournament Was Not Completed

At `146.5s` for 20 games of `normal vs greedy1ply` (even capped at `maxIterations: 16` across 6 CPU cores), 200 games per matchup across 6 matchups projects to **~2.4 hours** on this machine (longer at uncapped `1000ms`/`3000ms`). Running it in-turn was infeasible; the remaining matchups are marked NOT MEASURED.

## 5. Open Issues

- **1 illegal action & 1 over-cap move** occurred in the 20-game `normal vs greedy1ply` pilot (likely when `mcts.js` returned a `COMPOSITE` or fallback action whose `actionSig` or timing crossed `1.15 * capMs` under 6-worker contention). Needs trace capture before claiming the safety gates pass.
- **High draw rate (18/20 within 240 plies):** `normal` (16 iters, depth-2 rollouts) vs `greedy1ply` shuffles heavily before reaching terminal leader kills; both `evaluate.js` Spearman (`+0.0898`) and rollout depth/speed should be improved before running a 200-game gating tournament.
