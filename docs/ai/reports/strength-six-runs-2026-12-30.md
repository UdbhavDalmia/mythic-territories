# Six strength runs, 30 December 2026

The six root archives contain 1,820 unique games by matchup, format, seed and side assignment, covering 296,133 plies. Classic stopped at 400 plies and Quick at 300. There were 30 draws (1.65%), zero illegal moves and zero empty pools. Classic Normal mirror seed 80084 had the sole timing violation at ply 16 (1,738.31 ms against the 1,725 ms gate). No commit SHA is stored in these archives. Treat them as a baseline pending a rerun of the local fixes.

## Live opening and reversed opening

Each cell lists Frost wins / Ash wins / draws. Mirror runs swap the opener on the same seeds. Mixed games always open with Frost and alternate Hard's faction across different seeds.

| Archive | Frost opens | Ash opens | Median plies | P90 plies |
|---|---:|---:|---:|---:|
| hvh9-p400 | 24 / 34 / 2 | 50 / 6 / 4 | 219 | 330 |
| nvn9-p400 | 77 / 42 / 1 | 77 / 42 / 1 | 201.5 | 284 |
| hvhq-p300 | 111 / 39 / 0 | 52 / 95 / 3 | 143.5 | 209 |
| nvnq-p300 | 125 / 170 / 5 | 113 / 182 / 5 | 134 | 208 |
| hvn9-p400 | 88 / 69 / 3 | — | 189 | 295 |
| hvnq-p300 | 123 / 271 / 6 | — | 128 | 192 |

Classic Hard favors the responder. The responder swept both openings for 30 of 60 seeds, the opener for only 2. Quick Hard reverses this pattern with 74 opener sweeps and 18 responder sweeps in 150 pairs. Classic Normal favors Frost and Quick Normal favors Ash under either opening. A global faction adjustment risks worsening another matchup.

## Hard versus Normal

| Format | Hard wins / losses / draws as Frost | As Ash | Decisive Hard wins |
|---|---:|---:|---:|
| Classic | 64 / 14 / 2 | 55 / 24 / 1 | 119/157 (75.8%) |
| Quick | 85 / 111 / 4 | 160 / 38 / 2 | 245/394 (62.2%) |

Both clear the 60% point-estimate gate. Quick Hard Frost wins 43.4% of decisive games, versus 80.8% as Ash. Frost also always opens here, so separate opener effects with reversed openings before attributing the gap to stats.

## Conversion and pacing

The table counts wins after pushing the opposing army below 25% of its initial HP first. Parentheses show mean additional plies for those wins. The threshold ignores leader safety and does not guarantee a winning position.

| Format | Matchup | Frost | Ash |
|---|---|---:|---:|
| Classic | Hard mirror | 72/88 (138) | 29/31 (85) |
| Classic | Normal mirror | 133/165 (114) | 53/75 (93) |
| Classic | Hard vs Normal | 79/94 (111) | 54/63 (87) |
| Quick | Hard mirror | 66/136 (93) | 67/164 (76) |
| Quick | Normal mirror | 180/267 (98) | 265/323 (55) |
| Quick | Hard vs Normal | 83/142 (94) | 216/253 (54) |

Quick cuts median plies by roughly a third. First damage typically arrives by ply 4–5. Investigate late play before increasing opening damage. Quick Hard mirror conversion is particularly weak for both sides. Record leader HP, save readiness and surviving units at the threshold before changing evaluation.

Classic Obsidian Pillar absorbed 34.6/856 shield HP in Hard mirrors (4.0%, 22 of 428 shields hit), 217.5/1160 in Normal mirrors (18.8%) and 189/848 in mixed play (22.3%). Check casting into actual incoming threats and whether opponents redirect attacks. Absorption alone misses deterrence. Quick issued no Pillar shields.

## Priority

1. Compare Quick Hard Frost openings and late decisions against Normal on matched seeds. Include both openers and log the build SHA.
2. Inspect Classic Hard Ash openings and Pillar targeting. Live Classic starts Frost, so reversed openings are diagnostic.
3. Recheck the local targeting and remnant fixes on matched seeds before touching shared stats. Keep resource experiments separate from balance decisions.

## Local follow-up

Quick Frostfall targeting now accounts for its single shield recipient, separate healing and damage footprint. Glacial Fracture uses its game damage footprint. Both sides discount unsupported opening advances into attack range. Quick endgame evaluation considers the side to move and shield-adjusted damage against vulnerable leaders. Pillar scoring discounts speculative attacks and shields that add no immediate coverage. These changes affect shared AI decisions across difficulties. No unit stats or production time budgets changed.

A short Hard probe used seed 50001 plus the ply index, 512 new iterations per action, eight actions per format and opener. All 32 choices matched the legal action list and applied. Quick Frost used Frostfall Blessing on ply seven when opening and ply eight when responding. This probe cannot establish win rates. Compare matched Hard versus Normal and Ash-first runs next.

## Fixed-work resource check

Two fresh Node processes per variant per format, in control / updated / updated / control order. Each process ran five warmups then 25 measured Hard lookups with 1,200 new iterations per lookup and reuse enabled. The temporary control included the tactical changes and live arena visit counts. It used eager cache copies, eager best-action signatures and the previous prior normalization. Positions, visit counts, restored table entries and average depth matched across all four runs within each format. Numbers are means of the two process summaries.

| Format | Variant | Iterations/s | CPU ms per 25 lookups | Mean peak RSS MiB | GC ms |
|---|---|---:|---:|---:|---:|
| Quick | Control | 7,643 | 5,759 | 230.4 | 205.6 |
| Quick | Updated | 7,772 | 5,835 | 222.5 | 188.6 |
| Classic | Control | 7,352 | 6,516 | 239.0 | 197.0 |
| Classic | Updated | 7,603 | 6,326 | 235.5 | 192.9 |

Classic throughput improved 3.4% with 2.9% less CPU time. Quick throughput rose 1.7% while CPU time rose 1.3%. Quick samples overlap. A Quick CPU reduction remains unverified. These process measurements do not measure phone temperature or production-budget iteration counts.
