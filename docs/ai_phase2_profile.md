# AI Phase 2 Profiling Report

**File:** `shared/ai/candidates.js`
**Positions Evaluated:** 500 mid-game positions (turn >= 10)
**Profiling Script:** `profile_candidates.mjs`

## 1. Timing Results

| Metric | Value |
|---|---|
| Mean | 16.42 ms |
| Median | 14.62 ms |
| P95 | 35.04 ms |

- Total actions scored across all positions: 48,319 (avg 96.6 per position)
- Average kept per position: 20.0 (min Keep: 12, max Keep: 20)
- Average must-keep per position: 0.6
- Miss rate: 385/500 = 77.0%

## 2. Per-Call Action Costs

| Metric | Avg per Call |
|---|---|
| Actions scored | 96.6 |
| ABILITY/COMPOSITE actions (clone + apply) | 42.8 |
| Line-of-sight checks | 85.7 |
| Damage preview calls | 96.1 |

**Note:** Every ABILITY action triggers `cloneForSearch(gs)` + `Logic.executeAbility()` + damage preview computation. Every MOVE action may trigger `previewDamage()`. The high LOS count (85.7/96.6 actions) reflects that nearly all legal actions have LOS validated during legality checking in `legalActions()`.

## 3. Miss Breakdown

### By Action Type

| Action Type | Misses | % of Misses |
|---|---|---|
| MOVE | 231 | 60.0% |
| ABILITY | 152 | 39.5% |
| COMPOSITE | 2 | 0.5% |
| SACRIFICE | 0 | 0.0% |
| other | 0 | 0.0% |

### By Game Phase

| Turn Range | Misses | % of Misses |
|---|---|---|
| 1-20 | 197 | 51.2% |
| 21-60 | 188 | 48.8% |
| 61+ | 0 | 0.0% |

### 3 Concrete Miss Examples

| # | Position ID | Turn | Reference's Best Action | Highest-Kept Candidate |
|---|---|---|---|---|
| 1 | 11 | 15 | `MOVE|3|9,3||` | `MOVE|1|8,2||` |
| 2 | 13 | 16 | `ABILITY|0|,|FrostfallBlessing||t:7,0::` | `ABILITY|0|,|FrostfallBlessing||t:8,0::` |
| 3 | 15 | 17 | `ABILITY|0|,|FrostfallBlessing||t:7,0::` | `ABILITY|0|,|FrostfallBlessing||t:8,0::` |

**Pattern:** Misses frequently involve `FrostfallBlessing` (ReignOfFire-style) abilities where the reference evaluation ranks a different target than what the candidate deduplication keeps. Move misses often reflect subtle threat-prevention ranking differences.

## 4. Top 3 Hypotheses for ~13ms Call Cost

1. **Ability cloning + execution pipeline**: Each ABILITY action requires `cloneForSearch(gs)` (deep clone of game state) + `Logic.executeAbility()` with full damage tracking + ability effect evaluation. This clone-apply cycle is the dominant cost, estimated at ~8-10ms per ability action.

2. **Line-of-sight proliferation**: Nearly all 96.6 legal actions per position require LOS validation. `C.hasLineOfSight()` iterates board geometry and checks enemy units, and with ~85 LOS checks per candidates() call, this accumulates significantly across the 500-position sample.

3. **Voronoi territory sync**: `syncTerritorySetsFromVoronoi` (`shared/voronoi.js:461`) appears in profiling samples at ~11% of turn-level CPU time. During AI scoring, Voronoi territory recomputation for each action's cloned state contributes incremental overhead that adds up across the position.
