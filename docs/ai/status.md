# AI Status (Mythic Territories — real rules, `testMode: false`)

## 1. Files (`shared/ai/` & `sim/`)
- `shared/ai/abilityModels.js` — Single source of AI ability metadata and scoring parameters.
- `shared/ai/bot.js` — Production bot entry (`chooseAction`, `resetBotCache`, subtree reuse).
- `shared/ai/candidates.js` — Legal-action scoring, dedup, `mustKeep`, and `{ raw: true }` mode.
- `shared/ai/compactBoard.js` — Compact board snapshot & `EvaluationBoard` for fast search/eval.
- `shared/ai/ctx.js` — Per-state eval context (unit EHP incl. shields, reach, board helpers).
- `shared/ai/engine.js` — Worker-safe search layer (`cloneForSearch`, `legalActions`, `applyAction`, `isTerminal`).
- `shared/ai/evaluate.js` — Static position evaluator combining 8 pure terms with profile weights.
- `shared/ai/helpers.js` — Shared `alive`, `isLeader`, `isRooted`, `seededRng`, geometry, and state keys.
- `shared/ai/levels.js` — Difficulty presets (`LEVELS`) and dynamic time-budget cap (`resolveBudget`).
- `shared/ai/mcts.js` — PUCT MCTS with progressive widening, repetition control, and visit-primary ranking.
- `shared/ai/profiles.js` — Personality weight profiles (`balanced`, `aggressor`, `turtle`).
- `shared/ai/rollout.js` — Seeded tactical rollout with real `str*6/(def+6)` formula and grouped ability sampling.
- `shared/ai/select.js` — Category-budget candidate trimmer preserving sole `SWITCH_TURN` when empty.
- `shared/ai/terms/abilityReadiness.js` — Eval term for ready abilities and Furnace Golem heat bonus.
- `shared/ai/terms/exposure.js` — Eval term penalizing exposed high-value units.
- `shared/ai/terms/formation.js` — Eval term for formation synergy share (excluding leaders/summons).
- `shared/ai/terms/leaderDanger.js` — Eval term for 1-turn/2-turn threats against own leader.
- `shared/ai/terms/leaderPressure.js` — Eval term for threats applied against enemy leader.
- `shared/ai/terms/materialEHP.js` — Eval term for team effective-HP balance.
- `shared/ai/terms/shrineAscension.js` — Eval term for shrine charge, overload trap, and ascensions.
- `shared/ai/terms/territory.js` — Eval term for Voronoi territory control.
- `sim/bots/approach.mjs` — Baseline bot that attacks or closes distance to enemies.
- `sim/bots/greedy1ply.mjs` — Baseline 1-ply material-maximizing bot.
- `sim/bots/mcts.mjs` — Simulator wrapper around `shared/ai/bot.js`.
- `sim/bots/random.mjs` — Uniform random legal-action baseline bot.
- `sim/benchmark_search_selfplay.mjs` — Paired fixed-budget MCTS self-play benchmark.
- `sim/build_reference.mjs` — Generates reproducible 2-ply reference sets (`getEffectiveDefense`).
- `sim/build_reference_manifest.mjs` — Rebuilds `docs/ai/reference/MANIFEST.json` action-set hashes.
- `sim/calibrate_scores.mjs` — Compares candidate priors vs `oracleEhpDelta` and within-group ranks.
- `sim/check_hard_balance.mjs` — Single-process Hard diagnostic for Obsidian Pillar targeting.
- `sim/diagnose_draws.mjs` — Replays draw games to diagnose endgame stagnation and waiting moves.
- `sim/eval_validate.mjs` — Validates `evaluate.js` against 16-rollout Monte Carlo labels.
- `sim/lib/args.mjs` — Shared CLI arg parser (`parseCliArgs`, `intArg`, `floatArg`).
- `sim/lib/positions.mjs` — Shared `baseState`, `generatePositions`, and `boardSig`.
- `sim/lib/stats.mjs` — Shared `mean`, `percentile`, `summarizeMs`, `spearman`, `eloDiff`.
- `sim/lib/workers.mjs` — Shared worker pool with `import.meta.url` `execArgv` and exit checks.
- `sim/measure_candidates.mjs` — Measures `candidates()` regret/recall vs reference (strict manifest).
- `sim/measure_extra.mjs` — Negative controls, ties, recall@K, and duplicate-ability diagnostics.
- `sim/measure_select.mjs` — Sweeps `select.js` category budgets `(A, B_ab, R)` (strict manifest).
- `sim/quick_battle.mjs` — Paired Quick (`quick`) / Classic (`classic9`) MCTS self-play screening.
- `sim/selfplay.mjs` — Parallel self-play harness with Elo, Wilson CIs, and faction telemetry.
- `sim/soak.mjs` — Resumable release-safety soak runner (`easy`/`normal`, zero-failure gates).
- `sim/strength_run.mjs` — Resumable fixed-seed strength runner (`--format=quick|classic9`).
- `sim/tune_weights.mjs` — Offline Texel-style weight fit & held-out validator.

