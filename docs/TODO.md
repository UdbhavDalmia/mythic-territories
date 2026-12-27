# AI TODO

1. **Find where Ash loses material.** Extend the baseline replay trace to record captures, sacrifices, ability damage, and passive activations by unit and faction. Compare the first 120 plies across Snow-first and Ash-first games, then use matched positions to test the strongest candidate explanations.
2. **Improve the benchmark signal.** Use the quick screen during development. For decisions about defaults, run faction-swapped matches on fresh seeds at both iteration budgets and report uncertainty across seed pairs. Track capped draws separately from wins and show material and leader HP at the cap.
3. **Tune from the Ash diagnosis.** Test one search or evaluator change at a time. If outcome labels are too skewed, expand the training seeds and check faction-specific recall on a held-out split. Compare promising changes with the current adaptive balanced search before changing defaults.
