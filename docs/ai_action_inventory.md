# AI Action & Ability Inventory

Exact source-verified reference for building the bot's action generator and simulator against `shared/actions.js` (`applyGameAction`) and `shared/logic.js`.

---

## 1. Active Abilities (All 20 Roster Units + Leaders)

All active abilities execute via `Logic.executeAbility(piece, target, abilityKey, gs)` or `Logic.activateAbility(piece, abilityKey, gs)`.
Note: `testMode: true` expands ability range to `10` for units in `UNIT_REGISTRY`.

### Snow Faction (10 units + Ice Wisp summon)

| Unit Key | Ability Key | `requiresTargeting` | `range` / Shape | `targetType` | Expected `target` Shape for `executeAbility` | Valid Target Source | Multi-Click in UI? | Single Atomic `executeAbility`? |
|---|---|---|---|---|---|---|---|---|
| `snowFrostLord` *(Leader)* | `FrostfallBlessing` | `true` | `2.5` (circular) | `any` | `{ r, c }` (continuous coords `[0..9]`, sky/unblockable) | `isTargetValid` (any board point within circular `2.5`) | No (1 click) | Yes |
| `snowSoulLinker` | `FateLink` | `true` | `3` (Chebyshev + LOS) | `special` | `{ r, c, target1: { r, c, id, team } }` (`r,c` = enemy, `target1` = ally) | `handleAbilityClick` (lines 661–696) & `specialTargeting` | **Yes (2 clicks: ally+enemy or enemy+ally)** | **Yes**, if `target.target1` is supplied |
| `snowYeti` | `GroundStomp` | `true` | `1.5` (LOS) | `enemy` | `{ r, c }` (enemy coords) | `isTargetValid` | No (1 click) | Yes |
| `snowIceWeaver` | `GlacialWall` *(Vet: `GlacialFortress`)* | `true` | `1.5` | `special` | UI uses `handleGlacialWall` with 3 clicks | `handleGlacialWall` (`shared/units/iceWeaver/ability.js`) | **Yes (3 clicks: `WALL_PLACEMENT_FIRST/SECOND/THIRD`)** | **No** — server rejects single-call `GlacialWall`; must run `activateAbility` + 3× `HANDLE_CLICK` |
| `snowGlacialMage` | `GlacialFracture` | `true` | `2.5` (circular, sky) | `any` | `{ r, c }` (continuous coords `[0..9]`) | `isTargetValid` | No (1 click) | Yes |
| `snowFrostArcher` | `FrostShower` | `true` | `3.2` (LOS) | `any` | `{ r, c }` | `isTargetValid` | No (1 click) | Yes |
| `snowIcebladeDuelist` | `Shatterstrike` | `true` | `1.5` (LOS) | `enemy` | `{ r, c }` (enemy coords) | `isTargetValid` | No (1 click) | Yes |
| `snowGlacialBrute` | `ChainOfDeath` | `true` | `3.5` (LOS) | `enemy` | `{ r, c }` (enemy coords) | `isTargetValid` | No (1 click) | Yes |
| `snowPermafrostRavager` | `AvalancheCharge` | `true` | `4` (LOS) | `any` | `{ r, c }` | `isTargetValid` | No (1 click) | Yes |
| `snowGlacierMonk` | `CounterStance` | `false` | `0` | `self` | `null` | N/A (self-cast via `activateAbility`) | No (0 clicks) | Yes (`target: null`) |
| `snowIceWisp` *(summon)* | `SummonIceWisp` *(via Frost Lord secondary)* | `true` | `4` (LOS) | `empty` | `{ r, c }` (empty tile; max 2 active Wisps) | `isTargetValid` + active Wisp cap check (`logic.js:425`) | No (1 click) | Yes |

### Ash Faction (10 units)

