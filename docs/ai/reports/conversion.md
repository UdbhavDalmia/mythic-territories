# A2: Why Do Bots Not Finish Games? (Draw Conversion Diagnosis)

**Script:** [`sim/diagnose_draws.mjs`](../../../sim/diagnose_draws.mjs)  
**Command:** `node sim/diagnose_draws.mjs --targetDraws=12 --maxSeeds=16 --workers=6 --out=/tmp/a2_diag.json`  
**Config:** `normal-vs-normal` (`balanced` vs `balanced`), `maxIterations = 100`, `maxPlies = 400`, seeds `42000–42015` (CI strength seed range; no local CI state file existed in the workspace), real rules (`testMode: false`).  
**Run summary:** `16` games played in `93.34s` → `2` decisive, `14` draws (`12` draws analyzed below).  
**Note on sample size for Step 4:** Only `12` late-stage positions (plies `>= 180`, capped at `3`/game) had an immediate legal move/ability attacking the enemy Leader — reported honestly as `n = 12` rather than padded to `20`.

---

## 1. Classification Table (`n = 12` draw games)

| Classification | Count | Share | Rule |
|---|---:|---:|---|
| **STATIC** | **6** | **50.0%** | Max consecutive plies with no HP change `>= 60` |
| **ATTRITION** | **6** | **50.0%** | Units died, both Leaders survived, max HP-freeze streak `< 60` |
| **CONVERTING** | **0** | **0.0%** | Decisive / steady non-frozen finish |

| Seed | Class | Deaths | First Dmg Ply | Max No-HP Streak | Final HP (Snow / Ash) |
|---:|---|---:|---:|---:|---:|
| `42000` | ATTRITION | 15 | 7 | 40 | `28.4 / 12.0` |
| `42002` | STATIC | 14 | 7 | 116 | `42.2 / 11.0` |
| `42003` | ATTRITION | 15 | 7 | 41 | `30.5 / 9.4` |
| `42005` | STATIC | 15 | 9 | 107 | `29.8 / 2.7` |
| `42006` | ATTRITION | 12 | 7 | 45 | `47.8 / 1.0` |
| `42007` | STATIC | 12 | 7 | 87 | `57.0 / 1.8` |
| `42008` | ATTRITION | 15 | 7 | 55 | `26.7 / 13.4` |
| `42009` | ATTRITION | 9 | 7 | 8 | `49.5 / 32.0` |
| `42010` | STATIC | 3 | 7 | 198 | `48.5 / 68.3` |
| `42011` | STATIC | 10 | 7 | 74 | `35.5 / 23.7` |
| `42012` | STATIC | 12 | 7 | 126 | `44.1 / 11.0` |
| `42013` | ATTRITION | 10 | 7 | 8 | `26.8 / 39.5` |

---

## 2. Leader Snapshots at Plies 100 / 200 / 300 / 400

Format: `hp @(row,col) m=[3 nearest dist-reach] atk=attackersNextTurn safe=safeLeaderTiles`.

- **Aggregate finding:** Across all **`48`** snapshots (`12` games × `4` plies):
  - `snowFrostLord` remained at **`(9, 0)`** in **`48 / 48` (`100%`)** snapshots.
  - **`attackersNextTurn === 0`** for **both** Leaders in **`47 / 48` (`97.9%`)** snapshots (the sole exception is `seed=42007 ply 300`, Ash Leader at `(2.19, 0.19)` with `3.5 HP`, `atk=1`, `safe=1`).
  - `safeLeaderTiles` was `>= 1` in **`48 / 48`** snapshots (often `4–8` tiles late-game when only a few units remain).
  - By `ply 400`, several losing Leaders survived at **`1.0–2.7 HP`** despite huge army deficits (`42005`: `29.8 vs 2.7`; `42006`: `47.8 vs 1.0`; `42007`: `57.0 vs 1.8`).