## 2. Check Commands
- Tests: `npm test`
- E2E & a11y: `npm run test:e2e`
- Build & budgets: `npm run --prefix client build && npm run bundle:check`
- Resource benchmark: `npm run bench:resources -- --format=quick --level=hard` (or `--format=classic9`)
- Paired self-play: `npm run bench:quick -- --format=quick --pairs=24 --iters=48` (or `--format=classic9`)
- Soak: `node --import ./test/helpers/registerHooks.js sim/soak.mjs --games=200 --workers=4`
- Eval validation: `node --import ./test/helpers/registerHooks.js sim/eval_validate.mjs` (or `--adaptive`)
- Strength run: `node --import ./test/helpers/registerHooks.js sim/strength_run.mjs --pair=normal-vs-greedy1ply --format=classic9 --games=20 --workers=4 --state=tmp/strength.json`

## 3. Latest Numbers (with dates)
- Tests (`2026-12-30`, Node, `npm test`): **`583/583` pass** (`112` suites, `0` fail). Lint (`npm run lint`): `0` errors, `0` warnings.
- E2E (`2026-12-30`, Playwright, desktop/mobile/short-landscape): **`23/23` active pass** (`4` skipped, `0` fail).
- Build (`2026-12-30`, Vite `8.4.2`): pass in `2.67s`, `24` JS chunks, Firestore `529.7 KiB` deferred.
- Eval validation (`2026-12-30`, `sim/eval_validate.mjs`, `600` contact positions × `16` rollouts, `dec=398`, `TerminalRolloutRate=100.0%`): `balanced` **`90.5%`** / Spearman **`0.4230`** (`183.5 µs`), `aggressor` **`91.2%`** / `0.4508`, `turtle` **`91.0%`** / `0.4052`. Adaptive (`270` positions): `balanced` Spearman **`0.9224`** vs frozen `0.9182` (`97.6%` accuracy).
- Paired MCTS self-play (`2026-12-30`, `sim/quick_battle.mjs`, `--pairs=24 --iters=48`, `96` games total): **`0` draws, `0` caps**. Quick: `22 Snow / 26 Ash`, median `106` plies, p90 `155`, repeats `60`. Classic 9×9: `23 Snow / 25 Ash`, median `159.5`, p90 `230`, charged `43`, overloaded `39`, ascended `14`.
- Soak (`2026-12-30`, `sim/soak.mjs --games=200 --workers=4`, `maxIters=16`, `timeMs=500`): **PASS** (`stuck: 0, illegal: 0, exceptions: 0, emptyPools: 0, overCap: 0`).
- Hard resource benchmarks (`2026-12-30`, `bench/ai_resources.mjs --cooldownMs=200`, `25` measured lookups):
  - Quick Hard (`2s`): `9,859.86 iters/s` measured (`10,616.76` final), `10,391` mean iters, `7,614.72 iters/cpu s`, `736.25 MiB` peak RSS, `16.67 MiB` tree heap, `+1.49 MiB` retained delta, `gcCount: 1,167`.
  - Classic 9×9 Hard (`3s`): `8,233.51 iters/s` measured (`8,354.82` final), `18,602` mean iters, `6,275.57 iters/cpu s`, `1,505.32 MiB` peak RSS (`941.48 MiB` in final), `40.24 MiB` tree heap, `+3.34 MiB` retained delta, `gcCount: 2,565`.
- Reference set (`docs/ai/reference/MANIFEST.json`): **STALE** — pinned to `30b79c3` (`2026-12-27`), predates Quick/Classic 9×9 split.

## 4. Next 3 Tasks
1. Rebuild `docs/ai/reference/` (`phase2_reference.json`, `phase2_reference_test.json`, `MANIFEST.json`) against current formats and re-run `measure_candidates.mjs` / `measure_select.mjs`.
2. Run full `strength_run.mjs` gates (`hard-vs-hard`, `hard-vs-normal`) on fresh seeds for both `quick` and `classic9`.
3. Investigate live multiplayer sync and target-device thermal/FPS behavior.

## 5. Deliberately Not Doing Yet
- Splitting `shared/ai/abilityModels.js` into per-unit folders (single file by design).
- Deleting `shared/ai/rollout.js` (fixed and kept for search leaf evaluation).
- Tuning weights on the TEST reference set (design set only).
- Adding neural/ML eval or changing core game rules/unit constants.
