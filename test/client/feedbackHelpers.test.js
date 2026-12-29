import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  HELP_PREF_STORAGE_KEY,
  INACTIVITY_HELP_MS,
  getControlHelpEnabled,
  setControlHelpEnabled,
  getLatestResultSummary
} from '../../client/src/services/feedbackHelpers.js';

describe('feedbackHelpers service', () => {
  test('INACTIVITY_HELP_MS matches proposed 12s playable inactivity threshold', () => {
    assert.equal(INACTIVITY_HELP_MS, 12000);
  });

  test('getLatestResultSummary formats compact summary with turn handoff', () => {
    assert.equal(getLatestResultSummary([], 'ash'), null);
    assert.equal(
      getLatestResultSummary([{ turn: 1, text: 'Archer dealt 3 damage' }], 'ash'),
      'Archer dealt 3 damage. Ash to move.'
    );
    assert.equal(
      getLatestResultSummary(['Yeti moved forward.'], 'snow'),
      'Yeti moved forward. Frost to move.'
    );
    assert.equal(
      getLatestResultSummary([{ text: 'Ash to move.' }], 'ash'),
      'Ash to move.'
    );
  });

  test('control help preference persists and handles corrupt storage safely', () => {
    const store = new Map();
    const prev = globalThis.localStorage;
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, v)
    };
    try {
      assert.equal(getControlHelpEnabled(), true);
      assert.equal(setControlHelpEnabled(false), true);
      assert.equal(getControlHelpEnabled(), false);
      assert.equal(setControlHelpEnabled(true), true);
      assert.equal(getControlHelpEnabled(), true);

      store.set(HELP_PREF_STORAGE_KEY, '{not-json');
      assert.equal(getControlHelpEnabled(), true);
    } finally {
      if (prev === undefined) delete globalThis.localStorage;
      else globalThis.localStorage = prev;
    }
  });
});