| Seed | Ply | Snow Leader | Ash Leader |
|---:|---:|---|---|
| `42000` | 100 | `12.5 @(9,0) m=[5.71,6.8,7.82] atk=0 safe=1` | `12 @(0,9) m=[6.22,6.7,7.81] atk=0 safe=2` |
| `42000` | 200 | `12.5 @(9,0) m=[7.14,7.44,7.9] atk=0 safe=2` | `12 @(0,9) m=[7.42,7.81,7.92] atk=0 safe=2` |
| `42000` | 300 | `12.5 @(9,0) m=[1.62,10.93] atk=0 safe=2` | `12 @(0,9) m=[4.64,8.32,8.63] atk=0 safe=3` |
| `42000` | 400 | `12.5 @(9,0) m=[10.24] atk=0 safe=2` | `12 @(0,8) m=[4.64,8.37,9.31] atk=0 safe=5` |
| `42002` | 100 | `12.5 @(9,0) m=[7.82,8.03,8.5] atk=0 safe=1` | `11 @(0,9) m=[6.4,6.92,7.82] atk=0 safe=2` |
| `42002` | 200 | `10.8 @(9,0) m=[8.4,9.54,10.93] atk=0 safe=2` | `11 @(0,9) m=[0.44,7.63,8.63] atk=0 safe=1` |
| `42002` | 300 | `12.5 @(9,0) m=[9.6] atk=0 safe=5` | `11 @(2,9) m=[1.97,6.43,6.52] atk=0 safe=5` |
| `42002` | 400 | `12.5 @(9,0) m=[10.93] atk=0 safe=5` | `11 @(0,9) m=[4.36,5.1,6.88] atk=0 safe=3` |
| `42003` | 100 | `12.5 @(9,0) m=[6.02,7.9,8.03] atk=0 safe=1` | `12 @(0,9) m=[6.7,7,8] atk=0 safe=2` |
| `42003` | 200 | `12.5 @(9,0) m=[3.51,6.44,6.5] atk=0 safe=3` | `12 @(0,9) m=[6.43,6.7,7.13] atk=0 safe=2` |
| `42003` | 300 | `12.5 @(9,0) m=[2.89,9.6,10.93] atk=0 safe=2` | `12 @(0,9) m=[5.72,8,8.32] atk=0 safe=3` |
| `42003` | 400 | `12.5 @(9,0) m=[10.24] atk=0 safe=4` | `9.4 @(1,9) m=[5.07,7.69,9.13] atk=0 safe=5` |
| `42005` | 100 | `12.5 @(9,0) m=[7,7.9,8.03] atk=0 safe=1` | `11 @(0,9) m=[6.92,7.3,7.42] atk=0 safe=2` |
| `42005` | 200 | `12.5 @(9,0) m=[6.4,7.8,8.03] atk=0 safe=2` | `11 @(0,9) m=[1.24,7.19,8.5] atk=0 safe=2` |
| `42005` | 300 | `12.5 @(9,0) m=[10.54,10.93] atk=0 safe=3` | `11 @(0,9) m=[2.16,8.32,8.5] atk=0 safe=2` |
| `42005` | 400 | `11.8 @(9,0) m=[6.42] atk=0 safe=4` | `2.7 @(3.19,5.81) m=[4.64,4.95,5.16] atk=0 safe=8` |
| `42006` | 100 | `12.5 @(9,0) m=[6.92,7.63,8.13] atk=0 safe=1` | `10 @(0.08,8.88) m=[5.14,6.56,7.85] atk=0 safe=2` |
| `42006` | 200 | `12.5 @(9,0) m=[6.49,7.5,7.63] atk=0 safe=3` | `10 @(0.08,8.88) m=[4.87,6.78,6.99] atk=0 safe=5` |
| `42006` | 300 | `12.5 @(9,0) m=[4.08] atk=0 safe=3` | `3 @(9.08,5.88) m=[2.99,3.77,3.85] atk=0 safe=5` |
| `42006` | 400 | `12.5 @(9,0) m=[5.34] atk=0 safe=4` | `1 @(9.91,7.08) m=[4.64,5.23,5.34] atk=0 safe=5` |
| `42007` | 100 | `12.5 @(9,0) m=[6.82,7.9,8.13] atk=0 safe=1` | `12 @(0,9) m=[6.92,7.13,7.82] atk=0 safe=3` |
| `42007` | 200 | `12.5 @(9,0) m=[10.24] atk=0 safe=1` | `12 @(0,8) m=[1.5,3.36,7.22] atk=0 safe=5` |
| `42007` | 300 | `12.5 @(9,0) m=[5.02] atk=0 safe=1` | `3.5 @(2.19,0.19) m=[-0.01,0.75,1.32] atk=1 safe=1` |
| `42007` | 400 | `12.5 @(9,0) m=[9.6] atk=0 safe=3` | `1.8 @(2,9) m=[2.67,6,6.22] atk=0 safe=5` |
| `42008` | 100 | `12.5 @(9,0) m=[6.5,7.82,8.03] atk=0 safe=2` | `12 @(0,9) m=[5.07,6.92,7.82] atk=0 safe=1` |
| `42008` | 200 | `12.5 @(9,0) m=[7,7.42,9.32] atk=0 safe=3` | `12 @(0,9) m=[6.64,8.5,9.52] atk=0 safe=2` |
| `42008` | 300 | `12.5 @(9,0) m=[5.54,5.88,7.35] atk=0 safe=3` | `12 @(0,9) m=[9,10.74,10.93] atk=0 safe=3` |
| `42008` | 400 | `12.5 @(9,0) m=[5.18,10.93] atk=0 safe=3` | `12 @(0,9) m=[5.02,10.74,10.93] atk=0 safe=3` |
| `42009` | 100 | `12.5 @(9,0) m=[6.7,6.8,7.9] atk=0 safe=1` | `12 @(0,9) m=[5.6,6.7,8] atk=0 safe=3` |
| `42009` | 200 | `12.5 @(9,0) m=[7.9,8.03,8.32] atk=0 safe=1` | `12 @(0,9) m=[4.6,8,8.54] atk=0 safe=3` |
| `42009` | 300 | `12.5 @(9,0) m=[6.1,6.41,7.9] atk=0 safe=1` | `12 @(0,9) m=[4.32,8.32,8.54] atk=0 safe=3` |
| `42009` | 400 | `12.5 @(9,0) m=[7.03,7.13,8.9] atk=0 safe=4` | `12 @(0,9) m=[4.56,8,8.13] atk=0 safe=3` |
| `42010` | 100 | `12.5 @(9,0) m=[6.7,7.9,8.03] atk=0 safe=1` | `12 @(0,9) m=[7,7.63,8.5] atk=0 safe=1` |
| `42010` | 200 | `12.5 @(9,0) m=[6.02,6.54,7.9] atk=0 safe=4` | `12 @(0,9) m=[6.5,6.54,7.72] atk=0 safe=2` |
| `42010` | 300 | `12.5 @(9,0) m=[4.16,6.02,6.54] atk=0 safe=2` | `12 @(0,9) m=[5.1,6.54,7.72] atk=0 safe=2` |
| `42010` | 400 | `12.5 @(9,0) m=[4.16,6.02,6.54] atk=0 safe=2` | `12 @(0,9) m=[5.1,6.54,7.72] atk=0 safe=2` |
| `42011` | 100 | `12.5 @(9,0) m=[7.59,7.63,7.9] atk=0 safe=2` | `12 @(0,9) m=[6.92,7,8.05] atk=0 safe=1` |
| `42011` | 200 | `12.5 @(9,0) m=[7.44,7.59,7.63] atk=0 safe=4` | `12 @(0,9) m=[4.99,6.92,8.32] atk=0 safe=1` |
| `42011` | 300 | `12.5 @(9,0) m=[6.9,8.03,8.9] atk=0 safe=4` | `12 @(0,9) m=[4.77,8.32,8.5] atk=0 safe=3` |
| `42011` | 400 | `12.5 @(9,0) m=[6.9,8.03,8.9] atk=0 safe=4` | `12 @(0,9) m=[4.77,8.32,8.5] atk=0 safe=3` |
| `42012` | 100 | `12.5 @(9,0) m=[6.43,6.8,9.32] atk=0 safe=1` | `11 @(0,9) m=[6.92,7.42,7.82] atk=0 safe=2` |
| `42012` | 200 | `12.5 @(9,0) m=[4.62,6.99,7.44] atk=0 safe=1` | `11 @(0,9) m=[6.9,7.92,8.54] atk=0 safe=3` |
| `42012` | 300 | `12.5 @(9,0) m=[7.69] atk=0 safe=5` | `11 @(6,9) m=[3.39,4.56,6] atk=0 safe=5` |
| `42012` | 400 | `12.5 @(9,0) m=[6.26] atk=0 safe=5` | `11 @(8,8) m=[2.24,3.57,5.28] atk=0 safe=8` |
| `42013` | 100 | `12.5 @(9,0) m=[7.9,8.03,8.13] atk=0 safe=1` | `12 @(0,9) m=[3.87,7,7.42] atk=0 safe=1` |
| `42013` | 200 | `12.5 @(9,0) m=[6.4,7.93,8.03] atk=0 safe=1` | `12 @(0,9) m=[6.25,6.92,8.54] atk=0 safe=2` |
| `42013` | 300 | `12.5 @(9,0) m=[7.5,8.03,8.42] atk=0 safe=3` | `12 @(0,9) m=[6,8.47,8.55] atk=0 safe=2` |
| `42013` | 400 | `12.5 @(9,0) m=[7.5,8.03,9.32] atk=0 safe=4` | `12 @(0,9) m=[6.76,9.97,10.93] atk=0 safe=1` |

