# Quick balance review · 29 December 2026

## Verdict

Frost has a substantial advantage in the supplied Hard mirror. The first tuning pass improves the result in a small paired simulation. Hard-mode confirmation is still needed. Keep Classic ability values unchanged until its own data is available.

## Supplied Actions sample

Source — `strength-state-2d0f314c64f8d854e47d05318a1987614d8bec1d-hard-vs-hard-quick-p300-s40000.zip`, 50 seeds from 40000 to 40049, each played in both opening orders. A ply is one action.

| Opener | Frost wins | Ash wins | Median plies | Games over 120 plies |
|---|---:|---:|---:|---:|
| Frost | 50 | 0 | 114 | 7 |
| Ash | 35 | 15 | 137 | 38 |
| Both | 85 | 15 | 114 | 45 |

Frost swept 35 seed pairs. The opening side won both games in each of the other 15 pairs. No game reached 300 plies. There were no illegal moves, empty action pools or recorded budget overruns. Many games followed similar lines, including 22 Frost openings finishing at exactly 114 plies. Treat the 100 games as paired self-play evidence. Human outcomes may differ.

Frost gained 10.48 shield HP and healed 5.00 HP per game on average. Ash gained no shields and healed 1.41 HP. Frost Shower dealt 10.69 damage per game on average. These totals help select candidates for experiments. They also depend on how long units survive. Shield HP granted can expire unused.

## First tuning pass

| Mechanic | Quick before | Quick candidate | Classic |
|---|---:|---:|---:|
| Frostfall Blessing shield recipient limit | 3 | 1 | 3 |
| Frostfall Blessing healing recipients per healing pulse | 3 | 1 | 3 |
| Frost Shower base damage before defense | 4 | 3.8 | 4 |

The AI now uses the correct starting army size in candidate scoring. Its Quick protection and Frost Shower estimates reflect the new limits. These changes were evaluated together. No changes to the time budget, worker count or first-turn rules were needed.

## Paired check

The baseline used commit `2d0f314`. Each build played the same 20 fresh seeds, twice per seed. All 40 four-action opening sequences matched across builds. The benchmark varies the opening and limits the search to 16 iterations. Compare these rows to each other, separately from the Actions sample.

| Metric | Baseline | Candidate |
|---|---:|---:|
| Frost wins, Frost opens | 14/20 | 12/20 |
| Frost wins, Ash opens | 15/20 | 10/20 |
| Frost wins overall | 29/40 | 22/40 |
| Opening side wins | 19/40 | 22/40 |
| Median plies | 112.5 | 111 |
| 90th percentile plies | 138 | 140 |
| Games over 120 plies | 17 | 12 |
| Unfinished games | 0 | 0 |

Twelve outcomes changed from Frost to Ash and five from Ash to Frost. The sample supports a second Hard test. It does not establish parity or demonstrate a shorter long-game tail.

Reproduce the quick check on each revision with the following command.

```sh
node sim/quick_battle.mjs --format=quick --pairs=20 --seed=52000 --iters=16 --cap=300 --json
```

## Next comparison

After the candidate is committed, use the AI strength workflow with `hard-vs-hard`, `quick`, 100 games, seed start 40000 and max plies 300. Compare both opening orders separately against the supplied report. If that result looks balanced, repeat with new paired seeds. A near-even pooled result can hide a large opener advantage. Track leader survival, games over 120 actions, capped games, repeats, illegal actions and empty pools. Avoid changes to Classic based on Quick results alone.

## Multiplayer validation

The local server tests exercise public matching by format, private-room exclusion, direct join, faction selection, turn order, invalid cells, stale move indexes, reconnects and incompatible rooms. In isolated Chrome sessions, a desktop host and mobile-sized guest received two alternating moves per format and repeated snapshots through a simulated Firestore transport. The check caught a false warning for piece ID zero, now covered by regression tests.

Before rollout, run a live match of each format using separate devices and accounts. Verify an invite, both turns, a targeted ability, background and reconnect, timer continuity and the final result on both screens. Test on different networks. Existing incompatible local records stay stored outside the visible slots. Incompatible online rooms cannot resume after the update, so avoid deploying during active games.
