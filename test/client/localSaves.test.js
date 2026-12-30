// SECTION: IMPORTS
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { initGame, initGameState } from '../../shared/logic.js';
import {
  LOCAL_SAVES_STORAGE_KEY,
  MAX_LOCAL_MODE_SAVES,
  MAX_LOCAL_SAVES,
  SAVE_IDS,
  SAVE_LIMIT_DISCLAIMER,
  SAVE_SCHEMA_VERSION,
  deleteLocalSave,
  formatRelativeTime,
  getSaveId,
  listLocalSaves,
  loadLocalSave,
  parseSavedGameState,
  saveLocalGame
} from '../../client/src/services/localSaves.js';

// SECTION: STORAGE STUB
function createStorageStub() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
    clear: () => { store.clear(); }
  };
}

function makeFreshGame(format) {
  const gs = {};
  initGameState(gs);
  initGame(gs, format);
  gs.gameStarted = true;
  gs.turnCount = 4;
  gs.currentTurn = 'ash';
  gs.playerTeam = 'snow';
  return gs;
}

// SECTION: TESTS
describe('localSaves service', () => {
  beforeEach(() => {
    globalThis.localStorage = createStorageStub();
  });

  it('keeps independent AI and local slots for Quick and Classic', () => {
    for (const format of ['quick', 'classic9']) {
      const gs = makeFreshGame(format);
      const id = getSaveId({ vsAI: true, format });
      saveLocalGame(id, gs, { mode: 'ai', aiLevel: 'normal' });
      for (let i = 0; i < 3; i++) {
        saveLocalGame(format + i, gs, { mode: 'local', updatedAt: i + 1 });
      }
    }
    assert.equal(listLocalSaves().length, 6);
    for (const format of ['quick', 'classic9']) {
      const saved = loadLocalSave(getSaveId({ vsAI: true, format }));
      assert.equal(parseSavedGameState(saved).battleFormat, format);
      assert.equal(loadLocalSave(format + 0), null);
      assert.ok(loadLocalSave(format + 1));
      assert.ok(loadLocalSave(format + 2));
    }
  });

  it('maps deterministic IDs per AI difficulty and unique IDs for Pass & Play', () => {
    assert.equal(getSaveId({ vsAI: true, aiLevel: 'easy' }), SAVE_IDS.AI_EASY);
    assert.equal(getSaveId({ vsAI: true, aiLevel: 'normal' }), SAVE_IDS.AI_NORMAL);
    assert.equal(getSaveId({ vsAI: true, aiLevel: 'hard' }), SAVE_IDS.AI_HARD);
    assert.equal(getSaveId({ vsAI: false, resumeId: 'active-local-abc' }), 'active-local-abc');
    assert.ok(getSaveId({ vsAI: false }).startsWith(SAVE_IDS.LOCAL_PREFIX));
    assert.ok(SAVE_LIMIT_DISCLAIMER.includes('5 active battles'));
  });

  it('keeps 1 save per AI difficulty and 2 Pass & Play saves (5 total max)', () => {
    const gs = makeFreshGame();

    saveLocalGame(SAVE_IDS.AI_EASY, gs, { mode: 'ai', aiLevel: 'easy', updatedAt: 100 });
    saveLocalGame(SAVE_IDS.AI_NORMAL, gs, { mode: 'ai', aiLevel: 'normal', updatedAt: 200 });
    saveLocalGame(SAVE_IDS.AI_HARD, gs, { mode: 'ai', aiLevel: 'hard', updatedAt: 300 });
    saveLocalGame('active-local-1', gs, { mode: 'local', updatedAt: 400 });
    saveLocalGame('active-local-2', gs, { mode: 'local', updatedAt: 500 });

    const full = listLocalSaves();
    assert.equal(full.length, MAX_LOCAL_SAVES);
    assert.equal(full.filter((s) => s.mode === 'ai').length, 3);
    assert.equal(full.filter((s) => s.mode === 'local').length, MAX_LOCAL_MODE_SAVES);

    // 3rd local save evicts oldest local save without touching AI saves
    saveLocalGame('active-local-3', gs, { mode: 'local', updatedAt: 600 });
    const afterEvict = listLocalSaves();
    assert.equal(afterEvict.length, MAX_LOCAL_SAVES);
    assert.equal(afterEvict.filter((s) => s.mode === 'ai').length, 3);
    assert.deepEqual(
      afterEvict.filter((s) => s.mode === 'local').map((s) => s.id),
      ['active-local-3', 'active-local-2']
    );

    // Updating the same AI difficulty replaces it in place
    gs.turnCount = 12;
    saveLocalGame(SAVE_IDS.AI_HARD, gs, { mode: 'ai', aiLevel: 'hard', updatedAt: 700 });
    assert.equal(listLocalSaves().length, MAX_LOCAL_SAVES);
    assert.equal(loadLocalSave(SAVE_IDS.AI_HARD).turnCount, 12);
  });

  it('rehydrates saved game state cleanly', () => {
    const gsAi = makeFreshGame();
    saveLocalGame(SAVE_IDS.AI_HARD, gsAi, {
      mode: 'ai',
      playerTeam: 'snow',
      aiLevel: 'hard',
      aiPersonality: 'aggressive',
      updatedAt: 5000
    });

    const loaded = loadLocalSave(SAVE_IDS.AI_HARD);
    const rehydrated = parseSavedGameState(loaded);
    assert.ok(rehydrated);
    assert.equal(rehydrated.turnCount, 4);
    assert.equal(rehydrated.currentTurn, 'ash');
    assert.equal(rehydrated.snowTerritory instanceof Set, true);
    assert.equal(rehydrated.ashTerritory instanceof Set, true);
    assert.equal(rehydrated.pieces.length, gsAi.pieces.length);
  });

  it('ignores unstarted or finished games', () => {
    const unstarted = makeFreshGame();
    unstarted.gameStarted = false;
    assert.equal(saveLocalGame(SAVE_IDS.AI_EASY, unstarted, { mode: 'ai', aiLevel: 'easy' }), false);

    const finished = makeFreshGame();
    finished.gameOver = true;
    assert.equal(saveLocalGame('active-local-1', finished, { mode: 'local' }), false);
    assert.equal(listLocalSaves().length, 0);
  });

  it('drops corrupt JSON and mismatched schema versions safely', () => {
    globalThis.localStorage.setItem(LOCAL_SAVES_STORAGE_KEY, '{not-json');
    assert.deepEqual(listLocalSaves(), []);

    globalThis.localStorage.setItem(
      LOCAL_SAVES_STORAGE_KEY,
      JSON.stringify([
        { id: SAVE_IDS.AI_EASY, schemaVersion: SAVE_SCHEMA_VERSION + 1, stateJson: '{}' }
      ])
    );
    assert.deepEqual(listLocalSaves(), []);
  });

  it('deletes saves and formats relative timestamps', () => {
    const gs = makeFreshGame();
    saveLocalGame(SAVE_IDS.AI_NORMAL, gs, { mode: 'ai', aiLevel: 'normal', updatedAt: 1000 });
    assert.equal(deleteLocalSave(SAVE_IDS.AI_NORMAL), true);
    assert.equal(deleteLocalSave(SAVE_IDS.AI_NORMAL), false);
    assert.equal(loadLocalSave(SAVE_IDS.AI_NORMAL), null);

    const now = 1000 * 60 * 60 * 26;
    assert.equal(formatRelativeTime(now - 15_000, now), 'Just now');
    assert.equal(formatRelativeTime(now - 5 * 60_000, now), '5m ago');
    assert.equal(formatRelativeTime(now - 3 * 3_600_000, now), '3h ago');
    assert.equal(formatRelativeTime(now - 24 * 3_600_000, now), '1d ago');
  });
});

describe('unsupported local battles', () => {
  it('keeps archived records out of selection and preserves them across new saves', () => {
    globalThis.localStorage = createStorageStub();
    const archived = { schemaVersion: SAVE_SCHEMA_VERSION, id: 'old', stateJson: '{}' };
    globalThis.localStorage.setItem(LOCAL_SAVES_STORAGE_KEY, JSON.stringify([archived]));
    assert.deepEqual(listLocalSaves(), []);
    assert.equal(loadLocalSave(archived.id), null);
    assert.equal(parseSavedGameState(archived), null);
    assert.ok(saveLocalGame('current', makeFreshGame()));
    const rows = JSON.parse(globalThis.localStorage.getItem(LOCAL_SAVES_STORAGE_KEY));
    assert.deepEqual(rows.find(s => s.id === 'old'), archived);
    assert.deepEqual(listLocalSaves().map(s => s.id), ['current']);
    assert.equal(parseSavedGameState({ ...loadLocalSave('current'), battleFormat: 'quick' }), null);
  });
});
