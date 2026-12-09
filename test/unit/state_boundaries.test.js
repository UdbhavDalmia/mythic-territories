import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createBaseGameState } from '../helpers/fixtureState.js';

const root = process.cwd();
const cloneModule = await import(path.resolve(root, 'client/src/utils/gameStateClone.js'));
const serverState = await import(path.resolve(root, 'server/gameState.js'));

describe('State boundary: client cloning', () => {
  test('formatTime handles defaults, boundaries, and long durations', () => {
    assert.equal(cloneModule.formatTime(), '10:00');
    assert.equal(cloneModule.formatTime(null), '10:00');
    assert.equal(cloneModule.formatTime(0), '0:00');
    assert.equal(cloneModule.formatTime(9), '0:09');
    assert.equal(cloneModule.formatTime(60), '1:00');
    assert.equal(cloneModule.formatTime(3661), '61:01');
  });

  test('cloneGameState returns null for absent state', () => {
    assert.equal(cloneModule.cloneGameState(null), null);
    assert.equal(cloneModule.cloneGameState(undefined), null);
  });

  test('deeply clones arrays and ordinary objects without mutation bleed', () => {
    const original = { nested: { list: [{ hp: 5 }] } };
    const cloned = cloneModule.cloneGameState(original);
    cloned.nested.list[0].hp = 1;
    assert.equal(original.nested.list[0].hp, 5);
    assert.notEqual(cloned.nested, original.nested);
  });

  test('preserves cycles and shared references', () => {
    const shared = { value: 2 };
    const original = { first: shared, second: shared };
    original.self = original;
    const cloned = cloneModule.cloneGameState(original);
    assert.equal(cloned.self, cloned);
    assert.equal(cloned.first, cloned.second);
    assert.notEqual(cloned.first, shared);
  });

  test('clones Date, Set, and Map values recursively', () => {
    const key = { id: 1 };
    const value = { hp: 4 };
    const original = {
      date: new Date('2025-01-02T03:04:05Z'),
      set: new Set([value]),
      map: new Map([[key, value]])
    };
    const cloned = cloneModule.cloneGameState(original);
    assert.equal(cloned.date.getTime(), original.date.getTime());
    assert.notEqual(cloned.date, original.date);
    assert.ok(cloned.set instanceof Set);
    assert.ok(cloned.map instanceof Map);
    assert.notEqual([...cloned.set][0], value);
    assert.notEqual([...cloned.map.keys()][0], key);
  });

  test('preserves prototypes, symbol keys, and property descriptors', () => {
    const symbol = Symbol('secret');
    const proto = { kind: 'state' };
    const original = Object.create(proto);
    Object.defineProperty(original, 'hidden', { value: { score: 8 }, enumerable: false });
    original[symbol] = { active: true };
    const cloned = cloneModule.cloneGameState(original);
    assert.equal(Object.getPrototypeOf(cloned), proto);
    assert.equal(Object.getOwnPropertyDescriptor(cloned, 'hidden').enumerable, false);
    assert.notEqual(cloned.hidden, original.hidden);
    assert.deepEqual(cloned[symbol], { active: true });
  });

  test('keeps immutable browser image dictionaries by identity', () => {
    const images = { frost: {} };
    const boardImgs = { background: {} };
    const cloned = cloneModule.cloneGameState({ images, boardImgs, nested: {} });
    assert.equal(cloned.images, images);
    assert.equal(cloned.boardImgs, boardImgs);
  });
});

