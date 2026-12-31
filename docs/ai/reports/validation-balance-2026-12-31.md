# AI validation and active roster audit · 31 December 2026

## Verdict

Keep the current build under test. Prioritize full-budget memory and Quick leader exposure. No balance changes were applied. The six 880f7fb archives cover 1,820 games before the latest local search changes. They cannot measure current win rates. This review uses recorded summaries and opening replays only. No new full games or training.

## Local Hard performance

Seven consecutive searches per format from the Frost-first start, following the current search's own actions. Strict production time limits, early stopping, TT, tree reuse and match-local reply history were enabled. The two formats ran sequentially in the same Node process. This short opening sample favors reuse because both sides share a search tree. It does not represent a full human match or mobile usage.

| Metric | Quick | Classic |
|---|---:|---:|
| Budget, ms | 2,000 | 3,000 |
| Legal and applied | 7/7 | 7/7 |
| Mean / median / maximum wall ms | 1,779 / 1,945 / 2,006 | 2,732 / 2,914 / 2,979 |
| Mean new iterations | 18,665 | 18,167 |
| Peak new iterations | 22,656 | 29,354 |
| Mean inherited visits | 19,648 | 8,288 |
| Mean depth, plies | 9.19 | 6.50 |
| Lead / deadline exits | 2 / 5 | 1 / 6 |
| Mean process CPU ms / lookup | 2,982 | 3,880 |
| Mean GC ms / lookup | 142 | 192 |
| Sampled peak process RSS / heap MiB | 976 / 780 | 978 / 763 |

One Quick lookup exceeded nominal time by 5.6 ms. Lead exits ranged from 746 to 1,904 ms in Quick and occurred at 1,529 ms in Classic. Process CPU includes runtime threads. These peaks include earlier searches and uncollected allocations. They do not establish a leak or measure device temperature.

Separate production worker entry-point checks used fresh Node workers per format, replaying the same saved line after plies 2 and 4 with a ponder after ply 3. All four replies were legal. Both second lookups reused the tree. Quick round trips took 1,396 and 1,132 ms. Classic took 3,041 and 2,917 ms, including 3,022 ms inside the first bot call. Ponder round trips took 168 and 245 ms. Sampled process RSS reached 617 and 934 MiB respectively. The earlier 1,200-iteration Quick peak of 207–229 MiB is not a production ceiling.

A paired 600-iteration check on six saved positions per format alternated prediction on/off order. Mean times off/on were 48.5/44.7 ms Quick and 70.5/65.5 ms Classic. No obvious overhead in this small sample. Different search paths and runtime variance prevent a speedup claim. The 118 focused tests passed, including AI, worker, synthetic resource controls and all 16 starting units. Adaptive limits remain opt-in and do not monitor memory. Real slow-device behavior is unverified.

## Archived outcomes and current rules

| Mirror | Frost wins | Ash wins | Draws | Frost conversion | Ash conversion |
|---|---:|---:|---:|---:|---:|
| Quick Hard | 42 | 257 | 1 | 30/111 | 176/189 |
| Quick Normal | 175 | 423 | 2 | 141/227 | 328/361 |
| Classic Hard | 81 | 37 | 2 | 73/86 | 26/34 |
| Classic Normal | 167 | 71 | 2 | 151/181 | 41/57 |

Conversion means winning after reducing the opposing army below 25% of starting HP first. Ties and games without a crossing are excluded. Hard Quick Frost won 12/150 opening first and 30/150 opening second. Classic Frost won 47/60 first and 34/60 second. Repeated opening lines limit independent evidence.

### Quick has a leader-safety problem

- At the first 25% crossing, the Frost Lord had less HP than the Tyrant in **300/300** Hard mirrors. Even in Frost's 111 apparent leads the leaders averaged 7.43 versus 10.99 HP while Frost had 3.66 surviving units versus 2.00. The same leader deficit appeared in 566/593 Normal mirrors with snapshots. Investigate how the AI trades leader HP for material.
- All nine distinct Hard openings replayed with Cinder Swarm taking 2 HP from the Frost Lord by action eight. Frost Shower took 0.8 HP from the Tyrant in lines representing 270 games and none in the other 30. Cinder Swarm has 3.5 range, a five-turn cooldown and healing per hit. In Classic the Lord also lost 2 HP in 113/120 openings, so this exchange alone cannot explain the mode split.
- Both Quick leaders lack lethal saves. Their base defense and melee reach match. Isolated adjacent basic hits deal 3.3 from the Tyrant and 3.0 from the Lord. Both need four hits from full health without other effects. The different initial HP and damage numbers alone do not prove a duel imbalance.
- The Archer and Priest have identical base stats, spell range, radius and cooldown. Quick Frost Shower has 3.8 base damage and a tile capture. Fire Storm has 4 plus defense reduction and a hazard. Recorded Hard damage per cast actually favored Frost Shower 6.39 to 3.27, but the Priest cast 3.40 times per game versus 1.26. Check survival and follow-up opportunities before increasing damage.
- Frostfall Blessing shields at most one ally in Quick versus two in Classic. Its healing excludes leaders. Reign of Fire can boost several allies by 2 strength. Test leader shield targeting before increasing the team-wide cap.

