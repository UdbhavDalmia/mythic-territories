# Search memory comparison · 30 December 2026

Compared the search on `ff64233` with a 2,048-board cache for searches up to one second, 4,096 for longer searches and a separate window of 32 recent leaves. Both versions used one search worker, Node v26.14.0, fixed positions from seed 50000, early stopping, tree reuse and the transposition table. The process started fresh for each version and format. The cooldown probe waited 200 ms.

Each pair of values shows the previous build → updated build. Peak RSS is sampled process memory. Tree heap is the estimated final retained tree after forced collection. CPU time includes runtime threads. The elapsed lookup time includes final action selection.

## One-second budget

Five warmups followed by 25 measured lookups per version and format.

| Format | Peak RSS (MiB) | Peak heap (MiB) | Tree heap (MiB) | Iterations/s | Mean new iterations | Mean elapsed (ms) | CPU ms/lookup | GC ms/lookup |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Classic | 900 → 568 | 680 → 376 | 55.6 → 15.4 | 7380 → 7749 | 5797 → 6123 | 786 → 790 | 952 → 1102 | 55 → 51 |
| Quick | 810 → 456 | 585 → 322 | 39.2 → 14.2 | 8720 → 9769 | 4846 → 5417 | 556 → 555 | 697 → 765 | 35 → 33 |

## Hard budgets

Five warmups followed by five measured lookups per version and format using the same benchmark loop. Classic used 3,000 ms and Quick used 2,000 ms. The short sample is a spot check.

| Format | Peak RSS (MiB) | Peak heap (MiB) | Tree heap (MiB) | Iterations/s | Mean new iterations | Mean elapsed (ms) | CPU ms/lookup | GC ms/lookup |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Classic | 1545 → 1006 | 1196 → 764 | 194.1 → 38.0 | 7007 → 7745 | 15942 → 17536 | 2275 → 2264 | 2748 → 3070 | 150 → 156 |
| Quick | 1237 → 561 | 936 → 416 | 118.0 → 25.8 | 9688 → 9145 | 12474 → 11552 | 1288 → 1263 | 1675 → 1798 | 80 → 79 |

## Correctness and interpretation

For each format, three successive searches at 11,000 iterations each gave identical selected actions, root values, average depth, inherited visits and top move statistics. These checks cover the sampled positions only. Timed searches may finish at different iterations. This test does not establish changes in win rate, device temperature or battery use.

## Tradeoffs

With a 2,048-board window at the longer budgets, Classic reached 5,620 iterations/s and Quick reached 8,347. Increasing the window to 4,096 for these budgets recovered much of the replay cost. At the end of the sampled Hard runs Classic retained 41 boards for 20,215 nodes and Quick retained 77 boards for 13,720 nodes.

The main gain is memory. CPU time per Hard lookup increased about 12% for Classic and 7% for Quick. Quick throughput fell about 6% in the Hard sample. Repeat the sustained test on target hardware before drawing conclusions about heat. No difficulty budgets, worker counts or evaluation weights changed.
