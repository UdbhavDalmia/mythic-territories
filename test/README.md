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

## Extended multiplayer validation

Run `MP_EXTENDED=1 npm run test:integration` for 50 seeded matches per format. The default runs one per format. The local Firestore double exercises room commands, transaction retries and reconnect snapshots. The match policy prioritizes attacks to reach wins quickly. Dedicated scenarios exercise abilities and special rules. Reported bytes measure the largest serialized game state, excluding network overhead. These checks do not measure live network latency, actual Firestore billing or browser rendering.
