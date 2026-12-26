// bench/golden_trace.mjs
// Deterministic golden-trace generator for rules-engine parity checks.
//
// Plays seeds 1..30 (50 turns each by default) using a FIXED canonical action choice:
//   - Sort all legal moves for the side to move by (piece.id, row, col).
//   - Pick index (seed * 31 + turn) % moves.length.
//   - After every turn, record a SHA-256 hash of every living piece's sorted
//     legal moves and (id, row, col, hp, def, agi).
//
// Usage:
//   node --import ./test/helpers/registerHooks.js bench/golden_trace.mjs --out=trace.json
//   node --import ./test/helpers/registerHooks.js bench/golden_trace.mjs --seeds=30 --turns=50 --seed=1 --dumpTurn=5 --out=trace.json

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const L = await import('../shared/logic.js');
const U = await import('../shared/utils.js');

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v === undefined ? true : v];
  })
);

const SEED_START = args.seed !== undefined ? Number(args.seed) : 1;
const SEED_END = args.seed !== undefined ? Number(args.seed) : Number(args.seeds ?? 30);
const MAX_TURNS = Number(args.turns ?? 50);
const OUT_FILE = typeof args.out === 'string' ? args.out : null;
const DUMP_TURN = args.dumpTurn !== undefined ? Number(args.dumpTurn) : null;
const TEST_MODE = args.testMode === 'true' || args.testMode === true;

const alive = (p) => p && (p.currentHp === undefined || p.currentHp > 0);
const numStr = (n) => (typeof n === 'number' ? Number(n.toFixed(6)).toString() : String(n ?? ''));

function canonicalMovesForPiece(piece, gs) {
  const raw = U.getValidMoves(piece, gs) || [];
  const seen = new Set();
  const out = [];
  for (const m of raw) {
    const r = m.row ?? m.r;
    const c = m.col ?? m.c;
    const k = `${r},${c}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ row: r, col: c });
  }
  out.sort((a, b) => (a.row - b.row) || (a.col - b.col));
  return out;
}

function snapshotState(gs) {
  const pieces = (gs.pieces || [])
    .filter(alive)
    .slice()
    .sort((a, b) => (a.id - b.id));

  const pieceEntries = pieces.map((p) => {
    const moves = canonicalMovesForPiece(p, gs);
    return {
      id: p.id,
      key: p.key,
      team: p.team,
      row: numStr(p.row),
      col: numStr(p.col),
      hp: numStr(p.currentHp),
      def: numStr(p.def),
      agi: numStr(p.agility),
      moves: moves.map((m) => `${m.row},${m.col}`),
    };
  });

  const payload = pieceEntries
    .map((e) => `${e.id}:${e.row},${e.col},${e.hp},${e.def},${e.agi}[${e.moves.join(';')}]`)
    .join('|');
  const hash = crypto.createHash('sha256').update(payload).digest('hex').slice(0, 16);
  return { hash, pieceEntries };
}

function tryCanonicalAbility(gs, piece, seed, turn) {
  const key = piece.ability?.key;
  if (!key || (piece.ability.cooldown || 0) > 0) return false;
  try {
    L.selectPiece(piece, gs);
    const immediate = L.activateAbility(piece, key, gs);
    if (immediate) return true;
    const st = gs.currentState;
    const targeting = st === L.GameState.ABILITY_TARGETING || String(st).startsWith('WALL_PLACEMENT');
    if (!targeting) {
      L.deselectPiece?.(gs);
      L.setCurrentState(L.GameState.AWAITING_PIECE_SELECTION, gs);
      return false;
    }
    const targets = [];
    if (typeof piece.ability.getValidTargets === 'function') {
      try {
        for (const t of piece.ability.getValidTargets(piece, gs) || []) {
          const r = t.r ?? t.row;
          const c = t.c ?? t.col;
          if (r !== null && r !== undefined && c !== null && c !== undefined) targets.push({ r, c });
        }
      } catch { /* ignore */ }
    }
    if (targets.length === 0) {
      for (const p of (gs.pieces || []).filter(alive)) {
        targets.push({ r: Math.round(p.row), c: Math.round(p.col) });
      }
    }
    targets.sort((a, b) => (a.r - b.r) || (a.c - b.c));
    if (targets.length > 0) {
      const idx = (seed * 31 + turn) % targets.length;
      const t = targets[idx];
      L.handleAbilityClick(t.r, t.c, gs);
      if ((piece.ability.cooldown || 0) > 0) return true;
    }
  } catch { /* ignore */ }
  try { L.deselectPiece?.(gs); } catch { /* ignore */ }
  try { L.setCurrentState(L.GameState.AWAITING_PIECE_SELECTION, gs); } catch { /* ignore */ }
  return false;
}

const results = {};

for (let seed = SEED_START; seed <= SEED_END; seed++) {
  const gs = { testMode: TEST_MODE };
  L.initGame(gs);
  gs.gameStarted = true;
  const hashes = [];

  for (let turn = 0; turn < MAX_TURNS && !gs.gameOver; turn++) {
    const side = gs.currentTurn;
    const mine = (gs.pieces || [])
      .filter((p) => alive(p) && p.team === side)
      .sort((a, b) => a.id - b.id);

    const allMoves = [];
    for (const p of mine) {
      for (const m of canonicalMovesForPiece(p, gs)) {
        allMoves.push({ piece: p, row: m.row, col: m.col });
      }
    }

    let acted = false;
    // Deterministically try an ability every 5th turn using the same index rule
    if ((seed * 31 + turn) % 5 === 0 && mine.length > 0) {
      const abPiece = mine[(seed * 31 + turn) % mine.length];
      acted = tryCanonicalAbility(gs, abPiece, seed, turn);
    }

    if (!acted && allMoves.length > 0) {
      const pick = allMoves[(seed * 31 + turn) % allMoves.length];
      try {
        L.selectPiece(pick.piece, gs);
        acted = Boolean(L.movePiece(pick.piece, pick.row, pick.col, false, gs));
      } catch {
        acted = false;
      }
      if (!acted) {
        try { L.deselectPiece?.(gs); } catch { /* ignore */ }
        try { L.setCurrentState(L.GameState.AWAITING_PIECE_SELECTION, gs); } catch { /* ignore */ }
      }
    }

    if (gs.pendingAscension) {
      try { L.executeAscensionChoice('PathA', gs); } catch { /* ignore */ }
    }
    if (gs.currentState && gs.currentState !== L.GameState.AWAITING_PIECE_SELECTION && !gs.gameOver) {
      try { L.setCurrentState(L.GameState.AWAITING_PIECE_SELECTION, gs); } catch { /* ignore */ }
    }
    if (!gs.gameOver) {
      try { L.switchTurn(gs); } catch { /* ignore */ }
    }

    const snap = snapshotState(gs);
    hashes.push(snap.hash);
    if (DUMP_TURN !== null && turn === DUMP_TURN) {
      console.log(JSON.stringify({ seed, turn, hash: snap.hash, pieces: snap.pieceEntries }, null, 2));
    }
  }

  results[String(seed)] = hashes;
}

if (OUT_FILE) {
  fs.mkdirSync(path.dirname(path.resolve(OUT_FILE)), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(results, null, 2) + '\n');
  const totalTurns = Object.values(results).reduce((s, a) => s + a.length, 0);
  console.log(`Wrote ${Object.keys(results).length} seeds (${totalTurns} turns) to ${OUT_FILE}`);
} else if (DUMP_TURN === null) {
  console.log(JSON.stringify(results, null, 2));
}
