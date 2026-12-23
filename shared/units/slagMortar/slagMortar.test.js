import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SlagMortarUnit } from './index.js';
import { ASCENSION_CHOICES, PASSIVE_DESCRIPTIONS, PIECE_TYPES, SHAPES } from '../../constants.js';
import { executeAscensionChoice } from '../../ascension.js';
import { getSynergyTier } from '../../utils.js';
import { initGame, movePiece } from '../../logic.js';

describe('Slag Mortar Unit (ashSlagMortar)', () => {
  it('registers with key ashSlagMortar, name Slag Mortar, T2 Vanguard slot, and passive-only kit', () => {
    assert.equal(SlagMortarUnit.key, 'ashSlagMortar');
    assert.equal(SlagMortarUnit.name, 'Slag Mortar');
    assert.equal(getSynergyTier({ key: 'ashSlagMortar' }), 'vanguard');
    assert.equal(PIECE_TYPES.ashSlagMortar.ability, null);
    assert.ok(PASSIVE_DESCRIPTIONS.ashSlagMortar);
    assert.deepEqual(PIECE_TYPES.ashSlagMortar.stats, {
      hp: 7,
      def: 1,
      strength: 2.0,
      range: 3.5,
      agility: 1.2,
      control: 0.5
    });
    assert.ok(SHAPES.topLayout.some(([r, c, k]) => r === 2 && c === 9 && k === 'ashSlagMortar'));
  });

  it('enforces close-range blind spot (<=1.5 tiles) and deals post-impact AoE splash including surviving target', () => {
    const gs = {};
    initGame(gs);
    gs.gameStarted = true;
    gs.currentTurn = 'ash';

    const mortar = gs.pieces.find((p) => p.key === 'ashSlagMortar');
    const ashLeader = gs.pieces.find((p) => p.key === 'ashAshTyrant');
    const snowLeader = gs.pieces.find((p) => p.key === 'snowFrostLord');
    const e1 = gs.pieces.find((p) => p.team === 'snow' && p.key !== 'snowFrostLord');
    const e2 = gs.pieces.find((p) => p.team === 'snow' && p.key !== 'snowFrostLord' && p.id !== e1.id);
    assert.ok(mortar && ashLeader && snowLeader && e1 && e2);

    mortar.row = 3;
    mortar.col = 3;
    e1.row = 3;
    e1.col = 4; // 1.0 tile away -> inside 1.5 blind spot
    e1.currentHp = 7;
    e1.def = 0;

    gs.pieces = [mortar, e1, e2, ashLeader, snowLeader];
    gs.board = Array.from({ length: 10 }, () => Array(10).fill(null));
    gs.board[3][3] = mortar;
    gs.board[3][4] = e1;

    // Blind spot blocks close attack
    assert.equal(movePiece(mortar, 3, 4, false, gs), false);

    // Move target to 3 tiles away with adjacent e2 -> both take splash after impact
    e1.row = 3;
    e1.col = 6;
    e2.row = 4;
    e2.col = 6;
    e2.currentHp = 7;
    e2.def = 0;
    gs.board[3][4] = null;
    gs.board[3][6] = e1;
    gs.board[4][6] = e2;

    movePiece(mortar, 3, 6, false, gs);
    // e1 took 2.0 ranged primary combat damage (no melee momentum) + 0.8 splash -> 4.2 HP
    assert.equal(e1.currentHp, 4.2);
    // e2 took 0.8 splash -> 6.2 HP
    assert.equal(e2.currentHp, 6.2);
  });

  it('executes ShrapnelShells and Siegebreaker ascension paths', () => {
    assert.equal(ASCENSION_CHOICES.ashSlagMortar.A.key, 'ShrapnelShells');
    assert.equal(ASCENSION_CHOICES.ashSlagMortar.B.key, 'Siegebreaker');

    const gsA = {
      pendingAscension: { sacrificedPieceId: 'sm1', sacrificedPieceKey: 'ashSlagMortar', role: 'Brawler', team: 'ash' },
      pieces: [],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsA, 'PathA');
    assert.equal(gsA.factionPassives.ash.ascension.shrapnelShells, true);

    const gsB = {
      pendingAscension: { sacrificedPieceId: 'sm1', sacrificedPieceKey: 'ashSlagMortar', role: 'Brawler', team: 'ash' },
      pieces: [],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsB, 'PathB');
    assert.equal(gsB.factionPassives.ash.ascension.siegebreaker, true);
  });
});
