import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '../../shared/logic.js';
import { cloneForSearch, applyAction, legalActions } from '../../shared/ai/engine.js';

describe('E2 search-mode territory exactness', () => {
  it('searchMode produces identical territory sets and counts to exact mode', () => {
    const gsExact = { testMode: false, quiet: true, searchMode: false };
    Logic.initGame(gsExact);
    const gsSearch = cloneForSearch(gsExact);
    gsSearch.searchMode = true;

    const move = legalActions(gsExact).find((a) => a.type === 'MOVE');
    applyAction(gsExact, move);
    applyAction(gsSearch, move);

    Logic.updateVoronoiState(gsExact, true);
    Logic.updateVoronoiState(gsSearch, false);

    assert.equal(gsSearch._estSnowCount, undefined);
    assert.equal(gsSearch._estAshCount, undefined);
    assert.equal(gsSearch.snowTerritory.size, gsExact.snowTerritory.size);
    assert.equal(gsSearch.ashTerritory.size, gsExact.ashTerritory.size);
  });
});