---

## 3. Late-Stage `explain()` Comparisons (`n = 12` positions with a Leader-attack option)

| Term | Positions where term favored waiting | Sum of `chosen - attack` contribution |
|---|---:|---:|
| `exposure` | `3` | **`+0.1274`** |
| `abilityReadiness` | `4` | **`+0.0948`** |
| `materialEHP` | `4` | **`+0.0736`** |
| `leaderDanger` | `1` | `+0.0126` |
| `territory` | `1` | `+0.0072` |
| `leaderPressure` | `1` | `+0.0064` |
| `shrineAscension` | `1` | `+0.0015` |
| `formation` | `0` | `0.0000` |

| Seed | Ply | Side | Chosen Move (`total`) | Best Leader-Attack (`total`) | `delta` | Terms Favoring Waiting |
|---:|---:|---|---|---|---|---|
| `42000` | 299 | ash | `ashObsidianBinder MOVE -> (5,1)` (`-0.1624`) | `MoltenTether @(8,0)` (`-0.2150`) | `+0.0526` | `abilityReadiness(0.045)`, `materialEHP(0.0193)`, `exposure(0.0187)`, `leaderDanger(0.0126)`, `territory(0.0072)`, `leaderPressure(0.0064)` |
| `42000` | 327 | ash | `ashObsidianBinder MoltenTether @(5.31,4.92)` (`-0.1406`) | `MoltenTether @(8,0)` (`-0.1402`) | `-0.0004` | none |
| `42002` | 201 | snow | `snowIcebladeDuelist Shatterstrike @(2,7)` (`0.3770`) | `Shatterstrike @(0,8)` (`0.3879`) | `-0.0109` | `materialEHP(0.0082)` |
| `42003` | 343 | snow | `snowIceWeaver MOVE -> (2,7)` (`0.4295`) | `MOVE -> (0,9)` (`0.4423`) | `-0.0128` | `exposure(0.007)` |
| `42003` | 352 | ash | `ashAshReaper TheReapersToll @(7,1)` (`-0.1605`) | `TheReapersToll @(8,1)` (`-0.2204`) | `+0.0599` | `exposure(0.1017)`, `materialEHP(0.0223)` |
| `42005` | 390 | snow | `snowGlacialMage GlacialFracture @(2,7)` (`0.7590`) | `GlacialFracture @(1,8)` (`0.7946`) | `-0.0356` | `shrineAscension(0.0015)` |
| `42007` | 231 | snow | `snowGlacialMage MOVE -> (1,8)` (`0.8592`) | `GlacialFracture @(0,7)` (`0.8624`) | `-0.0032` | `abilityReadiness(0.0112)` |
| `42007` | 287 | snow | `snowIcebladeDuelist MOVE -> (1,2)` (`0.8306`) | `MOVE -> (1,0)` (`0.8471`) | `-0.0165` | `abilityReadiness(0.0257)` |
| `42007` | 298 | snow | `snowIcebladeDuelist MOVE -> (1,1)` (`0.8921`) | `Shatterstrike @(1.19,1.19)` (`0.9190`) | `-0.0269` | `abilityReadiness(0.0129)` |
| `42008` | 241 | ash | `ashAshReaper TheReapersToll @(8,0)` (`0.1384`) | `TheReapersToll @(9,0)` (`0.1447`) | `-0.0063` | none |
| `42009` | 309 | ash | `ashAshTyrant ReignOfFire @(2,6)` (`0.0174`) | `TheReapersToll @(8,1)` (`0.0304`) | `-0.0130` | none |
| `42009` | 311 | ash | `ashAshReaper TheReapersToll @(8,2)` (`0.0301`) | `TheReapersToll @(8,1)` (`0.0183`) | `+0.0119` | `materialEHP(0.0238)` |

