# Classic Hard mirror review · 30 December 2026

Both archived runs used commit `2d0f314`. Each sampled 50 seeds in both opening orders. The results predate the local Quick tuning and shorter search budgets.

| Format | Seeds | Frost wins | Ash wins | Draws | Median plies |
|---|---|---:|---:|---:|---:|
| Classic | 50000–50049 | 90 | 7 | 3 | 207 |
| Quick | 40000–40049 | 85 | 15 | 0 | 114 |

## Classic diagnosis

Frost won 47 of 50 opening first and 43 of 50 opening second. Frost swept 42 pairs, Ash swept two, three split, and three had one Frost win and one draw. Three games reached the 400-ply cap. The runner reported zero illegal moves, empty pools or over-cap moves.

| Per-game measure | Frost | Ash |
|---|---:|---:|
| Starting HP | 68 | 70.5 |
| Damage dealt | 73.1 | 71.8 |
| Healing | 9.3 | 4.2 |
| Median ply to half HP | 90.5 | 55 |
| Games reaching half HP | 98 | 100 |

Threshold medians include only games crossing the threshold. Totals depend on survival time and include combat involving summons. Frostfall Blessing granted 15.66 shield HP per game. Obsidian Pillar absorbed 33.8 of 546 issued HP across the sample (6.2%). Only 25 of 273 observed shields took damage. This metric excludes indirect benefits such as forcing a change of target.

## Automated screening after tuning

Both formats start primary abilities on two turns of cooldown per army. Classic Frostfall Blessing shields up to two allies and heals up to two per healing pulse. Quick retains one. Pillar scoring checks attack reach, line of sight and charged targeted abilities. Basic melee reach drops by 0.1 tile and ranged reach by 0.4. Movement and spell ranges are unchanged.

Each seed was played with both opening orders. The simulator samples four opening actions from top candidates and then searches at 16 iterations per move. Legal openings changed between builds. These results measure the combined changes and cannot isolate the effect of any single rule.

| Build | Seeds | Cap | Frost wins | Ash wins | Capped | Median plies |
|---|---|---:|---:|---:|---:|---:|
| Classic before this pass | 51000–51007 | 400 | 12 | 4 | 0 | 139.5 |
| Classic with 0.2 melee reduction | 51000–51007 | 400 | 2 | 14 | 0 | 158.5 |
| Classic with 0.1 melee reduction | 51000–51007 | 400 | 9 | 7 | 0 | 167 |
| Quick with 0.2 melee reduction | 51000–51007 | 400 | 4 | 12 | 0 | 93 |
| Quick with 0.1 melee reduction | 51000–51007 | 400 | 5 | 11 | 0 | 100.5 |
| Quick with 0.1 melee reduction, fresh seeds | 52000–52011 | 300 | 8 | 15 | 1 | 92 |

The smaller melee reduction preserves diagonal attacks at 1.5 agility. Classic length increased. Quick favors Ash in both samples, particularly with Ash opening. Confirm at production budgets before further tuning. The prior Hard archives used a different build and Quick budget.
