import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '../../shared/logic.js';
import { legalActions, applyAction } from '../../shared/ai/engine.js';
import { bumpBoardVersion, invalidateStatCache, markVoronoiDirty } from '../../shared/stateCache.js';

function baseState() {
  const gs = { testMode: false };
  Logic.initGame(gs);
  gs.gameStarted = true;
  gs.quiet = true;
  gs.searchMode = true;
  return gs;
}

function boardSig(gs) {
  let s = `${gs.currentTurn}|${gs.pendingAscension ? 1 : 0}|${gs.pendingHitAndRun ? 1 : 0}`;
  for (const p of gs.pieces || []) {
    if (p) s += `;${p.id}:${p.row},${p.col},${p.currentHp}`;
  }
  return s;
}

function isEffective(gs, action) {
  const before = boardSig(gs);
  const res = applyAction(gs, action);
  return boardSig(gs) !== before || Boolean(res.turnEnded || res.ascensionPending || res.gameOver);
}

describe('AI engine action exactness', () => {
  it('filters out empty MOVE crossing a glacialArc wall', () => {
    const gs = baseState();
    gs.currentTurn = 'snow';
    const weaver = gs.pieces.find((p) => p && p.id === 3);
    assert.ok(weaver, 'expected snow piece id=3');
    weaver.row = 7;
    weaver.col = 4;
    gs.glacialWalls = [
      {
        type: 'glacialArc',
        team: 'snow',
        creatorId: 3,
        row: 7,
        col: 5,
        duration: 2,
        points: [
          { row: 6, col: 4 },
          { row: 7, col: 5 },
          { row: 8, col: 6 }
        ]
      }
    ];
    bumpBoardVersion(gs);
    invalidateStatCache(gs);
    markVoronoiDirty(gs);

    const acts = legalActions(gs);
    const crossed = acts.find(
      (a) => a.type === 'MOVE' && a.data.pieceId === 3 && a.data.r === 6 && a.data.c === 5
    );
    assert.equal(crossed, undefined, 'move crossing glacialArc should not be listed as legal');
  });

  it('filters out ashSlagMortar attack within minimum range on fractional coords', () => {
    const gs = baseState();
    gs.currentTurn = 'ash';
    const mortar = Logic.createPiece(4, 4, 'ashSlagMortar', 'ash', gs);
    gs.pieces.push(mortar);
    const enemy = Logic.createPiece(4, 4, 'snowPermafrostRavager', 'snow', gs);
    gs.pieces.push(enemy);
    assert.ok(mortar && enemy);
    mortar.row = 5.12;
    mortar.col = 6.16;
    mortar.isVeteran = false;
    mortar.isVeteranHeavyPayload = false;
    enemy.row = 4;
    enemy.col = 7;
    bumpBoardVersion(gs);
    invalidateStatCache(gs);
    markVoronoiDirty(gs);

    const acts = legalActions(gs);
    const tooClose = acts.filter(
      (a) =>
        a.type === 'MOVE' &&
        a.data.pieceId === mortar.id &&
        Math.hypot(a.data.r - enemy.row, a.data.c - enemy.col) < 0.5
    );
    assert.equal(tooClose.length, 0, 'ashSlagMortar must not have legal attacks within min range <= 1.5');
  });

  it('filters out attack whose 0.7-radius occupyingPiece is blocked by LOS', () => {
    const gs = baseState();
    gs.currentTurn = 'ash';
    const mimic = Logic.createPiece(4, 4, 'ashAshMimic', 'ash', gs);
    gs.pieces.push(mimic);
    const duelist = gs.pieces.find((p) => p && p.key === 'snowIcebladeDuelist');
    const ravager = Logic.createPiece(4, 4, 'snowPermafrostRavager', 'snow', gs);
    gs.pieces.push(ravager);
    assert.ok(mimic && duelist && ravager);
    // Ensure duelist precedes ravager in gs.pieces just like real init order
    const di = gs.pieces.indexOf(duelist);
    const ri = gs.pieces.indexOf(ravager);
    assert.ok(di < ri, 'expected snowIcebladeDuelist before snowPermafrostRavager');
    mimic.row = 6.9;
    mimic.col = 3.64;
    duelist.row = 7;
    duelist.col = 2;
    ravager.row = 6.55;
    ravager.col = 2.61;
    // Clear other pieces out of the way
    for (const p of gs.pieces) {
      if (p && p !== mimic && p !== duelist && p !== ravager && !p.isLeader) {
        p.row = 0;
        p.col = 0;
        p.currentHp = 0;
      }
    }
    bumpBoardVersion(gs);
    invalidateStatCache(gs);
    markVoronoiDirty(gs);

    const acts = legalActions(gs);
    const blocked = acts.find(
      (a) =>
        a.type === 'MOVE' &&
        a.data.pieceId === mimic.id &&
        Math.abs(a.data.r - 6.9) < 0.02 &&
        Math.abs(a.data.c - 2.64) < 0.02
    );
    assert.equal(blocked, undefined, 'move onto ravager blocked by earlier 0.7-radius duelist LOS must be filtered');
  });

  it('has 0 no-op legal actions in seeded approach-vs-random games (n=40)', () => {
    const alive = (p) => p && (typeof p.currentHp !== 'number' || p.currentHp > 0);
    let total = 0;
    let noops = 0;
    for (let seed = 10000; seed < 10040; seed++) {
      let a = seed >>> 0;
      const rand = () => {
        a |= 0; a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const gs = baseState();
      for (let turn = 0; turn < 60 && !gs.gameOver; turn++) {
        const acts = legalActions(gs);
        if (acts.length === 0) break;
        let chosen;
        if (gs.currentTurn === 'snow') {
          const moves = acts.filter((x) => x.type === 'MOVE');
          const enemies = gs.pieces.filter((p) => alive(p) && p.team !== gs.currentTurn);
          if (moves.length > 0 && enemies.length > 0) {
            let best = moves[0];
            let bd = Infinity;
            for (const m of moves) {
              for (const e of enemies) {
                const d = Math.hypot(m.data.r - e.row, m.data.c - e.col);
                if (d < bd) { bd = d; best = m; }
              }
            }
            chosen = best;
          } else {
            chosen = acts[Math.floor(rand() * acts.length)];
          }
        } else {
          chosen = acts[Math.floor(rand() * acts.length)];
        }
        total++;
        if (!isEffective(gs, chosen)) noops++;
      }
    }
    assert.ok(total > 0);
    assert.equal(noops, 0, `expected 0 no-ops, saw ${noops}/${total}`);
  });
});
