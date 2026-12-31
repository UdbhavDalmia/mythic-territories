// bench/engine_bench.mjs
// Plays seeded random games on the REAL rules engine and reports speed.
//
// Run from the repo root:
//   node --import ./test/helpers/registerHooks.js bench/engine_bench.mjs
// Options (all optional):
//   --games=20      number of games
//   --maxTurns=150  turn cap per game
//   --seed=1        base RNG seed (same seed = same games)
//   --testMode=true run in testMode (default: false, real game rules)
//   --policy=random action policy: random | approach
//   --startTurn=0   skip ahead N random turns, then measure only the next 30 turns
//   --verify        also check lazy territory == forced recompute after every turn (slow)
//   --verifyMoves   check cached getValidMoves == uncached getValidMoves for every living piece
//   --allMoves      time getValidMoves for all living pieces of side to move each turn
//   --abilityTargets time generating ability targets for every ready ability on side to move
//   --json          print machine-readable JSON at the end
//
// IMPORTANT: initGame() leaves gs.gameStarted = false and movePiece() silently
// returns false in that state, so this script sets it to true and COUNTS how
// many actions really succeeded. If "action success" is near 0, the bench is invalid.

const L = await import('../shared/logic.js');
const U = await import('../shared/utils.js');
const { boardFor } = await import('../shared/modes/battleConfig.js');
const { seededRng } = await import('../shared/ai/helpers.js');
const { parseCliArgs, intArg } = await import('../sim/lib/args.mjs');

const { values: args } = parseCliArgs();
const GAMES = intArg(args.games, 20, { min: 1, name: 'games' });
const MAX_TURNS = intArg(args.maxTurns, 150, { min: 1, name: 'maxTurns' });
const SEED = intArg(args.seed, 1, { name: 'seed' });
const START_TURN = Math.max(0, intArg(args.startTurn, 0, { min: 0, name: 'startTurn' }));
const MEASURE_TURNS = START_TURN > 0 ? 30 : Infinity;
const END_TURN = START_TURN > 0 ? Math.min(MAX_TURNS, START_TURN + MEASURE_TURNS) : MAX_TURNS;
const VERIFY = Boolean(args.verify);
const VERIFY_MOVES = Boolean(args.verifyMoves);
const ALL_MOVES = Boolean(args.allMoves);
const ABILITY_TARGETS = Boolean(args.abilityTargets);
const TEST_MODE = args.testMode === 'true' || args.testMode === true;
const POLICY = typeof args.policy === 'string' ? args.policy : 'random';
const JSON_OUT = Boolean(args.json);

const now = () => Number(process.hrtime.bigint()) / 1e6;
const buckets = {}; // name -> {ms, n}
let isMeasuring = true;
const add = (name, ms) => {
    if (!isMeasuring) return;
    const b = (buckets[name] ||= { ms: 0, n: 0 });
    b.ms += ms; b.n++;
};
const timed = (name, fn) => {
    if (!isMeasuring) return fn();
    const t = now();
    try { return fn(); } finally { add(name, now() - t); }
};

const alive = (p) => p && (p.currentHp === undefined || p.currentHp > 0);
const enemyAt = (gs, r, c, team) =>
    gs.pieces.find((p) => alive(p) && p.team !== team && Math.round(p.row) === r && Math.round(p.col) === c);

const stats = { games: 0, turns: 0, moveOk: 0, moveFail: 0, attackOk: 0, abilityOk: 0, abilityFail: 0, abilityReadyNotTried: 0, noAction: 0, errors: 0, gamesEnded: 0, verifyMismatch: 0, verifyMoveMismatch: 0 };
const phase = { early: { ms: 0, n: 0 }, mid: { ms: 0, n: 0 }, late: { ms: 0, n: 0 } };
const errSamples = new Set();
const moveMismatchSamples = [];

function resetSelection(gs) {
    try { U.deselectPiece?.(gs); } catch { /* ignore */ }
    try { L.deselectPiece?.(gs); } catch { /* ignore */ }
    try { L.setCurrentState(L.GameState.AWAITING_PIECE_SELECTION, gs); } catch { /* ignore */ }
}

