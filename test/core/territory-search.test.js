import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { syncTerritorySetsDirect } from '../../shared/voronoi.js';
import * as Logic from '../../shared/logic.js';
import { cloneForSearch, applyAction, legalActions } from '../../shared/ai/engine.js';

describe('Search-mode territory exactness', () => {
  it('matches a full recalculation after moves, changed influence and branch switches', () => {
    const gs = cloneForSearch(Logic.initGame({ quiet: true }));
    const piece = gs.pieces[0];
    syncTerritorySetsDirect(gs);
    for (const update of [
      () => { gs.snowTerritory.clear(); gs.ashTerritory.add('99,99'); },
      () => { piece.col += 0.25; },
      () => { piece.strength += 1; },
      () => { piece.control += 0.5; },
      () => { piece.row = 4; piece.col = 4; },
      () => { piece.isVeteran = true; },
      () => { piece.row += 0.5; gs.pieces[1].col += 0.5; },
      () => { for (const p of gs.pieces.slice(0, 4)) p.row += 0.25; },
      () => { gs.pieces.reverse(); },
      () => { piece.currentHp = 0; },
      () => { piece.currentHp = 1; }
    ]) {
      update();
      syncTerritorySetsDirect(gs);
      const actual = [[...gs.snowTerritory], [...gs.ashTerritory]];
      // A different site count forces the next board to rebuild all claims.
      syncTerritorySetsDirect({ pieces: [] });
      syncTerritorySetsDirect(gs);
      assert.deepEqual(actual, [[...gs.snowTerritory], [...gs.ashTerritory]]);
    }
  });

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
    assert.deepEqual(gsSearch.snowTerritory, gsExact.snowTerritory);
    assert.deepEqual(gsSearch.ashTerritory, gsExact.ashTerritory);
  });
});
