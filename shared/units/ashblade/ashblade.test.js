import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AshbladeUnit, FADE_INTO_ASH_VALUES } from './index.js';
import { ASCENSION_CHOICES, PIECE_TYPES } from '../../constants.js';
import { executeAscensionChoice } from '../../ascension.js';
import { getEffectiveStrength, getSynergyTier } from '../../utils.js';
import { initGame, movePiece } from '../../logic.js';

describe('Ashblade Unit (ashAshblade)', () => {
  it('registers with key ashAshblade, name Ashblade, Tier-1 Striker slot, and passive-only kit', () => {
    assert.equal(AshbladeUnit.key, 'ashAshblade');
    assert.equal(AshbladeUnit.name, 'Ashblade');
    assert.equal(getSynergyTier({ key: 'ashAshblade' }), 'light');
    assert.equal(PIECE_TYPES.ashAshblade.ability, null);
    assert.deepEqual(PIECE_TYPES.ashAshblade.stats, {
      hp: 6.5,
      def: 1,
      strength: 2,
      range: 1.5,
      agility: 2.5,
      control: 0.3
    });
  });

  it('Closing Strike grants +1.0 Strength against enemies at <=50% HP', () => {
    const ab = { id: 'ab1', key: 'ashAshblade', team: 'ash', strength: 2, row: 4, col: 4 };
    const fullTarget = { id: 's1', key: 'snowYeti', team: 'snow', currentHp: 11, maxHp: 11 };
    const lowTarget = { id: 's2', key: 'snowYeti', team: 'snow', currentHp: 5, maxHp: 11 };
    const gs = { pieces: [ab, fullTarget, lowTarget] };

    assert.equal(getEffectiveStrength(ab, gs, fullTarget), 2);
    assert.equal(getEffectiveStrength(ab, gs, lowTarget), 3);
  });

  it('Fade Into Ash triggers 1.5-tile disengage on kill (2.5 tiles and +1.5 HP if Veteran)', () => {
    const gs = {};
    initGame(gs);
    gs.gameStarted = true;
    gs.currentTurn = 'ash';

    const ab = gs.pieces.find((p) => p.key === 'ashAshblade');
    const ashLeader = gs.pieces.find((p) => p.key === 'ashAshTyrant');
    const snowLeader = gs.pieces.find((p) => p.key === 'snowFrostLord');
    const prey = gs.pieces.find((p) => p.team === 'snow' && p.key !== 'snowFrostLord');
    assert.ok(ab && ashLeader && snowLeader && prey);

    // Position Ashblade adjacent to a 1-HP snow unit with open space behind
    ab.row = 2;
    ab.col = 2;
    ab.currentHp = 4;
    ab.isVeteran = true;
    prey.row = 2;
    prey.col = 3;
    prey.currentHp = 1;
    prey.def = 0;

    // Keep leaders on their corners and clear surrounding tiles for disengage
    gs.pieces = [ab, prey, ashLeader, snowLeader];
    gs.board = Array.from({ length: 10 }, () => Array(10).fill(null));
    gs.board[2][2] = ab;
    gs.board[2][3] = prey;
    gs.board[ashLeader.row][ashLeader.col] = ashLeader;
    gs.board[snowLeader.row][snowLeader.col] = snowLeader;
    movePiece(ab, 2, 3, false, gs);

    assert.equal(ab.currentHp, 5.5); // Veteran +1.5 HP heal
    assert.ok(gs.pendingHitAndRun);
    assert.equal(gs.pendingHitAndRun.pieceId, ab.id);
    assert.equal(gs.pendingHitAndRun.maxDist, FADE_INTO_ASH_VALUES.veteranDisengageRange);
  });

  it('executes RuthlessPursuit and CinderReflex ascension paths', () => {
    assert.equal(ASCENSION_CHOICES.ashAshblade.A.key, 'RuthlessPursuit');
    assert.equal(ASCENSION_CHOICES.ashAshblade.B.key, 'CinderReflex');

    const gsA = {
      pendingAscension: { sacrificedPieceId: 'ab1', sacrificedPieceKey: 'ashAshblade', team: 'ash' },
      pieces: [],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsA, 'PathA');
    assert.equal(gsA.factionPassives.ash.ascension.ruthlessPursuit, true);

    const lowEnemy = { id: 's1', key: 'snowYeti', team: 'snow', currentHp: 4, maxHp: 11 };
    const ashLight = { id: 'ab2', key: 'ashAshblade', team: 'ash', strength: 2, row: 3, col: 3 };
    gsA.pieces = [ashLight, lowEnemy];
    // +1.0 Closing Strike + 0.5 Ruthless Pursuit = 3.5
    assert.equal(getEffectiveStrength(ashLight, gsA, lowEnemy), 3.5);

    const gsB = {
      pendingAscension: { sacrificedPieceId: 'ab1', sacrificedPieceKey: 'ashAshblade', team: 'ash' },
      pieces: [],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsB, 'PathB');
    assert.equal(gsB.factionPassives.ash.ascension.cinderReflex, true);
  });
});
