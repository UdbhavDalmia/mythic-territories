# AI resource benchmark

Run from the repository root with Node 24 or newer. Use the same machine,
power source, runtime and background workload for both sides of a comparison.

```sh
npm run bench:resources
npm run bench:resources -- --format=quick
npm run --silent bench:resources -- --json > /tmp/ai-hard.json
npm run bench:resources -- --fresh
npm run bench:resources -- --level=normal --timeMs=250 --cooldownMs=1000
```

One Node process runs one search at a time. The default is Classic Hard. The benchmark uses the selected format’s budget with early exits enabled and no dynamic overtime.

| Format | Easy | Normal | Hard |
|---|---:|---:|---:|
| Quick | 300 ms | 1,000 ms | 2,000 ms |
| Classic | 500 ms | 1,500 ms | 3,000 ms |

Quick gameplay also disables dynamic overtime. The normal search loop
reserves 3% for finalization. Check elapsed time for overhead. The benchmark
does not change production budgets or run on players' devices.

A seeded starting board and four fixed replies generated with 64 iterations
form the five-position sequence. Each block starts fresh and passes the tree
to the next position when available. A match requires the fixed action to
have been explored. Use `--fresh` to disable inheritance while retaining
the in-search transposition table (TT). Compare position signatures in JSON
when testing different engine versions.

| Lookups | Purpose |
| --- | --- |
| 1–5 | Warmup, excluded from measured totals |
| 6–10 | Baseline |
| 11–25 | Sustained workload |
| 26–30 | Final comparison |

## Search tree memory

Searches of up to one second cache at most 2,048 deeper board snapshots. Longer searches cache up to 4,096 to avoid replaying older branches too often. Both keep an additional window of 32 recent leaves. It can replay the actions from a cached ancestor to rebuild a missing board. The root and its immediate children keep their snapshots for repetition checks and the next turn. At search completion the deeper snapshots are released. Node actions, rankings, visits and values remain available for reuse.

The JSON field `retainedTree` counts nodes, full board snapshots and immediate replies in the final tree. The benchmark walks that tree after timing ends. With a tree present, `boards` should equal `replies + 1`. This bounds the number of cached snapshots during search. Total memory also depends on the number of nodes, move rankings, transient clones and garbage collection.

## Reading the report

- Elapsed time includes the search call through final action selection. Search
  time ends at the loop exit. Iterations count new simulations. Root visits
  also include inherited work. TT entries are not additional iterations.
- CPU time includes user and system time across the process. GC and JIT threads
  can push utilization above 100% even with one search worker.
- Memory snapshots use bytes in JSON and MiB in the terminal. RSS covers
  the whole Node process. Heap, external memory and array buffers overlap.
  Do not sum them. Samples occur before and after search, every 256 iterations
  and at loop exit. Brief peaks can be missed. The OS high-water mark includes setup.
- Iterations per peak MiB divides average fresh iterations by the largest
  sampled process RSS in the block. Compare with the same budget.
- The TT byte count covers its fixed typed arrays. Variable JS rankings and
  action keys contribute to heap usage. Estimated final tree heap is the
  difference between collected heap sizes with and without the last tree.
  Estimates can be noisy or negative. The retained delta compares collected
  heap after cooldown (default 5 seconds) to the pre-warmup baseline.
- GC counts and durations come from Node performance entries starting during
  each lookup. They exclude explicit collection probes outside the search.
- Final throughput change compares aggregate iterations per wall second in
  the final and baseline blocks. A decline may reflect GC, CPU scheduling,
  power management or temperature. This test cannot measure battery drain,
  phone temperature or in-game FPS. Confirm thermal effects on target devices.

### Board comparisons

Run these separately with the same settings. Use `classic9` for Classic (default) and `quick` for Quick.

```sh
npm run bench:resources -- --format=quick --timeMs=250 --cooldownMs=500
npm run bench:resources -- --format=classic9 --timeMs=250 --cooldownMs=500
```

Each format generates its own legal starting position and five-position
sequence. Differences include the board, roster, position complexity and
search decisions. The sampled peaks are specific to this workload.

## Fixed-work comparison

Run `npm run bench:resources -- --format=quick --iterations=1200 --json` and repeat with `--format=classic9`. Use the same format, positions, time cap and reuse setting on both builds. The requested count covers new iterations per lookup. Inherited visits are reported separately. The benchmark disables confidence exits and dynamic time in this mode. A deadline or tactical exit that prevents a full sample aborts the comparison. Production budgets are unchanged.

