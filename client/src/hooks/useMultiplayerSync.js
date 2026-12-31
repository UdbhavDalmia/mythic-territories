import { useRef, useCallback, useEffect } from 'react';
import { isBattleFormat } from '@shared/modes/battleConfig.js';
import * as Logic from '@shared/logic.js';
import * as E from '@shared/utils.js';
import { cloneGameState as cloneState } from '../utils/gameStateClone.js';
import {
  getOrCreatePlayerId,
  saveActiveSession
} from '../services/roomCode.js';
import {
  subscribeToRoom,
  validatePeerAction,
  disbandRoom,
  updatePlayerHeartbeat
} from '../services/multiplayer.js';

/**
 * Manages Firestore room subscription, heartbeats, peer anti-cheat verification,
 * reconnect handling, and opponent disconnect countdown for online games.
 */
export function useMultiplayerSync({
  enabled,
  roomId,
  assignedTeam,
  gameStateRef,
  preloadedImagesRef,
  roomMoveIndexRef,
  roomTurnStartedAtRef,
  baseTurnTimersRef,
  lastTimeoutSentAtRef,
  setGameState,
  setMyTeam,
  setPlayerCount,
  setIsOpponentDisconnected,
  setDisconnectTimeout,
  showFlash,
  processAnimationEvents,
  onDisbanded
}) {
  const roomUnsubRef = useRef(null);
  const heartbeatIntervalRef = useRef(null);
  const disconnectTimerIntervalRef = useRef(null);
  const lastProcessedEventsRef = useRef(null);
  const prevPlayersCountRef = useRef(1);

  const callbacksRef = useRef({
    showFlash,
    processAnimationEvents,
    onDisbanded
  });
  useEffect(() => {
    callbacksRef.current = { showFlash, processAnimationEvents, onDisbanded };
  });

  const stopHeartbeat = useCallback(() => {
    if (heartbeatIntervalRef.current) {
      clearInterval(heartbeatIntervalRef.current);
      heartbeatIntervalRef.current = null;
    }
  }, []);

  const stopDisconnectTimer = useCallback(() => {
    if (disconnectTimerIntervalRef.current) {
      clearInterval(disconnectTimerIntervalRef.current);
      disconnectTimerIntervalRef.current = null;
    }
  }, []);

  const stopSync = useCallback(() => {
    stopHeartbeat();
    stopDisconnectTimer();
    if (roomUnsubRef.current) {
      roomUnsubRef.current();
      roomUnsubRef.current = null;
    }
  }, [stopHeartbeat, stopDisconnectTimer]);

  const startDisconnectTimer = useCallback(() => {
    stopDisconnectTimer();
    let remaining = 60;
    setDisconnectTimeout(remaining);
    disconnectTimerIntervalRef.current = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        stopDisconnectTimer();
        setDisconnectTimeout(0);
        if (roomId) disbandRoom(roomId, 'DISCONNECT_TIMEOUT');
        alert('Match ended due to player disconnection.');
        callbacksRef.current.onDisbanded?.();
        return;
      }
      setDisconnectTimeout(remaining);
    }, 1000);
  }, [roomId, setDisconnectTimeout, stopDisconnectTimer]);

  useEffect(() => {
    if (!enabled || !roomId) return undefined;

    setMyTeam(assignedTeam);
    const playerId = getOrCreatePlayerId();
    let isFirstSync = true;
    let lastVerified = null;

    updatePlayerHeartbeat(roomId, playerId);
    stopHeartbeat();
    heartbeatIntervalRef.current = setInterval(() => {
      if (!gameStateRef.current?.gameOver) {
        updatePlayerHeartbeat(roomId, playerId);
      } else {
        stopHeartbeat();
      }
    }, 20000);

    roomUnsubRef.current = subscribeToRoom(roomId, (roomData) => {
      if (!roomData) return;

      if (roomData.status === 'DISBANDED') {
        stopSync();
        alert('This battle realm has been disbanded.');
        callbacksRef.current.onDisbanded?.();
        return;
      }

      const gs = roomData.gameState;
      if (!gs) return;
      if (!isBattleFormat(roomData.battleFormat) || gs.battleFormat !== roomData.battleFormat) {
        stopSync();
        callbacksRef.current.onDisbanded?.();
        return;
      }
      roomMoveIndexRef.current = roomData.moveIndex ?? 0;
      roomTurnStartedAtRef.current = roomData.turnStartedAt || null;
      baseTurnTimersRef.current = {
        snow: gs.timers?.snow ?? 600,
        ash: gs.timers?.ash ?? 600
      };
      lastTimeoutSentAtRef.current = 0;

      // Anti-Cheat Peer Move Verification
      // Heartbeats repeat the last action. Reconnects may skip several actions.
      if (roomData.lastAction && lastVerified && roomData.moveIndex === lastVerified.index + 1) {
        const action = roomData.lastAction;
        if (action.senderId !== playerId && ['MOVE', 'ABILITY', 'HANDLE_CLICK', 'SACRIFICE', 'RELEASE', 'DESPAWN'].includes(action.type)) {
          const verification = validatePeerAction(lastVerified.state, action, gs);
          if (!verification.valid) {
            console.warn('[Anti-Cheat] Flagged invalid opponent action:', verification.reason);
            callbacksRef.current.showFlash?.(`Anti-Cheat Alert: ${verification.reason}`, 'error');
          }
        }
      }
      if (!lastVerified || roomData.moveIndex !== lastVerified.index) {
        lastVerified = { state: cloneState(gs), index: roomData.moveIndex };
      }

      const players = roomData.players || [];
      setPlayerCount(players.length);

      // Determine player team
      const me = players.find((p) => p.id === playerId);
      const effectiveTeam = me?.team || assignedTeam;
      setMyTeam(effectiveTeam);

      // Maintain local asset images
      gs.images = preloadedImagesRef.current;
      gs.boardImgs = {
        gameBackgroundSnow: preloadedImagesRef.current.gameBackgroundSnow,
        gameBackgroundAsh: preloadedImagesRef.current.gameBackgroundAsh
      };
      gs.playerTeam = effectiveTeam;

      // Piece selection is local UI state. Preserve it across heartbeat-only
      // snapshots while all targeting and turn-changing state stays authoritative.
      const localState = gameStateRef.current;
      if (
        gs.currentState === Logic.GameState.AWAITING_PIECE_SELECTION
        && localState?.currentState === Logic.GameState.PIECE_SELECTED
        && localState.currentTurn === gs.currentTurn
        && effectiveTeam === gs.currentTurn
        && localState.selectedPiece
      ) {
        const selected = gs.pieces.find((piece) => piece.id === localState.selectedPiece.id);
        if (selected) {
          gs.selectedPiece = selected;
          gs.currentState = Logic.GameState.PIECE_SELECTED;
        }
      }

      E.updateBoardMap(gs);

      // Process any new events from this update (key on moveIndex so heartbeats don't replay SFX/FX)
      if (gs.events && gs.events.length > 0) {
        const lastEv = gs.events[gs.events.length - 1];
        const eventsKey = `${roomData.moveIndex ?? 0}:${gs.events.length}:${lastEv?.id ?? ''}:${lastEv?.type ?? ''}:${lastEv?.message ?? ''}`;
        if (lastProcessedEventsRef.current !== eventsKey) {
          lastProcessedEventsRef.current = eventsKey;
          callbacksRef.current.processAnimationEvents?.(gs.events, gs);
        }
      }

      setGameState(cloneState(gs));

      if (isFirstSync) {
        isFirstSync = false;
        callbacksRef.current.showFlash?.(`Joined realm ${roomId} as Team ${effectiveTeam.toUpperCase()}`, 'neutral');
        if (gs.gameStarted && !gs.gameOver) {
          saveActiveSession({ roomId, team: effectiveTeam, mode: 'online' });
        }
      } else {
        if (gs.gameStarted && !gs.gameOver) {
          saveActiveSession({ roomId, team: effectiveTeam, mode: 'online' });
        }
        // Detect player joins / disconnects
        if (players.length > prevPlayersCountRef.current) {
          callbacksRef.current.showFlash?.('An opponent has entered the realm!', 'neutral');
          setIsOpponentDisconnected(false);
          stopDisconnectTimer();
        } else if (players.length < prevPlayersCountRef.current) {
          callbacksRef.current.showFlash?.('Opponent disconnected from the realm.', 'error');
          if (gs.gameStarted && !gs.gameOver) {
            setIsOpponentDisconnected(true);
            setDisconnectTimeout(60);
            startDisconnectTimer();
          }
        }
      }
      prevPlayersCountRef.current = players.length;
    }, (err) => {
      console.error('Firestore room error:', err);
      alert(err.message || 'Unable to connect to realm.');
    });

    const handleOnline = () => {
      callbacksRef.current.showFlash?.('Connection restored. Resyncing realm...', 'neutral');
      updatePlayerHeartbeat(roomId, playerId);
    };
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('online', handleOnline);
      stopSync();
    };
  }, [
    enabled,
    roomId,
    assignedTeam,
    gameStateRef,
    preloadedImagesRef,
    roomMoveIndexRef,
    roomTurnStartedAtRef,
    baseTurnTimersRef,
    lastTimeoutSentAtRef,
    setGameState,
    setMyTeam,
    setPlayerCount,
    setIsOpponentDisconnected,
    setDisconnectTimeout,
    startDisconnectTimer,
    stopHeartbeat,
    stopDisconnectTimer,
    stopSync
  ]);

  return { stopHeartbeat, stopSync };
}
