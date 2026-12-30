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
territory passives. These values are provisional.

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

See the [Quick balance review](quick-balance-review.md) for the paired comparison and next strength run.
