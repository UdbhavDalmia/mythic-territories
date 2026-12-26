import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveAiMode,
  resolveEffectiveAiLevel,
  createAiFallbackTracker,
  sanitizeAiGameLogEntry,
  readAiGameLog,
  appendAiGameLog,
  exportAiGameLogJson,
  buildMoveReport
} from '../../client/src/services/aiTelemetry.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); }
  };
}

describe('AI release safety (aiTelemetry.js)', () => {
  it('resolves kill-switch modes and falls back to full for invalid values', () => {
    assert.equal(resolveAiMode('off'), 'off');
    assert.equal(resolveAiMode('EASY'), 'easy');
    assert.equal(resolveAiMode(' full '), 'full');
    assert.equal(resolveAiMode('bogus'), 'full');
    assert.equal(resolveAiMode(undefined), 'full');
  });

  it('enforces kill-switch and fallback overrides on effective AI level', () => {
    assert.equal(resolveEffectiveAiLevel('hard', { mode: 'off' }), null);
    assert.equal(resolveEffectiveAiLevel('hard', { mode: 'easy' }), 'easy');
    assert.equal(resolveEffectiveAiLevel('hard', { mode: 'full', fallenBack: true }), 'easy');
    assert.equal(resolveEffectiveAiLevel('hard', { mode: 'full', fallenBack: false }), 'hard');
    assert.equal(resolveEffectiveAiLevel('invalid', { mode: 'full' }), 'normal');
  });

  it('triggers fallback to easy only after 3 moves exceed 2x time cap, and resets cleanly', () => {
    const tracker = createAiFallbackTracker({ threshold: 3, multiplier: 2 });
    assert.equal(tracker.recordMove(1900, 1000).triggeredFallback, false);
    assert.equal(tracker.recordMove(2000, 1000).triggeredFallback, false); // exact 2x is not > 2x
    assert.equal(tracker.recordMove(2100, 1000).triggeredFallback, false);
    assert.equal(tracker.getSlowCount(), 1);
    assert.equal(tracker.recordMove(2500, 1000).triggeredFallback, false);
    assert.equal(tracker.getSlowCount(), 2);
    assert.equal(tracker.isFallbackActive(), false);
    assert.equal(tracker.recordMove(3000, 1000).triggeredFallback, true);
    assert.equal(tracker.isFallbackActive(), true);
    assert.equal(tracker.getSlowestMs(), 3000);

    tracker.reset();
    assert.equal(tracker.isFallbackActive(), false);
    assert.equal(tracker.getSlowCount(), 0);
    assert.equal(tracker.getSlowestMs(), 0);
  });

  it('stores sanitized no-PII game logs with ring-buffer capping and JSON export', () => {
    const storage = createMemoryStorage();
    const clean = sanitizeAiGameLogEntry({
      level: 'hard',
      personality: 'aggressor',
      side: 'ash',
      result: 'win',
      plies: 42,
      slowestMs: 912.4,
      workerErrors: 1,
      fallbacks: 0,
      email: 'should-not-persist@example.com',
      uid: 'secret-uid'
    });
    assert.equal('email' in clean, false);
    assert.equal('uid' in clean, false);
    assert.equal(clean.slowestMs, 912);

    for (let i = 0; i < 105; i++) {
      appendAiGameLog({ level: 'normal', plies: i, result: 'draw' }, storage);
    }
    const entries = readAiGameLog(storage);
    assert.equal(entries.length, 100);
    assert.equal(entries[0].plies, 5);
    assert.equal(entries[99].plies, 104);

    const parsed = JSON.parse(exportAiGameLogJson(storage));
    assert.equal(parsed.length, 100);
  });

  it('builds reproducible offline move reports with seed, actions, and compact pieces', () => {
    const report = buildMoveReport({
      seed: 12345,
      actions: [{ type: 'MOVE', data: { pieceId: 1, r: 2, c: 3 } }],
      gameState: {
        turnCount: 4,
        currentTurn: 'ash',
        pieces: [{ id: 1, key: 'snowFrostLord', team: 'snow', row: 0, col: 4, currentHp: 8, isVeteran: false, image: {} }]
      },
      meta: { level: 'normal', personality: 'balanced', fallbackActive: false }
    });
    assert.equal(report.seed, 12345);
    assert.equal(report.actionCount, 1);
    assert.equal(report.turnCount, 4);
    assert.equal(report.currentTurn, 'ash');
    assert.equal(report.pieces.length, 1);
    assert.equal('image' in report.pieces[0], false);
  });
});
