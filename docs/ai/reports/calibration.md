# AI Candidate Scoring Calibration (S1b)

Measured with `sim/measure_candidates.mjs`, `sim/measure_extra.mjs`, and `sim/calibrate_scores.mjs` against `docs/ai/reference/phase2_reference.json` (`n=500` positions, `MAX_KEEP=20`).

## Before vs After

| Metric | Baseline (clone) | S1 (zero-clone) | S1b (EHP + reply + wisp) | Gate |
|---|---:|---:|---:|---:|
| `candidates()` median (ms) | 8.355 | 0.422 | **0.429** | ≤ 0.8 ms |
| `candidates()` p95 (ms) | 18.271 | 0.724 | **0.627** | ≤ 2.0 ms |
| `regret <= 0.05` overall | 90.6% | 70.6% | **88.6%** | — |
| `avgRegret` | 0.0627 | 0.1362 | **0.0330** | — |
| `non-flat` regret hit | 89.4% | 66.7% | **87.1%** | ≥ 87.4% |
| `ties=1` regret hit | 84.5% | 76.8% | **96.6%** | ≥ 82% |
| `ties=2-3` regret hit | 84.1% | 74.6% | **87.3%** | ≥ 82% |
| `ABILITY` recall | 97.6% | 67.1% | **81.3%** | ≥ 95% |
| `MOVE` recall | 79.6% | 73.5% | **98.5%** | — |
| `COMPOSITE` recall | 100.0% | 100.0% | **100.0%** | — |
| `DESPAWN` recall | 100.0% | 100.0% | **100.0%** | — |

## Key Findings
- Expressing attack and ability damage in EHP units (`hp * (def + 6) / 6`, + Leader HP) plus a move reply term pushed `MOVE` recall from 73.5% → **98.5%** (only 3 misses, all non-attack within 1 tile), `ties=1` to **96.6%**, `ties=2-3` to **87.3%**, and cut `avgRegret` nearly in half vs the original clone-based scorer (0.0627 → **0.0330**).
- `ReignOfFire` dropped to `AvgKept=0.00` because negative ally-damage EHP pushed its score below the `-0.5` cutoff.
- `GlacialFracture` still has `ABILITY` recall gap (81.3% vs 95%) due to single-target dedupe in `candidates()` picking 1 of 11 tied tiles when `hits === 0`.
