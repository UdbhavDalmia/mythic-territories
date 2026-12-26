# AI strength runs

Run a fixed-seed matchup locally:

```sh
node sim/strength_run.mjs --pair=hard-vs-normal --games=40 --maxPlies=200 --workers=4 --state=tmp/strength.json
```

Supported pairs are `normal-vs-greedy1ply`, `hard-vs-normal`, `normal-vs-approach`, `balanced-vs-aggressor`, and `balanced-vs-turtle`. The first side is bot A. Seeds are `42000` onward, and the sides alternate by game index. Each completed game is appended durably (by rewriting the JSON array) to the state file. Resume keys include `(seed, snowIsA, maxPlies)`, so runs at different `--maxPlies` values stay isolated even in the same state file (legacy rows without `maxPlies` default to `200`).

AI normal and hard moves receive 1000 ms and 3000 ms respectively. Baseline module opponents receive 1000 ms. A game is drawn after `--maxPlies` plies (default `200`). An invalid or throwing choice is counted as illegal and replaced with the first seeded-random legal action where possible; an empty legal-action pool is counted separately.

## Per-game metrics recorded
- `maxPlies`, `result`, `winningFaction`, `plies`, `ms`, `illegal`, `overCap`, `emptyPool`
- `firstDamagePly` — first ply where any side's total HP decreased (`null` if never)
- `hpThresholds` — per-side first ply where total HP fell strictly below `75%`, `50%`, and `25%` of starting total HP
- `startHp`, `finalHp`, `finalLeaderHp` — total and leader HP for both `snow` and `ash`
- `stagnationPly` — last ply at which any HP changed (`0` if unchanged)
- `repeatedPositions` — count of repeated `(board, currentTurn)` positions (`positionalKey`)
- `overCapMoves` — list of `{ ply, ms, level }` for every move exceeding `1.15×` its budget

## Summary & honest gates
The summary prints:
- `W / D / L (Elo)`
- Bot A score `(W + 0.5 * D) / N` with a **Wilson 95% interval**
- Draw rate and number of decisive games
- Faction win rates, mean ms/move per level, and averaged pacing/HP/repetition metrics
- Safety gates: `0 illegal`, `0 moves over cap by >15%`, and `0 empty pools`
- Strength gate (`hard-vs-normal`: `>= 60%` decisive; `normal-vs-greedy1ply`: `>= 75%` decisive): reads **`PASS`** only if `decisive >= 30` **AND** `drawRate <= 30%`; otherwise prints **`INCONCLUSIVE: too few decisive games`**.

## Legacy state files (pre-A1)
Earlier `strength-state.json` files (such as the 200-game `hard-vs-normal` run with `5` W / `195` D / `0` L and `5` over-cap moves in `39,846` moves) **can** compute `W/D/L`, Bot A score `(W + 0.5 * D) / N` with Wilson 95% CI, draw rate, decisive count, faction win rates, mean ms/move, and the honest gate verdict. They **cannot** compute `firstDamagePly`, `hpThresholds`, `startHp`, `finalHp`, `finalLeaderHp`, `stagnationPly`, `repeatedPositions`, or per-move `overCapMoves` (`ply`, `ms`, `level`).

## GitHub Actions
Open **Actions → AI strength run → Run workflow**, choose a pair, `games`, and `maxPlies`. Cache keys and artifact names include `-p<maxPlies>` so `maxPlies=200` and `maxPlies=600` runs do not overwrite each other. Partial results are saved even on failure or timeout (`if: always()`), and the summary table is written to `$GITHUB_STEP_SUMMARY`.