function tryAbility(gs, piece, rand) {
    const key = piece.ability?.key;
    if (!key || (piece.ability.cooldown || 0) > 0) return false;
    let ok = false;
    timed('ability', () => {
        try {
            L.selectPiece(piece, gs);
            const r = L.activateAbility(piece, key, gs);
            const st = gs.currentState;
            const targeting = st === L.GameState.ABILITY_TARGETING || String(st).startsWith('WALL_PLACEMENT');
            // NOTE: activateAbility returns false when it merely ENTERS targeting mode, so check state, not the return value.
            if (r) { ok = true; return; }
            if (!targeting) return;
            const cands = [];
            try { (piece.ability.getValidTargets?.(piece, gs) || []).forEach((t) => cands.push({ r: t.r ?? t.row, c: t.c ?? t.col })); } catch { /* ignore */ }
            const units = gs.pieces.filter(alive);
            units.filter((p) => p.team !== piece.team).forEach((p) => cands.push({ r: Math.round(p.row), c: Math.round(p.col) }));
            units.filter((p) => p.team === piece.team).forEach((p) => cands.push({ r: Math.round(p.row), c: Math.round(p.col) }));
            const { min, size } = boardFor(gs);
            for (let i = 0; i < 8; i++) cands.push({ r: min + Math.floor(rand() * size), c: min + Math.floor(rand() * size) });
            for (let i = 0; i < 18; i++) {
                const t = i < 6 ? cands[i] : cands[Math.floor(rand() * cands.length)];
                if (!t || t.r === null || t.r === undefined) continue;
                L.handleAbilityClick(t.r, t.c, gs);
                if ((piece.ability.cooldown || 0) > 0) { ok = true; break; }
                if (gs.currentState === L.GameState.AWAITING_PIECE_SELECTION) break;
            }
        } catch (e) { stats.errors++; errSamples.add(`ability ${key}: ${e.message}`.slice(0, 140)); }
    });
    if (!ok) resetSelection(gs);
    return ok;
}

