# Deferred TODO

Heavy compute / follow-up tasks intentionally deferred for later execution:

1. **Recreate AI reference sets (`docs/ai/reference/`)** on current HEAD:
   ```bash
   node --import ./test/helpers/registerHooks.js sim/build_reference.mjs
   node --import ./test/helpers/registerHooks.js sim/build_reference.mjs --seedBase=5000 --out=docs/ai/reference/phase2_reference_test.json
   node --import ./test/helpers/registerHooks.js sim/build_reference_manifest.mjs
   ```
   Then re-run `sim/measure_candidates.mjs`, `sim/measure_extra.mjs`, and `sim/measure_select.mjs` without `--allow-stale`.

2. **Run `sim/soak.mjs` (1,000 bot games, `easy` and `normal`, low iteration budgets)**:
   ```bash
   node --import ./test/helpers/registerHooks.js sim/soak.mjs --games=1000 --workers=4
   ```
   Confirm `stuck=0`, `illegal=0`, `exceptions=0`, `emptyPools=0`, and `overCap=0` (`> 1.25×` cap).

3. **Re-validate and tune `shared/ai/evaluate.js`** after references are rebuilt:
   ```bash
   node --import ./test/helpers/registerHooks.js sim/eval_validate.mjs
   ```
   Tune weights on the **design** set only (never the test set).