### Classic has a sustain and shield-utilization gap

- Frost had 8.2 healing and 11.7 shield HP gained per Hard game versus Ash's 2.0 and 3.2. Issued shields are not absorbed damage. Ash still recorded more total damage, 74.3 versus 70.2.
- Only 48/192 Obsidian Pillar shields were hit. They absorbed 69.1/384 issued HP (18%). Across all 520 Classic games the ratio was 599.2/3,094 (19.4%). Pillar also provides walls and displacement. Test whether Ash protects a threatened unit before increasing shield HP.
- Glacial Fracture dealt 9.73 recorded damage per Hard game with a remnant and potential Wisp summon. Furnace Beam dealt 11.23. Check summon survival, area denial and healing together before nerfing Fracture. Delayed damage, crowd control, redirects and deterrence are incompletely attributed to individual casts.

## All active starting pieces

Base values exclude formation, veteran and status modifiers. Reach uses the engine attack limit at initialization, before line of sight or blockers. Melee reach depends on agility. All equipped starting actives have opening cooldown 2. Ashblade uses passives.

| Unit | HP | DEF | STR | AGI | Reach | Control | Ability | Hard uses/game Quick / Classic |
|---|---:|---:|---:|---:|---:|---:|---|---|
| Frost Lord | 12.5 | 3 | 4.5 | 1.8 | 1.75 | 1.4 | Frostfall Blessing | 4.92 / 6.94 |
| Glacier Monk | 6.5 | 1.5 | 2 | 1.3 | 1.25 | 0.7 | Counter Stance | 5.60 / 8.36 |
| Frost Archer | 7 | 1 | 2.5 | 2 | 2.95 | 0.9 | Frost Shower | 1.26 / 3.78 |
| Yeti | 10 | 2.5 | 3 | 1.3 | 1.25 | 0.6 | Ground Stomp | 1.55 / 0.78 |
| Iceblade Duelist | 7 | 1 | 2.5 | 2.3 | 2.25 | 0.5 | Shatterstrike | 0.57 / 0.79 |
| Glacial Brute | 9 | 2 | 3 | 1.5 | 1.45 | 0.7 | Chain of Death | 5.17 / 4.12 |
| Soul Linker | 9 | 2 | 3 | 1.8 | 1.75 | 0.9 | Fate Link | — / 1.06 |
| Glacial Mage | 7 | 1.5 | 2.5 | 1.4 | 3.25 | 0.9 | Glacial Fracture | — / 2.23 |
| Ash Tyrant | 12 | 3 | 5 | 1.8 | 1.75 | 1.3 | Reign of Fire | 4.80 / 7.84 |
| Ash Reaper | 9.5 | 2 | 3.5 | 1.8 | 1.75 | 0.8 | The Reaper's Toll | 2.35 / 1.54 |
| Scorch Priest | 7 | 1 | 2.5 | 2 | 2.95 | 0.9 | Fire Storm | 3.40 / 3.52 |
| Furnace Golem | 10.5 | 2.5 | 2 | 1.5 | 1.45 | 0.9 | Furnace Beam | 2.30 / 4.33 |
| Ashblade | 7 | 1 | 2.5 | 2.5 | 2.45 | 0.5 | Closing Strike / Fade Into Ash | Passive |
| Blood Wing | 8.5 | 1.5 | 2.5 | 2.6 | 2.55 | 0.4 | Cinder Swarm | 2.23 / 1.02 |
| Obsidian Binder | 8.5 | 2 | 2.5 | 1.5 | 2.25 | 0.8 | Molten Tether | — / 2.35 |
| Magma Shaper | 7.5 | 1 | 2.5 | 1.9 | 2.75 | 0.7 | Obsidian Pillar | — / 3.35 |