for (let g = 0; g < GAMES; g++) {
    const rand = seededRng(SEED * 1000 + g);
    const gs = { testMode: TEST_MODE };
    L.initGame(gs);
    gs.gameStarted = true;
    stats.games++;

    let turn = 0;
    while (!gs.gameOver && turn < END_TURN) {
        isMeasuring = turn >= START_TURN;
        const t0 = isMeasuring ? now() : 0;
        const side = gs.currentTurn;
        const mine = gs.pieces.filter((p) => alive(p) && p.team === side);
        // Shuffle (seeded)
        for (let i = mine.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1));[mine[i], mine[j]] = [mine[j], mine[i]]; }

        const enemies = gs.pieces.filter((p) => alive(p) && p.team !== side);
        const enemyLeader = enemies.find((p) => p.key?.includes('Lord') || p.key?.includes('Tyrant'));

        let acted = false;
        for (const piece of mine) {
            if (acted) break;
            const abilityReady = Boolean(piece.ability?.key && (piece.ability.cooldown || 0) <= 0);
            const moves = timed('getValidMoves', () => U.getValidMoves(piece, gs));
            const attacks = moves.filter((m) => enemyAt(gs, m.row ?? m.r, m.col ?? m.c, side));

            if (POLICY === 'approach') {
                // 1) attack 70% if available
                if (attacks.length && rand() < 0.7) {
                    const pick = attacks[Math.floor(rand() * attacks.length)];
                    const ok = timed('attack', () => {
                        try {
                            L.selectPiece(piece, gs);
                            return L.movePiece(piece, pick.row ?? pick.r, pick.col ?? pick.c, false, gs);
                        } catch (e) { if (isMeasuring) stats.errors++; errSamples.add(`attack: ${e.message}`.slice(0, 140)); return false; }
                    });
                    if (ok) { if (isMeasuring) { stats.moveOk++; stats.attackOk++; } acted = true; break; }
                    else { if (isMeasuring) stats.moveFail++; resetSelection(gs); }
                }
                // 2) else ability 30% if ready
                if (abilityReady && rand() < 0.3) {
                    if (tryAbility(gs, piece, rand)) { if (isMeasuring) stats.abilityOk++; acted = true; break; }
                    else if (isMeasuring) stats.abilityFail++;
                } else if (abilityReady && isMeasuring) {
                    stats.abilityReadyNotTried++;
                }
                // 3) else move toward nearest enemy (or enemy leader)
                if (!moves.length) continue;
                let targetRef = enemyLeader;
                if (!targetRef && enemies.length) {
                    let bestD = Infinity;
                    for (const e of enemies) {
                        const d = Math.hypot(e.row - piece.row, e.col - piece.col);
                        if (d < bestD) { bestD = d; targetRef = e; }
                    }
                }
                let pick = moves[Math.floor(rand() * moves.length)];
                if (targetRef) {
                    let bestD = Infinity;
                    for (const m of moves) {
                        const mr = m.row ?? m.r, mc = m.col ?? m.c;
                        const d = Math.hypot(targetRef.row - mr, targetRef.col - mc);
                        if (d < bestD) { bestD = d; pick = m; }
                    }
                }
                const isAttack = attacks.includes(pick);
                const ok = timed(isAttack ? 'attack' : 'move', () => {
                    try {
                        L.selectPiece(piece, gs);
                        return L.movePiece(piece, pick.row ?? pick.r, pick.col ?? pick.c, false, gs);
                    } catch (e) { if (isMeasuring) stats.errors++; errSamples.add(`move: ${e.message}`.slice(0, 140)); return false; }
                });
                if (ok) { if (isMeasuring) { stats.moveOk++; if (isAttack) stats.attackOk++; } acted = true; }
                else { if (isMeasuring) stats.moveFail++; resetSelection(gs); }
            } else {
                // Default random policy
                if (abilityReady && rand() < 0.4) {
                    if (tryAbility(gs, piece, rand)) { if (isMeasuring) stats.abilityOk++; acted = true; break; }
                    else if (isMeasuring) stats.abilityFail++;
                } else if (abilityReady && isMeasuring) {
                    stats.abilityReadyNotTried++;
                }

                if (!moves.length) continue;
                const pick = attacks.length && rand() < 0.7 ? attacks[Math.floor(rand() * attacks.length)] : moves[Math.floor(rand() * moves.length)];
                const isAttack = attacks.includes(pick);
                const ok = timed(isAttack ? 'attack' : 'move', () => {
                    try {
                        L.selectPiece(piece, gs);
                        return L.movePiece(piece, pick.row ?? pick.r, pick.col ?? pick.c, false, gs);
                    } catch (e) { if (isMeasuring) stats.errors++; errSamples.add(`move: ${e.message}`.slice(0, 140)); return false; }
                });
                if (ok) { if (isMeasuring) { stats.moveOk++; if (isAttack) stats.attackOk++; } acted = true; }
                else { if (isMeasuring) stats.moveFail++; resetSelection(gs); }
            }
        }
        if (!acted && isMeasuring) stats.noAction++;

        // Ascension popup: always take Path A so games can proceed
        if (gs.pendingAscension) { try { L.executeAscensionChoice('PathA', gs); } catch { /* ignore */ } }
        if (gs.currentState && gs.currentState !== L.GameState.AWAITING_PIECE_SELECTION && !gs.gameOver) resetSelection(gs);

        if (!gs.gameOver) timed('switchTurn', () => { try { L.switchTurn(gs); } catch (e) { if (isMeasuring) stats.errors++; errSamples.add(`switchTurn: ${e.message}`.slice(0, 140)); } });

        if (VERIFY && isMeasuring) {
            const s1 = [...(gs.snowTerritory || [])].sort().join(); const a1 = [...(gs.ashTerritory || [])].sort().join();
            L.updateVoronoiState(gs, true);
            if (s1 !== [...(gs.snowTerritory || [])].sort().join() || a1 !== [...(gs.ashTerritory || [])].sort().join()) stats.verifyMismatch++;
        }

        if (VERIFY_MOVES && isMeasuring && !gs.gameOver) {
            const fmtMoves = (list) => [...new Set(list.map((m) => `${m.row ?? m.r},${m.col ?? m.c}`))].sort();
            for (const p of gs.pieces) {
                if (!alive(p)) continue;
                const cached = fmtMoves(U.getValidMoves(p, gs));
                const uncached = fmtMoves(U.getValidMoves(p, gs, { bypassMoveCache: true }));
                if (cached.length !== uncached.length || cached.some((v, idx) => v !== uncached[idx])) {
                    stats.verifyMoveMismatch++;
                    if (moveMismatchSamples.length < 3) {
                        const cSet = new Set(cached);
                        const uSet = new Set(uncached);
                        const onlyCached = cached.filter((x) => !uSet.has(x));
                        const onlyUncached = uncached.filter((x) => !cSet.has(x));
                        moveMismatchSamples.push({
                            key: p.key,
                            pos: `${p.row},${p.col}`,
                            onlyCached,
                            onlyUncached
                        });
                    }
                }
            }
        }

        if (ALL_MOVES && isMeasuring && !gs.gameOver) {
            timed('legalActions(all)', () => {
                const toMove = gs.currentTurn;
                for (const p of gs.pieces) {
                    if (alive(p) && p.team === toMove) U.getValidMoves(p, gs);
                }
            });
        }

        if (ABILITY_TARGETS && isMeasuring && !gs.gameOver) {
            timed('abilityTargets', () => {
                const toMove = gs.currentTurn;
                for (const p of gs.pieces) {
                    if (!alive(p) || p.team !== toMove) continue;
                    const ab = p.ability;
                    if (!ab?.key || (ab.cooldown || 0) > 0) continue;
                    if (typeof ab.getValidTargets === 'function') {
                        try { ab.getValidTargets(p, gs); } catch { /* ignore */ }
                    }
                }
            });
        }

        if (isMeasuring) {
            const dt = now() - t0;
            const ph = turn < 20 ? phase.early : turn < 60 ? phase.mid : phase.late;
            ph.ms += dt; ph.n++;
            stats.turns++;
        }
        turn++;
    }
    isMeasuring = true;
    if (gs.gameOver) stats.gamesEnded++;
}

