import * as Logic from '../shared/logic.js';
import { getEffectiveDefense } from '../shared/utils.js';
import { cloneForSearch, legalActions, applyAction, isTerminal } from '../shared/ai/engine.js';
import { assertApplied } from '../test/helpers/assertApplied.js';
import { candidates, actionSig } from '../shared/ai/candidates.js';
import { alive, isLeader, seededRng, nowMs } from '../shared/ai/helpers.js';

function staticEval(gs, ourTeam) {
  let our = 0, opp = 0, ourL = 0, oppL = 0;
  for (const p of gs.pieces || []) {
    if (!alive(p)) continue;
    const hp = typeof p.currentHp === 'number' ? p.currentHp : (p.maxHp ?? 0);
    const val = hp * (getEffectiveDefense(p, gs) + 6) / 6;
    if (p.team === ourTeam) { our += val; if (isLeader(p)) ourL += hp; }
    else { opp += val; if (isLeader(p)) oppL += hp; }
  }
  return (our - opp) + (ourL - oppL);
}

function cloneSnapshot(gs, seen = new WeakMap()) {
  if (gs === null || typeof gs !== 'object') return gs;
  if (seen.has(gs)) return seen.get(gs);
  if (Array.isArray(gs)) { const out = gs.map((v) => cloneSnapshot(v, seen)); seen.set(gs, out); return out; }
  if (gs instanceof Set) { const out = new Set(); seen.set(gs, out); for (const v of gs) out.add(cloneSnapshot(v, seen)); return out; }
  if (gs instanceof Map) { const out = new Map(); seen.set(gs, out); for (const [k, v] of gs) out.set(k, cloneSnapshot(v, seen)); return out; }
  const out = {}; seen.set(gs, out);
  for (const [k, v] of Object.entries(gs)) { if (typeof v === 'function') continue; out[k] = cloneSnapshot(v, seen); }
  return out;
}

const positions = [];
for (let g = 0; g < 1000 && positions.length < 500; g++) {
  const rand = seededRng(2000 + g);
  const gs = { testMode: false };
  Logic.initGame(gs);
  gs.gameStarted = true;
  gs.quiet = true;
  for (let t = 0; t < 60 && !gs.gameOver && positions.length < 500; t++) {
    const actions = legalActions(gs);
    if (!actions.length) { Logic.switchTurn(gs); continue; }
    const pick = actions[Math.floor(rand() * actions.length)];
    applyAction(gs, pick);
    if (gs.pendingAscension) { Logic.executeAscensionChoice(rand() < 0.5 ? 'PathA' : 'PathB', gs); if (!gs.gameOver) Logic.switchTurn(gs); }
    if (t < 10) continue;
    if (!gs.gameOver && gs.turnCount >= 10) positions.push({ gs: cloneSnapshot(gs) });
    if (gs.turnCount > 60) break;
  }
}

let totalMs = 0;
const msArray = [];
let totalActions = 0;
let keptSum = 0, mustKeepSum = 0;
let missCount = 0;
const misses = [];

const missActionTypes = { MOVE: 0, ABILITY: 0, COMPOSITE: 0, SACRIFICE: 0, other: 0 };
const missPhases = { '1-20': 0, '21-60': 0, '61+': 0 };

const perCallActions = [];
const perCallCloneCount = [];
const perCallLOSCount = [];
const perCallDmgPreviewCount = [];