Quick Frost/Ash totals are 52/54.5 HP, 11/11 defense, 17.5/18 strength, 10.2/12.2 agility and 4.8/4.8 control. Classic totals are 68/70.5, 14.5/14, 23/23, 13.4/15.6 and 6.6/6.3 respectively. Quick starts with 32 versus 40 legal moves. Monk and Yeti cannot reach a diagonal enemy at 1.41 while Reaper and Golem can. Ashblade and Blood Wing together have 23 initial moves. This mobility gap is a stronger candidate than a global damage increase.

## Next experiments

1. Measure retained tree and transient allocation separately at production budgets. Test a smaller board window on mobile before enabling adaptive limits broadly.
2. Replay Quick openings with greater priority on avoiding lethal threats and protecting the Lord. If the deficit persists, test Quick-only Cinder Swarm leader damage or a single mobility adjustment, one at a time.
3. Compare Classic Pillar targeting against incoming attacks, and log absorbed Frost shields for a fair comparison. Validate with matched seeds on the current build before changing shared stats.

## Local follow-up changes

The tables above record the pre-change audit. Yeti, Glacial Brute and Glacier Monk each gained 1 HP. Brute gained 0.5 defense and Monk gained 0.2 agility, allowing a diagonal melee hit. Starting HP and defense totals are now 55 and 11.5 for Quick Frost versus 54.5 and 11 for Ash, and 71 and 15 for Classic Frost versus 70.5 and 14 for Ash. Quick evaluation gives both sides more incentive to preserve leader HP.

Cinder Swarm loses 0.5 damage against leaders and a further 0.5 against all Quick targets. The nine saved Quick lines now leave the Frost Lord at 11.5 HP after eight actions instead of 10.5. In Classic the 113 affected openings now leave him at 11 HP. These are replays of fixed choices, not new win-rate evidence.

Obsidian Pillar now covers two enemy replies. Its targeting accounts for incoming direct damage, existing protection and whether a shield prevents a lethal hit. A mixed permanent and temporary shield removal bug was fixed. Future strength runs track absorbed Frost Shield HP separately from Pillar. Compare absorption, hit rates, conversion and wins on matched seeds, particularly in Classic where Frost already led.

The live simulation board window was reduced from 4,096 to 1,536 for long searches and from 2,048 to 768 for short searches. An abbreviated four-search opening check per mode returned eight legal actions. Sampled Quick process RSS was 619 MiB versus 834 previously over the first four searches, with 8,823 versus 10,882 new iterations/s. Classic measured 796 versus 978 MiB and 5,926 versus 5,309 iterations/s. Search paths changed, and Classic ran after Quick in the same process. This is a short comparison, not a sustained memory limit. All 166 focused tests passed.

## Follow-up regression and Quick throughput

A missing search path now replays on one private board from the nearest
retained ancestor. Fully expanded nodes skip the widening calculation.
The board window and move budgets are unchanged.

Two sequential comparisons in opposite orders used four Quick opening
lookups per build per pass, with 12,000 new iterations each. Aggregate
throughput increased from 7,677 to 8,613 iterations/s (+12.2%). Actions,
depth, inherited visits and TT hits matched in all eight pairs. Maximum
sampled RSS went from 555 to 573 MiB. Short 2-second Hard checks were
variable. The latest paired run returned 7,765 versus 7,155 iterations/s
and 610 versus 573 MiB. Production speed recovery remains unconfirmed.

The extended automated suite passed 617 tests. Five additional focused tests
passed separately for evicted path replay, server Cinder Swarm parity and
Pillar expiry across reconnects. Local Firestore simulation completed 50
Classic games (4,297 commands, maximum state 16,255 bytes) and 50 Quick
games (2,949 commands, maximum state 12,589 bytes). Browser regression
passed 23 cases with four viewport-specific skips. Lint, client build and
bundle budgets passed.

### Suggested Actions batch

Use the same pushed revision throughout. Start with the two mirrors and
the matched Quick difficulty pair. Add the Classic difficulty pair for
opener attribution. Historical seeds match the previous report ranges.

| format | pair | games | maxPlies | seedStart |
|---|---|---:|---:|---:|
| quick | hard-vs-hard | 80 | 300 | 140000 |
| classic9 | hard-vs-hard | 48 | 400 | 150000 |
| quick | hard-vs-normal | 80 | 300 | 120000 |
| quick | hard-vs-normal-ash-first | 80 | 300 | 120000 |
| classic9 | hard-vs-normal | 48 | 400 | 130000 |
| classic9 | hard-vs-normal-ash-first | 48 | 400 | 130000 |

Check legal actions, timing, faction wins by opener, leader HP at the first
25% crossing, conversion, and shield HP absorbed versus issued. The runner
uses independent bot searches without the UI's reply history or pondering.
Use the results for balance screening. They do not validate live adaptation.
