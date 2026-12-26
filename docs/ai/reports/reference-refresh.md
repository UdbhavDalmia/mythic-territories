# R1: AI Reference Refresh Report

**Engine Commit:** `60fd71f0eecba8872665d8a5523db55c2060c4c3`  
**Node Version:** `v26.14.0`  
**Date:** `2026-12-25`  
**Rules:** Real rules only (`testMode = false`).  
**Cache state:** Fresh clone plus replayed actions per position (cold search-style state).  

> **Note on reference value:** The reference value is a material-and-Leader-HP two-ply worst-case score (`sum(hp*(def+6)/6)` diff + leader HP diff, `±1e9` dead leader). It is a **screening tool**, not proof of playing strength.

## 1. Reference Files & Manifest

- `docs/ai/reference/phase2_reference.json` (DESIGN): 500 positions, seeds 1000–1018, legal actions min=20 avg=78.30 max=144, spread min=0.000 median=2.333 avg=2.732 max=18.292.
- `docs/ai/reference/phase2_reference_test.json` (TEST): 500 positions, seeds 5000–5017, legal actions min=24 avg=77.58 max=145, spread min=0.000 median=2.333 avg=2.577 max=15.000.
- `docs/ai/reference/MANIFEST.json`: records engine commit hash, date, position counts, seed ranges, and SHA-256 hash of each set's `legalActions` action-set list.
- Validity check: **0 mismatched positions** on both DESIGN and TEST across `measure_candidates.mjs`, `measure_extra.mjs`, and `measure_select.mjs`.

## 2. `measure_candidates.mjs` — Side-by-Side (n=500 each)

| Metric | DESIGN (seeds 1000–1018) | TEST (seeds 5000–5017) | TEST inside DESIGN 95% CI? |
|---|---|---|---|
| `top1` (exact actionSig) | 96.6% (483/500) | 93.6% (468/500) | — |
| `regret <= 0.05` overall | **97.0%** (485/500) [95.4%, 98.4%] | **95.8%** (479/500) [94.0%, 97.6%] | **Yes** |
| `avgRegret` | 0.0081 | 0.0196 | — |
| `top3 recall` | 76.3% (1144/1500) | 75.7% (1136/1500) | — |
| `avgKept` | 14.42 | 14.33 | — |
| `candidates()` median ms | 0.749 | 0.822 | — |
| `candidates()` p95 ms | 1.634 | 1.763 | — |
| Flat (`spread < 0.2`) | 98.5% (66 pos) [95.5%, 100.0%] | 100.0% (73 pos) [100.0%, 100.0%] | **Yes** |
| Non-flat (`spread >= 0.2`) | 96.8% (434 pos) [94.9%, 98.4%] | 95.1% (427 pos) [93.0%, 97.0%] | **Yes** |
| MOVE recall | 96.2% (228/237) [93.2%, 98.3%] | 93.6% (221/236) [90.3%, 96.6%] | **Yes** |
| ABILITY recall | 97.7% (257/263) [95.8%, 99.2%] | 97.7% (256/262) [95.8%, 99.2%] | **Yes** |
| COMPOSITE recall | — (0/0) | 100.0% (2/2) [100.0%, 100.0%] | — |
| DESPAWN recall | — (0/0) | — (0/0) | — |

## 3. `measure_extra.mjs` — Tie Buckets & Controls (n=500 each)

### Negative Controls
| Control | DESIGN | TEST |
|---|---|---|
| `random-20` (20 seeds) | regretHit=55.0%, top1=28.6%, top3=29.0% | regretHit=56.9%, top1=28.3%, top3=28.7% |
| `first-20` (list order) | regretHit=31.6%, top1=31.2%, top3=43.0% | regretHit=32.4%, top1=32.0%, top3=43.5% |
| `oracle-20` (ref top20) | regretHit=100.0%, top1=100.0%, top3=100.0% | regretHit=100.0%, top1=100.0%, top3=100.0% |

### Tie Bucket Breakdown (within 0.001 of `bestValue`)
| Tie Bucket | DESIGN Positions | DESIGN Regret Hit | TEST Positions | TEST Regret Hit |
|---|---|---|---|---|
| `1` | 229 (45.8%) | 100.0% | 219 (43.8%) | 97.7% |
| `2-3` | 71 (14.2%) | 97.2% | 70 (14.0%) | 95.7% |
| `4-9` | 122 (24.4%) | 93.4% | 125 (25.0%) | 93.6% |
| `10+` | 78 (15.6%) | 93.6% | 86 (17.2%) | 94.2% |

### Duplicate Abilities in Kept List
- DESIGN: avg 4.112 duplicate `(pieceId, abilityKey)` per position (total=2056).
- TEST: avg 4.104 duplicate `(pieceId, abilityKey)` per position (total=2052).

## 4. `measure_select.mjs` — Category Budget Sweep (n=500 each)

| Config `(A,B_ab,R)` | DESIGN Kept | DESIGN All% | DESIGN NF% | DESIGN MOVE% | DESIGN AB% | TEST Kept | TEST All% | TEST NF% | TEST MOVE% | TEST AB% | DESP |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `(6,6,4)` | 10.90 | 93.0% | 92.2% | 96.2% | 90.1% | 10.84 | 91.8% | 90.9% | 92.4% | 91.6% | 0/0 |
| `(5,5,4)` | 10.05 | 91.6% | 90.6% | 96.2% | 87.5% | 9.97 | 90.4% | 89.2% | 92.4% | 88.9% | 0/0 |
| `(5,4,3)` | 8.40 | 91.2% | 90.1% | 96.2% | 86.7% | 8.34 | 90.4% | 89.2% | 92.4% | 88.9% | 0/0 |
| `(4,4,3)` | 8.40 | 91.2% | 90.1% | 96.2% | 86.7% | 8.33 | 90.2% | 89.0% | 91.9% | 88.9% | 0/0 |
| `(4,3,3)` | 8.12 | 91.0% | 89.9% | 96.2% | 86.3% | 8.02 | 90.0% | 88.8% | 91.9% | 88.9% | 0/0 |
| `(3,3,2)` | 7.11 | 91.0% | 89.9% | 96.2% | 86.3% | 7.01 | 90.0% | 88.8% | 91.9% | 88.9% | 0/0 |