Notice that in **`9 / 12` (`75%`)** sampled positions, the **best Leader-attack option already had a higher `explain()` total than the chosen move** (`delta < 0`, between `-0.0004` and `-0.0356`), yet the bot chose the non-attacking move.

---

## 4. Last 30 Moves of Two `STATIC` Games

### `seed=42002` (`maxNoHp=116`, final HP `42.2 / 11.0`, `14` deaths)
`snowYeti` oscillates across Shrine tiles `(5,5) ↔ (5,4) ↔ (4,4)` while `ashAshTyrant` loops along the far corner `(0,9) ↔ (4,9)` and Snow casts defensive buffs at home (`FrostfallBlessing @(8,0)`, `CounterStance`):
- `371 snow snowYeti MOVE -> (5,5)` | `372 ash ashAshTyrant MOVE -> (0,9)`
- `373 snow snowYeti MOVE -> (5,4)` | `374 ash ashAshTyrant MOVE -> (0,8)`
- `375 snow snowYeti MOVE -> (4,4)` | `376 ash ashAshTyrant MOVE -> (1,9)`
- `377 snow snowFrostLord ABILITY FrostfallBlessing @(8,0)` | `378 ash ashAshTyrant MOVE -> (2,9)`
- `379 snow snowYeti MOVE -> (5,4)` | `380 ash ashAshTyrant MOVE -> (3,9)`
- `381 snow snowYeti MOVE -> (5,5)` | `382 ash ashAshTyrant ABILITY ReignOfFire @(5,6)`
- `383 snow snowYeti MOVE -> (4,4)` | `384 ash ashAshTyrant MOVE -> (4,9)`
- `385 snow snowYeti MOVE -> (5,5)` | `386 ash ashAshTyrant MOVE -> (3,9)`
- `387 snow snowYeti MOVE -> (5,4)` | `388 ash ashAshTyrant MOVE -> (2,9)`
- `389 snow snowYeti MOVE -> (5,5)` | `390 ash ashAshTyrant MOVE -> (1,9)`
- `391 snow snowYeti MOVE -> (5,4)` | `392 ash ashAshTyrant MOVE -> (0,8)`
- `393 snow snowYeti MOVE -> (5,5)` | `394 ash ashAshTyrant MOVE -> (1,9)`
- `395 snow snowYeti MOVE -> (5,4)` | `396 ash ashAshTyrant MOVE -> (2,9)`
- `397 snow snowYeti MOVE -> (5,5)` | `398 ash ashAshTyrant MOVE -> (1,8)`
- `399 snow snowGlacierMonk ABILITY CounterStance` | `400 ash ashAshTyrant MOVE -> (0,9)`