| Unit Key | Ability Key | `requiresTargeting` | `range` / Shape | `targetType` | Expected `target` Shape for `executeAbility` | Valid Target Source | Multi-Click in UI? | Single Atomic `executeAbility`? |
|---|---|---|---|---|---|---|---|---|
| `ashAshTyrant` *(Leader)* | `ReignOfFire` | `true` | `2.5` (circular, sky/cone) | `any` | `{ r, c }` (continuous coords `[0..9]`) | `isTargetValid` (`isDirectionalCone` bypasses range clamp) | No (1 click) | Yes |
| `ashAshReaper` | `TheReapersToll` | `true` | `3` (LOS) | `enemy` | `{ r, c }` (enemy coords) | `isTargetValid` | No (1 click) | Yes |
| `ashFurnaceGolem` | `FurnaceBeam` | `true` | `99` (straight/diag line, requires `heat >= 1`) | `special` | `{ r, c }` (any tile on an orthogonal/diagonal line from caster) | `ability.getValidTargets(p, gs)` (`getFurnaceBeamTargets`) + `specialTargeting` | No (1 click) | Yes |
| `ashMagmaShaper` | `ObsidianPillar` | `true` | `2` (LOS) | `any` | `{ r, c }` (discrete grid tile or piece coords) | `isTargetValid` | No (1 click) | Yes |
| `ashObsidianBinder` | `MoltenTether` | `true` | `3` (LOS) | `enemy` | `{ r, c }` (enemy coords) | `isTargetValid` | No (1 click) | Yes |
| `ashScorchPriest` | `FireStorm` | `true` | `3.2` (LOS) | `any` | `{ r, c }` | `isTargetValid` | No (1 click) | Yes |
| `ashBloodWing` | `CinderSwarm` | `true` | `2.5` (straight/diag line, LOS) | `special` | `{ r, c }` (orthogonal/diagonal within `2.5`) | `specialTargeting` (`bloodWing/ability.js:29`) | No (1 click) | Yes |
| `ashAshMimic` | `ShadowProjection` | `true` | `1.5` (LOS) | `empty` | `{ r, c }` (empty tile) | `isTargetValid` | No (1 click) | Yes |
| `ashAshblade` | *(passive only)* | — | — | — | No active ability (`Closing Strike` & `Fade Into Ash` are passive) | — | — | — |
| `ashSlagMortar` | *(passive only)* | — | — | — | No active ability (`High-Arc Shell` is passive) | — | — | — |

### Multi-Click Summary
- **Only 2 abilities** require multiple `HANDLE_CLICK`s in the UI:
  1. **`FateLink`** (2 clicks: ally + enemy, or enemy + ally) — **CAN** be executed atomically via `executeAbility(piece, { r: enemy.r, c: enemy.c, target1: { r: ally.r, c: ally.c, id: ally.id, team: ally.team } }, 'FateLink', gs)`.
  2. **`GlacialWall` / `GlacialFortress`** (3 clicks: `WALL_PLACEMENT_FIRST` → `SECOND` → `THIRD`) — **MUST** be executed as `activateAbility` + 3× `handleAbilityClick` (server also rejects single-call `GlacialWall`).

---

## 2. `piece.isTrapped`, `SACRIFICE`, and `RELEASE`

### Where `piece.isTrapped = true` is set (`shared/logic.js`)
1. **Line 613** (`executeAbility` post-resolution): a piece displaced onto a shrine tile when `gs.shrineIsOverloaded && !gs.trappedPiece && !p.isTrapped`.
2. **Line 937** (`movePiece`): a piece moves onto an empty shrine tile when the shrine is overloaded and no piece is currently trapped (`gs.trappedPiece = piece.id`).
3. **Line 1145** (`movePiece` secondary path): same shrine-overload trap check.
4. **Line 1823** (`cancelAscensionChoice`): restores `piece.isTrapped = true`, `gs.trappedPiece = piece.id`, and `gs.shrineIsOverloaded = true` when a player cancels an ascension popup.

### When `RELEASE` is legal (`Logic.executeRelease`, `shared/logic.js:1839`)
- `piece` exists and `piece.isTrapped === true`.
- On the server (`server/functions.js`): additionally requires `isPieceAlive(piece) && piece.team === player.team`.
- Effects: `hp = Math.max(1, (hp ?? 1) - 2)`, `strength = Math.max(0.5, (strength ?? 0.5) - 1)`, `isRooted = true`, `rootedFor = 3`, `isTrapped = false`, resets shrine, ends turn.

### When `SACRIFICE` is legal (`Logic.executeSacrifice`, `shared/logic.js:1756`)
- `piece` exists and `piece.isTrapped === true`.
- `!gs.factionPassives[piece.team].ascension.isChosen`.
- `piece.key` is **not** `snowFrostLord`, `ashAshTyrant`, or `snowIceWisp`.
- On the server: additionally requires `isPieceAlive(piece) && piece.team === player.team`.
- Effects: clears `isTrapped`, sets `gs.shrineIsOverloaded = false`, sets `gs.pendingAscension`, transitions `currentState` to `ASCENSION_CHOICE`, returns `true` (so `checkAscensionReady` holds the turn until `ASCENSION_CHOICE` or `CANCEL_ASCENSION`).

