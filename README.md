# Mythic Territories

A free, browser-based, turn-based tactical strategy game where two commanders lead elemental factions — **Frost** and **Ash** — in head-to-head grid combat.

- **Live App:** [mythic-territories.xyz](https://mythic-territories.xyz/)
- **Rules & Unit Stats:** [mythic-territories.xyz/rules](https://mythic-territories.xyz/rules)
- **Patch Notes:** [mythic-territories.xyz/notes](https://mythic-territories.xyz/notes)

---

## Game Overview

Two commanders battle across an elemental board using faction-specific units with distinct movement ranges, combat stats, and active/passive abilities.

### Factions

Each faction has a pool of ten units including its leader. Quick deploys six per side on an 8×8 board. Classic deploys eight on a 9×9 board. Both use fixed lineups. The Ice Wisp is a summon. The remaining units are available for future roster variations.

- **Frost (Ice / Control):** Defensive positioning, lane denial, freeze status effects, high survivability, and battlefield manipulation.
  - *Base pool* — Frost Lord, Iceblade Duelist, Permafrost Ravager, Glacial Brute, Glacial Mage, Glacier Monk, Ice Weaver, Yeti, Frost Archer, Soul Linker.
- **Ash (Fire / Aggression):** High offensive burst, aggressive zone control, burn effects, mobility, and frontline pressure.
  - *Base pool* — Ash Tyrant, Ash Reaper, Obsidian Binder, Scorch Priest, Furnace Golem, Slag Mortar, Magma Shaper, Ashblade, Ash Mimic, Blood Wing.

### Core Features
- **Turn-Based Grid Combat:** Tactical movement and attacks with terrain, Voronoi territory control, and line-of-sight mechanics.
- **Ascension System:** Units can ascend into empowered forms during combat with upgraded stats and abilities.
- **Game Modes:**
  - **Local 2-Player:** Pass-and-play on a shared screen.
  - **Online Multiplayer:** Real-time room-code matchmaking and state synchronization backed by Firebase Firestore & serverless room commands.
  - **Ancient Trials vs AI:** Single-player AI mode running asynchronously via a dedicated Web Worker (Quick: Easy 300ms, Normal 1000ms, Hard 2000ms; Classic: Easy 500ms, Normal 1500ms, Hard 3000ms).
  - **Interactive Tutorial:** Guided `Learn to Play` lessons covering movement, combat, abilities, and core mechanics.

---

## Tech Stack

- **Frontend:** React 19, Vite, Tailwind CSS v4, GSAP
- **Backend / Multiplayer:** Firebase Firestore (`firestore.rules`, `firestore.indexes.json`), Vercel Serverless Functions (`api/roomCommand.js`, `api/cleanupStaleRooms.js`)
- **Hosting & CI:** Firebase Hosting (`firebase.json`), Vercel Cron (`vercel.json`), GitHub Actions (`.github/workflows/`)
- **Testing:** Node.js built-in test runner (`node --test` + V8 coverage), Playwright & `@axe-core/playwright` (E2E, accessibility, mobile performance)

---

## Project Structure

```text
.
├── api/            # Vercel serverless endpoints (roomCommand, cleanupStaleRooms)
├── bench/          # AI and engine micro-benchmarks
├── client/         # React + Vite frontend application and static public assets
├── docs/           # Architecture, AI status, reports, and reference sets
├── server/         # Shared server-side room & game state logic
├── shared/         # Isomorphic game engine (constants, abilities, ascension, logic, units, ai/)
├── sim/            # AI soak, strength, reference-build, and diagnostic scripts
├── test/           # Unit, integration, rendering, and Playwright E2E tests
├── .figma/         # Figma Make / Code Layers configuration
├── .github/        # CI workflows (quality, CodeQL, AI soak, AI strength, room cleanup)
├── firebase.json   # Firebase Hosting headers, rewrites, and cache rules
├── firestore.rules # Cloud Firestore security rules
└── vercel.json     # Vercel cron & build configuration
```

---

## Getting Started

### Prerequisites
- **Node.js** `>= 24.0.0`
- **npm**

### Install Dependencies

```bash
npm install
npm install --prefix client
```

### Run Locally

```bash
npm run dev
```

### Build & Preview

```bash
npm run build
npm run preview
```

---

## Testing & Verification

| Command | Description |
| :--- | :--- |
| `npm test` | Run all unit, integration, and unit-specific tests |
| `npm run test:core` | Run core rules/state tests (`test/core/**/*.test.js`) |
| `npm run test:ai` | Run AI engine, eval, MCTS & worker tests (`test/ai/**/*.test.js`) |
| `npm run test:client` | Run client services, data & a11y contract tests (`test/client/**/*.test.js`) |
| `npm run test:rendering` | Run canvas rendering & perf tests (`test/rendering/**/*.test.js`) |
| `npm run test:units` | Run per-unit tests (`shared/units/**/*.test.js`) |
| `npm run test:integration` | Run integration tests (`test/integration/**/*.test.js`) |
| `npm run test:coverage` | Run tests with V8 coverage thresholds |
| `npm run test:e2e` | Run Playwright E2E suite (desktop, mobile, short-landscape) |
| `npm run test:a11y` | Run Playwright accessibility checks (`@axe-core/playwright`) |
| `npm run test:profile` | Run mobile performance profiling spec |
| `npm run bundle:check` | Verify client production bundle size budgets |
| `npm run lint` | Run ESLint across the repository |
| `npm run bench` | Run the engine benchmark (`bench/engine_bench.mjs`) |

---

## Deployment

- **Firebase Hosting & Rules:**
  ```bash
  npm run deploy          # Deploy hosting and Firestore rules
  npm run deploy:hosting  # Deploy client/dist to Firebase Hosting
  npm run deploy:rules    # Deploy firestore.rules
  ```
- **Vercel Serverless API:** Configured via `vercel.json` (plus `.github/workflows/cleanup-rooms.yml` calling `/api/cleanupStaleRooms` every 5 minutes).

---

## Security & License

- See [SECURITY.md](SECURITY.md) for vulnerability reporting guidelines.
- Licensed under the [ISC License](LICENSE).
