import { BASE_ROSTERS } from '../registry.js';
// SECTION: IMPORTS
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SlagMortarUnit } from './index.js';
import { ASCENSION_CHOICES, PASSIVE_DESCRIPTIONS, PIECE_TYPES } from '../../constants.js';
import { executeAscensionChoice } from '../../ascension.js';
import { getSynergyTier } from '../../utils.js';
import { createPiece, initGame, movePiece } from '../../logic.js';

// SECTION: REGISTRATION TESTS
describe('Slag Mortar Unit (ashSlagMortar)', () => {
  it('registers with key ashSlagMortar, name Slag Mortar, T2 Vanguard, and passive-only kit', () => {
    assert.equal(SlagMortarUnit.key, 'ashSlagMortar');
    assert.equal(SlagMortarUnit.name, 'Slag Mortar');
    assert.equal(getSynergyTier({ key: 'ashSlagMortar' }), 'vanguard');
    assert.equal(PIECE_TYPES.ashSlagMortar.ability, null);
    assert.ok(PASSIVE_DESCRIPTIONS.ashSlagMortar);
    assert.deepEqual(PIECE_TYPES.ashSlagMortar.stats, {
      hp: 7.5,
      def: 1.5,
      strength: 3,
      range: 3.5,
      agility: 1.2,
      control: 0.6
    });
    assert.ok(BASE_ROSTERS.ash.includes('ashSlagMortar'));
  });

  // SECTION: BLIND SPOT + SPLASH TESTS
  it('enforces close-range blind spot (<=1.5 tiles) and deals post-impact AoE splash to side units only', () => {
    const gs = {};
    initGame(gs);
    gs.gameStarted = true;
    gs.currentTurn = 'ash';

    const mortar = createPiece(3, 3, 'ashSlagMortar', 'ash', gs);
    const ashLeader = gs.pieces.find((p) => p.key === 'ashAshTyrant');
    const snowLeader = gs.pieces.find((p) => p.key === 'snowFrostLord');
    const e1 = gs.pieces.find((p) => p.team === 'snow' && p.key !== 'snowFrostLord');
    const e2 = gs.pieces.find((p) => p.team === 'snow' && p.key !== 'snowFrostLord' && p.id !== e1.id);
    assert.ok(mortar && ashLeader && snowLeader && e1 && e2);

    mortar.row = 3;
    mortar.col = 3;
    e1.row = 3;
    e1.col = 4;
    e1.currentHp = 7;
    e1.def = 0;

    gs.pieces = [mortar, e1, e2, ashLeader, snowLeader];
    gs.board = Array.from({ length: 10 }, () => Array(10).fill(null));
    gs.board[3][3] = mortar;
    gs.board[3][4] = e1;

    assert.equal(movePiece(mortar, 3, 4, false, gs), false);

    e1.row = 3;
    e1.col = 6;
    e2.row = 4;
    e2.col = 6;
    e2.currentHp = 7;
    e2.def = 0;
    gs.board[3][4] = null;
    gs.board[3][6] = e1;
    gs.board[4][6] = e2;

    gs.events = [];
    movePiece(mortar, 3, 6, false, gs);
    assert.equal(e1.currentHp, 4);
    assert.equal(e2.currentHp, 6.2);
    assert.ok(gs.events.some((ev) => ev.type === 'ANIMATION' && ev.name === 'MagmaBoltAttack' && ev.pieceId === mortar.id));
    assert.ok(!gs.events.some((ev) => ev.type === 'ANIMATION' && ev.name === 'MeleeAttack' && ev.pieceId === mortar.id));
  });

  // SECTION: ASCENSION TESTS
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