describe('State boundary: trusted server serialization', () => {
  test('serializeGameState returns null for absent state', () => {
    assert.equal(serverState.serializeGameState(null), null);
  });

  test('strips display-only piece and ability text', () => {
    const state = createBaseGameState();
    state.pieces[0].description = 'large payload';
    state.pieces[0].lore = 'secret lore';
    state.pieces[0].ability = { key: 'Test', description: 'large ability payload', uses: 1 };
    const parsed = JSON.parse(serverState.serializeGameState(state));
    assert.equal(parsed.pieces[0].description, undefined);
    assert.equal(parsed.pieces[0].lore, undefined);
    assert.equal(parsed.pieces[0].ability.description, undefined);
    assert.equal(parsed.pieces[0].ability.uses, 1);
  });

  test('retains only the newest twenty events', () => {
    const state = createBaseGameState();
    state.events = Array.from({ length: 30 }, (_, id) => ({ id }));
    const parsed = JSON.parse(serverState.serializeGameState(state));
    assert.equal(parsed.events.length, 20);
    assert.equal(parsed.events[0].id, 10);
    assert.equal(parsed.events.at(-1).id, 29);
  });

  test('serializes Sets and selected piece references safely', () => {
    const state = createBaseGameState();
    state.snowTerritory = new Set(['0,0', '1,1']);
    state.ashTerritory = new Set(['9,9']);
    state.selectedPiece = state.pieces[0];
    const parsed = JSON.parse(serverState.serializeGameState(state));
    assert.deepEqual(parsed.snowTerritory, ['0,0', '1,1']);
    assert.deepEqual(parsed.ashTerritory, ['9,9']);
    assert.deepEqual(parsed.selectedPiece, { id: state.pieces[0].id });
  });

  test('removes cyclic object references from relationship arrays', () => {
    const state = createBaseGameState();
    const piece = state.pieces[0];
    state.shields = [{ pieceId: piece.id, piece, hp: 2 }];
    state.temporaryBoosts = [{ pieceId: piece.id, piece, amount: 3 }];
    state.debuffs = [{ pieceId: piece.id, piece, amount: -1 }];
    state.markedPieces = [{ targetId: piece.id, target: piece }];
    const parsed = JSON.parse(serverState.serializeGameState(state));
    for (const item of [parsed.shields[0], parsed.temporaryBoosts[0], parsed.debuffs[0]]) {
      assert.equal(item.piece, undefined);
    }
    assert.equal(parsed.markedPieces[0].target, undefined);
  });

  test('normalizes unstable-ground creators including id zero', () => {
    const serialized = serverState.serializeGameState({
      pieces: [{ id: 0 }],
      unstableGrounds: [
        null,
        { row: 1, col: 2, creator: { id: 0 } },
        { row: 2, col: 3, creator: 7 }
      ]
    });
    const parsed = JSON.parse(serialized);
    assert.equal(parsed.unstableGrounds.length, 2);
    assert.equal(parsed.unstableGrounds[0].creator, 0);
    assert.equal(parsed.unstableGrounds[1].creator, 7);
  });

  test('applies defensive defaults to partial state', () => {
    const parsed = serverState.parseGameState({ pieces: [] });
    assert.ok(parsed.snowTerritory instanceof Set);
    assert.ok(parsed.ashTerritory instanceof Set);
    assert.deepEqual(parsed.events, []);
    assert.deepEqual(parsed.territoryCaptureTurn, {});
    assert.deepEqual(parsed.ascensionHolders, {});
    for (const field of ['shields', 'debuffs', 'markedPieces', 'specialTerrains', 'deathMeteors']) {
      assert.deepEqual(parsed[field], []);
    }
  });

  test('rehydrates selected and ability-context piece references', () => {
    const raw = {
      pieces: [{ id: 0, key: 'snowFrostLord' }, { id: 2, key: 'ashAshTyrant' }],
      selectedPiece: { id: 0 },
      abilityContext: { piece: { id: 2 } }
    };
    const parsed = serverState.parseGameState(raw);
    assert.equal(parsed.selectedPiece, parsed.pieces[0]);
    assert.equal(parsed.abilityContext.piece, parsed.pieces[1]);
  });

  test('rehydrates all relationship references to canonical pieces', () => {
    const raw = {
      pieces: [{ id: 0, key: 'snowFrostLord' }],
      shields: [{ pieceId: 0 }],
      temporaryBoosts: [{ pieceId: 0 }],
      debuffs: [{ pieceId: 0 }],
      markedPieces: [{ targetId: 0 }],
      unstableGrounds: [{ creator: 0 }, { creator: { id: 0 } }]
    };
    const parsed = serverState.parseGameState(raw);
    assert.equal(parsed.shields[0].piece, parsed.pieces[0]);
    assert.equal(parsed.temporaryBoosts[0].piece, parsed.pieces[0]);
    assert.equal(parsed.debuffs[0].piece, parsed.pieces[0]);
    assert.equal(parsed.markedPieces[0].target, parsed.pieces[0]);
    assert.equal(parsed.unstableGrounds[0].creator, parsed.pieces[0]);
    assert.equal(parsed.unstableGrounds[1].creator, parsed.pieces[0]);
  });

  test('round-trips mutable gameplay fields without sharing state', () => {
    const original = createBaseGameState();
    original.gameStarted = true;
    original.timers = { snow: 321, ash: 654 };
    original.rngCounter = 19;
    const parsed = serverState.parseGameState(serverState.serializeGameState(original));
    assert.equal(parsed.gameStarted, true);
    assert.deepEqual(parsed.timers, original.timers);
    assert.equal(parsed.rngCounter, 19);
    parsed.pieces[0].currentHp = 0;
    assert.notEqual(original.pieces[0].currentHp, 0);
  });

  test('rejects malformed serialized JSON', () => {
    assert.throws(() => serverState.parseGameState('{not-json'));
  });
});
