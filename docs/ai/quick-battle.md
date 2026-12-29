# Quick Battle playtest

Run `npm run dev` and use the port printed by Vite. With the default port,
open [Quick vs Easy](http://localhost:5173/?mode=local&format=quick&ai=1&team=snow&level=easy)
or [two players on one device](http://localhost:5173/?mode=local&format=quick).
Change `team` to `ash` and `level` to `normal` or `hard` as desired.
From Play, choose Solo vs AI or Local Match and select Quick or Classic.
Use Saved Battles to resume. Each format has two local slots and one per AI difficulty.
The eight playable rows fill the viewport. Defeat the opposing leader to win.

## Classic 9×9

[Play Classic 9×9 against Easy](http://localhost:5173/?mode=local&format=classic9&ai=1&team=snow&level=easy)
on the same development server. Classic uses eight units per faction,
a five-tile central cross for shrine captures and a 25-tile threshold for
territory passives. These values are provisional. Unversioned saves and existing
unversioned online rooms retain the original 10×10 board.

Under Play → Live PvP, choose Quick Match or Host Realm and select Quick or
Classic. Quick Match searches public rooms of that format and creates one if
none is available. Joining by code, invite, or public listing uses the host’s
format. Reconnecting restores the board from the server.

The renderer maps the playable area onto a shared ten-column storage grid.
Classic 9 uses coordinates 0 through 8, Quick uses 1 through 8. The Ash
camera rotates both axes. Rules and ability targets use logical coordinates,
while pointer input includes a half-cell offset to reach each tile center.

## Local balance check

```sh
npm run bench:quick
npm run bench:quick -- --format=classic9 --pairs=2
npm run --silent bench:quick -- --seed=43000 --pairs=20 --iters=40 --cap=300 --json > /tmp/quick.json
```

Each seed is played with each faction opening once. The first four actions
use seeded selections from the top five candidates. The rest use Hard
search settings with a reduced iteration ceiling and a 200 ms time budget.
Tree reuse and recent position history are enabled. Tactical search is
time-sensitive, so the same seed can produce different endings. These
samples screen for problems and do not measure human playtime or full
strength. The two openers share random numbers but have distinct legal moves.

The report counts actions by either faction. A capped match is unfinished,
and counts toward the median and 90th percentile at its cap. Repeats count
previously seen positions using the AI repetition key, which omits cooldowns.
The quiet tail counts actions since total army HP last decreased. JSON also
records surviving units and the last eight actions of capped matches.

## Phase 2 results, 29 December 2026

The initial 24-game check produced three capped games. All three ended with
only the leaders alive. The game uses format-aware repetition history and
encourages closing distance specifically in leader duels. No sudden death
or global unit stat changes were introduced.

The following 40-game samples used a 40-iteration ceiling, seeds 43000–43019,
both openers, a 300-action cap and 200 ms per search. Forward placement
exchanged the Frost Archer and Scorch Priest with their respective rear
or front partners. The original deployment keeps both ranged units in back.

| Frost lineup alongside Lord, Yeti, Archer and Duelist | Ranged placement | Frost wins | Ash wins | Median actions |
| --- | --- | ---: | ---: | ---: |
| Soul Linker and Glacial Brute | Back | 29 | 11 | 101.5 |
| Soul Linker and Glacier Monk | Forward | 14 | 26 | 74 |
| Soul Linker and Glacial Brute | Forward | 26 | 14 | 77.5 |
| Glacier Monk and Glacial Brute | Back | 23 | 17 | 114 |

The last lineup was retained. A separate check using seeds 44000–44019
finished 22–18 for Frost with a median of 114.5 actions. Across both
samples, 50 of 80 finished within 120 actions, the 90th percentile was
146, and the longest game lasted 226. This warrants human playtesting
before introducing timers or forced endgame rules.

## Classic 9 balance checks

Run the default deployment and the forward deployment separately with the
same opening seeds. The forward experiment exchanges the starting positions
of Frost Archer and Glacial Mage, and Scorch Priest and Magma Shaper.
It does not modify the playable roster.

```sh
npm run bench:quick -- --format=classic9 --seed=45000 --pairs=12 --iters=24 --cap=350
npm run bench:quick -- --format=classic9 --seed=45000 --pairs=12 --iters=24 --cap=350 --forward
npm run bench:quick -- --format=classic9 --seed=46000 --pairs=20 --iters=24 --cap=350
```

The summary counts games with a shrine visit, charge increase, overload
or completed ascension. Visits are measured after each action within
half a tile of a shrine tile center. A charge increase represents a
qualifying capture before overload. JSON includes the first visit and
counts of charge increases, overloads, releases and ascensions for each game.
Opener wins count victories for the faction taking the first action.

### Classic 9 results, 29 December 2026

Each row used 24 search iterations at most per action after the opening.
The first three rows share seed pairs 45000–45011. The last row uses
46000–46019. The baseline predates the leader pursuit change.

| Trial | Frost | Ash | Capped | Median actions | 90th percentile | Repeats | Games with ascension |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | 9 | 11 | 4 | 147 | 350 | 330 | 7 |
| Leader pursuit | 14 | 10 | 0 | 140 | 190 | 58 | 7 |
| Pursuit with forward ranged units | 19 | 5 | 0 | 148.5 | 199 | 59 | 10 |
| Separate openings with pursuit, original layout | 19 | 21 | 0 | 154 | 196 | 121 | 23 |

All four unfinished games had only the two leaders left. The retained AI
change rewards closing distance in that situation. The original deployment
stays in place. Across the two retained samples, the opener won 33/64,
Frost won 33/64 and the median was 149.5 actions. All 64 games reached
the shrine, 62 charged it, 54 overloaded it and 30 saw an ascension.
The first shrine visit occurred at action four at the median. There is
no clear reason here to change the shrine or add sudden death. Human
duration and full-budget balance remain unmeasured.

A short Node resource check at 250 ms per lookup measured 25 lookups
after five warmups per format. The repeated five-position sequence
yielded 344 vs 309 MiB peak sampled RSS and 5397 vs 3784 iterations/s
for original vs Classic 9. With 500 fresh iterations on each of 32
different sampled positions per format (seed start 51000, turns 8–39,
every fourth action, four earlier warmups), the rates were 5012 vs 6234
iterations/s. These workloads differ in positions, tree reuse and early
stopping. Neither establishes a general speed advantage.
