# Mythic Territories Documentation

## Layout
- [`ai/status.md`](ai/status.md) — One-page AI status: file inventory, check commands, dated numbers, next tasks.
- [`ai/action-inventory.md`](ai/action-inventory.md) — Source-verified inventory of legal actions and abilities.
- [`ai/strength-runs.md`](ai/strength-runs.md) — How to run resumable local and GitHub Actions strength matchups.
- [`ai/quick-battle.md`](ai/quick-battle.md) — Quick (8×8) and Classic (9×9) playtest URLs and local balance screening.
- [`ai/quick-balance-review.md`](ai/quick-balance-review.md) — Quick Hard mirror balance review and first tuning pass.
- [`ai/resources.md`](ai/resources.md) — AI resource benchmark guide (`bench/ai_resources.mjs`) and search-tree memory bounds.
- [`ai/reference/`](ai/reference/) — Reproducible 2-ply reference sets (`MANIFEST.json`, `phase2_reference.json`, `phase2_reference_test.json`). Note: pinned to `30b79c3` (predates Quick/Classic 9×9 split).
- [`performance/engine-baseline.md`](performance/engine-baseline.md) — Rules-engine performance baseline.
- [`TODO.md`](TODO.md) — Active AI diagnosis and tuning follow-ups.

## AI Reports ([`ai/reports/`](ai/reports/))
| Report | Summary |
|---|---|
| [`phase2-profile.md`](ai/reports/phase2-profile.md) | Candidate generator profiling on 500 mid-game positions |
| [`calibration.md`](ai/reports/calibration.md) | Candidate prior calibration against `oracleEhpDelta` |
| [`ctx-report.md`](ai/reports/ctx-report.md) | `buildCtx` cold-cache benchmark report |
| [`reference-refresh.md`](ai/reports/reference-refresh.md) | Reference set rebuild & manifest verification |
| [`eval-validation.md`](ai/reports/eval-validation.md) | Static evaluator validation vs 16-rollout labels |
| [`fractional-moves.md`](ai/reports/fractional-moves.md) | Fractional positions and residual no-op move analysis |
| [`ui-setup.md`](ai/reports/ui-setup.md) | Setup menu and `aiConfig` wiring report |
| [`mcts-core.md`](ai/reports/mcts-core.md) | MCTS core search implementation report |
| [`bot-assembly.md`](ai/reports/bot-assembly.md) | Bot assembly and initial strength-gate pilot |
| [`q1-candidates-nonempty.md`](ai/reports/q1-candidates-nonempty.md) | Guaranteeing non-empty `candidates()` pools |
| [`q2-eval-gradient.md`](ai/reports/q2-eval-gradient.md) | Leader-pressure and leader-danger gradient report |
| [`q3-repetition-control.md`](ai/reports/q3-repetition-control.md) | MCTS repetition penalty and ranking report |
| [`conversion.md`](ai/reports/conversion.md) | Endgame conversion diagnosis & draw-rate fixes |
| [`soak.md`](ai/reports/soak.md) | CI soak harness setup and release-safety gates |
| [`faction-balance.md`](ai/reports/faction-balance.md) | Faction balance trial and per-game CSV (`faction-trial.csv`) |
| [`hard-balance-check.md`](ai/reports/hard-balance-check.md) | Hard/Normal balance check and Obsidian Pillar probe |
| [`hard-resources-2026-12-29.md`](ai/reports/hard-resources-2026-12-29.md) | Hard resource benchmark snapshot (superseded by `2026-12-30` runs) |
| [`classic-hard-2026-12-30.md`](ai/reports/classic-hard-2026-12-30.md) | Classic Hard mirror review and post-tuning screening |
| [`search-memory-2026-12-30.md`](ai/reports/search-memory-2026-12-30.md) | Bounded search-tree board cache comparison (`ff64233` vs updated) |