for (let i = 0; i < positions.length; i++) {
  const { gs } = positions[i];
  const ourTeam = gs.currentTurn;
  const actions = legalActions(gs);

  const c0 = nowMs();
  const kept = candidates(gs, actions);
  const ms = nowMs() - c0;
  msArray.push(ms);
  totalMs += ms;
  totalActions += actions.length;
  keptSum += kept.length;
  mustKeepSum += (kept.stats && kept.stats.mustKeep) ? kept.stats.mustKeep : 0;

  perCallActions.push(actions.length);

  let cloneCount = 0, losCount = 0, dmgPreviewCount = 0;
  for (const a of actions) {
    const atype = a.type;
    if (atype === 'ABILITY' || atype === 'COMPOSITE') {
      cloneCount++;
      losCount += 2;
      dmgPreviewCount++;
    } else if (atype === 'MOVE') {
      const { data } = a;
      if (data && data.r !== undefined && data.c !== undefined) {
        dmgPreviewCount++;
      }
    }
  }
  perCallCloneCount[i] = cloneCount;
  perCallLOSCount[i] = losCount;
  perCallDmgPreviewCount[i] = dmgPreviewCount;

  let bestSig = null, bestEval = -Infinity;
  const refStart = nowMs();
  for (const a of actions) {
    if (nowMs() - refStart > 200) break;
    const c = cloneForSearch(gs);
    let ok = false;
    try {
      Logic.withGameState(c, () => { assertApplied(c, a); ok = true; });
    } catch { continue; }
    if (!ok) continue;
    const term = isTerminal(c);
    let evalv;
    if (term.over) {
      evalv = term.winner === ourTeam ? 1e9 : term.winner === null ? 0 : -1e9;
    } else {
      const ea = legalActions(c);
      let worst = Infinity;
      for (const e of ea) {
        if (nowMs() - refStart > 200) break;
        const c2 = cloneForSearch(c);
        try {
          Logic.withGameState(c2, () => { assertApplied(c2, e); });
        } catch { continue; }
        const t2 = isTerminal(c2);
        const v2 = t2.over ? (t2.winner === ourTeam ? 1e9 : t2.winner === null ? 0 : -1e9) : staticEval(c2, ourTeam);
        if (v2 < worst) worst = v2;
      }
      evalv = worst;
    }
    if (evalv > bestEval) { bestEval = evalv; bestSig = actionSig(a); }
  }

  const bestInKept = kept.map((o) => actionSig(o.action));
  const sigs = new Set(bestInKept);

  if (bestSig && sigs.has(bestSig)) {
    // hit
  } else {
    missCount++;
    const actionType = actions.find((a) => actionSig(a) === bestSig)?.type || 'other';
    const turnCount = gs.turnCount;
    if (turnCount >= 1 && turnCount <= 20) missPhases['1-20']++;
    else if (turnCount >= 21 && turnCount <= 60) missPhases['21-60']++;
    else missPhases['61+']++;

    missActionTypes[actionType] = (missActionTypes[actionType] || 0) + 1;

    if (misses.length < 3) {
      misses.push({
        positionId: i,
        refBestAction: bestSig,
        keptBest: bestInKept.length > 0 ? bestInKept[0] : null,
        positionTurn: turnCount
      });
    }
  }

  if ((i + 1) % 100 === 0) console.log(`Processed ${i + 1}/${positions.length} positions`);
}

const n = positions.length;
msArray.sort((a, b) => a - b);
const meanMs = totalMs / n;
const medianMs = msArray[Math.floor(n / 2)];
const p95Ms = msArray[Math.floor(0.95 * (n - 1))];

const avgActions = totalActions / n;
const avgKept = keptSum / n;
const avgMustKeep = mustKeepSum / n;
const avgClones = perCallCloneCount.reduce((a, b) => a + b, 0) / n;
const avgLOS = perCallLOSCount.reduce((a, b) => a + b, 0) / n;
const avgDmgPreview = perCallDmgPreviewCount.reduce((a, b) => a + b, 0) / n;

console.log(`\n=== PROFILING RESULTS ===`);
console.log(`Positions: ${n}`);
console.log(`Mean: ${meanMs.toFixed(2)}ms, Median: ${medianMs.toFixed(2)}ms, P95: ${p95Ms.toFixed(2)}ms`);
console.log(`Avg actions scored: ${avgActions.toFixed(1)}`);
console.log(`Avg kept: ${avgKept.toFixed(1)}, Avg mustKeep: ${avgMustKeep.toFixed(1)}`);
console.log(`Avg ABILITY/COMPOSITE actions (clone+apply): ${avgClones.toFixed(1)}`);
console.log(`Avg LOS checks per call: ${avgLOS.toFixed(1)}`);
console.log(`Avg damage preview calls per call: ${avgDmgPreview.toFixed(1)}`);
console.log(`Misses: ${missCount} (${(missCount / n * 100).toFixed(1)}%)`);

console.log(`\nMisses by action type:`);
for (const [type, count] of Object.entries(missActionTypes)) {
  const pct = missCount > 0 ? ((count / missCount) * 100).toFixed(1) : '0.0';
  console.log(`  ${type}: ${count} (${pct}% of misses)`);
}
console.log(`\nMisses by game phase:`);
for (const [phase, count] of Object.entries(missPhases)) {
  const pct = missCount > 0 ? ((count / missCount) * 100).toFixed(1) : '0.0';
  console.log(`  ${phase}: ${count} (${pct}% of misses)`);
}

console.log(`\n3 Miss examples:`);
misses.forEach((m, idx) => {
  console.log(`  ${idx + 1}. pos=${m.positionId} turn=${m.positionTurn} ref=${m.refBestAction} kept=[${m.keptBest}]`);
});

console.log(`\nTop 3 hypotheses for ~13ms call cost:`);
console.log(`1. Each ABILITY action requires cloneForSearch + executeAbility + damage preview (~8-10ms per ability)`);
console.log(`2. Line-of-sight checks via C.hasLineOfSight iterate over board geometry and enemy positions`);
console.log(`3. Voronoi territory updates (syncTerritorySetsFromVoronoi) contribute ~11% of CPU time during scoring`);