---

## 3. When `SWITCH_TURN` (Pass) Is Allowed

- **`shared/actions.js` (`applyGameAction`)**: handles `case 'SWITCH_TURN': turnEnded = true; break;`, which calls `Logic.switchTurn(state)` unless `state.gameOver` or `Logic.checkAscensionReady(state)`.
- **Client UI (`client/src/components/Game.jsx`)**: `SWITCH_TURN` is **not** exposed as a normal pass button or dispatched by the AI handler — it exists in `processLocalAction` / `shared/actions.js` only.
- **Server (`server/functions.js`)**: `SWITCH_TURN` is **not** in the server's `switch (actionType)` allowlist (falls into `default: break;`, so it is a **no-op** on the server).

---

## 4. `CANCEL_HIT_AND_RUN` and `pendingHitAndRun`

### Pending state shape (`shared/logic.js:946, 1434, 1453`)
```js
gs.pendingHitAndRun = {
  pieceId: piece.id,
  team: piece.team,
  maxDist: number // 1.05 (Duelist base), 1.55 (Duelist Vet / Ashblade base), 2.55 (Ashblade Vet)
};
```
Triggered only when:
- `snowIcebladeDuelist` attacks a defender (`maxDist = 1.55` if Veteran Winter's Edge, else `1.05`), or
- `ashAshblade` scores a kill (`maxDist = 2.55` if Veteran Executioner's Momentum, else `1.55`),
- AND the piece survives, `!gs.gameOver`, and `getValidMoves(piece, gs)` (empty passable tiles within `maxDist`) is non-empty.

### When `CANCEL_HIT_AND_RUN` is legal (`Logic.cancelHitAndRun`, `shared/logic.js:1992`)
- Whenever `gs && gs.pendingHitAndRun` is truthy.
- Clears `gs.pendingHitAndRun = null`, updates `gs.lastMoveIndicator`, deselects the piece, calls `checkTerritoryThresholds(gs)`, and returns `true` (ends the turn).
- On the client, pressing `Escape` while `gs.pendingHitAndRun` is truthy dispatches `CANCEL_HIT_AND_RUN`.
- On the server, `MOVE` and `ABILITY` / `HANDLE_CLICK` are blocked with `failed-precondition` until `pendingHitAndRun` is completed (by moving the piece) or canceled.

---

## 5. In-Progress Turn State Fields

| Field | Type / Shape | Purpose |
|---|---|---|
| `currentTurn` | `'snow' \| 'ash'` | Team whose turn it is |
| `turnCount` | `number` | Full round counter (increments when turn returns to `'snow'`) |
| `currentState` | `GameState` enum string | `AWAITING_PIECE_SELECTION`, `PIECE_SELECTED`, `ABILITY_TARGETING`, `WALL_PLACEMENT_FIRST`, `WALL_PLACEMENT_SECOND`, `WALL_PLACEMENT_THIRD`, `ASCENSION_CHOICE`, `GAME_OVER` |
| `selectedPiece` | `piece \| null` | Currently selected piece object (serialized as `{ id }` in codec) |
| `pendingHitAndRun` | `{ pieceId, team, maxDist } \| null` | Active post-attack/post-kill reposition window (blocks all other actions) |
| `pendingAscension` | `{ team, sacrificedPieceId, sacrificedPieceKey } \| null` | Active ascension choice modal (holds turn until `ASCENSION_CHOICE` or `CANCEL_ASCENSION`) |
| `abilityContext` | `{ piece, abilityKey, step?, target1? } \| null` | Multi-step / targeting ability context during `ABILITY_TARGETING` or `WALL_PLACEMENT_*` |
| `wallPoints` | `Array<{ r, c }>` | In-progress points clicked during `GlacialWall` 3-click placement |
| `invalidAbilityAttempts` | `number` | Counter reset on valid step 1 in `FateLink` / invalid target fallback |
| `shrineIsOverloaded` | `boolean` | Shrine overload state enabling trapping / sacrifice / release |
| `trappedPiece` | `number \| null` | Piece ID currently trapped on the overloaded shrine |
