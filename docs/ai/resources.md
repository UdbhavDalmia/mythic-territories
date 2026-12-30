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
