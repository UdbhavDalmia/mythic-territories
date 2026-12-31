import { useCallback, useEffect, useRef } from 'react';
import { getSaveId, saveLocalGame, deleteLocalSave } from '../services/localSaves.js';

/**
 * Persists local/AI matches on action commit, visibility hide, and pagehide.
 */
export function useLocalSaveSync({
  isLocal,
  vsAI,
  format,
  resumeSaveId,
  levelParam,
  gameStateRef,
  myTeamRef,
  aiSetupRef,
  localTimersRef,
  onHidden
}) {
  const activeSaveIdRef = useRef(null);

  const getActiveSaveId = useCallback(() => {
    if (vsAI) {
      return getSaveId({ vsAI: true, format, aiLevel: aiSetupRef.current?.level || levelParam || 'normal' });
    }
    if (!activeSaveIdRef.current) {
      activeSaveIdRef.current = getSaveId({ vsAI: false, resumeId: resumeSaveId });
    }
    return activeSaveIdRef.current;
  }, [aiSetupRef, format, levelParam, resumeSaveId, vsAI]);

  const rotateLocalSaveId = useCallback(() => {
    if (!vsAI) activeSaveIdRef.current = getSaveId({ vsAI: false });
  }, [vsAI]);

  const persistGameState = useCallback((gs) => {
    if (!isLocal || !gs) return;
    const saveId = getActiveSaveId();
    if (gs.gameOver) {
      deleteLocalSave(saveId);
    } else if (gs.gameStarted) {
      const stateToSave = localTimersRef?.current
        ? { ...gs, timers: { ...localTimersRef.current } }
        : gs;
      saveLocalGame(saveId, stateToSave, {
        mode: vsAI ? 'ai' : 'local',
        playerTeam: myTeamRef.current || gs.playerTeam || 'snow',
        aiLevel: aiSetupRef.current?.level,
        aiPersonality: aiSetupRef.current?.personality
      });
    }
  }, [aiSetupRef, getActiveSaveId, isLocal, localTimersRef, myTeamRef, vsAI]);

  const discardCurrentSave = useCallback(() => {
    deleteLocalSave(getActiveSaveId());
  }, [getActiveSaveId]);

  useEffect(() => {
    if (!isLocal) return undefined;
    const flushSave = () => {
      const gs = gameStateRef.current;
      if (!gs || gs.gameOver || !gs.gameStarted) return;
      persistGameState(gs);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        onHidden?.();
        flushSave();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', flushSave);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', flushSave);
    };
  }, [gameStateRef, isLocal, onHidden, persistGameState]);

  return {
    getActiveSaveId,
    rotateLocalSaveId,
    persistGameState,
    discardCurrentSave
  };
}
