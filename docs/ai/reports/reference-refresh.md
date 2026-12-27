# AI Reference Refresh Report

**Engine Commit:** `30b79c3ed05a927bcf577c15edf09106d96533b5` (plus uncommitted `candidates.js` / `select.js` fixes)  
**Node Version:** `v26.14.0`  
**Date:** `2026-12-27`  
**Rules:** Real rules only (`testMode = false`).  
**Cache state:** Fresh clone plus replayed actions per position (cold search-style state).  

> **Note on reference value:** The reference value is a material-and-Leader-HP two-ply worst-case score (`sum(hp*(def+6)/6)` diff + leader HP diff, `±1e9` dead leader). It is a **screening tool**, not proof of playing strength — in particular, it rewards backing away from distant enemies (`5.7–7.2` tiles) by `+3.75` EHP.

## 1. Reference Files & Manifest

- `docs/ai/reference/phase2_reference.json` (DESIGN): 500 positions, seeds 1000–1018, legal actions `min=20 avg=82.33 max=136`, spread `min=0.000 median=3.500 avg=3.451 max=17.067` (`180.7s`, 6 workers).
- `docs/ai/reference/phase2_reference_test.json` (TEST): 500 positions, seeds 5000–5018, legal actions `min=27 avg=79.67 max=142`, spread `min=0.000 median=3.500 avg=3.669 max=15.400` (`172.0s`, 6 workers).
- `docs/ai/reference/MANIFEST.json`: records engine commit hash, date, position counts, seed ranges, and SHA-256 hash of each set's `legalActions` action-set list.
- Validity check: **0 mismatched positions** on both DESIGN and TEST across `measure_candidates.mjs`, `measure_extra.mjs`, and `measure_select.mjs` (no `--allow-stale`).

## 2. `measure_candidates.mjs` — DESIGN (`n=500`)

| Metric | Previous (`2026-12-25`, stale) | Current (`2026-12-27`, `30b79c3`) |
|---|---:|---:|
| `top1` (exact `actionSig`) | `96.6%` (`483/500`) | `81.2%` (`406/500`) |
| `regret <= 0.05` overall | `97.0%` (`485/500`) | **`87.6%`** (`438/500`) `[84.8%, 90.6%]` |
| `avgRegret` | `0.0081` | `0.0382` |
| `top3 recall` | `76.3%` (`1144/1500`) | `73.2%` (`1098/1500`) |
| `avgKept` | `14.42` | `14.37` |
| `candidates()` median / p95 ms | `0.749` / `1.634` | **`0.189` / `0.329`** (`4.0×` faster) |
| Flat (`spread < 0.2`) | `98.5%` (66 pos) | **`100.0%`** (10 pos) `[100.0%, 100.0%]` |
| Non-flat (`spread >= 0.2`) | `96.8%` (434 pos) | `87.3%` (490 pos) `[84.3%, 90.2%]` |
| `MOVE` recall | `96.2%` (`228/237`) | `68.4%` (`106/155`) `[61.3%, 75.5%]` |
| `ABILITY` recall | `97.7%` (`257/263`) | **`96.6%`** (`314/325`) `[94.5%, 98.5%]` |
| `COMPOSITE` recall | — (`0/0`) | **`90.0%`** (`18/20`) `[75.0%, 100.0%]` |

## 3. `measure_extra.mjs` — Tie Buckets & Controls (`n=500`, DESIGN)

### Negative Controls
| Control | DESIGN |
|---|---|
| `random-20` (20 seeds) | `regretHit=54.6%`, `top1=27.0%`, `top3Recall=27.0%` |
| `first-20` (list order) | `regretHit=20.4%`, `top1=19.8%`, `top3Recall=21.3%` |
| `oracle-20` (ref top20) | `regretHit=100.0%`, `top1=100.0%`, `top3Recall=100.0%` |

### Tie Bucket Breakdown (within `0.001` of `bestValue`)
| Tie Bucket | Positions | Regret Hit |
|---|---:|---:|
| `1` | 198 (`39.6%`) | `78.3%` |
| `2-3` | 54 (`10.8%`) | `85.2%` |
| `4-9` | 237 (`47.4%`) | `95.4%` |
| `10+` | 11 (`2.2%`) | `100.0%` |

### Attack Rank Distribution (`ref best = attack AND hit`, `n=74`)
- `rank 1-5`: 20 (`27.0%`), `rank 6-10`: 30 (`40.5%`), `rank 11-15`: 18 (`24.3%`), `rank 16-20`: 4 (`5.4%`), `rank 21+`: 2 (`2.7%`).

### Duplicate Abilities in Kept List
- DESIGN: avg `3.540` duplicate `(pieceId, abilityKey)` per position (`total=1770`).

## 4. `measure_select.mjs` — Category Budget Sweep (`n=500` each)

| Config `(A,B_ab,R)` | DESIGN Kept | DESIGN All% | DESIGN NF% | DESIGN MOVE% | DESIGN AB% | TEST Kept | TEST All% | TEST NF% | TEST MOVE% | TEST AB% | DESP |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `(6,6,4)` | 10.94 | `77.6%` | `77.1%` | `67.1%` | `81.8%` | 10.93 | `77.6%` | `77.1%` | `64.6%` | `84.7%` | 0/0 |
| `(5,5,4)` | 10.11 | `69.2%` | `68.6%` | `67.1%` | `68.9%` | 10.06 | `70.6%` | `69.9%` | `64.6%` | `74.7%` | 0/0 |
| `(5,4,3)` | 8.67 | `65.0%` | `64.3%` | `63.2%` | `64.3%` | 8.51 | `68.0%` | `67.3%` | `62.5%` | `71.8%` | 0/0 |
| `(4,4,3)` | 8.65 | `65.0%` | `64.3%` | `63.2%` | `64.3%` | 8.50 | `68.0%` | `67.3%` | `62.5%` | `71.8%` | 0/0 |
| `(4,3,3)` | 8.46 | `65.0%` | `64.3%` | `63.2%` | `64.3%` | 8.21 | `66.4%` | `65.6%` | `62.5%` | `69.4%` | 0/0 |
| `(3,3,2)` | 7.44 | `64.4%` | `63.7%` | `61.3%` | `64.3%` | 7.21 | `65.6%` | `64.8%` | `59.7%` | `69.4%` | 0/0 |

## 5. Diagnostic & Fixes Applied (`2026-12-27`)

- **All `49/49` `MOVE` misses are non-attacks (`attack=no`)**, led by `ashMagmaShaper` (`22×`), `ashAshMimic` (`7×`), and `snowPermafrostRavager` (`7×`); `30/49` have no kept move for that piece.
- **Applied:** scaled `ObsidianPillar` ally-shield EHP by immediate enemy threat (`1.0` within reach, `0.6` within `4.5` tiles, `0.25` out of combat) in `shared/ai/candidates.js`, and wired `safeRetreat` through `candidates.js` into `shared/ai/select.js` (up to 2 reserved safe retreats for threatened units, matching `select.js`'s contract).
- **Result:** attack ranks tightened (`rank 6-10`: `28 → 30`), `recall@K=10` `MOVE` rose `45.8% → 46.5%`, and `(6,6,4)` rose `+0.2pp` on both design (`77.4% → 77.6%`) and test (`77.4% → 77.6%`). The endgame chase bonus was intentionally kept so real-game conversion isn't regressed to chase a material-only 2-ply reference.
