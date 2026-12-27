# Deferred TODO

Heavy compute / follow-up tasks intentionally deferred for later execution:

1. **Re-validate and tune `shared/ai/evaluate.js`** on the rebuilt references:
   ```bash
   node --import ./test/helpers/registerHooks.js sim/eval_validate.mjs
   ```
   Tune weights on the **design** set only (never the test set).

2. **Dynamic move scoring & automated weight fitting** (replace hand-picked static constants):
   - Phase- & material-ratio-adaptive weights in `shared/ai/evaluate.js` (smoothly fade `territory` / `shrineAscension` toward `0` and ramp `leaderPressure` as remaining HP / enemy count falls).
   - Offline Texel-style logistic-regression / SPSA tuner (`sim/tune_weights.mjs`) fitted on decisive self-play outcomes (train seed split) and validated for Spearman + accuracy on a held-out test split, writing frozen weights into `shared/ai/profiles.js`.
   - Context-scaled move priors in `shared/ai/candidates.js` (scale shrine / ability / chase priors from board state) plus in-search history/killer move ordering inside `shared/ai/mcts.js`.