### `seed=42005` (`maxNoHp=107`, final HP `29.8 / 2.7`, `15` deaths)
`snowGlacialMage` shadows `ashFurnaceGolem` / `ashAshTyrant` one step behind while Snow casts buffs at `(7,0)` and `CounterStance`:
- `371 ash ashFurnaceGolem MOVE -> (1,9)` | `372 snow snowGlacialMage ABILITY GlacialFracture @(2,4)`
- `373 ash ashFurnaceGolem MOVE -> (2,9)` | `374 snow snowGlacialMage MOVE -> (3,6)`
- `375 ash ashFurnaceGolem MOVE -> (1,9)` | `376 snow snowGlacialMage MOVE -> (1,9)`
- `377 ash ashFurnaceGolem MOVE -> (1,8)` | `378 snow snowGlacialMage MOVE -> (1,8)`
- `379 ash ashFurnaceGolem ABILITY FurnaceBeam @(2,7)` | `380 snow snowGlacialMage MOVE -> (1,8)`
- `381 ash ashFurnaceGolem MOVE -> (1,7)` | `382 snow snowGlacialMage MOVE -> (1,7)`
- `383 ash ashAshTyrant MOVE -> (0,8)` | `384 snow snowGlacialMage MOVE -> (0,8)`
- `385 ash ashAshTyrant MOVE -> (0,9)` | `386 snow snowGlacialMage MOVE -> (2,7)`
- `387 ash ashAshTyrant MOVE -> (1,8)` | `388 snow snowGlacialMage MOVE -> (1,8)`
- `389 ash ashAshTyrant MOVE -> (2,7)` | `390 snow snowGlacialMage ABILITY GlacialFracture @(2,7)`
- `391 ash ashAshTyrant ABILITY ReignOfFire @(2,5)` | `392 snow snowGlacierMonk ABILITY CounterStance`
- `393 ash ashAshTyrant MOVE -> (2.19,8.81)` | `394 snow snowFrostLord ABILITY FrostfallBlessing @(7,0)`
- `395 ash ashAshTyrant MOVE -> (3.19,7.81)` | `396 snow snowGlacialBrute MOVE -> (8,1)`
- `397 ash ashAshTyrant MOVE -> (2.19,6.81)` | `398 snow snowGlacialBrute MOVE -> (7,1)`
- `399 ash ashAshTyrant MOVE -> (3.19,5.81)` | `400 snow snowGlacierMonk ABILITY CounterStance`

