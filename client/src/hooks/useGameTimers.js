import { useCallback, useEffect, useRef, useState } from 'react';
import * as Logic from '@shared/logic.js';
import { cloneGameState as cloneState } from '../utils/gameStateClone.js';
import { getOrCreatePlayerId } from '../services/roomCode.js';
import { dispatchGameAction } from '../services/multiplayer.js';

/**
 * Manages live match clocks in React state without mutating gameState.timers directly.
 */
export function useGameTimers({
  isLocal,
  vsAI,
  roomId,
  gameStateRef,
  preloadedImagesRef,
  roomMoveIndexRef,
  roomTurnStartedAtRef,
  baseTurnTimersRef,
  lastTimeoutSentAtRef,
  showAiSettingsRef,
  setGameState
}) {
  const [timers, setTimers] = useState({ snow: 600, ash: 600 });
  const localTimersRef = useRef({ snow: 600, ash: 600 });
  const timerIntervalRef = useRef(null);

  const stopCountdown = useCallback(() => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  }, []);

  const syncTimers = useCallback((nextTimers) => {
    const snow = nextTimers?.snow ?? 600;
    const ash = nextTimers?.ash ?? 600;
    localTimersRef.current = { snow, ash };
    setTimers((prev) => (prev.snow === snow && prev.ash === ash ? prev : { snow, ash }));
  }, []);

  const resetTimers = useCallback(() => {
    syncTimers({ snow: 600, ash: 600 });
  }, [syncTimers]);

  const startCountdown = useCallback(() => {
    stopCountdown();
    if (vsAI) return;

    let lastTick = Date.now();
    localTimersRef.current = {
      snow: gameStateRef.current?.timers?.snow ?? 600,
      ash: gameStateRef.current?.timers?.ash ?? 600
    };

    timerIntervalRef.current = setInterval(() => {
      const now = Date.now();
      const elapsed = (now - lastTick) / 1000;
      if (elapsed < 1) return;
      const deltaSec = Math.floor(elapsed);
      lastTick += deltaSec * 1000;

      const gs = gameStateRef.current;
      if (!gs || gs.gameOver || !gs.gameStarted) return;

      // Hold turn timers during pre-battle countdown or open AI settings overlay
      if ((gs.battleStartTime && now < gs.battleStartTime) || (isLocal && vsAI && showAiSettingsRef.current)) {
        lastTick = now;
        return;
      }

      const turn = gs.currentTurn || 'snow';
      let remaining = 0;
      if (isLocal) {
        const other = turn === 'snow' ? 'ash' : 'snow';
        const nextTurnTime = Math.max(0, localTimersRef.current[turn] - deltaSec);
        const nextOtherTime = localTimersRef.current[other] ?? gs.timers?.[other] ?? 600;
        const nextClocks = {
          snow: turn === 'snow' ? nextTurnTime : nextOtherTime,
          ash: turn === 'ash' ? nextTurnTime : nextOtherTime
        };
        localTimersRef.current = nextClocks;
        remaining = nextTurnTime;
        setTimers(nextClocks);
      } else {
        const baseTimers = baseTurnTimersRef.current || { snow: 600, ash: 600 };
        const turnElapsed = roomTurnStartedAtRef.current ? Math.max(0, (now - roomTurnStartedAtRef.current) / 1000) : 0;
        remaining = Math.max(0, Math.round((baseTimers[turn] - turnElapsed) * 1000) / 1000);
        setTimers({
          snow: turn === 'snow' ? remaining : baseTimers.snow,
          ash: turn === 'ash' ? remaining : baseTimers.ash
        });
      }

      if (remaining <= 0) {
        if (isLocal) {
          const prev = gameStateRef.current;
          if (!prev || prev.gameOver) return;
          const updated = cloneState(prev);
          updated.timers = { ...localTimersRef.current };
          Logic.initGameState(updated);
          Logic.endGame(turn === 'snow' ? 'ash' : 'snow', updated);
          const newGs = Logic.getGameState(updated);
          newGs.images = preloadedImagesRef.current;
          newGs.boardImgs = {
            gameBackgroundSnow: preloadedImagesRef.current.gameBackgroundSnow,
            gameBackgroundAsh: preloadedImagesRef.current.gameBackgroundAsh
          };
          const finishedClone = cloneState(newGs);
          gameStateRef.current = finishedClone;
          setGameState(finishedClone);
        } else if (now - lastTimeoutSentAtRef.current >= 3000) {
          lastTimeoutSentAtRef.current = now;
          dispatchGameAction(roomId, getOrCreatePlayerId(), 'TIMEOUT', { team: turn }, roomMoveIndexRef.current).catch(() => {});
        }
      }
    }, 1000);
  }, [
    baseTurnTimersRef,
    gameStateRef,
    isLocal,
    lastTimeoutSentAtRef,
    preloadedImagesRef,
    roomId,
    roomMoveIndexRef,
    roomTurnStartedAtRef,
    setGameState,
    showAiSettingsRef,
    stopCountdown,
    vsAI
  ]);

  useEffect(() => () => stopCountdown(), [stopCountdown]);

  return {
    timers,
    localTimersRef,
    syncTimers,
    resetTimers,
    startCountdown,
    stopCountdown
  };
}
