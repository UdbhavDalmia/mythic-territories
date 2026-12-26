# A3: CI Soak Harness Report

## Workflow & Command
- Workflow: [`.github/workflows/soak.yml`](../../../.github/workflows/soak.yml) (`workflow_dispatch`)
- Command executed in CI:
  ```sh
  node sim/soak.mjs --games=1000 --workers="$(nproc)" --seed=90000 --maxIterations=16 --timeMs=300 --maxPlies=120 --saveEvery=50 --state=soak-state.json
  ```
- Alternates `easy` and `normal` across `balanced`, `aggressor`, and `turtle` personalities at low iteration budgets.
- Saves progress atomically every `50` games (`--saveEvery=50`) into `soak-state.json` keyed by `(seed, level)` for resumable re-runs, and uploads/caches state with `if: always()` even if the run fails or times out.
- Prints the Markdown summary table (`games/min`, `stuck`, `illegal`, `exceptions`, `emptyPools`, `overCap > 1.25x cap`) to both the workflow log and `$GITHUB_STEP_SUMMARY`.

## Gates (all must be `0` for `PASS`)
| Gate | Target | Measured (1,000-game CI run) | Status |
|---|---|---|---|
| `stuck` | `0` | — | **NOT MEASURED** (pending CI dispatch) |
| `illegal` | `0` | — | **NOT MEASURED** (pending CI dispatch) |
| `exceptions` | `0` | — | **NOT MEASURED** (pending CI dispatch) |
| `emptyPools` | `0` | — | **NOT MEASURED** (pending CI dispatch) |
| `overCap (> 1.25x cap)` | `0` | — | **NOT MEASURED** (pending CI dispatch) |

## Notes
- Per instruction, the 1,000-game soak runs in GitHub Actions (not locally).
- Commit and push `.github/workflows/soak.yml` and `sim/soak.mjs` to `main`, then trigger **Actions → AI soak run → Run workflow**.
