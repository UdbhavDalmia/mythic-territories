// Predict a unit and action type only. Coordinates and move sequences are never stored.
export function replyToken(action) {
  const id = action?.data?.pieceId;
  if (!Number.isInteger(id) || !['MOVE', 'ABILITY'].includes(action.type)) return null;
  return action.type[0] + id;
}

function observeTurn(history, previous, type, data, opponent) {
  const actor = previous.currentTurn;
  const action = type === 'HANDLE_CLICK'
    ? { type: 'ABILITY', data: { pieceId: previous.abilityContext?.piece?.id } }
    : { type, data };
  const same = history?.opponent === opponent;
  const tok = actor === opponent ? replyToken(action) : null;
  const recent = same ? history.recent.slice(tok !== null ? -11 : -12) : [];
  if (tok !== null) recent.push(tok);
  return {
    opponent, recent,
    first: same && history.first ? history.first : actor,
    ply: Math.min(8, (same ? history.ply : 0) + 1)
  };
}

// A search-local factor for the opponent's first response only. No changes
// to legal moves, tactical filtering, backed-up evaluations or cached priors.
export function replyFactors(counts, history, format, side, preceding) {
  const label = replyToken(preceding);
  const row = history.ply < 7 && label
    ? counts[[format, history.first || side, history.ply + 1, history.opponent, label].join('/')]
    : null;
  const boosts = new Map();
  if (row) {
    const total = Object.values(row).reduce((a,b) => a+b, 0);
    for (const [key, n] of Object.entries(row)) boosts.set(key, 0.2 * n / (total + 12));
  }
  const recent = history.recent;
  if (recent.length >= 3) {
    let weight = 0.035;
    for (let i = recent.length - 1; i >= 0; i--, weight *= 0.8) {
      const key = recent[i];
      if (key) boosts.set(key, Math.min(0.24, (boosts.get(key) || 0) + weight));
    }
  }
  return boosts;
}

export function createReplyHistory() {
  let history;
  return {
    reset(opponent, resumed = false) {
      history = { opponent, ply: resumed ? 8 : 0, recent: [] };
    },
    snapshot(opponent) {
      return history?.opponent === opponent ? history : { opponent, ply: 0, recent: [] };
    },
    record(previous, type, data, opponent) {
      history = observeTurn(history, previous, type, data, opponent);
    }
  };
}
