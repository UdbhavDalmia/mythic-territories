# Mythic Territories Documentation

## Layout
- [`ai/status.md`](ai/status.md) — One-page AI status: file inventory, check commands, dated numbers, next tasks.
- [`ai/action-inventory.md`](ai/action-inventory.md) — Source-verified inventory of legal actions and abilities.
- [`ai/strength-runs.md`](ai/strength-runs.md) — How to run resumable local and GitHub Actions strength matchups.
- [`ai/reference/`](ai/reference/) — Reproducible 2-ply reference sets (`MANIFEST.json`, `phase2_reference.json`, `phase2_reference_test.json`).
- [`performance/engine-baseline.md`](performance/engine-baseline.md) — Rules-engine performance baseline.
- [`TODO.md`](TODO.md) — Deferred heavy compute tasks (reference rebuild, 1,000-game soak, eval validation).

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
