# AI strength runs

Run a fixed-seed matchup locally:

```sh
node sim/strength_run.mjs --pair=normal-vs-greedy1ply --games=20 --workers=4 --state=tmp/strength.json
```

Supported pairs are `normal-vs-greedy1ply`, `hard-vs-normal`, `normal-vs-approach`, `balanced-vs-aggressor`, and `balanced-vs-turtle`. The first side is bot A. Seeds are `42000` onward, and the sides alternate by game index. Each completed game is appended durably (by rewriting the JSON array) to the state file. Re-running with the same pair and game count skips seed/side combinations already present; increase `--games` to extend a run. Use the same state file to resume. Different pair results can share one state file.

AI normal and hard moves receive 1000 ms and 3000 ms respectively. Baseline module opponents receive 1000 ms. A game is drawn after 200 plies. An invalid or throwing choice is counted as illegal and replaced with the first seeded-random legal action where possible; an empty legal-action pool is counted separately.

The console output reports bot A wins/draws/losses, a Wilson 95% interval for bot A's win proportion, faction win rates, and mean elapsed milliseconds per move grouped by AI level. Gate results are meaningful only when the requested seed set is complete. The normal/greedy gate uses decisive games for its 75% win threshold and all games for its strict under-25% draw threshold. The hard/normal gate uses decisive games for its 60% threshold. All pairings report zero illegal moves, zero moves exceeding budget by more than 15%, and zero empty pools.

## GitHub Actions

Open **Actions → AI strength run → Run workflow**, choose a pair, and set the game count. The workflow uses all runner cores, restores the latest cached state for that pair, and uploads `strength-state.json` as an artifact named for the pair. The artifact is a downloadable record; later dispatches resume through the workflow cache.
