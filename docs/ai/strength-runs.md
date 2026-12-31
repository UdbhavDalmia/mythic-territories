# AI strength runs

Run a fixed-seed matchup locally:

```sh
node sim/strength_run.mjs --pair=hard-vs-normal --format=classic9 --games=40 --maxPlies=200 --workers=4 --state=tmp/strength.json
```

Difficulty and personality comparisons include `normal-vs-greedy1ply`, `hard-vs-normal`, `normal-vs-approach`, `balanced-vs-aggressor`, and `balanced-vs-turtle`. Supported formats are `--format=quick` and `--format=classic9`. The first side is bot A. Seeds are `42000` onward, and the sides alternate by game index. Each completed game is appended durably (by rewriting the JSON array) to the state file. Resume keys include `(seed, snowIsA, maxPlies)`, so runs at different `--maxPlies` values stay isolated even in the same state file (legacy rows without `maxPlies` default to `200`).

AI budgets follow `resolveBudget(level, gs)`:
- **Classic (`classic9`):** Easy `500 ms`, Normal `1500 ms`, Hard `3000 ms`.
- **Quick (`quick`):** Easy `300 ms`, Normal `1000 ms`, Hard `2000 ms`.

Baseline module opponents receive `1000 ms`. A game is drawn after `--maxPlies` plies (default `200`). An invalid or throwing choice is counted as illegal and replaced with the first seeded-random legal action where possible; an empty legal-action pool is counted separately.

## Faction self-play

Select `normal-vs-normal` or `hard-vs-hard` in **Actions → AI strength run**. Use an even number of games. A 40-game run plays seeds 42000–42019 twice each. Snow opens the first game of each seed and Ash opens the second. An odd count adds one Snow opening. Both bots use the balanced personality and identical budgets. Live play and other comparisons still start with Snow.

```sh
node sim/strength_run.mjs --pair=normal-vs-normal --games=40 --maxPlies=600 --workers=4 --state=tmp/normal-mirror.json
node sim/strength_run.mjs --pair=hard-vs-hard --games=40 --maxPlies=600 --workers=4 --state=tmp/hard-mirror.json
```

Bot A is the opener in self-play. Compare the Snow / draw / Ash counts for each opener separately. The Snow-first row reflects the live opening rule. Timing is pooled by level. No difficulty gate or Elo comparison applies. Use fresh local state files when changing game rules.

## Per-game metrics recorded
- `maxPlies`, `result`, `winningFaction`, `firstFaction`, `plies`, `ms`, `illegal`, `overCap`, `emptyPool`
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

## Pillar utilization and conversion

New game rows include `pillar` with shield count, HP issued, HP absorbed, shields hit, broken and still active. The runner tracks shield instances, so expiration and replacement do not count as absorbed damage. The summary counts only rows with this data for Pillar metrics. Legacy rows may also undercount shields on piece ID zero. Use fresh state files for comparisons.

The conversion summary counts a side as ahead when its opponent first drops below 25% of initial team HP before it does. Simultaneous crossings are excluded. Average finish time counts only wins from those leads. See the [Hard balance check](reports/hard-balance-check.md) for the controlled comparison and limitations.

See the [AI resource benchmark](resources.md) for local CPU, memory and sustained throughput measurements.

## Opening and conversion diagnostics

Run `hard-vs-normal` and `hard-vs-normal-ash-first` with identical format, seed start, even game count and ply cap. Each seed keeps its Hard faction assignment across runs. Only the second matchup starts with Ash. Use separate state files. The Ash-first diagnostic does not affect live games or the standard difficulty gate. The summary reports Hard wins, draws and losses for each faction.

New rows include the first eight actions (`opening`), the GitHub Actions SHA when available (`revision`) and an `endgame` snapshot when either army first falls below 25% of starting HP. The snapshot records the ply, side to move, surviving unit counts, leader HP and available leader saves. A null snapshot means neither side crossed the threshold.

## Offline opening review

Run `npm run analyze:strength` from the repository root to summarize existing
`strength-state*.zip` and `strength-state*.json` reports. ZIP files require
`unzip` on PATH. You can pass individual files after `--`. The reader
rejects conflicting copies of a game and groups results by revision, format,
matchup and ply cap.

- `npm run analyze:strength -- --prefix=3 --json` groups games by their first three actions.
- `npm run analyze:strength -- --fixtures=review.json` writes representative Hard mirror openings to a new file. Review before replacing the checked-in fixtures.
- `node --test test/ai/opening-replay.test.js` replays the saved actions without the reports or a fresh match.

The fixtures from 880f7fb cover nine Quick and eight Classic opening lines
across 420 Hard mirrors. Each line records its opener, action signatures,
representative seed and frequency. The same seed can occur with both openers.
Replay checks legality against the current rules. Outcomes from the original
games cannot establish the strength of a changed search policy.

## Opening reply prediction and match-local adaptation

Run `npm run train:openings` with the six matching ZIP reports in the root,
or pass explicit report paths after `--`. This regenerates
`shared/ai/openingCounts.js`. Only the first eight recorded actions
contribute. Keys describe format, opener, action index, responding faction
and preceding unit/action type. Values count unit moves and ability uses.
Destinations, outcomes and later play are excluded.

On 880f7fb, 1,820 games yielded 408 distinct opening lines. Five-fold
evaluation held out complete lines and excluded their seeds from training.
Each distinct line counted once. For 2,837 eligible replies the top candidate
matched the actual unit and action type 2,003 times (70.6%). Applying the
opening adjustment raised this to 2,082 (73.4%). The first fold informed
model development. This measures candidate ranking on AI data, not human
accuracy, variety, win rate or the final MCTS choice.

Local AI games send the worker at most 12 recent opponent action categories.
After three observations, recent actions receive exponentially decaying
weight. The combined exploration bonus is capped at 24% and applies only to
the opponent's first reply. It never removes alternatives or modifies stored
priors. The offline bonus ends after action eight. Resetting a match clears
the history. Resumed games start with empty live history and skip the offline
bonus. No player profile is written to disk or sent to a server.