const totalMs = Object.values(phase).reduce((a, p) => a + p.ms, 0);
const fmt = (n, d = 3) => n.toFixed(d);
if (JSON_OUT) {
    console.log(JSON.stringify({ node: process.version, stats, phase, buckets, msPerTurn: totalMs / Math.max(1, stats.turns) }));
} else {
    console.log(`\nNode ${process.version} | games=${GAMES} maxTurns=${MAX_TURNS} seed=${SEED} testMode=${TEST_MODE} policy=${POLICY}${START_TURN > 0 ? ` startTurn=${START_TURN} (measured ${MEASURE_TURNS}t)` : ''}${VERIFY ? ' | VERIFY ON (timings inflated)' : ''}`);
    console.log(`turns played: ${stats.turns} | games reaching game-over: ${stats.gamesEnded}/${stats.games}`);
    const attempts = stats.moveOk + stats.moveFail;
    console.log(`action success: moves ${stats.moveOk}/${attempts} (${fmt(100 * stats.moveOk / Math.max(1, attempts), 1)}%), attacks ${stats.attackOk}, abilities ${stats.abilityOk} ok / ${stats.abilityFail} failed / ${stats.abilityReadyNotTried} ready but not tried, no-action turns ${stats.noAction}, errors ${stats.errors}`);
    if (attempts && stats.moveOk / attempts < 0.5) console.log('WARNING: most moves failed - results may not represent real play.');
    console.log(`\nms per turn  -> overall ${fmt(totalMs / Math.max(1, stats.turns))} | turns/sec ${fmt(1000 * stats.turns / totalMs, 0)}`);
    for (const [k, p] of Object.entries(phase)) if (p.n) console.log(`  ${k.padEnd(6)} (${k === 'early' ? 'turns 1-20' : k === 'mid' ? 'turns 21-60' : 'turns 61+'}): ${fmt(p.ms / p.n)} ms/turn over ${p.n} turns`);
    console.log('\nper-operation (avg µs, calls):');
    for (const [k, b] of Object.entries(buckets).sort((a, b) => b[1].ms - a[1].ms)) {
        console.log(`  ${k.padEnd(14)} ${fmt(1000 * b.ms / b.n, 1).padStart(10)} µs  x${b.n}  (${fmt(100 * b.ms / totalMs, 1)}% of turn time)`);
    }
    if (VERIFY) console.log(`\nterritory mismatches (lazy vs forced): ${stats.verifyMismatch}`);
    if (VERIFY_MOVES) {
        console.log(`\nmove cache mismatches (cached vs uncached): ${stats.verifyMoveMismatch}`);
        for (const s of moveMismatchSamples) {
            console.log(`  - ${s.key} at (${s.pos}): onlyCached=[${s.onlyCached.join(' ')}] onlyUncached=[${s.onlyUncached.join(' ')}]`);
        }
    }
    if (U.moveCacheStats) {
        const mc = U.moveCacheStats;
        const total = mc.hits + mc.misses;
        console.log(`\nmove cache stats: ${mc.hits} hits / ${mc.misses} misses (${total ? fmt(100 * mc.hits / total, 1) : '0.0'}% hit rate), globalSigClears=${mc.globalSigClears}`);
        console.log(`  miss reasons: noEntry=${mc.reasonNoEntry} posOrRadius=${mc.reasonPosOrRadiusChanged} localBox=${mc.reasonLocalBoxChanged} flags=${mc.reasonFlagsChanged} fractional=${mc.reasonFractional} bypass=${mc.reasonBypass}`);
    }
    if (errSamples.size) { console.log('\nerror samples:');[...errSamples].slice(0, 8).forEach((e) => console.log('  ' + e)); }
}