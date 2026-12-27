# AI Status (Mythic Territories — real rules, `testMode: false`)

## 1. Files (`shared/ai/` & `sim/`)
- `shared/ai/abilityModels.js` — Single source of AI ability metadata and scoring parameters.
- `shared/ai/bot.js` — Production bot entry (`chooseAction`, `resetBotCache`, subtree reuse).
- `shared/ai/candidates.js` — Legal-action scoring, dedup, `mustKeep`, and `{ raw: true }` mode.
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
- `sim/build_reference.mjs` — Generates reproducible 2-ply reference sets (`getEffectiveDefense`).
- `sim/build_reference_manifest.mjs` — Rebuilds `docs/ai/reference/MANIFEST.json` action-set hashes.
- `sim/calibrate_scores.mjs` — Compares candidate priors vs `oracleEhpDelta` and within-group ranks.
- `sim/diagnose_draws.mjs` — Replays draw games to diagnose endgame stagnation and waiting moves.
- `sim/eval_validate.mjs` — Validates `evaluate.js` against 16-rollout Monte Carlo labels.
- `sim/lib/args.mjs` — Shared CLI arg parser (`parseCliArgs`, `intArg`, `floatArg`).
- `sim/lib/positions.mjs` — Shared `baseState`, `generatePositions`, and `boardSig`.
- `sim/lib/stats.mjs` — Shared `mean`, `percentile`, `summarizeMs`, `spearman`, `eloDiff`.
- `sim/lib/workers.mjs` — Shared worker pool with `import.meta.url` `execArgv` and exit checks.
- `sim/measure_candidates.mjs` — Measures `candidates()` regret/recall vs reference (strict manifest).
- `sim/measure_extra.mjs` — Negative controls, ties, recall@K, and duplicate-ability diagnostics.
- `sim/measure_select.mjs` — Sweeps `select.js` category budgets `(A, B_ab, R)` (strict manifest).
- `sim/selfplay.mjs` — Parallel self-play harness with Elo, Wilson CIs, and faction telemetry.
- `sim/soak.mjs` — Resumable release-safety soak runner (`easy`/`normal`, zero-failure gates).
- `sim/strength_run.mjs` — Resumable fixed-seed strength runner for local/CI matchup gates.

## 2. Check Commands
- Tests: `npm test`
- Build & budgets: `npm run --prefix client build && npm run bundle:check`
- Quick match (`mcts` vs `approach`): `node --import ./test/helpers/registerHooks.js sim/selfplay.mjs --botA=sim/bots/mcts.mjs --botB=sim/bots/approach.mjs --games=10 --workers=2 --maxTurns=100 --timeMs=500`
- Soak / bench: `node --import ./test/helpers/registerHooks.js bench/ai_bench.mjs --positions=6 --iters=80 --json`
- Strength run: `node --import ./test/helpers/registerHooks.js sim/strength_run.mjs --pair=normal-vs-greedy1ply --games=20 --workers=4 --state=tmp/strength.json`

## 3. Latest Numbers (with dates)
- Tests (`2026-12-27`, Node, `npm test`): **`469/469` pass** (`103` suites, `0` fail). Lint (`npm run lint`): `0` errors (`68` warnings).
- Build (`2026-12-27`, Vite `8.4.2`): pass in `961ms`, `22` JS chunks, Firestore `530.6 KiB` deferred.
- `selfplay.mjs` smoke (`2026-12-26`, `approach` vs `random`, `6` games, `seed=42`, `maxTurns=40`): `0.4s` (`829.5 games/min`), `0/0/6` draws, `notInLegal: 0, threw: 0, noEffect: 0, late: 0, stuck: 0`.
- `mcts` vs `approach` quick match: **UNVERIFIED** (not run).
- Soak / bench (`2026-12-26`, `ai_bench.mjs --positions=6 --iters=80`): `cloneForSearch` `0.031 ms`, `legalActions` `0.423 ms`, `candidatesRaw` `0.243 ms`, `evaluate` `0.067 ms`, `mcts` `30.623 ms` (`2,645 nodes/s`). Long soak: **UNVERIFIED**.
- Strength run (`2026-12-25`, `docs/ai/reports/bot-assembly.md` pilot `normal-vs-greedy1ply`, `20` games): `2–0–18` draws, `1` illegal, `1` over-cap, `146.5s` — **UNVERIFIED** on current HEAD.
- Eval validation (`docs/ai/reports/eval-validation.md` / `docs/ai/reports/bot-assembly.md`): balanced Spearman `+0.0898` — **UNVERIFIED** on current HEAD.

## 4. Next 3 Tasks
1. Rebuild `docs/ai/reference/` (`phase2_reference.json`, `phase2_reference_test.json`, `MANIFEST.json`) on current HEAD and re-run `measure_candidates.mjs` / `measure_select.mjs`.
2. Re-run `eval_validate.mjs` and improve `evaluate.js` term weights / rollout depth to cut high draw rates.
3. Run full `strength_run.mjs` gates (`normal-vs-greedy1ply`, `hard-vs-normal`) via hardened `.github/workflows/strength.yml` and trace any illegal/over-cap moves.

## 5. Deliberately Not Doing Yet
- Splitting `shared/ai/abilityModels.js` into per-unit folders (single file by design).
- Deleting `shared/ai/rollout.js` (fixed and kept for search leaf evaluation).
- Tuning weights on the TEST reference set (design set only).
- Adding neural/ML eval or changing core game rules/unit constants.
