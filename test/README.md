# Test Suite Layout

All unit, rendering, and integration tests use `node:test` with `--import ./test/helpers/registerHooks.js`. Browser specs use Playwright.

| Folder | Command | Scope |
|---|---|---|
| `test/core/` | `npm run test:core` | Rules engine, combat, territory, Voronoi, state cloning/boundaries, regressions |
| `test/ai/` | `npm run test:ai` | AI engine, `buildCtx`, eval terms, candidates, MCTS, rollout, worker, self-play smoke |
| `test/client/` | `npm run test:client` | Client services, guide/rulebook data integrity, UI accessibility contracts |
| `test/rendering/` | `npm run test:rendering` | Canvas shadows, crater cache, mouse state, optimization invariants, 120fps stress |
| `test/integration/` | `npm run test:integration` | Cross-feature flows, multiplayer, server functions, security & deployment policy |
| `test/e2e/` | `npm run test:e2e` | Playwright browser specs (`accessibility`, `ai-flow`, `combat`, `lobby-game-flow`, `mobile-performance`) |
| `shared/units/` | `npm run test:units` | Co-located per-unit ability & passive tests |
| `test/helpers/` | — | Shared mocks, fixtures, resolver hooks, and test assertion utilities |

Run everything: `npm test` (with coverage thresholds: `npm run test:coverage`).
