# AI workplan · 31 December 2026

## Decision

Start with Quick Frost tactics. Use saved openings as regression fixtures, then add a small resource check, adaptive limits and opponent prediction. Keep the current single worker, existing budgets and faction stats. Do not repeat the whole overnight suite for routine edits.

## Overnight evidence

Six archives from 880f7fb contain 1,820 games and 289,909 plies, with 11 draws, zero illegal actions, zero empty action pools and zero recorded over-cap moves. They exclude the local post-push resource work. No Ash-first Hard vs Normal archive was present. The previous six-run summary is in docs/ai/reports/strength-six-runs-2026-12-30.md. Keep different revisions and seeds separate.

| Format | Matchup | Frost wins | Ash wins | Draws | Median plies |
|---|---|---:|---:|---:|---:|
| Classic | Hard mirror | 81 | 37 | 2 | 220 |
| Classic | Normal mirror | 167 | 71 | 2 | 208 |
| Quick | Hard mirror | 42 | 257 | 1 | 129 |
| Quick | Normal mirror | 175 | 423 | 2 | 130 |
| Classic | Hard vs Normal | 98 | 60 | 2 | 211 |
| Quick | Hard vs Normal | 98 | 300 | 2 | 124 |

- With Frost opening as in live play, Hard Frost won 47/60 Classic games and 12/150 Quick games. When Ash opened, Frost won 34/60 Classic and 30/150 Quick. Opening order alone cannot explain the format split.
- Hard won 118/158 decisive Classic games and 278/398 Quick games. In Quick, Hard Frost won 88/198 decisive games and Hard Ash won 190/200. Mixed difficulty always opened with Frost.
- Quick Hard mirrors had nine distinct eight-action openings. Three occurred with Frost opening. The third-ply Frost Archer move to internal coordinates (4,6) occurred 134 times with six Frost wins and one draw. Moving the Frost Lord to (8,5) occurred 16 times with six wins. Treat this as a hypothesis about exposure, not proof that a particular move wins.
- Quick Hard Frost won 30/111 after reducing Ash below 25% army HP first. In all 111 snapshots Ash still had more leader HP. Ash converted 176/189 in the opposite situation. Separate army attrition from a genuine leader advantage. Classic Hard Pillar absorbed 69.1/384 shield HP (18.0%).
- These files have opening signatures and endgame summaries. They do not provide complete replayable late boards, browser memory measurements or device temperatures.

## Work order

### 1. Improve tactical search (task 6)

- Add a small offline reader for the existing ZIP/JSON results. Validate revision, format, pair, ply cap, seed and side. Deduplicate games, group opening prefixes and export representative fixtures. Save the compact fixtures with their source revision. Never load the archives in the client.
- Reconstruct each of the nine Quick Hard openings from the proper starting side. Match signatures to legal actions and stop on a mismatch. Preserve a few Classic controls. Compare the Archer advance and leader reposition from the same board. Inspect direct replies, next-turn cooldowns, Cinder Swarm and Fire Storm coverage, and the timing of Frostfall Blessing.
- Add constructed late-game cases with low army HP and a healthy leader. Check the strongest enemy reply, immediate lethal attacks, shields and escape squares. Include both factions. Inspect shared/ai/tacticalSearch.js, mcts.js, candidates.js and evaluate.js. Verify the tactical path is enabled in gameplay before tuning it.
- Keep tactical work within the existing 4% slice capped at 45 ms. Require legal actions, no missed proven wins or forced defenses in the fixtures and no change to global stats. Never hardcode opening coordinates or faction-specific win bonuses.

### 2. Measure production performance (task 4)

- Use bench/ai_resources.mjs for a short fixed-work comparison at 1,200 new iterations per lookup against 880f7fb. Run only after meaningful hot-path edits. Compare matched positions and separate inherited visits from new work.
- Reserve one sustained production check per format for the release candidate. Use the default Hard budgets, Quick 2 s and Classic 3 s, normal early exits, TT and reuse. Check worker overhead separately. Record median and p95 time, CPU per lookup, peak RSS, retained heap, GC time, iterations, depth and deadline misses. Keep this outside routine tests. Report variance and keep temperature claims out of the report.

### 3. Add adaptive limits (task 5)

- Start with a pure controller and synthetic timings. Observe completed foreground turns locally, ignoring tactical shortcuts, cancellations, background tabs and stale requests. Start at normal strength.
- After repeated pressure, suspend the existing 250 ms ponder first. Only then consider gradual foreground reductions. Start experiments at a 70% floor, always respecting a lower clock cap. Restore gradually after sustained recovery. Keep an opt-out. Reset between matches.
- Test the UI watchdog, worker, cancellation and reset together. Exclude strength simulations and fixed-work measurements. Healthy devices should retain their original budgets. Keep adaptation disabled by default until validated.

### 4. Improve opponent prediction (task 7)

- Start with a neutral, bounded model of observed legal replies. Compare with the existing search ranking. Learn from actual actions only. Keep a short decaying history per match and reset it on game or opponent changes.
- Test opening predictions offline, holding out entire opening groups and seeds. Repeated lines can make accuracy misleading. Do not extrapolate eight-action traces to late-game behavior. Collect additional replies only in future scheduled games if needed.
- Use confidence-capped ordering at opponent nodes. Preserve all forced defenses and adversarial replies. No extra worker, persistent player profile or network traffic. Keep behind an opt-in flag until held-out accuracy and tactical safety improve.

## Validation budget

- Routine changes use focused automated tests and saved positions. Default to zero new games.
- For a meaningful tactical change, use at most 12 Quick and 4 Classic games as a smoke check if fixtures leave uncertainty. Alternate openers on matched seeds. These counts cannot establish win rates.
- Combine changes before a larger Actions run. If the remaining question is opener bias, run only the matched Hard vs Normal and Hard vs Normal Ash-first comparisons with the same revision, format, seeds and caps. Automate archive summaries. Avoid repeated manual matchups.
- Run the complete automated test suite, lint, client build and bundle checks at the release checkpoint. Keep pushes and deployment separate.
