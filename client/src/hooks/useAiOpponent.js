import { useCallback, useEffect, useRef, useState } from 'react';
import { createReplyHistory } from '@shared/ai/replyModel.js';
import { positionalKey as aiBoardSig } from '@shared/ai/helpers.js';
import { resolveBudget } from '@shared/ai/levels.js';
import {
  resolveAiMode,
  resolveEffectiveAiLevel,
  createAiFallbackTracker,
  telemetryNowMs
} from '../services/aiTelemetry.js';
import { createAiLimits } from '../services/aiLimits.js';
import { stripStateForWorker } from '../services/aiWorkerUtils.js';
import { cloneGameState as cloneState } from '../utils/gameStateClone.js';

export const AI_PERSONALITIES = ['balanced', 'aggressor', 'turtle'];

function freshAiSeed() {
  return (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
}

/**
 * Owns the AI Web Worker, search history, reply profile, adaptive budget limits,
 * and all tracked AI/ponder timers so they are cleanly cancelled on unmount,
 * reset, game over, and settings modal open.
 */
export function useAiOpponent({
  isLocal,
  roomId,
  vsAI,
  gameStateRef,
  myTeamRef,
  aiSetupRef,
  showAiSettingsRef,
  setShowAiSettings,
  processLocalActionRef
}) {
  const [aiThinking, setAiThinking] = useState(false);

  const aiWorkerRef = useRef(null);
  const aiRequestIdRef = useRef(0);
  const aiPendingRef = useRef(false);
  const aiGameSeedRef = useRef(freshAiSeed());
  const aiHistoryRef = useRef([]);
  const replyHistoryRef = useRef(createReplyHistory());
  const aiLimitsRef = useRef(createAiLimits(import.meta.env.VITE_AI_ADAPTIVE_LIMITS === 'true'));
  const foregroundRef = useRef(false);
  const aiFallbackTrackerRef = useRef(createAiFallbackTracker());
  const aiWorkerErrorsRef = useRef(0);
  const aiRequestStartedAtRef = useRef(0);
  const aiRequestCapMsRef = useRef(0);
  const aiTimersRef = useRef(new Set());

  const clearAiTimers = useCallback(() => {
    const timers = aiTimersRef.current;
    timers.forEach((id) => clearTimeout(id));
    timers.clear();
  }, []);

  const scheduleAiTimeout = useCallback((fn, delayMs) => {
    const id = setTimeout(() => {
      aiTimersRef.current.delete(id);
      fn();
    }, delayMs);
    aiTimersRef.current.add(id);
    return id;
  }, []);

  const terminateAiWorker = useCallback(() => {
    clearAiTimers();
    if (aiWorkerRef.current) {
      aiWorkerRef.current.terminate();
      aiWorkerRef.current = null;
    }
    aiRequestIdRef.current += 1;
    aiPendingRef.current = false;
    setAiThinking(false);
  }, [clearAiTimers]);

  const resetAiHistory = useCallback((side, isResume = false) => {
    aiHistoryRef.current = [];
    replyHistoryRef.current.reset(side, isResume);
  }, []);

  const setInitialAiHistory = useCallback((gs) => {
    aiHistoryRef.current = gs ? [aiBoardSig(gs)] : [];
  }, []);

  const resetAiState = useCallback(() => {
    terminateAiWorker();
    aiGameSeedRef.current = freshAiSeed();
    aiHistoryRef.current = [];
    replyHistoryRef.current.reset();
    aiFallbackTrackerRef.current.reset();
    aiLimitsRef.current.reset();
    aiWorkerErrorsRef.current = 0;
  }, [terminateAiWorker]);

  const recordHumanMove = useCallback((prev, actionType, data, turnEnded, committedState) => {
    if (!vsAI || !committedState.gameStarted || committedState.gameOver) return;
    if (turnEnded || (!prev.pendingHitAndRun && committedState.pendingHitAndRun)) {
      replyHistoryRef.current.record(prev, actionType, data, myTeamRef.current);
    }
    const nextHistory = aiHistoryRef.current.slice(-23);
    nextHistory.push(aiBoardSig(committedState));
    aiHistoryRef.current = nextHistory;
  }, [myTeamRef, vsAI]);

  const markBackgrounded = useCallback(() => {
    foregroundRef.current = false;
  }, []);

  const getOrCreateAiWorker = useCallback(() => {
    if (!aiWorkerRef.current) {
      aiWorkerRef.current = new Worker(new URL('../workers/ai.worker.js', import.meta.url), { type: 'module' });
    }
    return aiWorkerRef.current;
  }, []);

  const checkAITurn = useCallback(() => {
    const currentState = gameStateRef.current;
    if (!isLocal || Boolean(roomId) || !vsAI || !currentState || currentState.gameOver || aiPendingRef.current || showAiSettingsRef.current) return;
    const aiMode = resolveAiMode();
    if (aiMode === 'off') return;

    const activeMyTeam = myTeamRef.current;
    const activeAiSetup = aiSetupRef.current;
    const aiTeam = activeMyTeam === 'snow' ? 'ash' : 'snow';
    if (currentState.currentTurn !== aiTeam) return;

    const worker = getOrCreateAiWorker();
    const requestId = ++aiRequestIdRef.current;
    aiPendingRef.current = true;
    setAiThinking(true);

    worker.onmessage = (ev) => {
      if (ev.data?.type === 'PONDER_DONE') return;
      const { bestAction, requestId: responseId } = ev.data;
      if (responseId !== aiRequestIdRef.current || !aiPendingRef.current) return;
      aiPendingRef.current = false;
      setAiThinking(false);
      const elapsedMs = telemetryNowMs() - aiRequestStartedAtRef.current;
      const latestState = gameStateRef.current;
      if (!latestState || latestState.gameOver || latestState.currentTurn !== aiTeam || showAiSettingsRef.current) return;
      if (foregroundRef.current && !document.hidden && bestAction && ev.data.info?.iterations > 0) {
        aiLimitsRef.current.observe(ev.data.info, elapsedMs, aiRequestCapMsRef.current);
        aiFallbackTrackerRef.current.recordMove(elapsedMs, aiRequestCapMsRef.current);
      }
      const dispatch = processLocalActionRef.current;
      if (dispatch && bestAction && bestAction.type !== 'SWITCH_TURN') {
        if (bestAction.type === 'COMPOSITE' && Array.isArray(bestAction.steps)) {
          for (const step of bestAction.steps) {
            dispatch(step.type, step.data || {});
          }
        } else if (bestAction.type === 'move') {
          dispatch('MOVE', {
            pieceId: bestAction.piece.id,
            r: bestAction.target.row,
            c: bestAction.target.col,
            isHighway: bestAction.target.isHighway || false
          });
        } else if (bestAction.type === 'ability') {
          dispatch('ABILITY', {
            pieceId: bestAction.piece.id,
            abilityKey: bestAction.abilityKey,
            target: bestAction.target
          });
        } else if (bestAction.type === 'cancelHitAndRun') {
          dispatch('CANCEL_HIT_AND_RUN', {});
        } else {
          // New BOT INTERFACE contract: MOVE, ABILITY, SACRIFICE, RELEASE,
          // ASCENSION_CHOICE, DESPAWN, CANCEL_HIT_AND_RUN, etc.
          dispatch(bestAction.type, bestAction.data || {});
        }
      }
      // Low-duty background ponder slice during the human's turn to warm tree reuse.
      scheduleAiTimeout(() => {
        if (requestId !== aiRequestIdRef.current || document.hidden || !aiLimitsRef.current.canPonder()) return;
        const gsNow = gameStateRef.current;
        if (!gsNow || gsNow.gameOver || showAiSettingsRef.current || aiPendingRef.current) return;
        if (gsNow.currentTurn !== myTeamRef.current) return;
        const w = aiWorkerRef.current;
        if (!w) return;
        try {
          const ponderState = stripStateForWorker(cloneState(gsNow));
          w.postMessage({
            type: 'PONDER',
            requestId: aiRequestIdRef.current,
            gameState: ponderState,
            aiConfig: {
              level: resolveEffectiveAiLevel(aiSetupRef.current.level, {
                mode: aiMode,
                fallenBack: aiFallbackTrackerRef.current.isFallbackActive()
              }) || 'normal',
              personality: AI_PERSONALITIES.includes(aiSetupRef.current.personality) ? aiSetupRef.current.personality : 'balanced',
              timeMs: 250,
              seed: aiGameSeedRef.current,
              history: aiHistoryRef.current.slice(-24),
              reuseTree: true
            }
          });
        } catch {
          // Non-fatal mobile safety guard
        }
      }, 180);
    };
    worker.onerror = () => {
      if (requestId === aiRequestIdRef.current) {
        aiWorkerErrorsRef.current += 1;
        aiPendingRef.current = false;
        setAiThinking(false);
      }
    };

    const workerState = stripStateForWorker(cloneState(currentState));
    const level = resolveEffectiveAiLevel(activeAiSetup.level, {
      mode: aiMode,
      fallenBack: aiFallbackTrackerRef.current.isFallbackActive()
    }) || 'easy';
    const personality = AI_PERSONALITIES.includes(activeAiSetup.personality) ? activeAiSetup.personality : 'balanced';
    const cap = resolveBudget(level, workerState);
    const nominal = resolveBudget(level, { battleFormat: workerState.battleFormat });
    const timeMs = aiLimitsRef.current.budget(cap, nominal);
    foregroundRef.current = !document.hidden;
    const seed = aiGameSeedRef.current;
    const history = aiHistoryRef.current.slice(-24);
    const replyHistory = replyHistoryRef.current.snapshot(activeMyTeam);
    aiRequestStartedAtRef.current = telemetryNowMs();
    aiRequestCapMsRef.current = timeMs;
    worker.postMessage({
      requestId,
      gameState: workerState,
      aiConfig: { level, personality, timeMs, seed, history, replyHistory, reuseTree: true }
    });
  }, [aiSetupRef, gameStateRef, getOrCreateAiWorker, isLocal, myTeamRef, processLocalActionRef, roomId, scheduleAiTimeout, showAiSettingsRef, vsAI]);

  const scheduleAiTurn = useCallback((delayMs = 500) => {
    return scheduleAiTimeout(checkAITurn, delayMs);
  }, [checkAITurn, scheduleAiTimeout]);

  const cancelAiTimeout = useCallback((id) => {
    if (!id) return;
    clearTimeout(id);
    aiTimersRef.current.delete(id);
  }, []);

  const openAiSettings = useCallback(() => {
    showAiSettingsRef.current = true;
    clearAiTimers();
    aiRequestIdRef.current += 1;
    aiPendingRef.current = false;
    setAiThinking(false);
    setShowAiSettings(true);
  }, [clearAiTimers, setShowAiSettings, showAiSettingsRef]);

  const closeAiSettings = useCallback(() => {
    showAiSettingsRef.current = false;
    setShowAiSettings(false);
    checkAITurn();
  }, [checkAITurn, setShowAiSettings, showAiSettingsRef]);

  useEffect(() => () => {
    clearAiTimers();
    if (aiWorkerRef.current) {
      aiWorkerRef.current.terminate();
      aiWorkerRef.current = null;
    }
    aiRequestIdRef.current += 1;
    aiPendingRef.current = false;
  }, [clearAiTimers]);

  return {
    aiThinking,
    clearAiTimers,
    terminateAiWorker,
    resetAiHistory,
    setInitialAiHistory,
    resetAiState,
    recordHumanMove,
    markBackgrounded,
    checkAITurn,
    scheduleAiTurn,
    cancelAiTimeout,
    openAiSettings,
    closeAiSettings
  };
}
