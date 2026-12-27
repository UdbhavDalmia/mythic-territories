# Snow and Ash balance trial

## What the original runs show

Both Hard vs Normal archives contain 40 games. Snow opened every game. Hard played each faction 20 times. In the 600-ply run Snow won 19 games with Hard and 17 with Normal. Ash won twice with Hard. Each assignment drew once. The two ply limits used the same seeds, but the time-limited searches followed different lines. Treat them as separate runs.

| Median first ply below a share of starting HP | Snow | Ash |
| --- | ---: | ---: |
| 75% | 85 (40 games) | 60.5 (40 games) |
| 50% | 167.5 (36 games) | 133 (40 games) |
| 25% | 239 (27 games) | 177 (39 games) |

These medians include only games that crossed each threshold. The difference appears well before the final leader fights. At the end of the separate 200-ply run Snow averaged 38.53 HP and Ash 10.59 HP. Summons contribute to team HP. The archives do not record individual casts, so these measurements cannot identify which ability caused the difference.

## Opening rosters

| Sum across 10 starting units | Snow before | Ash before | Snow trial | Ash trial |
| --- | ---: | ---: | ---: | ---: |
| HP | 85 | 80 | 84 | 81.5 |
| Defense | 18 | 15 | 17.5 | 15.5 |
| Strength | 28.5 | 26.5 | 28.5 | 27.5 |
| Control | 8.1 | 7.2 | 8.1 | 7.4 |
| Agility | 16.7 | 19.2 | 16.7 | 19.2 |
| Range | 20.1 | 21.1 | 20.1 | 21.1 |
| Estimated effective HP | 112.13 | 101.83 | 110.21 | 104.42 |

Effective HP sums HP × (6 + defense) / 6 per unit for ordinary attacks. It excludes shields, healing, summons, movement, abilities and damage rounding. Range and agility totals do not measure actual reach.

## Changes under test

- Glacial Brute and Permafrost Ravager each lose 0.5 HP. Glacial Mage loses 0.5 defense. This reduces Snow's durability while keeping its tougher frontline.
- Frostfall Blessing drops from four pulses to three. Glacial Fracture keeps its initial hit, territory claim and summon, with one follow-up damage pulse instead of two. Both timers decrement before applying their effects.
- Frost Duo grants 0.5 extra strength with two Wisps, down from 1. Base Wisps now have 0 strength for both summoning paths. Wisp Enhancement enables attacks.
- Ash Mimic gains 1 HP. Blood Wing gains 0.5 HP and 0.5 strength. Slag Mortar gains 0.5 strength. Mortar and Blood Wing retain Executioner's Edge against targets at or below half HP.
- Furnace Golem gains 0.5 defense and 0.2 control. Reign of Fire deals 3 enemy damage, up from 2, with the existing friendly fire and ally boost.

## Verification

Use [paired self-play](../strength-runs.md#faction-self-play) with the same seed counts at both difficulties. Compare the two opening orders separately. If Snow keeps winning when Ash opens, first move alone cannot explain the result. Compare half-HP crossing times and draw rates before adjusting the leaders again. These bot results do not establish human matchup balance.

## Local screening results

A temporary copy of the paired runner limited both Normal bots to 40 search iterations per action. Each ruleset used seeds 42000–42007 with both opening orders, a 600-ply limit and four workers. The original rules came from commit `c3cd5b4`. The [game records](faction-trial.csv) include blank threshold fields when a team never dropped below half HP.

| Rules | Snow wins when Snow opened | Snow wins when Ash opened | Draws |
| --- | ---: | ---: | ---: |
| Original | 7/8 | 8/8 | 0 |
| Trial | 8/8 | 6/8 | 0 |

Snow won 15 of 16 before and 14 of 16 after. Both runs averaged 25.6 remaining Snow HP. There were no illegal moves, over-cap moves or empty action pools. The one-game difference gives little evidence of improvement. Snow still dominated with either opener. Full-budget runs are needed to judge the changes.

The trial trace also recorded 76 Cinder Swarm casts in the first 120 plies across 16 games. Summed over those actions, Ash gained only 2.5 HP relative to Snow. This includes all simultaneous effects and excludes shield changes. Check targeting and cast selection before raising its damage. The AI estimates a continuous line of radius 0.65, while the ability steps along a grid direction and compares rounded enemy positions.
