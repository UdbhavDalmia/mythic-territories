# Hard AI resource benchmark · 29 December 2026

Node v26.14.0. Classic ran first, then Quick in a separate process. Each format repeated a seeded five-position sequence six times. The first block warmed up the engine. The other 25 searches used a 3,000 ms cap with early exits, TT and within-block tree reuse. Run `npm run bench:resources -- --format=classic9` and repeat with `--format=quick`.

| Metric | Classic | Quick |
|---|---:|---:|
| Run time including warmup (s) | 63.45 | 59.44 |
| Mean elapsed (ms) | 2111.57 | 1995.16 |
| Mean search loop (ms) | 2109.53 | 1990.64 |
| Longest lookup (ms) | 2869.81 | 2913.89 |
| Early exits out of 25 | 25.00 | 25.00 |
| New iterations per lookup | 13868.80 | 24147.20 |
| Peak new iterations | 20704.00 | 39040.00 |
| Inherited visits per lookup | 6940.52 | 9979.84 |
| Total visits per lookup | 20809.32 | 34127.04 |
| Mean depth | 6.71 | 10.00 |
| New iterations/s | 6567.99 | 12102.89 |
| Baseline iterations/s | 6489.27 | 12511.03 |
| Sustained iterations/s | 6503.28 | 12085.00 |
| Final iterations/s | 6835.11 | 11749.03 |
| Final vs baseline (%) | 5.33 | -6.09 |
| Move cache hit rate (%) | 37.94 | 64.62 |
| TT entries restored | 116430.00 | 128871.00 |
| Process CPU (%) | 124.81 | 137.53 |
| GC time (ms) | 3441.19 | 3595.23 |
| Sampled peak RSS (MiB) | 1552.27 | 1105.31 |
| Peak heap (MiB) | 1226.41 | 841.74 |
| Estimated last tree heap (MiB) | 215.55 | 201.04 |
| Cooldown RSS (MiB) | 1142.44 | 948.46 |
| Cooldown heap (MiB) | 11.68 | 11.25 |
| Heap change from baseline (MiB) | 2.39 | 2.49 |

Root visits include inherited work. RSS covers the Node process, including memory the runtime can reuse. Cooldown follows tree release, forced garbage collection and a five-second wait. CPU includes runtime threads. This sample measures neither device temperature nor playing strength. Each format uses different positions.
