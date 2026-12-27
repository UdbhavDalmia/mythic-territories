# AI TODO

Heavy compute / follow-up tasks intentionally deferred for later execution:

1. **Done: Re-validate and tune the balanced evaluator** on the rebuilt references.
   - A design-only grid search gave equal weight to Spearman correlation and decisive-position accuracy. The frozen profile sets `leaderDanger` to `0` and `formation` to `0.075`.
   - Design (500 positions): Spearman rose from 0.1272 to 0.2093. Accuracy rose from 208/416 (50.0%) to 300/416 (72.1%).
   - Held-out test (500 positions): Spearman rose from 0.1526 to 0.1995. Accuracy rose from 227/412 (55.1%) to 304/412 (73.8%).
   - Each position used 16 seeded rollouts from the existing validator. All decisive positions in both splits favored Snow, so accuracy measures Snow recall on these splits.

2. **Dynamic move scoring & automated weight fitting** (replace hand-picked static constants):
   - **Done: Phase- and material-adaptive balanced weights.** The weaker faction's remaining HP and unit count drive the smooth fade for `territory` and `shrineAscension`. Material imbalance increases the late-game boost to `leaderPressure`.
     Run `node --import ./test/helpers/registerHooks.js sim/eval_validate.mjs --adaptive` to compare against the frozen weights on 404 positions from seeded games. Using 16 rollouts per position, Spearman rose from 0.9189 to 0.9194, and balanced accuracy rose from 92.8% to 93.2%. Snow recall rose from 213/249 to 215/249. Ash recall was 78/78 for both profiles. Multiple positions came from each game.
   - **Done: Offline Texel-style weight fitting.** Run `node --import ./test/helpers/registerHooks.js sim/tune_weights.mjs fit` to reproduce the nonnegative, ridge-regularized logistic fit on seeds 61000–61179 (2,037 positions from 167 decisive games). The fit gives equal total weight to Snow and Ash wins and equal weight to each game within a faction.
     The frozen `TUNED_BALANCED` coefficients retain the existing phase schedule. Run the same command with `validate` to compare on seeds 71000–71089 (1,140 positions from 90 decisive games). Spearman was 0.80218 for the adaptive default and 0.80213 for the fit. Accuracy fell from 89.3% to 86.7%, so the adaptive default remains in use.
   - **Done: Context-scaled priors and MCTS history/killer ordering.** The priors scale shrine entry, effective abilities, and pursuit of the opposing Leader. Search can promote already-legal candidates using improvements seen within the current search and terminal wins at the same depth and side.
     Run `node --import ./test/helpers/registerHooks.js sim/measure_search_ordering.mjs` for the paired comparison on 125 held-out tactical positions. At 96 iterations, baseline / priors / both found a near-best move on 52 / 52 / 51 positions. At 384 iterations, they found 50 / 49 / 49. Ordering promoted 49 and 368 candidates at the two budgets. These variants remain opt-in via `contextPriors` and `moveOrdering` because the benchmark showed no tactical gain.