---

## 5. Ranked Hypotheses (Evidence For & Against)

1. **No multi-ply closing / chase gradient after winning material (`tanh` saturation + low `leaderPressure` vs distance)**
   - **Evidence for:** In `seed=42002` (`42.2 vs 11.0`), `42005` (`29.8 vs 2.7`), `42006` (`47.8 vs 1.0`), and `42007` (`57.0 vs 1.8`), Snow had massive HP leads and `12–15` enemy deaths yet never finished a lone fleeing Leader. In `seed=42002`, `snowYeti` oscillated `(5,5) ↔ (5,4) ↔ (4,4)` instead of crossing to `(0,9)` where `m=[4.36, 5.1, 6.88]`. In `seed=42007` (`ply 287, 298`), `explain()` totals were already saturated at `0.83–0.92`, compressing the difference between moving and attacking the Leader to `0.003–0.027`.
   - **Evidence against:** Even in nearly even games (`seed=42009`: `49.5 vs 32.0`, `seed=42010`: `48.5 vs 68.3`, `seed=42011`: `35.5 vs 23.7`, `seed=42013`: `26.8 vs 39.5`) where `tanh` is far from saturated, neither Leader moved into danger (`atk=0` in all snapshots of those 4 games).

2. **Shallow search + rollout horizon cannot coordinate cornering a mobile Leader with `1–8` safe tiles**
   - **Evidence for:** `9 / 12` late-stage comparisons show `explain()` actually preferred attacking the Leader (`delta` from `-0.0004` to `-0.0356`), yet at `100` MCTS iterations the bot still picked a non-attacking move or self-buff (`FrostfallBlessing`, `CounterStance`). Across `48/48` snapshots, the defending Leader always had `1–8` safe escape tiles (rising to `5–8` tiles once only a few attackers remain), and in `seed=42005` the Mage simply trailed the Tyrant 1 step behind.
   - **Evidence against:** In `seed=42000` (`ply 299`) and `seed=42003` (`ply 352`), the chosen non-attacking move genuinely scored `+0.0526` and `+0.0599` higher in `explain()` than attacking — so search depth alone wouldn't flip those decisions.

