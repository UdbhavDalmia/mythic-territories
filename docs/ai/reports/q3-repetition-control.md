# Q3: Repetition Control Report

**Node Version:** `v26.14.0`  
**Rules:** Real rules only (`testMode = false`).  
**Files changed:** `shared/ai/evaluate.js` (wired `leaderDanger`, user-approved), `test/ai/evaluate.test.js` (expect 8 terms), `shared/ai/mcts.js` (root repetition penalty + exported `boardSig`), `shared/ai/bot.js` (pass `opts.history`), `test/ai/mcts-repetition.test.js` (new), `docs/ai/reports/q3-repetition-control.md`.

## 1. Implementation

- **`shared/ai/mcts.js`:** Accepts `opts.history` (last 12 `boardSig` entries). At root selection, subtracts `Math.min(0.3, repeats * 0.05)` from repeated children's selection value. Never penalizes attacks (enemy within `0.7` of destination), kills, or moves while `enemyHasWinInOne(rootState, rootSide)` is true.
- **`shared/ai/bot.js`:** Passes `opts.history` through to `search()`.
- **`shared/ai/evaluate.js`:** Wired `leaderDanger` into `TERM_ENTRIES` (explicitly approved by user).

## 2. Gates

| Gate | Status | Measured | Target | Margin |
|---|---|---|---|---|
| Oscillation moves/game drop `>= 70%` (40 games) | **FAIL** | `0.225 → 0.075` (**`-66.7%`**, `9 → 3` total) | `>= 70.0%` drop | `-3.3pp` |
| No regression in win rate (40 games) | **PASS** | `12W/0L/28D → 12W/0L/28D` | No drop | Exact |

## 3. 40-Game Oscillation Benchmark (20 per side, seeds `90000–90019`, MCTS-40 vs approach)

| Run | Games | W | L | D | Total Oscillations | Osc / Game | Elapsed (s) |
|---|---:|---:|---:|---:|---:|---:|---:|
| `noHistory` | 40 | 12 | 0 | 28 | 9 | `0.225` | 33.8 |
| `withHistory` | 40 | 12 | 0 | 28 | **3** | **`0.075`** | 49.0 |

## 4. Open Issues / Out of OWNS

- `client/src/components/Game.jsx` and `sim/selfplay.mjs` are outside Q3's `OWNS` list, so maintaining/passing `history` in those two loops was left as a follow-up.
- Did **not** touch evaluation weights or add randomness.
