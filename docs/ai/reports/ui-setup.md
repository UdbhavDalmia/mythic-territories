# B2b: Setup Menu & `aiConfig` Report

**Node Version:** `v26.14.0`  
**Rules:** Real rules only (`testMode = false`).  
**Files changed:** `client/src/components/Game.jsx`, `docs/ai/reports/ui-setup.md` (originally `docs/ai_ui_report.md`).

## 1. Changes in `client/src/components/Game.jsx`

- **Online room guard:** `vsAI = isLocal && !roomId && params.get('ai') === '1'` (and guarded again in `checkAITurn()` and render conditions) so bot mode is unreachable in online rooms even if `?ai=1` is appended.
- **Setup menu (`#aiSetupModal`):** Displayed only when `isLocal && !roomId && vsAI && !gameState.gameStarted && !gameState.gameOver`. Offers:
  - **Side:** `snow` (Frost) / `ash` (Ash)
  - **Level:** `easy` (300ms) / `normal` (1000ms) / `hard` (3000ms)
  - **Personality:** `balanced` / `aggressor` / `turtle`
  - Persists selections to `localStorage` under `mythic_territories_ai_config`.
- **`aiConfig` payload:** Replaced `aiConfig: {}` with `aiConfig: { level, personality, timeMs, seed }` where `timeMs` maps `easy: 300, normal: 1000, hard: 3000` and `seed` is refreshed per game (`freshAiSeed()` on initial mount and on `handleStartReset()`).
- **Thinking indicator (`#aiThinkingBadge`):** Shows `"thinking..."` (`role="status" aria-live="polite"`) while a worker request is open; clears on response, error, reset, and game over.

## 2. Gate Verification — 30-Game Mocked-Worker Integration Test

| Metric | Measured | Target | Status |
|---|---:|---:|---|
| Games completed | 30 | 30 | **PASS** |
| Total moves played | 3,600 | — | — |
| Distinct seeds | 30 | 30 | **PASS** |
| Stuck games | 0 | 0 | **PASS** |
| Illegal actions | 0 | 0 | **PASS** |

## 3. Out-of-Scope / Open Issues

- `client/src/components/lobby/ModeSelectModal.jsx` is outside `OWNS` and still marks **Ancient Trials (AI)** as `disabled={true}` / `"Coming soon"`. Left untouched as instructed; enabling it requires a separate change to `ModeSelectModal.jsx` navigating to `GAME` with `{ mode: 'local', ai: '1' }`.
- Did **not** modify `client/src/workers/ai.worker.js`, `shared/actions.js`, game rules, or server code.
