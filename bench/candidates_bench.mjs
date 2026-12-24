import * as Logic from '../shared/logic.js';
import * as C from '../shared/constants.js';
import { cloneForSearch, legalActions, applyAction, isTerminal } from '../shared/ai/engine.js';
import { assertApplied } from '../test/helpers/assertApplied.js';
import { candidates, actionSig } from '../shared/ai/candidates.js';

const nowMs = () => Number(process.hrtime.bigint()) / 1e6;
function seededRng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const alive = (p) => p && (typeof p.currentHp !== 'number' || p.currentHp > 0);
function baseState() { const gs = { testMode: false }; Logic.initGame(gs); gs.gameStarted = true; gs.quiet = true; return gs; }
function cloneSnapshot(gs, seen = new WeakMap()) {
  if (gs === null || typeof gs !== 'object') return gs;
  if (seen.has(gs)) return seen.get(gs);
  if (Array.isArray(gs)) { const out = gs.map((v) => cloneSnapshot(v, seen)); seen.set(gs, out); return out; }
  if (gs instanceof Set) { const out = new Set(); seen.set(gs, out); for (const v of gs) out.add(cloneSnapshot(v, seen)); return out; }
  const out = {}; seen.set(gs, out);
  for (const [k, v] of Object.entries(gs)) { if (typeof v === 'function') continue; out[k] = cloneSnapshot(v, seen); }
  return out;
}
function policyAction(gs, rand) {
  const actions = legalActions(gs);
  if (!actions.length) return null;
  const side = gs.currentTurn;
  const enemies = gs.pieces.filter((p) => alive(p) && p.team !== side);
  const attacks = actions.filter((a) => a.type === 'MOVE' && enemies.some((e) => Math.hypot(e.row - (a.data.r ?? 0), e.col - (a.data.c ?? 0)) < 0.7));
  if (attacks.length && rand() < 0.6) return attacks[Math.floor(rand() * attacks.length)];
  const abilities = actions.filter((a) => a.type === 'ABILITY' || a.type === 'COMPOSITE');
  if (abilities.length && rand() < 0.3) return abilities[Math.floor(rand() * abilities.length)];
  const leader = enemies.find((e) => e.key.includes('Lord') || e.key.includes('Tyrant')) || enemies[0];
  const moves = actions.filter((a) => a.type === 'MOVE');
  if (moves.length && leader) { let best = moves[0], bd = Infinity; for (const m of moves) { const d = Math.hypot(leader.row - m.data.r, leader.col - m.data.c); if (d < bd) { bd = d; best = m; } } return best; }
  return actions[Math.floor(rand() * actions.length)];
}

const positions = [];
for (let g = 0; g < 80 && positions.length < 100; g++) {
  const rand = seededRng(1000 + g);
  const gs = baseState();
  for (let t = 0; t < 60 && !gs.gameOver && positions.length < 100; t++) {
    const res = applyAction(gs, policyAction(gs, rand));
    if (gs.pendingAscension) { Logic.executeAscensionChoice(rand() < 0.5 ? 'PathA' : 'PathB', gs); if (!gs.gameOver) Logic.switchTurn(gs); }
    else if (!gs.gameOver && res.turnEnded) { }
    if (t < 6) continue;
    const l = (tm) => (gs.pieces || []).find((p) => alive(p) && p.team === tm && (p.key.includes('Lord') || p.key.includes('Tyrant')));
    if (l('snow') && l('ash') && gs.pieces.filter(alive).length >= 10) positions.push({ seed: 1000 + g, gs: cloneSnapshot(gs) });
  }
}
console.log('positions:', positions.length);
let totalKept = 0, candMs = 0, refMs = 0, hits = 0;
const misses = [];
for (let i = 0; i < positions.length; i++) {
  const { seed, gs } = positions[i];
  const ourTeam = gs.currentTurn;
  const actions = legalActions(gs);
  const c0 = nowMs();
  const kept = candidates(gs, actions);
  candMs += nowMs() - c0;
  totalKept += kept.length;
  const sigs = new Set(kept.map((o) => actionSig(o.action)));

  let bestSig = null, bestEval = -Infinity;
  const start = nowMs();
  for (const a of actions) {
    if (nowMs() - start > 500) break;
    const c = cloneForSearch(gs); let ok = false;
    try { Logic.withGameState(c, () => { assertApplied(c, a); ok = true; }); } catch { continue; }
    if (!ok) continue;
    const term = isTerminal(c);
    let evalv;
    if (term.over) evalv = term.winner === ourTeam ? 1e9 : term.winner === null ? 0 : -1e9;
    else {
      const ea = legalActions(c); let worst = Infinity;
      for (const e of ea) {
        if (nowMs() - start > 500) break;
        const c2 = cloneForSearch(c); try { Logic.withGameState(c2, () => { assertApplied(c2, e); }); } catch { continue; }
        const t2 = isTerminal(c2);
        let v2 = t2.over ? (t2.winner === ourTeam ? 1e9 : t2.winner === null ? 0 : -1e9) : 0;
        for (const p of c2.pieces || []) { if (!alive(p)) continue; const val = C.PIECE_VALUES[p.key] ?? 5; const hf = Math.min(1, p.currentHp / Math.max(p.maxHp ?? 5, 0.1)); v2 += (p.team === ourTeam ? 1 : -1) * (val * 0.6 + hf * 4); }
        if (v2 < worst) worst = v2;
      }
      evalv = worst;
    }
    if (evalv > bestEval) { bestEval = evalv; bestSig = actionSig(a); }
  }
  refMs += nowMs() - start;
  if (bestSig && sigs.has(bestSig)) hits++;
  else misses.push({ seed, ref: bestSig, kept: kept.length, keptSigs: [...sigs].slice(0, 5) });
}
const n = positions.length;
console.log(`\nCANDIDATES BENCHMARK: n=${n} avgKept=${(totalKept / n).toFixed(2)} avgCandMs=${(candMs / n).toFixed(3)} avgRefMs=${(refMs / n).toFixed(3)} hitPct=${(100 * hits / n).toFixed(1)}% misses=${misses.length}`);
for (const m of misses.slice(0, 20)) console.log(`MISS seed=${m.seed} ref=${m.ref} kept=${m.kept} kept=[${m.keptSigs.join(' | ')}]`);