3. **Zero-cost / spam-friendly self-buffs & cooldown hoarding (`abilityReadiness` + `exposure` + `materialEHP`) displace finishing actions**
   - **Evidence for:** The top 3 terms favoring waiting were `exposure` (`sumDelta +0.1274`, `3/12`), `abilityReadiness` (`+0.0948`, `4/12`), and `materialEHP` (`+0.0736`, `4/12`). In `seed=42007`, `abilityReadiness` favored waiting over attacking/using `GlacialFracture`/`Shatterstrike` in all `3` sampled plies (`+0.0112`, `+0.0257`, `+0.0129`). In both `STATIC` move traces, `snowFrostLord` cast `FrostfallBlessing @(8,0)/(7,0)` and `snowGlacierMonk` cast `CounterStance` repeatedly far from any enemy (`m > 4`).
   - **Evidence against:** In `4 / 12` sampled positions, **no** term favored waiting (yet the bot still did not pick the Leader attack), and `seed=42002`'s `snowYeti` oscillated with pure `MOVE` actions rather than ability casts.

4. **Corner-camping Leaders (`(9,0)` and `(0,9)`) keep distances permanently beyond attacker reach**
   - **Evidence for:** `snowFrostLord` stayed at `(9, 0)` in **`48 / 48` (`100%`)** snapshots, and `ashAshTyrant` stayed at `(0, 9)` in **`35 / 48` (`72.9%`)** snapshots. The nearest enemy `dist - reach` margin stayed between **`3.5` and `10.9`** in most snapshots (`atk=0` in `47 / 48` snapshots).
   - **Evidence against:** Both Leaders *did* lose HP or move in `seed=42005`, `42006`, `42007`, `42012` (Ash Tyrant even reached `(9.91, 7.08)` at `1.0 HP` in `42006`), and `2 / 16` games still ended decisively within `400` plies — showing corner-camping alone doesn't prevent kills when a side actually closes in.

---

## 6. Post-Fix Verification (`2026-12-26`, same harness settings)

Same command (`node --import ./test/helpers/registerHooks.js sim/diagnose_draws.mjs --targetDraws=12 --maxSeeds=24 --workers=6`, `normal-vs-normal`, `maxIterations=100`, `maxPlies=400`, seeds `42000+`):

| Run | Changes | Played | Decisive | Draws | Draw Rate | `STATIC` | `ATTRITION` | `exposure` wait | `formation` wait |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Baseline (A2) | None | 16 | 2 | 14 | `87.5%` | 6 | 6 | `+0.1274` (`3×`) | `0` (`0×`) |
| v1 | `scale 2.8`, `lp 1.3`, `ar 0.06`, `exp 0.45`, `form 0.5`, `mopUp`, idle buff scale, `evalCache` | 16 | 3 | 13 | `81.3%` | 8 | 4 | `+0.8707` (`7×`) | `+1.25` (`4×`) |
| v2 | `lp 1.5`, `ar 0.05`, `exp 0.35`, `form 0.15` | 16 | 1 | 15 | `93.8%` | 9 | 3 | `+0.2273` (`8×`) | `0` (`0×`) |
| v3 | All-unit `leaderPressure` progress, non-Leader chase bonus in `scoreMove`, drop idle Leader `mustKeep` & ally-prox bonus | 24 | 5 | 19 | `79.2%` | 12 | 0 | `0` (`0×`) | `0` (`0×`) |
| **v4** | **Fix `W.shrine` ping-pong (`!ascensionDone && !isOnShrine`, `0.25×` when `enemies <= 3`)** | **24** | **23** | **1** | **`4.2%`** | **1** | **0** | **`0` (`0×`)** | **`0` (`0×`)** |

The single remaining draw (`seed=42003`, `maxNoHp=109`, `18` deaths) was a 1v1 Leader-vs-Leader chase (`snowFrostLord` `12.5 HP` pursuing `ashAshTyrant` `1.0 HP`).

*Note: v4 was run across seeds `42000–42023` (`24` games) at `100` iterations / `400` plies; a full CI `strength_run.mjs` run is still needed to verify at production caps and across matchups (`hard-vs-normal`, `normal-vs-greedy1ply`).*
