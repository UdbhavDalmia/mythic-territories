// Single-process diagnostic. Run with node --import ./test/helpers/registerHooks.js sim/check_hard_balance.mjs
import assert from 'node:assert/strict';
import { ABILITIES } from '../shared/constants.js';
import { initGame, isTargetValid } from '../shared/logic.js';
import { chooseAction } from '../shared/ai/bot.js';
import { legalActions, applyAction, isTerminal } from '../shared/ai/engine.js';
import { actionSig } from '../shared/ai/candidates.js';
import { positionalKey } from '../shared/ai/helpers.js';
import { computeTeamHp, pillarTracker } from './strength_run.mjs';

// Override targeting only in this diagnostic process. Preserve enemy hits,
// empty-tile walls, original enumeration order, range and line of sight.
function withoutAllyTargets(piece, gs) {
  const ab = ABILITIES.ObsidianPillar;
  const targets = [];
  const range = ab.range;
  for (let r = Math.max(0, Math.floor(piece.row - range)); r <= Math.min(9, Math.ceil(piece.row + range)); r++) {
    for (let c = Math.max(0, Math.floor(piece.col - range)); c <= Math.min(9, Math.ceil(piece.col + range)); c++) {
      if ((r - piece.row) ** 2 + (c - piece.col) ** 2 > (range + 0.75) ** 2) continue;
      const target = gs.pieces.find(p => p && Math.hypot(p.row - r, p.col - c) < 0.7);
      if (target?.team !== piece.team && isTargetValid(piece, { r, c }, ab, gs)) targets.push({ r, c });
    }
  }
  return targets;
}

function game(first, budget, shieldEnabled) {
  const gs = initGame({ quiet: true, testMode: false });
  gs.currentTurn = first;
  gs.gameStarted = true;
  const start = computeTeamHp(gs).total;
  const history = [];
  const tracker = pillarTracker();
  const seen = new Set();
  const below25 = {};
  let lastChange = 0, repeats = 0, previous = start, pillar = 0;
  const opening = [];
  while (history.length < 500 && !isTerminal(gs).over) {
    const out = chooseAction(gs, { level: 'hard', maxIterations: budget, seed: 42000 * 10007 + history.length, history: history.slice(-24) });
    const action = out.action;
    assert.ok(!out.info.note.startsWith('error'), out.info.note);
    assert.ok(legalActions(gs).some(a => actionSig(a) === actionSig(action)));
    if (opening.length < 6) opening.push(actionSig(action));
    if (action.data?.abilityKey === 'ObsidianPillar') pillar++;
    applyAction(gs, action, { beforeSwitchTurn: tracker.observe });
    tracker.observe(gs);
    const key = positionalKey(gs);
    history.push(key);
    if (seen.has(key)) repeats++;
    seen.add(key);
    const hp = computeTeamHp(gs).total;
    for (const side of ['snow', 'ash']) {
      if (hp[side] < start[side] / 4) below25[side] ??= history.length;
      if (hp[side] !== previous[side]) lastChange = history.length;
    }
    previous = hp;
  }
  const stats = tracker.summary(gs);
  if (!shieldEnabled) assert.equal(stats.shields, 0);
  return { first, budget, shieldEnabled, winner: isTerminal(gs).winner || 'draw', plies: history.length,
    below25, repeats, quietTail: history.length - lastChange, final: computeTeamHp(gs),
    pillar, ...stats, opening };
}

const budgets = process.argv.slice(2).map(Number);
assert.ok(budgets.every(n => Number.isInteger(n) && n > 0));
const ab = ABILITIES.ObsidianPillar;
assert.ok(!ab.getValidTargets);
for (const budget of budgets.length ? budgets : [64, 128, 256]) {
  for (const first of ['ash', 'snow']) {
    for (const shieldEnabled of [true, false]) {
      try {
        if (!shieldEnabled) ab.getValidTargets = withoutAllyTargets;
        console.log(JSON.stringify(game(first, budget, shieldEnabled)));
      } finally {
        if (!shieldEnabled) delete ab.getValidTargets;
      }
    }
  }
}