Compare CPU time, elapsed time, garbage collection and peak RSS across repeated runs in alternating order. Check the position signatures and inherited visits before combining samples. RSS includes runtime memory and may vary substantially across processes.

### Adaptive search and device limits

Timed searches check fresh support for the leading action and recent mean
depth every 128 iterations. Three consecutive stable comparisons are needed.
A deeper plateau permits an earlier exit if the visit lead or evaluation
advantage is decisive. Fixed-iteration benchmarks bypass this policy.
Worker replies expose `info.exitReason`, `info.ms`, `info.depthAvg` and
`info.iterations`. Search deadlines allow for some finalization overhead.

The experimental client controller is off by default. Set
`VITE_AI_ADAPTIVE_LIMITS=true` in the client environment before startup or
build to enable it. Three consecutive slow samples (under 1,000 iterations/s
or over budget by more than the larger of 100 ms and 12%) pause pondering.
Each further three reduce the normal allowance by ten percentage points,
down to 70%. The clock cap always wins. Five consecutive on-time samples at
1,400 iterations/s or more restore one step. The thresholds are provisional.
Complex positions can reduce throughput even on fast devices. This is not
a temperature measurement. The controller keeps no history across matches.

### 31 December 2026 fixed-work check

One sequential pass against 880f7fb before changing timed stopping. Five
matched positions per format, 25 measured lookups per build per format,
1,200 new iterations per lookup, zero cooldown, TT and tree reuse enabled.

| Format | Build | Mean ms | CPU ms/lookup | Mean inherited visits | Peak RSS MiB | Total GC ms |
|---|---|---:|---:|---:|---:|---:|
| Quick | 880f7fb | 136.9 | 208.4 | 809.6 | 229.6 | 190.8 |
| Quick | working tree | 156.7 | 231.3 | 809.6 | 226.5 | 181.0 |
| Classic | 880f7fb | 152.3 | 246.8 | 458.6 | 230.3 | 197.5 |
| Classic | working tree | 181.9 | 266.2 | 458.6 | 227.8 | 224.3 |

The working tree includes tactical and simulation changes. This single
pass cannot isolate their individual costs or control for machine load.

### Speed recovery follow-up

Repeated the same fixed-work protocol with the optimized search and a fresh
880f7fb reference. The five position signatures matched within each format.
The default MCTS tactical pass only consumes proven wins. It can skip
nonterminal opponent branches with more legal replies than its six-reply
limit because incomplete reply sets cannot establish forced losses.
Explicit blunder analysis retains the full path. Interior move selection
also avoids redundant sorts and unused diagnostic objects.

| Format | Build | Mean ms | CPU ms/lookup | Mean depth | Mean inherited visits | Peak RSS MiB |
|---|---|---:|---:|---:|---:|---:|
| Quick | 880f7fb | 156.4 | 220.0 | 6.46 | 809.6 | 221.3 |
| Quick | optimized | 99.5 | 153.4 | 6.46 | 809.6 | 380.0 |
| Classic | 880f7fb | 155.6 | 252.2 | 4.32 | 458.6 | 228.7 |
| Classic | optimized | 134.4 | 218.4 | 4.32 | 458.6 | 222.7 |

Quick peaked at 224 MiB of sampled heap and ended within 0.1 MiB of
baseline heap after releasing the tree and collecting garbage. Earlier
optimization passes also showed elevated transient RSS. Investigate peak
allocation pressure before enabling device limits broadly. These short Node
runs do not measure mobile memory, full-budget strength or thermal behavior.

### Quick transient memory follow-up

Discarding a private MCTS board now removes its WeakMap cache entry immediately.
Sibling move maps stay intact. No forced collection was added to gameplay.

With the same 1,200-iteration protocol, three Quick runs had sampled peak
RSS of 228.5, 206.9 and 213.0 MiB, down from 380.0 MiB. Peak sampled heap
was 89–109 MiB. Process lifetime peak RSS including setup was 221–246 MiB.
Mean lookup times were 109.3, 121.0 and 101.0 ms versus 99.5 ms in the
previous speed pass. Classic measured 223.8 MiB and 129.6 ms.
Every position signature, iteration count, depth, inherited visit count,
TT restore count and TT hit count matched the previous pass in both formats.
These results cover short fixed-work Node runs only.
