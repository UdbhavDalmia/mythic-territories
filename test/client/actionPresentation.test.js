import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '@shared/constants.js';
import {
  PRESENTATION_STATES,
  ABILITY_SUMMARY,
  getAbilitySummary,
  getPieceActions,
  deriveActionPresentation
} from '../../client/src/services/actionPresentation.js';

const baseState = (overrides = {}) => ({
  currentTurn: 'snow',
  gameOver: false,
  winner: null,
  pieces: [
    { id: 's1', key: 'snowYeti', name: 'Yeti', team: 'snow', ability: { key: 'GroundStomp', name: 'Ground Stomp', cooldown: 0 } },
    { id: 'a1', key: 'ashAshTyrant', name: 'Ash Tyrant', team: 'ash' }
  ],
  ...overrides
});

describe('actionPresentation service', () => {
  test('every engine ability in ABILITIES has a concise ABILITY_SUMMARY entry', () => {
    const keys = Object.keys(C.ABILITIES);
    for (const key of keys) {
      assert.ok(ABILITY_SUMMARY[key], `Missing ABILITY_SUMMARY for ${key}`);
      const summary = getAbilitySummary(key);
      assert.ok(summary.verb.length > 0, `Missing verb for ${key}`);
      assert.ok(summary.shortEffect.length > 0, `Missing shortEffect for ${key}`);
      assert.ok(summary.targetLabel.length > 0, `Missing targetLabel for ${key}`);
    }
    assert.equal(ABILITY_SUMMARY.CounterStance.instant, true);
    assert.equal(ABILITY_SUMMARY.FrostShower.instant, false);
  });

  test('priority order: gameOver > disconnected > pending > countdown > opponentTurn', () => {
    const gs = baseState({ gameOver: true, winner: 'snow', currentTurn: 'ash' });
    const over = deriveActionPresentation(gs, {
      viewerTeam: 'snow',
      isMyTurn: false,
      isOpponentDisconnected: true,
      isActionPending: true,
      countdownSeconds: 3
    });
    assert.equal(over.state, PRESENTATION_STATES.GAME_OVER);
    assert.match(over.prompt, /Victory · Ash Tyrant defeated/);

    const dc = deriveActionPresentation(baseState(), {
      viewerTeam: 'snow',
      isMyTurn: false,
      isOpponentDisconnected: true,
      isActionPending: true,
      countdownSeconds: 3
    });
    assert.equal(dc.state, PRESENTATION_STATES.DISCONNECTED);

    const pending = deriveActionPresentation(baseState(), {
      viewerTeam: 'snow',
      isMyTurn: true,
      isActionPending: true,
      countdownSeconds: 3
    });
    assert.equal(pending.state, PRESENTATION_STATES.PENDING_ACTION);
    assert.equal(pending.prompt, 'Waiting for confirmation');

    const countdown = deriveActionPresentation(baseState(), {
      viewerTeam: 'snow',
      isMyTurn: true,
      countdownSeconds: 2.2
    });
    assert.equal(countdown.state, PRESENTATION_STATES.COUNTDOWN);
    assert.equal(countdown.prompt, 'Match starts in 3');

    const opp = deriveActionPresentation(baseState({ currentTurn: 'ash' }), {
      viewerTeam: 'snow',
      isMyTurn: false,
      lastResultSummary: 'Archer dealt 3 damage.'
    });
    assert.equal(opp.state, PRESENTATION_STATES.OPPONENT_TURN);
    assert.equal(opp.prompt, 'Ash to move');
    assert.equal(opp.subtext, 'Archer dealt 3 damage.');
  });

  test('game over handles defeat, timeout, and forfeit copy accurately', () => {
    const defeat = deriveActionPresentation(
      baseState({ gameOver: true, winner: 'ash' }),
      { viewerTeam: 'snow' }
    );
    assert.equal(defeat.prompt, 'Defeat · Frost Lord defeated');

    const timeout = deriveActionPresentation(
      baseState({ gameOver: true, winner: 'snow', endReason: 'timeout' }),
      { viewerTeam: 'snow' }
    );
    assert.equal(timeout.prompt, 'Victory · Time expired');

    const forfeit = deriveActionPresentation(
      baseState({ gameOver: true, winner: 'snow', endReason: 'forfeit' }),
      { viewerTeam: 'snow' }
    );
    assert.equal(forfeit.prompt, 'Victory · Opponent forfeited');
  });

  test('first playable turn shows leader objective reversed per faction', () => {
    const snowView = deriveActionPresentation(baseState({ currentTurn: 'snow' }), {
      viewerTeam: 'snow',
      isMyTurn: true,
      isFirstPlayableTurn: true
    });
    assert.equal(snowView.state, PRESENTATION_STATES.IDLE);
    assert.equal(snowView.prompt, 'Defeat the Ash Tyrant. Select a Frost unit.');
    assert.equal(snowView.markers.highlightLeaders, true);
    assert.equal(snowView.markers.highlightFriendlyReady, true);

    const ashView = deriveActionPresentation(baseState({ currentTurn: 'ash' }), {
      viewerTeam: 'ash',
      isMyTurn: true,
      isFirstPlayableTurn: true
    });
    assert.equal(ashView.prompt, 'Defeat the Frost Lord. Select an Ash unit.');
  });

  test('forced choice, follow-up, targeting, and selected states map cleanly', () => {
    const asc = deriveActionPresentation(
      baseState({ pendingAscension: { team: 'snow' } }),
      { viewerTeam: 'snow', isMyTurn: true }
    );
    assert.equal(asc.state, PRESENTATION_STATES.FORCED_CHOICE);

    const trappedPiece = { id: 't1', key: 'snowYeti', name: 'Yeti', team: 'snow', isTrapped: true };
    const trapped = deriveActionPresentation(baseState(), {
      viewerTeam: 'snow',
      isMyTurn: true,
      selectedPiece: trappedPiece
    });
    assert.equal(trapped.state, PRESENTATION_STATES.FORCED_CHOICE);
    assert.deepEqual(trapped.actions.map((a) => a.actionType), ['SACRIFICE', 'RELEASE']);

    const followUp = deriveActionPresentation(
      baseState({ pendingHitAndRun: { pieceId: 's1', team: 'snow', maxDist: 1 } }),
      { viewerTeam: 'snow', isMyTurn: true }
    );
    assert.equal(followUp.state, PRESENTATION_STATES.FOLLOW_UP);
    assert.equal(followUp.prompt, 'Move again or stay here');
    assert.equal(followUp.cancelAction, 'CANCEL_HIT_AND_RUN');
    assert.equal(followUp.actions[0].actionType, 'CANCEL_HIT_AND_RUN');

    const wall = deriveActionPresentation(
      baseState({ abilityContext: { abilityKey: 'GlacialWall' }, wallPoints: [{ r: 1, c: 1 }] }),
      { viewerTeam: 'snow', isMyTurn: true }
    );
    assert.equal(wall.state, PRESENTATION_STATES.TARGETING);
    assert.equal(wall.prompt, 'Place Glacial Wall · 2 tiles left');
    assert.equal(wall.canCancel, true);
    assert.equal(wall.cancelAction, 'CANCEL_TARGETING');

    const fateStep1 = deriveActionPresentation(
      baseState({ abilityContext: { abilityKey: 'FateLink', step: 1 } }),
      { viewerTeam: 'snow', isMyTurn: true }
    );
    assert.equal(fateStep1.prompt, 'Fate Link · Choose an ally in range');

    const fateStep2 = deriveActionPresentation(
      baseState({ abilityContext: { abilityKey: 'FateLink', step: 2, target1: { r: 2, c: 2, team: 'snow' } } }),
      { viewerTeam: 'snow', isMyTurn: true, invalidTargetReason: 'Choose an enemy' }
    );
    assert.equal(fateStep2.prompt, 'Fate Link · Choose an enemy in range');
    assert.equal(fateStep2.subtext, 'Choose an enemy');

    const fateStep2EnemyFirst = deriveActionPresentation(
      baseState({ abilityContext: { abilityKey: 'FateLink', step: 2, target1: { r: 2, c: 2, team: 'ash' } } }),
      { viewerTeam: 'snow', isMyTurn: true }
    );
    assert.equal(fateStep2EnemyFirst.prompt, 'Fate Link · Choose an ally in range');

    const wallStateSecond = deriveActionPresentation(
      baseState({ currentState: 'WALL_PLACEMENT_SECOND' }),
      { viewerTeam: 'snow', isMyTurn: true }
    );
    assert.equal(wallStateSecond.state, PRESENTATION_STATES.TARGETING);
    assert.equal(wallStateSecond.prompt, 'Place Glacial Wall · 2 tiles left');
  });

  test('selected unit handles normal, rooted, counter-stance, and no-move states', () => {
    const yeti = { id: 's1', key: 'snowYeti', name: 'Yeti', team: 'snow', ability: { key: 'GroundStomp', name: 'Ground Stomp', cooldown: 0 } };
    const normal = deriveActionPresentation(baseState(), {
      viewerTeam: 'snow',
      isMyTurn: true,
      selectedPiece: yeti
    });
    assert.equal(normal.state, PRESENTATION_STATES.SELECTED);
    assert.equal(normal.prompt, 'Yeti · Choose a destination or target');
    assert.equal(normal.actions[0].enabled, true);

    const rooted = deriveActionPresentation(baseState(), {
      viewerTeam: 'snow',
      isMyTurn: true,
      selectedPiece: { ...yeti, rootedTurns: 1 },
      hasLegalMoves: false
    });
    assert.equal(rooted.prompt, 'Yeti · Rooted');

    const stance = deriveActionPresentation(baseState(), {
      viewerTeam: 'snow',
      isMyTurn: true,
      selectedPiece: { id: 'm1', key: 'snowGlacierMonk', name: 'Glacier Monk', team: 'snow', counterStanceActive: true }
    });
    assert.equal(stance.prompt, 'Glacier Monk · In Counter-Stance');
  });

  test('getPieceActions reports disabled reasons accurately and never mutates input', () => {
    const golem = Object.freeze({
      id: 'g1',
      key: 'ashFurnaceGolem',
      name: 'Furnace Golem',
      team: 'ash',
      heat: 0,
      ability: Object.freeze({ key: 'FurnaceBeam', name: 'Furnace Beam', cooldown: 0 })
    });
    const noHeat = getPieceActions(golem, baseState(), { isMyTurn: true });
    assert.equal(noHeat[0].enabled, false);
    assert.equal(noHeat[0].disabledReason, 'Requires at least 1 Heat');

    const cooling = getPieceActions(
      { ...golem, heat: 2, ability: { key: 'FurnaceBeam', name: 'Furnace Beam', cooldown: 3 } },
      baseState(),
      { isMyTurn: true }
    );
    assert.equal(cooling[0].enabled, false);
    assert.equal(cooling[0].disabledReason, 'Cooldown: 3 turns');

    const enemyTurn = getPieceActions(
      { ...golem, heat: 2 },
      baseState(),
      { isMyTurn: false }
    );
    assert.equal(enemyTurn[0].enabled, false);
    assert.equal(enemyTurn[0].disabledReason, 'Opponent turn');
  });
});
