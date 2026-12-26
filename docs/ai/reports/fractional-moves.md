# F1: Fractional Positions and Residual No-Op Moves

**Node Version:** `v26.14.0`  
**Rules:** Real rules only (`testMode = false`).  
**Files changed:** `shared/ai/engine.js`, `test/ai/engine-exactness.test.js`, `docs/ai/reports/fractional-moves.md`.

## 1. Source of Fractional Coordinates

`shared/units/permafrostRavager/ability.js` (`AvalancheCharge`) intentionally sets continuous coordinates rounded to 2 decimal places (`Math.round(... * 100) / 100`):
- Knockback destination (lines 145–146)
- Fallback stop along charge vector (lines 190–191)

Because continuous coordinates are intended game behavior, we did **not** snap pieces to tile centers.

## 2. Root Causes of No-Op Legal `MOVE`s

Baseline reproduction in **500 random-policy games** (40,000 chosen actions): **104 no-ops** (34 on fractional boards, 70 on all-integer boards).

1. **`glacialArc` / empty-move blocking mismatch (102/104 no-ops):**  
   `shared/ai/engine.js` `legalActions()` only checked `Math.hypot(w.row - m.row, w.col - m.col) < 0.6` on `glacialWalls`.  
   `shared/logic.js` `movePiece()` (lines 1342–1363) checks:
   - `voidSquares`: `Math.hypot(v.row - targetRow, v.col - targetCol) < 0.6`
   - `glacialArc`: `pointToSegDist(targetRow, targetCol, a.row, a.col, b.row, b.col) < 0.45` and `segsIntersect(...)`
   - `specialTerrains` craters: `Math.hypot(t.row - targetRow, t.col - targetCol) < 0.65`
   - Non-highway `C.hasLineOfSight(startRow, startCol, targetRow, targetCol, gs, { ignoredPieceId: piece.id })`
2. **`ashSlagMortar` minimum attack range (2/104 no-ops):**  
   `shared/logic.js` `movePiece()` (lines 856–858) rejects `ashSlagMortar` attacks where `Math.hypot(defender.row - startRow, defender.col - startCol) <= minR` (`minR = 1.5`, or `1.2` if `isVeteran || isVeteranHeavyPayload`).  
   On fractional boards (e.g., `seed=98, turn=79`, mortar at `(5.12, 6.16)` attacking defender at `(4, 7)`, dist `1.4 <= 1.5`), `getValidMoves()` generated the move but `movePiece()` rejected it.

## 3. Minimal Fix (`shared/ai/engine.js`)

Added `pointToSegDist`, `segsIntersect`, and `isEmptyMoveBlocked` mirroring `shared/logic.js:1329-1363`, and added the `ashSlagMortar` minimum-range check mirroring `shared/logic.js:856-858`. No game rules were altered.

## 4. Verification Results

| Batch | Games | Actions | No-ops Before | No-ops After |
|---|---:|---:|---:|---:|
| random vs random (seeds 1–500) | 500 | 40,000 | 104 (34 frac, 70 int) | 2 (before Mortar fix) |
| **approach vs random (seeds 10000–11999)** | **2,000** | **159,688** | — | **0** |
| **random vs random (seeds 20000–20499)** | **500** | **40,000** | — | **0** |

## 5. Residual 1/40,000 Fix

`seed=20174, turn=63`: `ashAshMimic` at `(6.9, 3.64)` moving to `(6.9, 2.64)` matched `snowPermafrostRavager` at `(6.55, 2.61)` via `C.getPieceAt()`, whereas `shared/logic.js` `movePiece()` (lines 837–843) uses `pieces.find(... Math.hypot(...) < 0.7)` and matched `snowIcebladeDuelist` at `(7, 2)` (earlier in `gs.pieces`), whose LOS was blocked by `snowPermafrostRavager`. Updating `shared/ai/engine.js` to use the exact `0.7`-radius `occupyingPiece` lookup + `hasLineOfSight` check eliminated the final no-op (**0 / 159,688** and **0 / 40,000**). Regression test added in `test/ai/engine-exactness.test.js`.
