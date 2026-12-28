# Hard self-play, Pillar shields and endgames

28 December 2026

**Keep Snow opening and hold faction stats steady.** The full Hard sample shows an early Ash advantage when Ash opens. The current engine spends opening moves on shields that cannot absorb an immediate reply. The endgame search also conflates positions with different leader saves. Check those AI decisions before changing faction rules.

## Evidence and scope

The [Hard run](https://github.com/UdbhavDalmia/mythic-territories/actions/runs/52271522569) and [Normal run](https://github.com/UdbhavDalmia/mythic-territories/actions/runs/52271464390) used commit `dab8b71`, balanced bots and a 500-ply cap. Each seed was used once per opener. Hard used seeds 42000–42014 and Normal used 42000–42029. These are paired starts from the standard setup, not independent randomized openings. The archived games predate the current local search changes. The fresh tests below used the working tree based on `3c6fedd`.

## Opening order

| Difficulty | First faction | Snow wins | Draws | Ash wins | Snow fell below 75% first | Snow fell below 50% first | Snow fell below 25% first |
|---|---|---:|---:|---:|---:|---:|---:|
| Hard | Ash | 0 | 3 | 12 | 15/15 | 14/15 | 14/15 |
| Hard | Snow | 6 | 1 | 8 | 13/15 | 11/15 | 9/15 |
| Normal | Ash | 18 | 4 | 8 | 12/30 | 13/30 | 15/30 |
| Normal | Snow | 14 | 3 | 13 | 14/30 | 17/30 | 15/30 |

In Hard games with Ash opening, the median gap between the teams crossing 75% of their own initial HP was 26 plies in Ash's favor. With Snow opening, the gap was 3 plies. Five paired seeds switched from Snow wins to Ash wins when Ash opened. None switched in the opposite direction. Normal did not reproduce this pattern. The small sample and the sensitivity of timed searches to hardware limit generalization.

## Obsidian Pillar

The Hard archive recorded 507 Pillar actions and 988.5 net shield HP credited to them. Ash averaged 19.53 casts when opening versus 14.27 when moving second. The old data cannot separate absorbed HP from expiry or replacement. The old runner also skipped shields on piece ID zero (the Frost Lord), so a direct ratio to Snow's total was unreliable.

In the current build, two ten-ply opening probes used the regular Hard time budget. In both, Ash's first action shielded the tile at row 0, column 7. Exhaustively applying the generated opponent replies found zero that reduced the shield. Both shields disappeared at the end of Ash's next action.

The controlled check below varied the Hard iteration cap and opener. The comparison removed ally targeting from Pillar throughout the search while retaining walls and enemy damage. Results were identical on a second pass.

| Iterations | Opener | Winner with shielding | Winner without shielding | Shields hit / issued | Damage absorbed / HP issued |
|---:|---|---|---|---:|---:|
| 64 | Ash | Snow | Ash | 0/7 | 0/14 |
| 64 | Snow | Snow | Ash | 0/10 | 0/20 |
| 128 | Ash | Snow | Snow | 0/7 | 0/14 |
| 128 | Snow | Snow | Snow | 2/22 | 2.5/44 |
| 256 | Ash | Ash | Ash | 0/11 | 0/22 |
| 256 | Snow | Snow | Snow | 0/13 | 0/26 |

Only 2 of 70 shields were hit. None broke. Direct absorption was 2.5 of 140 HP (1.8%). Removing shielding changed two results, both in Ash's favor. Six paired comparisons at limited depth cannot estimate a full-budget win rate. Shielding can deter attacks and produce magma shards even on expiry. This check measures direct absorption only. The evaluator credits temporary shields as effective HP, even on safe pieces. Test a threat-aware discount before considering a rules nerf.

## Endgame conversion

The proxy for a lead is reducing the opponent below 25% of starting team HP first. It ignores positioning and leader safety. Delay counts individual actions from that threshold to victory, among converted games only.

| Difficulty | Side ahead | Wins / opportunities | Mean delay | Median delay |
|---|---|---:|---:|---:|
| Hard | Ash | 19/23 | 168.0 | 143 |
| Hard | Snow | 5/7 | 215.2 | 230 |
| Normal | Ash | 17/30 | 172.6 | 166 |
| Normal | Snow | 24/30 | 154.5 | 140.5 |

Hard converted 24 of 30 early HP leads. Three Ash-first draws (42001, 42004, 42011) ended at 1 HP per leader with no other surviving HP. Their final HP changes came at plies 452, 496 and 461. Snow-first seed 42009 is the clearest missed conversion candidate. Snow had 18.5 HP, including 12.5 on its leader, against 0.1 HP on the Ash leader. The final 88 plies had no HP changes. The archive has no move trace to establish a forced win or the cause of the draw.

### Leader save probe

Place only the Frost Lord at (3,3) and Ash Tyrant at (3,4), each on 1 HP. Set both active ability cooldowns to 9 and the attacking leader's passive cooldown to 9. Compare the defender's passive ready against cooldown 9, with the same side to move.

| Attacker | Defender ready | Defender on cooldown |
|---|---|---|
| Snow | Attacking triggers Death Meteor and Ash wins | Snow immediately wins |
| Ash | Attacking triggers Help from Above and play continues | Ash immediately wins |

Within each pair, the search key returned by `zobristStateKey` and the static evaluation were identical. Hard still correctly chose the immediate finish in both cooldown cases and avoided both ready-passive attacks. This demonstrates a cache ambiguity in deeper branches, not proof it caused the archived draws.

## Reproduction and next test

Run `node --import ./test/helpers/registerHooks.js sim/check_hard_balance.mjs` for the single-process comparison. Optional positional arguments replace the three iteration limits. The script changes targeting in its own process only. For full-budget validation, use fresh state files and both openers with the strength runner. New results include shield utilization and threshold conversion. First test the leader cooldown keys and the value assigned to unreachable shields separately against the same baseline. Preserve Snow-first as the live control.
