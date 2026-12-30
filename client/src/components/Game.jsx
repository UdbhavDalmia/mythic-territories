import { boardFor } from '@shared/modes/battleConfig.js';
import { positionalKey as aiBoardSig } from '@shared/ai/helpers.js';
import React, { useState, useEffect, useRef, useMemo, useCallback, lazy, Suspense } from 'react';
import { soundEngine } from '@sounds';
import { formatTime, cloneGameState as cloneState } from '../utils/gameStateClone.js';
import { applyGameAction } from '@shared/actions.js';
import '@/styles/game.css';
import { ArrowLeft } from "lucide-react";
import { ChevronDown } from "lucide-react";
import { ChevronUp } from "lucide-react";
import { Clock3 } from "lucide-react";
import { Flame } from "lucide-react";
import { Play } from "lucide-react";
import { RotateCcw } from "lucide-react";
import { ScrollText } from "lucide-react";
import { Shield } from "lucide-react";
import { Snowflake } from "lucide-react";
import { Skull } from "lucide-react";
import { Swords } from "lucide-react";
import { Trophy } from "lucide-react";
import { Users } from "lucide-react";
import { WifiOff } from "lucide-react";
import { X } from "lucide-react";
import { Crosshair } from "lucide-react";
import { AlertCircle } from "lucide-react";
import Board from './Board.jsx';
import EvalBar from './game/EvalBar.jsx';
const AscensionModal = lazy(() => import('./AscensionModal.jsx'));
const VictoryScreen = lazy(() => import('./VictoryScreen.jsx'));
import PieceTooltip from './game/PieceTooltip.jsx';
import GameActionDrawer from './game/GameActionDrawer.jsx';
import AiSetupOverlay from './lobby/AiSetupOverlay.jsx';
import { triggerHaptic } from '../services/haptics.js';
import {
  getSaveId, normalizeFormat, formatLabel,
  loadLocalSave,
  parseSavedGameState,
  saveLocalGame,
  deleteLocalSave
} from '../services/localSaves.js';
import {
  resolveAiMode,
  resolveEffectiveAiLevel,
  createAiFallbackTracker,
  telemetryNowMs
} from '../services/aiTelemetry.js';
import { stripStateForWorker } from '../services/aiWorkerUtils.js';
import { playVisualParticleAnimation as dispatchVisualParticleAnimation } from '../services/gameVisualEvents.js';
import { computePowerDiagram } from '@shared/voronoi.js';
import * as Logic from '@shared/logic.js';
import * as C from '@shared/constants.js';
import * as E from '@shared/utils.js';
import * as Effects from '@/effects';
import { spawnCastAnimation } from '../services/spriteAnimator.js';
import { getSpriteSheetConfig, getSpriteSheetDurationMs } from '../services/spriteSheets.js';
import {
  getOrCreatePlayerId,
  clearActiveSession
} from '../services/roomCode.js';
import {
  dispatchGameAction,
  leaveRoom
} from '../services/multiplayer.js';
import {
  calculateDynamicTerritoryAreas,
  getFallenUnits,
  resetTerritoryCache
} from '../services/gameTerritory.js';
import { loadGsap } from '../services/gsap.js';
import { getMotionPreference } from '../services/motionPreference.js';
import useDialogFocus from '../hooks/useDialogFocus.js';
import { useMultiplayerSync } from '../hooks/useMultiplayerSync.js';
import {
  deriveActionPresentation,
  PRESENTATION_STATES,
  getAbilitySummary
} from '../services/actionPresentation.js';
import {
  getLatestResultSummary,
  getControlHelpEnabled,
  setControlHelpEnabled,
  INACTIVITY_HELP_MS
} from '../services/feedbackHelpers.js';
import { previewAttack } from '@shared/preview.js';
import { LEVELS, resolveBudget } from '@shared/ai/levels.js';
const AI_PERSONALITIES = ['balanced', 'aggressor', 'turtle'];
const AI_CONFIG_STORAGE_KEY = 'mythic_territories_ai_config';

function freshAiSeed() {
  return (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
}

function loadSavedAiConfig() {
  try {
    const raw = typeof window !== 'undefined' && window.localStorage?.getItem(AI_CONFIG_STORAGE_KEY);
    if (!raw) return { side: 'snow', level: 'normal', personality: 'balanced' };
    const parsed = JSON.parse(raw);
    const side = parsed?.side === 'ash' ? 'ash' : 'snow';
    const level = Object.hasOwn(LEVELS, parsed?.level) ? parsed.level : 'normal';
    const personality = AI_PERSONALITIES.includes(parsed?.personality) ? parsed.personality : 'balanced';
    return { side, level, personality };
  } catch {
    return { side: 'snow', level: 'normal', personality: 'balanced' };
  }
}

function saveAiConfig(cfg) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(AI_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
    }
  } catch {
    // Ignore storage quota/privacy errors
  }
}

export default function Game({ navigateTo }) {
  const [gameState, setGameState] = useState(null);
  const [myTeam, setMyTeam] = useState(null);
  const [imagesLoaded, setImagesLoaded] = useState(false);
  const [flashMessage, setFlashMessage] = useState(null);
  const [playerCount, setPlayerCount] = useState(1);
  const [isOpponentDisconnected, setIsOpponentDisconnected] = useState(false);
  const [disconnectTimeout, setDisconnectTimeout] = useState(60);
  const [eventLog, setEventLog] = useState([]);
  const [hoveredPieceSnapshot, setHoveredPiece] = useState(null);
  const [controlHelpEnabled, setControlHelpEnabledState] = useState(() => getControlHelpEnabled());
  const [controlHelpShownKey, setControlHelpShownKey] = useState(null);
  const [controlsHintExpanded, setControlsHintExpanded] = useState(false);
  const [hoveredMousePos, setHoveredMousePos] = useState(null);
  const [hoveredAbilityKey, setHoveredAbilityKey] = useState(null);
  const [drawerExpanded, setDrawerExpanded] = useState(false);
  const [isCompactLayout, setIsCompactLayout] = useState(
    window.innerWidth <= 1180 || window.innerHeight <= 700
  );
  const [arenaScale, setArenaScale] = useState(1);
  const [battleCountdown, setBattleCountdown] = useState(null);
  const battleCountdownRef = useRef(null);
  const [showGameOverModal, setShowGameOverModal] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [aiThinking, setAiThinking] = useState(false);
  const [aiSetup, setAiSetup] = useState(() => loadSavedAiConfig());
  const [showAiSettings, setShowAiSettings] = useState(false);
  const showAiSettingsRef = useRef(false);
  useEffect(() => {
    showAiSettingsRef.current = showAiSettings;
  }, [showAiSettings]);
  const [timers, setTimers] = useState({ snow: 600, ash: 600 });
  const gameStateRef = useRef(gameState);
  const pageRef = useRef(null);
  const countdownDialogRef = useRef(null);
  const roomMoveIndexRef = useRef(0);
  const roomTurnStartedAtRef = useRef(null);
  const baseTurnTimersRef = useRef({ snow: 600, ash: 600 });
  const lastTimeoutSentAtRef = useRef(0);
  const flashTimerRef = useRef(null);

  const hoveredPiece = useMemo(() => {
    if (!hoveredPieceSnapshot) return null;
    return gameState?.pieces?.find(p => p.id === hoveredPieceSnapshot.id) || null;
  }, [hoveredPieceSnapshot, gameState?.pieces]);
  const disconnectDialogRef = useRef(null);
  const mousePosRef = useRef({ x: 0, y: 0 });
  useDialogFocus(battleCountdown !== null, countdownDialogRef);
  useDialogFocus(isOpponentDisconnected, disconnectDialogRef);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHoveredAbilityKey(null);
  }, [gameState?.selectedPiece?.id, gameState?.currentState]);

  const prefersReducedMotion = () =>
    getMotionPreference() === 'reduced' ||
    (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // Entry animation (opposite of exit: smoothly fade and slide in from -25px down to 0)
  useEffect(() => {
    if (prefersReducedMotion() || !pageRef.current) return;

    let ctx;
    loadGsap().then(gsap => {
      if (pageRef.current?.nodeType === 1) {
        ctx = gsap.context(() => {
          gsap.fromTo(
            pageRef.current,
            { opacity: 0, y: -25 },
            { opacity: 1, y: 0, duration: 0.35, ease: 'power2.out', clearProps: 'transform,opacity' }
          );
        }, pageRef);
      }
    }).catch(console.warn);

    return () => ctx?.revert();
  }, []);

  // Smooth Game Over entrance transition and hover dismissal
  useEffect(() => {
    if (gameState?.gameOver) {
      clearActiveSession();
      // eslint-disable-next-line react-hooks/immutability
      stopHeartbeat();
      if (aiWorkerRef.current) {
        aiWorkerRef.current.terminate();
        aiWorkerRef.current = null;
      }
      aiRequestIdRef.current += 1;
      aiPendingRef.current = false;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAiThinking(false);
      aiHistoryRef.current = [];
      const isWinner = gameState.winner === myTeam;
      if (isWinner) {
        triggerHaptic('victory');
      } else {
        triggerHaptic('defeat');
      }
      setHoveredPiece(null);
      const timer = setTimeout(() => {
        setShowGameOverModal(true);
        requestAnimationFrame(() => {
          setModalVisible(true);
        });
      }, 400);
      return () => clearTimeout(timer);
    } else {
      setShowGameOverModal(false);
      setModalVisible(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState?.gameOver, gameState?.winner, myTeam]);

  useEffect(() => {
    battleCountdownRef.current = battleCountdown;
  }, [battleCountdown]);

  useEffect(() => {
    gameStateRef.current = gameState;
    if (gameState?.timers) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTimers(prev => {
        if (prev.snow !== gameState.timers.snow || prev.ash !== gameState.timers.ash) {
          return { snow: gameState.timers.snow, ash: gameState.timers.ash };
        }
        return prev;
      });
    }
  }, [gameState]);

  // Global 5s Battle Countdown when match begins in multiplayer
  useEffect(() => {
    if (!gameState?.gameStarted || gameState?.gameOver) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setBattleCountdown(null);
      return;
    }

    const targetTime = gameState.battleStartTime;
    if (!targetTime) {
      setBattleCountdown(null);
      return;
    }

    const checkCountdown = () => {
      const diff = targetTime - Date.now();
      if (diff > 0) {
        setBattleCountdown(Math.ceil(diff / 1000));
      } else if (diff > -1000) {
        setBattleCountdown(0);
      } else {
        setBattleCountdown(null);
      }
    };

    checkCountdown();
    const interval = setInterval(checkCountdown, 100);
    return () => clearInterval(interval);
  }, [gameState?.gameStarted, gameState?.battleStartTime, gameState?.gameOver]);

  const preloadedImagesRef = useRef({});
  const renderStateRef = useRef(Logic.createRenderState());
  const aiWorkerRef = useRef(null);
  const aiRequestIdRef = useRef(0);
  const aiPendingRef = useRef(false);
  const aiGameSeedRef = useRef(freshAiSeed());
  const aiHistoryRef = useRef([]);
  const aiFallbackTrackerRef = useRef(createAiFallbackTracker());
  const aiWorkerErrorsRef = useRef(0);
  const aiRequestStartedAtRef = useRef(0);
  const aiRequestCapMsRef = useRef(0);
  const myTeamRef = useRef(myTeam);
  const aiSetupRef = useRef(aiSetup);
  useEffect(() => {
    myTeamRef.current = myTeam;
    aiSetupRef.current = aiSetup;
  });
  const timerIntervalRef = useRef(null);
  const processAnimationEventsRef = useRef(null);
  const handleExitToLobbyRef = useRef(null);
  const checkAITurnRef = useRef(null);

  const params = new URLSearchParams(window.location.search);
  const roomId = params.get('room');
  const gameMode = params.get('mode');
  const isLocal = gameMode === 'local';
  const vsAI = isLocal && !roomId && params.get('ai') === '1';
  const resumeSaveId = isLocal ? params.get('resume') : null;
  const [savedRecord] = useState(() => loadLocalSave(resumeSaveId));
  const format = isLocal && !roomId
    ? normalizeFormat(resumeSaveId ? savedRecord?.battleFormat : params.get('format'))
    : normalizeFormat(gameState?.battleFormat);
  const layout = boardFor({ battleFormat: format }).layout;
  const armySize = layout.bottomLayout.length;
  const activeSaveIdRef = useRef(null);
  const getActiveSaveId = useCallback(() => {
    if (vsAI) {
      return getSaveId({ vsAI: true, format, aiLevel: aiSetupRef.current?.level || params.get('level') || 'normal' });
    }
    if (!activeSaveIdRef.current) {
      activeSaveIdRef.current = getSaveId({ vsAI: false, resumeId: resumeSaveId });
    }
    return activeSaveIdRef.current;
  }, [vsAI, resumeSaveId, format]); // eslint-disable-line react-hooks/exhaustive-deps

  const showEvalBar = Boolean(isLocal || gameState?.gameOver);
  const arenaHeight = showEvalBar ? 1028 : 992;

  useEffect(() => {
    const handleResize = () => {
      const vv = window.visualViewport;
      const vw = vv ? vv.width : window.innerWidth;
      const vh = vv ? vv.height : window.innerHeight;
      const compact = vw <= 1180 || vh <= 700;
      setIsCompactLayout(compact);
      if (!compact) {
        const availableH = Math.max(320, vh - 12);
        const availableW = Math.max(320, vw - 12);
        const sY = availableH / arenaHeight;
        const sX = availableW / 1536;
        setArenaScale(Math.min(sY, sX, 1));
      } else {
        setArenaScale(1);
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    window.visualViewport?.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
    };
  }, [arenaHeight]);

  // Toast/Flash messages
  const showFlash = useCallback((msg, type = 'neutral') => {
    setFlashMessage({ msg, type, exiting: false });
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => {
      setFlashMessage(prev => (prev ? { ...prev, exiting: true } : null));
      flashTimerRef.current = setTimeout(() => {
        flashTimerRef.current = null;
        setFlashMessage(null);
      }, 450);
    }, 2800);
  }, []);

  const forwardProcessAnimationEvents = useCallback((events, gs) => {
    processAnimationEventsRef.current?.(events, gs);
  }, []);
  const forwardExitToLobby = useCallback(() => {
    handleExitToLobbyRef.current?.();
  }, []);

  const { stopHeartbeat, stopSync } = useMultiplayerSync({
    enabled: imagesLoaded && !isLocal,
    roomId,
    assignedTeam: params.get('team') || 'snow',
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
    processAnimationEvents: forwardProcessAnimationEvents,
    onDisbanded: forwardExitToLobby
  });


  // 1. Load board textures first, then warm secondary effect assets without blocking play.
  useEffect(() => {
    let cancelled = false;
    let idleTask = null;
    const preferredBoardKey = params.get('team') === 'ash'
      ? 'gameBackgroundAsh'
      : 'gameBackgroundSnow';
    const criticalSources = {
      [preferredBoardKey]: C.IMAGES[preferredBoardKey]
    };
    const deferredSources = Object.fromEntries(
      Object.entries(C.IMAGES).filter(([key]) => key !== preferredBoardKey)
    );

    E.preloadImages(criticalSources, (imgs) => {
      if (cancelled) return;
      Object.assign(preloadedImagesRef.current, imgs);
      setImagesLoaded(true);

      const loadDeferredAssets = () => {
        E.preloadImages(deferredSources, (secondaryImages) => {
          if (!cancelled) Object.assign(preloadedImagesRef.current, secondaryImages);
        }, { fetchPriority: 'low' });
      };

      idleTask = window.requestIdleCallback
        ? window.requestIdleCallback(loadDeferredAssets, { timeout: 1800 })
        : window.setTimeout(loadDeferredAssets, 500);
    }, { fetchPriority: 'high' });

    return () => {
      cancelled = true;
      if (idleTask !== null) {
        if (window.cancelIdleCallback) window.cancelIdleCallback(idleTask);
        else window.clearTimeout(idleTask);
      }
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (aiWorkerRef.current) aiWorkerRef.current.terminate();
      aiWorkerRef.current = null;
      aiRequestIdRef.current += 1;
      aiPendingRef.current = false;
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Local Game Setup (online sync is handled by useMultiplayerSync)
  useEffect(() => {
    if (!imagesLoaded || !isLocal) return;

    // Local Play Setup (or resume from localStorage save)
    let gs = null;
    if (resumeSaveId) {
      const rehydrated = parseSavedGameState(savedRecord);
      if (rehydrated) {
        gs = rehydrated;
        if (vsAI) {
          const savedSide = savedRecord.playerTeam === 'ash' ? 'ash' : 'snow';
          const savedLevel = savedRecord.aiLevel && Object.hasOwn(LEVELS, savedRecord.aiLevel)
            ? savedRecord.aiLevel
            : aiSetup.level;
          const savedPersonality = savedRecord.aiPersonality && AI_PERSONALITIES.includes(savedRecord.aiPersonality)
            ? savedRecord.aiPersonality
            : aiSetup.personality;
          myTeamRef.current = savedSide;
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setMyTeam(savedSide);
          setAiSetup((prev) => {
            const next = { ...prev, side: savedSide, level: savedLevel, personality: savedPersonality };
            aiSetupRef.current = next;
            saveAiConfig(next);
            return next;
          });
        } else {
          setMyTeam('snow');
        }
        renderStateRef.current = Logic.createRenderState();
        Object.assign(gs, renderStateRef.current);
        gs.images = preloadedImagesRef.current;
        gs.boardImgs = {
          gameBackgroundSnow: preloadedImagesRef.current.gameBackgroundSnow,
          gameBackgroundAsh: preloadedImagesRef.current.gameBackgroundAsh
        };
        gs.timers = gs.timers || { snow: 600, ash: 600 };
        setTimers({ snow: gs.timers.snow ?? 600, ash: gs.timers.ash ?? 600 });
        Logic.updateVoronoiState(gs);
        E.updateBoardMap(gs);
        const resumedClone = cloneState(gs);
        gameStateRef.current = resumedClone;
        setGameState(resumedClone);
        if (vsAI) {
          // eslint-disable-next-line react-hooks/immutability
          aiHistoryRef.current = [aiBoardSig(resumedClone)];
          if (resumedClone.currentTurn !== myTeamRef.current && !resumedClone.gameOver) {
            setTimeout(() => checkAITurnRef.current?.(), 350);
          }
        }
        showFlash('Saved battle resumed.', 'neutral');
        return;
      }
      navigateTo('LOBBY');
      return;
    }

    const initialGs = {};
    Logic.initGameState(initialGs);
    Logic.initGame(initialGs, format);
    gs = Logic.getGameState(initialGs);

    // Client owns UI-only render state separately from rules state
    renderStateRef.current = Logic.createRenderState();
    Object.assign(gs, renderStateRef.current);

    // Attach images so effects.js canvas drawing won't crash
    gs.images = preloadedImagesRef.current;
    gs.boardImgs = {
      gameBackgroundSnow: preloadedImagesRef.current.gameBackgroundSnow,
      gameBackgroundAsh: preloadedImagesRef.current.gameBackgroundAsh
    };

    gs.timers = { snow: 600, ash: 600 };
    if (!vsAI) {
      setMyTeam('snow');
      gs.gameStarted = false;
    } else {
      const teamParam = params.get('team');
      const levelParam = params.get('level');
      const personalityParam = params.get('personality');
      const hasLobbyConfig = Boolean(
        (teamParam === 'ash' || teamParam === 'snow') &&
        (levelParam && Object.hasOwn(LEVELS, levelParam))
      );
      const initialSide = teamParam === 'ash' || teamParam === 'snow' ? teamParam : aiSetup.side;
      const initialLevel = levelParam && Object.hasOwn(LEVELS, levelParam) ? levelParam : aiSetup.level;
      const initialPersonality = personalityParam && AI_PERSONALITIES.includes(personalityParam) ? personalityParam : aiSetup.personality;
      myTeamRef.current = initialSide;
      setMyTeam(initialSide);
      if (teamParam || levelParam || personalityParam) {
        setAiSetup((prev) => {
          const next = { ...prev, side: initialSide, level: initialLevel, personality: initialPersonality };
          aiSetupRef.current = next;
          saveAiConfig(next);
          return next;
        });
      }
      gs.gameStarted = hasLobbyConfig;
      gs.currentTurn = 'snow';
    }

    gs.playerTeam = params.get('team') || 'snow';
    E.updateBoardMap(gs);
    const initialClone = cloneState(gs);
    gameStateRef.current = initialClone;
    setGameState(initialClone);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imagesLoaded]);

  // Local clock ticking interval
  const startCountdown = () => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (vsAI) return;

    let lastTick = Date.now();
    const localTimers = {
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
        localTimers[turn] = Math.max(0, localTimers[turn] - deltaSec);
        localTimers[turn === 'snow' ? 'ash' : 'snow'] = gs.timers?.[turn === 'snow' ? 'ash' : 'snow'] ?? localTimers[turn === 'snow' ? 'ash' : 'snow'];
        remaining = localTimers[turn];
        gs.timers = { ...(gs.timers || { snow: 600, ash: 600 }), [turn]: remaining };
        setTimers({ snow: localTimers.snow, ash: localTimers.ash });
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
  };

  useEffect(() => {
    if (gameState?.gameStarted && !gameState?.gameOver) {
      startCountdown();
    } else {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
    }
    return () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState?.gameStarted, gameState?.gameOver]);

  useEffect(() => {
    if (!gameState?.selectedPiece) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDrawerExpanded(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState?.selectedPiece?.id]);

  const piecesKey = useMemo(() => {
    return gameState?._piecesKey || (gameState?.pieces ? gameState.pieces.map(p => `${p.id}:${Number(p.col).toFixed(2)},${Number(p.row).toFixed(2)},${p.currentHp},${p.isVeteran ? 1 : 0}`).join('|') : '');
  }, [gameState?.pieces, gameState?._piecesKey]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const terrScores = useMemo(() => calculateDynamicTerritoryAreas(gameState), [gameState, piecesKey]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { fallenSnow, fallenAsh } = useMemo(() => getFallenUnits(gameState?.pieces, format), [piecesKey, format]);

  const handleMouseEnterPiece = useCallback((piece, e) => {
    if (gameStateRef.current?.gameOver) return;
    if (e) {
      mousePosRef.current = { x: e.clientX, y: e.clientY };
      setHoveredMousePos({ x: e.clientX, y: e.clientY });
    }
    setHoveredPiece(piece);
  }, []);

  const handleMouseMovePiece = useCallback((piece, e) => {
    if (e) mousePosRef.current = { x: e.clientX, y: e.clientY };
  }, []);

  const handleMouseLeavePiece = useCallback(() => {
    mousePosRef.current = null;
    setHoveredPiece(null);
    setHoveredMousePos(null);
  }, []);

  const handleExitToLobby = () => {
    clearActiveSession();
    stopSync();
    if (roomId) {
      leaveRoom(roomId, getOrCreatePlayerId());
    }

    if (prefersReducedMotion() || !pageRef.current) {
      navigateTo('LOBBY');
      return;
    }

    loadGsap().then(gsap => {
      if (pageRef.current?.nodeType === 1) {
        gsap.to(pageRef.current, {
          opacity: 0,
          y: -25,
          duration: 0.3,
          ease: 'power2.in',
          onComplete: () => navigateTo('LOBBY')
        });
      } else {
        navigateTo('LOBBY');
      }
    }).catch(() => navigateTo('LOBBY'));
  };

  const getOrCreateAiWorker = () => {
    if (!aiWorkerRef.current) {
      // eslint-disable-next-line react-hooks/immutability
      aiWorkerRef.current = new Worker(new URL('../workers/ai.worker.js', import.meta.url), { type: 'module' });
    }
    return aiWorkerRef.current;
  };

  // Web Worker AI player decision execution
  const checkAITurn = () => {
    const currentState = gameStateRef.current;
    if (!isLocal || Boolean(roomId) || !vsAI || !currentState || currentState.gameOver || aiPendingRef.current || showAiSettingsRef.current) return;
    const aiMode = resolveAiMode();
    if (aiMode === 'off') return;

    const activeMyTeam = myTeamRef.current;
    const activeAiSetup = aiSetupRef.current;
    const aiTeam = activeMyTeam === 'snow' ? 'ash' : 'snow';
    if (currentState.currentTurn !== aiTeam) return;

    const worker = getOrCreateAiWorker();
    // eslint-disable-next-line react-hooks/immutability
    const requestId = ++aiRequestIdRef.current;
    // eslint-disable-next-line react-hooks/immutability
    aiPendingRef.current = true;
    setAiThinking(true);

    worker.onmessage = (ev) => {
      if (ev.data?.type === 'PONDER_DONE') return;
      const { bestAction, requestId: responseId } = ev.data;
      if (responseId !== aiRequestIdRef.current) return;
      aiPendingRef.current = false;
      setAiThinking(false);
      const elapsedMs = telemetryNowMs() - aiRequestStartedAtRef.current;
      aiFallbackTrackerRef.current.recordMove(elapsedMs, aiRequestCapMsRef.current);
      const latestState = gameStateRef.current;
      if (!latestState || latestState.gameOver || latestState.currentTurn !== aiTeam || showAiSettingsRef.current) return;
      if (bestAction && bestAction.type !== 'SWITCH_TURN') {
        if (bestAction.type === 'COMPOSITE' && Array.isArray(bestAction.steps)) {
          for (const step of bestAction.steps) {
            processLocalAction(step.type, step.data || {});
          }
        } else if (bestAction.type === 'move') {
          processLocalAction('MOVE', {
            pieceId: bestAction.piece.id,
            r: bestAction.target.row,
            c: bestAction.target.col,
            isHighway: bestAction.target.isHighway || false
          });
        } else if (bestAction.type === 'ability') {
          processLocalAction('ABILITY', {
            pieceId: bestAction.piece.id,
            abilityKey: bestAction.abilityKey,
            target: bestAction.target
          });
        } else if (bestAction.type === 'cancelHitAndRun') {
          processLocalAction('CANCEL_HIT_AND_RUN', {});
        } else {
          // New BOT INTERFACE contract: MOVE, ABILITY, SACRIFICE, RELEASE,
          // ASCENSION_CHOICE, DESPAWN, CANCEL_HIT_AND_RUN, etc.
          processLocalAction(bestAction.type, bestAction.data || {});
        }
      }
      // Low-duty background ponder slice during the human's turn to warm tree reuse.
      setTimeout(() => {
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
    const timeMs = resolveBudget(level, workerState);
    const seed = aiGameSeedRef.current;
    const history = aiHistoryRef.current.slice(-24);
    aiRequestStartedAtRef.current = telemetryNowMs();
    aiRequestCapMsRef.current = timeMs;
    worker.postMessage({
      requestId,
      gameState: workerState,
      aiConfig: { level, personality, timeMs, seed, history, reuseTree: true }
    });
  };

  const openAiSettings = () => {
    showAiSettingsRef.current = true;
    // Cancel any in-flight AI move so it cannot act behind the settings overlay
    // eslint-disable-next-line react-hooks/immutability
    aiRequestIdRef.current += 1;
    // eslint-disable-next-line react-hooks/immutability
    aiPendingRef.current = false;
    setAiThinking(false);
    setShowAiSettings(true);
  };

  const closeAiSettings = () => {
    showAiSettingsRef.current = false;
    setShowAiSettings(false);
    checkAITurn();
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      const gs = gameStateRef.current || gameState;
      const myTurnNow = (isLocal && !vsAI) || gs?.currentTurn === myTeam;
      if (!myTurnNow || gs?.gameOver) return;
      const isTargetingState = [
        'ABILITY_TARGETING',
        'WALL_PLACEMENT_FIRST',
        'WALL_PLACEMENT_SECOND',
        'WALL_PLACEMENT_THIRD'
      ].includes(gs?.currentState);
      if (gs?.pendingHitAndRun) {
        e.preventDefault();
        triggerHaptic('light');
        // eslint-disable-next-line react-hooks/immutability
        sendAction('CANCEL_HIT_AND_RUN', {});
      } else if (isTargetingState || gs?.abilityContext) {
        e.preventDefault();
        triggerHaptic('light');
        sendAction('CANCEL_TARGETING', {});
      } else if (gs?.selectedPiece) {
        e.preventDefault();
        triggerHaptic('light');
        sendAction('SELECT_PIECE', { pieceId: null });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLocal, myTeam, gameState?.gameOver]);

  // Helper to apply local gameplay actions (keeps state transitions pure and runs side effects once outside updater)
  const processLocalAction = (actionType, data) => {
    const prev = gameStateRef.current;
    if (!prev) return;

    const nextState = cloneState(prev);
    nextState.events = [];

    // Load standard Logic engine with current state
    Logic.initGameState(nextState);

    // 1. Apply action via shared dispatcher (keep visual animation flags client-side)
    let turnEnded = false;
    let moveLogText = null;
    const find = (id) => nextState.pieces.find(x => x.id === id);

    {
      let moveSummary = null;
      const actionResult = applyGameAction(nextState, actionType, data, {
        before: (state, type, payload) => {
          if (type === 'MOVE') {
            const mp = find(payload.pieceId);
            if (mp) {
              const defender = C.getPieceAt(payload.r, payload.c, state.pieces);
              if (defender && defender.team !== mp.team) {
                mp.isAnimating = true; // Trigger visual shake/lunge in Piece.jsx
                if (!C.isRangedAttacker(mp)) {
                  mp.meleeLungeTarget = { row: defender.row, col: defender.col, sourceR: mp.row, sourceC: mp.col };
                }
                const preview = E.previewDamage(mp, defender, state);
                if (preview.isFatal) {
                  // Piece dissolve trigger
                  defender.fadeAlpha = 1.0;
                  defender.isFading = true;
                }
                moveSummary = {
                  kind: 'attack',
                  actorId: mp.id,
                  actorName: mp.name || C.PIECE_TYPES[mp.key]?.name || 'Unit',
                  actorTeam: mp.team,
                  defenderId: defender.id,
                  defenderName: defender.name || C.PIECE_TYPES[defender.key]?.name || 'Enemy',
                  defenderHpBefore: typeof defender.currentHp === 'number' ? defender.currentHp : defender.maxHp
                };
              } else {
                moveSummary = {
                  kind: 'move',
                  actorId: mp.id,
                  actorName: mp.name || C.PIECE_TYPES[mp.key]?.name || 'Unit',
                  actorTeam: mp.team,
                  fromR: mp.row,
                  fromC: mp.col
                };
              }
            }
          } else if (type === 'ABILITY' && payload.target) {
            const cp = find(payload.pieceId);
            if (cp) cp.isAnimating = true; // Trigger cast pulse lunge
          }
        }
      });
      turnEnded = actionResult.turnEnded;
      if (moveSummary) {
        if (moveSummary.kind === 'attack') {
          const defAfter = find(moveSummary.defenderId);
          if (!defAfter || (typeof defAfter.currentHp === 'number' && defAfter.currentHp <= 0)) {
            moveLogText = { text: `${moveSummary.actorName} defeated ${moveSummary.defenderName}`, team: moveSummary.actorTeam };
          } else if (typeof defAfter.currentHp === 'number' && typeof moveSummary.defenderHpBefore === 'number') {
            const dealt = Math.max(0, Math.round((moveSummary.defenderHpBefore - defAfter.currentHp) * 10) / 10);
            moveLogText = { text: `${moveSummary.actorName} dealt ${dealt} damage to ${moveSummary.defenderName}`, team: moveSummary.actorTeam };
          }
        } else if (turnEnded) {
          const moved = find(moveSummary.actorId);
          if (moved && (moved.row !== moveSummary.fromR || moved.col !== moveSummary.fromC)) {
            moveLogText = { text: `${moveSummary.actorName} moved`, team: moveSummary.actorTeam };
          }
        }
      }
      E.updateBoardMap(nextState);
    }

    if (moveLogText) {
      setEventLog(prevLog => {
        const entry = { turn: prev.turnCount || 1, text: moveLogText.text, team: moveLogText.team };
        return [entry, ...prevLog].slice(0, 50);
      });
    }

    // Sync and retrieve updated state from logic engine
    const finalState = Logic.getGameState(nextState);

    // Keep preloaded image assets intact
    finalState.images = preloadedImagesRef.current;
    finalState.boardImgs = {
      gameBackgroundSnow: preloadedImagesRef.current.gameBackgroundSnow,
      gameBackgroundAsh: preloadedImagesRef.current.gameBackgroundAsh
    };
    finalState.playerTeam = myTeamRef.current || myTeam || 'snow';

    // Handle visual animation ticks once synchronously
    if (nextState.events && nextState.events.length > 0) {
      processAnimationEvents(nextState.events, finalState);
    }

    const committedState = cloneState(finalState);
    gameStateRef.current = committedState;
    setGameState(committedState);
    if (isLocal) {
      const saveId = getActiveSaveId();
      if (committedState.gameOver) {
        deleteLocalSave(saveId);
      } else if (committedState.gameStarted) {
        saveLocalGame(saveId, committedState, {
          mode: vsAI ? 'ai' : 'local',
          playerTeam: myTeamRef.current || committedState.playerTeam || 'snow',
          aiLevel: aiSetupRef.current?.level,
          aiPersonality: aiSetupRef.current?.personality
        });
      }
    }

    if (vsAI && committedState.gameStarted && !committedState.gameOver) {
      const nextHistory = aiHistoryRef.current.slice(-23);
      nextHistory.push(aiBoardSig(committedState));
      // eslint-disable-next-line react-hooks/immutability
      aiHistoryRef.current = nextHistory;
    }

    // Check if AI turn scheduled
    if (vsAI && finalState.gameStarted && finalState.currentTurn !== myTeamRef.current && !finalState.gameOver) {
      setTimeout(checkAITurn, 500);
    }
  };

  // Visual effects trigger hook
  const processAnimationEvents = (events, gs) => {
    const stylizeBattleLog = (raw) => {
      if (!raw || typeof raw !== 'string') return raw;
      return raw
        .replace(/\bhealed by\b/gi, 'restored by')
        .replace(/\btook (\d+) damage\b/gi, 'suffers $1 ruinous damage')
        .replace(/\bdealt (\d+) damage\b/gi, 'unleashes $1 damage')
        .replace(/\bdestroyed\b/gi, 'shattered')
        .replace(/\bdefeated\b/gi, 'vanquished')
        .replace(/\braised a Glacial Wall!\b/gi, 'raises an unyielding Glacial Wall!')
        .replace(/\bhas secured victory!\b/gi, 'claims dominion over the realm!');
    };

    events.forEach(event => {
      switch (event.type) {
        case 'TOAST_ERROR':
          showFlash(event.message || 'Invalid action', 'error');
          break;
        case 'FLASH': {
          const msg = stylizeBattleLog(event.message || '');
          const isDirectionPrompt = /^(Wall: Select|Fate Link: Select|Select |Target )/i.test(msg);
          if (!isDirectionPrompt) {
            setEventLog(prev => {
              const turn = gs?.turnCount || 1;
              const team = event.team === 'snow' ? 'snow' : event.team === 'ash' ? 'ash' : 'neutral';
              if (prev[0] && prev[0].text === msg && prev[0].turn === turn && prev[0].team === team) {
                return prev;
              }
              return [{ text: msg, turn, team }, ...prev.slice(0, 49)];
            });
          }
          break;
        }

        case 'BATTLE_LOG': {
          const styledMsg = stylizeBattleLog(event.message);
          setEventLog(prev => {
            const turn = gs?.turnCount || 1;
            const team = event.team === 'snow' ? 'snow' : event.team === 'ash' ? 'ash' : 'neutral';
            if (prev[0] && prev[0].text === styledMsg && prev[0].turn === turn && prev[0].team === team) {
              return prev;
            }
            return [{ text: styledMsg, turn, team }, ...prev.slice(0, 49)];
          });
          break;
        }

        case 'GAME_OVER':
          soundEngine.playSfx(isLocal || event.winningTeam === myTeam ? 'victory' : 'defeat');
          setEventLog(prev => [{
            text: `VICTORY: House ${event.winningTeam === 'snow' ? 'FROST' : 'ASH'} claims dominion over the realm!`,
            turn: gs?.turnCount || 1,
            team: event.winningTeam === 'snow' ? 'snow' : 'ash'
          }, ...prev.slice(0, 49)]);
          break;

        case 'ANIMATION':
          // Trigger particles inside effects.js canvas systems
          playVisualParticleAnimation(event, gs);
          break;

        case 'BOTTOM_WARNING':
          if (event.message) {
            soundEngine.playSfx('invalidWarning');
            showFlash(event.message, 'error');
          }
          break;

        case 'RESET_GAME':
          setEventLog([]);
          gs.frostfallBlessings = [];
          gs.knownFrostfallBlessings = [];
          gs.dyingFrostfallBlessings = [];
          gs.frostfallShards = [];
          gs.frostVignette = null;
          gs.deathMeteors = [];
          gs.deathMeteorAnimations = [];
          gs.blizzardStorms = [];
          gs.glacialFractureAnimations = [];
          gs.aColdFarewellAnimations = [];
          gs.fateLinks = [];
          gs.fateLinkAnimations = [];
          gs.farewellVignette = null;
          gs.dyingPieces = [];
          soundEngine.stopAllLoopingSfx(0.25);
          Effects.initParticles(gs);
          resetTerritoryCache();
          break;
      }
    });
  };

  // Map incoming visual events to effects.js spawning arrays
  const playVisualParticleAnimation = (anim, gs) => dispatchVisualParticleAnimation(anim, gs, { setGameState });

  useEffect(() => {
    processAnimationEventsRef.current = processAnimationEvents;
    handleExitToLobbyRef.current = handleExitToLobby;
    checkAITurnRef.current = checkAITurn;
  });

  // Automatically start the AI when it is the AI's turn (e.g., player chooses Ash and Snow moves first)
  useEffect(() => {
    if (!imagesLoaded || !isLocal || Boolean(roomId) || !vsAI || !gameState?.gameStarted || gameState?.gameOver || showAiSettings) return;
    if (gameState.currentTurn === myTeam || aiPendingRef.current) return;
    const t = setTimeout(() => {
      checkAITurnRef.current?.();
    }, 250);
    return () => clearTimeout(t);
  }, [imagesLoaded, isLocal, roomId, vsAI, gameState?.gameStarted, gameState?.gameOver, gameState?.currentTurn, myTeam, showAiSettings]);

  useEffect(() => {
    if (!isLocal) return undefined;
    const flushSave = () => {
      const gs = gameStateRef.current;
      if (!gs || gs.gameOver || !gs.gameStarted) return;
      saveLocalGame(getActiveSaveId(), gs, {
        mode: vsAI ? 'ai' : 'local',
        playerTeam: myTeamRef.current || gs.playerTeam || 'snow',
        aiLevel: aiSetupRef.current?.level,
        aiPersonality: aiSetupRef.current?.personality
      });
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushSave();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', flushSave);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', flushSave);
    };
  }, [isLocal, vsAI, getActiveSaveId]);

  useEffect(() => {
    return () => {
      soundEngine.stopAllLoopingSfx(0.25);
    };
  }, []);

  // Main input action dispatch bridge
  const isCountdownActive = (gs) => {
    const cd = battleCountdownRef.current;
    if (cd !== null && cd > 0) return true;
    return !!(gs?.battleStartTime && Date.now() < gs.battleStartTime);
  };

  const sendAction = (actionType, data) => {
    const currentGs = gameStateRef.current;
    if (isCountdownActive(currentGs)) return;
    if (vsAI && currentGs?.gameStarted && !currentGs?.gameOver && currentGs?.currentTurn !== myTeamRef.current) return;
    if (['ABILITY', 'HANDLE_CLICK'].includes(actionType)) {
      triggerHaptic('ability');
    } else if (['SACRIFICE', 'RELEASE', 'ASCENSION_CHOICE'].includes(actionType)) {
      triggerHaptic('medium');
    }
    if (isLocal) {
      processLocalAction(actionType, data);
    } else {
      if (actionType === 'SELECT_PIECE') {
        const currentState = gameStateRef.current?.currentState;
        const wasTargeting = [
          'ABILITY_TARGETING',
          'WALL_PLACEMENT_FIRST',
          'WALL_PLACEMENT_SECOND',
          'WALL_PLACEMENT_THIRD'
        ].includes(currentState);
        processLocalAction(actionType, data);
        if (wasTargeting) {
          dispatchGameAction(roomId, getOrCreatePlayerId(), 'CANCEL_TARGETING', {}, roomMoveIndexRef.current).catch(console.warn);
        }
        return;
      }
      const playerId = getOrCreatePlayerId();
      dispatchGameAction(roomId, playerId, actionType, data, roomMoveIndexRef.current).catch(err => {
        console.warn('Action dispatch failed:', err);
        showFlash(err?.message || 'Action rejected by server.', 'neutral');
      });
    }
  };

  const handleStartReset = (opts = {}) => {
    if (!isLocal) return; // In multiplayer, match start & turns are automated
    const autoStart = Boolean(opts?.autoStart);
    const overrideSide = opts?.side === 'ash' || opts?.side === 'snow' ? opts.side : null;
    if (overrideSide) {
      myTeamRef.current = overrideSide;
      setMyTeam(overrideSide);
    }
    if (aiWorkerRef.current) {
      aiWorkerRef.current.terminate();
      // eslint-disable-next-line react-hooks/immutability
      aiWorkerRef.current = null;
    }
    // eslint-disable-next-line react-hooks/immutability
    aiRequestIdRef.current += 1;
    // eslint-disable-next-line react-hooks/immutability
    aiPendingRef.current = false;
    setAiThinking(false);
    aiGameSeedRef.current = freshAiSeed();
    // eslint-disable-next-line react-hooks/immutability
    aiHistoryRef.current = [];
    aiFallbackTrackerRef.current.reset();
    aiWorkerErrorsRef.current = 0;
    setTimers({ snow: 600, ash: 600 });
    const prev = gameStateRef.current;
    if (!prev) return;
    const gs = cloneState(prev);
    const startingNow = !gs.gameStarted && !autoStart;
    if (startingNow) {
      gs.gameStarted = true;
      gs.playerTeam = myTeamRef.current || 'snow';
      gs.timers = { snow: 600, ash: 600 };
      const committed = cloneState(gs);
      gameStateRef.current = committed;
      setGameState(committed);
      if (vsAI) {
        aiHistoryRef.current = [aiBoardSig(committed)];
      }
      if (vsAI && committed.currentTurn !== myTeamRef.current && !committed.gameOver) {
        setTimeout(checkAITurn, 200);
      }
    } else {
      Logic.initGameState(gs);
      Logic.initGame(gs, format);
      const nextGs = Logic.getGameState(gs);
      nextGs.images = preloadedImagesRef.current;
      nextGs.boardImgs = {
        gameBackgroundSnow: preloadedImagesRef.current.gameBackgroundSnow,
        gameBackgroundAsh: preloadedImagesRef.current.gameBackgroundAsh
      };
      nextGs.playerTeam = overrideSide || myTeamRef.current || 'snow';
      nextGs.gameStarted = autoStart;
      nextGs.timers = { snow: 600, ash: 600 };
      nextGs.frostfallBlessings = [];
      nextGs.deathMeteors = [];
      nextGs.blizzardStorms = [];
      nextGs.glacialWalls = [];
      nextGs.wallPoints = [];
      nextGs.unstableGrounds = [];
      nextGs.snowTerritory = new Set();
      nextGs.ashTerritory = new Set();
      nextGs.territoryCaptureTurn = {};
      delete nextGs._piecesKey;
      delete nextGs._voronoiKey;
      delete nextGs.voronoiData;
      Logic.updateVoronoiState(nextGs);
      renderStateRef.current = Logic.createRenderState();
      Object.assign(nextGs, renderStateRef.current);
      Effects.initParticles(nextGs);
      resetTerritoryCache();
      E.updateBoardMap(nextGs);
      deleteLocalSave(getActiveSaveId());
      if (!vsAI) activeSaveIdRef.current = getSaveId({ vsAI: false });
      setEventLog([]);
      const committed = cloneState(nextGs);
      gameStateRef.current = committed;
      setGameState(committed);
      if (autoStart && vsAI) {
        aiHistoryRef.current = [aiBoardSig(committed)];
        if (committed.currentTurn !== myTeamRef.current && !committed.gameOver) {
          setTimeout(checkAITurn, 200);
        }
      }
    }
  };

  // Board clicking routers
  const handleBoardClick = (r, c) => {
    if (battleCountdown !== null && battleCountdown > 0) return;
    const currentGs = gameStateRef.current || gameState;
    const isMyTurn = (isLocal && !vsAI) || currentGs?.currentTurn === myTeam;
    if (!isMyTurn || currentGs?.gameOver) return;

    if (currentGs?.pendingHitAndRun) {
      const hrPiece = currentGs.pieces.find(p => p.id === currentGs.pendingHitAndRun.pieceId);
      if (!hrPiece) {
        sendAction('CANCEL_HIT_AND_RUN', {});
        return;
      }
      if (Math.hypot((hrPiece.row + 0.5) - r, (hrPiece.col + 0.5) - c) <= 0.65) {
        triggerHaptic('light');
        sendAction('CANCEL_HIT_AND_RUN', {});
        return;
      }
      const validMoves = E.getValidMoves ? E.getValidMoves(hrPiece, currentGs) : [];
      const matchingCell = validMoves.find(m => Math.abs(r - ((m.row ?? m.r) + 0.5)) <= 0.55 && Math.abs(c - ((m.col ?? m.c) + 0.5)) <= 0.55);
      if (matchingCell) {
        triggerHaptic('move');
        sendAction('MOVE', { pieceId: hrPiece.id, r: matchingCell.row ?? matchingCell.r, c: matchingCell.col ?? matchingCell.c, isHighway: false });
      }
      return;
    }

    if (currentGs?.currentState === 'ABILITY_TARGETING' || currentGs?.currentState === 'WALL_PLACEMENT_FIRST' || currentGs?.currentState === 'WALL_PLACEMENT_SECOND' || currentGs?.currentState === 'WALL_PLACEMENT_THIRD') {
      triggerHaptic('ability');
      sendAction('HANDLE_CLICK', { r, c });
    } else if (currentGs?.selectedPiece) {
      // Check if clicking on or near an allied piece (within body radius 0.65 from unit center)
      const alliedPiece = currentGs.pieces.find(
        p => p.team === currentGs.selectedPiece.team && Math.hypot((p.row + 0.5) - r, (p.col + 0.5) - c) <= 0.65
      );

      if (alliedPiece) {
        if (alliedPiece.id === currentGs.selectedPiece.id) {
          triggerHaptic('light');
          sendAction('SELECT_PIECE', { pieceId: null });
        } else {
          triggerHaptic('select');
          sendAction('SELECT_PIECE', { pieceId: alliedPiece.id });
        }
      } else {
        // Check if destination is within continuous agility radius or matches a legal BFS path tile
        const selCenterR = currentGs.selectedPiece.row + 0.5;
        const selCenterC = currentGs.selectedPiece.col + 0.5;
        const dist = Math.hypot(r - selCenterR, c - selCenterC);
        const maxRadius = E.getPieceMoveRadius ? E.getPieceMoveRadius(currentGs.selectedPiece, currentGs) : (currentGs.selectedPiece.agility || 2);
        const attackRadius = E.attackLimit(currentGs.selectedPiece, currentGs);

        const validMoves = E.getValidMoves ? E.getValidMoves(currentGs.selectedPiece, currentGs) : [];
        const matchingLegalCell = validMoves.find(m => {
          const mr = m.row !== undefined ? m.row : m.r;
          const mc = m.col !== undefined ? m.col : m.c;
          return Math.abs(r - (mr + 0.5)) <= 0.55 && Math.abs(c - (mc + 0.5)) <= 0.55;
        });

        if (dist <= Math.max(maxRadius + 0.15, attackRadius) || matchingLegalCell) {
          // Check if clicking near an enemy piece to trigger capture/combat
          const defender = currentGs.pieces.find(
            p => p.team !== currentGs.selectedPiece.team && Math.hypot((p.row + 0.5) - r, (p.col + 0.5) - c) <= 0.65
          );

          if (defender) {
            const targetDistance = Math.hypot(defender.row - currentGs.selectedPiece.row, defender.col - currentGs.selectedPiece.col);
            if (targetDistance > attackRadius && !matchingLegalCell?.isIcyHighway && !matchingLegalCell?.isAcrobatJump) {
              triggerHaptic('error');
              return;
            }
            const los = C.hasLineOfSight(currentGs.selectedPiece.row, currentGs.selectedPiece.col, defender.row, defender.col, currentGs, {
              ignoredPieceId: currentGs.selectedPiece.id,
              targetPieceId: defender.id
            });
            if (!los.hasLos) {
              triggerHaptic('error');
              return;
            }
            triggerHaptic('capture');
            sendAction('MOVE', { pieceId: currentGs.selectedPiece.id, r: defender.row, c: defender.col, isHighway: false });
          } else if (dist <= maxRadius + 0.15) {
            const { min, max } = boardFor(currentGs);
            const placeRow = Math.max(min, Math.min(max, r - 0.5));
            const placeCol = Math.max(min, Math.min(max, c - 0.5));
            const los = C.hasLineOfSight(currentGs.selectedPiece.row, currentGs.selectedPiece.col, placeRow, placeCol, currentGs, {
              ignoredPieceId: currentGs.selectedPiece.id
            });
            if (!los.hasLos) {
              triggerHaptic('error');
              return;
            }
            triggerHaptic('move');
            sendAction('MOVE', {
              pieceId: currentGs.selectedPiece.id,
              r: Number(placeRow.toFixed(2)),
              c: Number(placeCol.toFixed(2)),
              isHighway: false
            });
          } else if (matchingLegalCell) {
            // Legal grid-based move (e.g. stepping around allies or along BFS paths)
            const placeRow = matchingLegalCell.row !== undefined ? matchingLegalCell.row : matchingLegalCell.r;
            const placeCol = matchingLegalCell.col !== undefined ? matchingLegalCell.col : matchingLegalCell.c;
            const los = C.hasLineOfSight(currentGs.selectedPiece.row, currentGs.selectedPiece.col, placeRow, placeCol, currentGs, {
              ignoredPieceId: currentGs.selectedPiece.id
            });
            if (!los.hasLos) {
              triggerHaptic('error');
              return;
            }
            triggerHaptic('move');
            sendAction('MOVE', { pieceId: currentGs.selectedPiece.id, r: placeRow, c: placeCol, isHighway: matchingLegalCell.isHighway || false });
          }
        } else {
          triggerHaptic('light');
          sendAction('SELECT_PIECE', { pieceId: null });
        }
      }
    } else {
      // No piece currently selected: allow selecting an allied piece by clicking on or near it
      const activeTeam = isLocal ? currentGs.currentTurn : myTeam;
      const clickedAlly = currentGs.pieces.find(
        p => p.team === activeTeam && Math.hypot((p.row + 0.5) - r, (p.col + 0.5) - c) <= 0.65
      );
      if (clickedAlly) {
        triggerHaptic('select');
        sendAction('SELECT_PIECE', { pieceId: clickedAlly.id });
      }
    }
  };

  const handleCellClick = (r, c) => {
    handleBoardClick(r, c);
  };

  const handlePieceClick = (piece) => {
    const currentGs = gameStateRef.current || gameState;
    if (isCountdownActive(currentGs)) return;
    const isMyTurn = (isLocal && !vsAI) || currentGs?.currentTurn === myTeam;
    if (!isMyTurn || currentGs?.gameOver) return;

    const allowedSelectTeam = (isLocal && !vsAI) ? currentGs.currentTurn : myTeam;
    const isAllowedPiece = piece.team === allowedSelectTeam;
    const isAbilityTargeting = currentGs?.currentState === 'ABILITY_TARGETING';

    if (currentGs?.pendingHitAndRun) {
      if (piece.id === currentGs.pendingHitAndRun.pieceId) {
        triggerHaptic('light');
        sendAction('CANCEL_HIT_AND_RUN', {});
      }
      return;
    }

    if (isAbilityTargeting) {
      triggerHaptic('ability');
      sendAction('HANDLE_CLICK', { r: piece.row + 0.5, c: piece.col + 0.5 });
    } else if (isAllowedPiece) {
      if (currentGs?.selectedPiece?.id === piece.id) {
        triggerHaptic('light');
        sendAction('SELECT_PIECE', { pieceId: null });
      } else {
        triggerHaptic('select');
        sendAction('SELECT_PIECE', { pieceId: piece.id });
      }
    } else if (currentGs?.selectedPiece) {
      // Initiate attack/lunge checks
      const dist = Math.hypot(piece.row - currentGs.selectedPiece.row, piece.col - currentGs.selectedPiece.col);
      if (dist <= E.attackLimit(currentGs.selectedPiece, currentGs)) {
        const los = C.hasLineOfSight(currentGs.selectedPiece.row, currentGs.selectedPiece.col, piece.row, piece.col, currentGs, {
          ignoredPieceId: currentGs.selectedPiece.id,
          targetPieceId: piece.id
        });
        if (!los.hasLos) {
          triggerHaptic('error');
          return;
        }
        triggerHaptic('capture');
        sendAction('MOVE', { pieceId: currentGs.selectedPiece.id, r: piece.row, c: piece.col, isHighway: false });
      }
    }
  };

  const selectedPiece = gameState?.selectedPiece;
  const selectedPieceName = selectedPiece
    ? (selectedPiece.name || C.PIECE_TYPES[selectedPiece.key]?.name || 'Selected Unit')
    : '';
  const hasPrimaryAbility = !!selectedPiece?.ability && selectedPiece.ability.key !== 'Siphon';
  const hasSecondaryAbility = !!selectedPiece?.secondaryAbilityKey && !!C.ABILITIES[selectedPiece.secondaryAbilityKey];
  const canDespawn = !!selectedPiece && selectedPiece.key === 'snowIceWisp';
  const handleLungeComplete = useCallback((pieceId) => {
    setGameState(prev => {
      if (!prev?.pieces) return prev;
      const target = prev.pieces.find(p => p.id === pieceId);
      if (!target || !target.isAnimating) return prev;
      const captured = target.meleeLungeTarget?.capturedPiece;
      if (captured && Effects.triggerShatterCapture) {
        const shatterColor = captured.team === 'ash' ? '#ff4400' : '#00ccff';
        Effects.triggerShatterCapture(
          (captured.col + 0.5) * C.CELL_SIZE,
          (captured.row + 0.5) * C.CELL_SIZE,
          shatterColor
        );
      }
      const next = cloneState(prev);
      const nextTarget = next.pieces.find(p => p.id === pieceId);
      if (nextTarget) {
        nextTarget.isAnimating = false;
        delete nextTarget.meleeLungeTarget;
      }
      if (captured && Array.isArray(next.dyingPieces)) {
        const deathCfg = getMotionPreference() !== 'reduced'
          ? getSpriteSheetConfig(captured.key, 'death')
          : null;
        if (deathCfg) {
          const deathDurationMs = getSpriteSheetDurationMs(deathCfg);
          next.dyingPieces = next.dyingPieces.map(dp =>
            dp.id === captured.id ? { ...dp, isDyingActive: true } : dp
          );
          setTimeout(() => {
            setGameState(p => {
              if (!p) return p;
              const updatedPieces = p.pieces?.map(piece => {
                if (piece.id !== pieceId || !piece.deferredCaptureTarget) return piece;
                const { row, col } = piece.deferredCaptureTarget;
                const nextPiece = { ...piece, row, col };
                delete nextPiece.deferredCaptureTarget;
                return nextPiece;
              });
              return {
                ...p,
                ...(updatedPieces ? { pieces: updatedPieces } : {}),
                dyingPieces: Array.isArray(p.dyingPieces)
                  ? p.dyingPieces.filter(dp => dp.id !== captured.id)
                  : p.dyingPieces
              };
            });
          }, deathDurationMs);
        } else {
          next.dyingPieces = next.dyingPieces.filter(dp => dp.id !== captured.id);
        }
      }
      return next;
    });
  }, []);

  const isMyTurn = (isLocal && !vsAI) || gameState?.currentTurn === myTeam;
  const turnLabel = gameState?.gameOver
    ? 'GAME OVER'
    : `TURN ${gameState?.turnCount || 1}: ${gameState?.currentTurn === 'ash' ? 'ASH' : 'FROST'}`;

  const controlHelpKey = `${gameState?.turnCount || 0}:${selectedPiece?.id || ''}:${eventLog.length}`;
  const isHelpEligible = Boolean(
    isLocal && controlHelpEnabled && isMyTurn && !gameState?.gameOver && battleCountdown === null && !showAiSettings
  );
  const showControlHelp = isHelpEligible && controlHelpShownKey === controlHelpKey;

  useEffect(() => {
    if (!isHelpEligible) return undefined;
    let timer = null;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      if (typeof document !== 'undefined' && document.hidden) return;
      timer = setTimeout(() => {
        setControlHelpShownKey(controlHelpKey);
      }, INACTIVITY_HELP_MS);
    };
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
      } else {
        schedule();
      }
    };
    schedule();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    return () => {
      if (timer) clearTimeout(timer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [isHelpEligible, controlHelpKey]);

  const lastResultSummary = useMemo(
    () => getLatestResultSummary(eventLog, gameState?.currentTurn),
    [eventLog, gameState?.currentTurn]
  );

  const hoveredAttackPreview = useMemo(() => {
    if (!isMyTurn || !selectedPiece || !hoveredPiece || !gameState || gameState.gameOver) return null;
    if (hoveredPiece.team === selectedPiece.team) return null;
    return previewAttack(selectedPiece, hoveredPiece, gameState);
  }, [isMyTurn, selectedPiece, hoveredPiece, gameState]);

  const actionPresentation = useMemo(() => {
    const isFirstPlayableTurn = Boolean(
      isMyTurn &&
      !gameState?.gameOver &&
      (gameState?.turnCount || 1) === 1 &&
      !selectedPiece &&
      !gameState?.pendingHitAndRun &&
      !gameState?.abilityContext
    );
    return deriveActionPresentation(gameState, {
      viewerTeam: isLocal && !vsAI ? (gameState?.currentTurn || 'snow') : myTeam,
      isMyTurn,
      isOpponentDisconnected,
      countdownSeconds: battleCountdown,
      selectedPiece,
      canDespawn,
      isFirstPlayableTurn,
      lastResultSummary
    });
  }, [
    gameState,
    isLocal,
    vsAI,
    myTeam,
    isMyTurn,
    isOpponentDisconnected,
    battleCountdown,
    selectedPiece,
    canDespawn,
    lastResultSummary
  ]);

  // Main UI returns
  if (!imagesLoaded) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-void-black text-on-surface">
        <div className="w-10 h-10 border-4 border-t-ember-gold border-outline/20 rounded-full animate-spin mb-4" />
        <p className="font-label-caps text-xs tracking-widest text-on-surface-variant font-bold">PREPARING THE BATTLEFIELD...</p>
      </div>
    );
  }

  return (
    <div ref={pageRef} className="game-screen text-on-surface select-none font-body-md overflow-hidden w-full h-screen h-[100dvh] max-h-screen max-h-[100dvh] flex flex-col items-center justify-start relative">

      {/* Atmospheric Battlefield Page Background */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden select-none z-0">
        <picture className="w-full h-full block pointer-events-none select-none">
          <source media="(max-width: 767px) and (orientation: portrait)" srcSet="/images/menu-bg-mobile.webp" />
          <img
            src="/images/menu-bg.webp"
            alt="Battlefield Arena"
            className="w-full h-full object-cover object-center pointer-events-none select-none opacity-45"
            fetchPriority="high"
            decoding="async"
          />
        </picture>
        <div className="absolute inset-0 bg-gradient-to-t from-void-black via-transparent to-void-black/80" />
        <div className="absolute inset-0 bg-void-black/45" />
        <div className="absolute inset-y-0 left-0 w-1/2 bg-[radial-gradient(circle_at_0%_50%,rgba(56,189,248,0.22),transparent_70%)]" />
        <div className="absolute inset-y-0 right-0 w-1/2 bg-[radial-gradient(circle_at_100%_50%,rgba(239,68,68,0.22),transparent_70%)]" />
      </div>

      {/* 5-Second Global Battle Countdown Overlay */}
      {battleCountdown !== null && (
        <div
          ref={countdownDialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="battle-countdown-title"
          tabIndex={-1}
          className="fixed inset-0 z-[9999] flex flex-col items-center justify-center overflow-hidden bg-void-black/92 backdrop-blur-md pointer-events-auto transition-opacity duration-300"
        >
          {/* Single seamless ambient ember-gold backdrop */}
          <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
            <div
              className="absolute -inset-[25%]"
              style={{
                background:
                  battleCountdown > 0
                    ? 'radial-gradient(circle at 50% 48%, rgba(245,158,11,0.22) 0%, rgba(217,119,6,0.07) 36%, transparent 66%)'
                    : 'radial-gradient(circle at 50% 48%, rgba(56,189,248,0.22) 0%, rgba(16,185,129,0.08) 36%, transparent 66%)'
              }}
            />
          </div>

          <div className="relative z-10 flex flex-col items-center text-center px-6 w-full max-w-md">
            <span className="font-label-caps text-[10px] sm:text-xs tracking-[0.34em] text-ember-gold/85 uppercase">
              Both Commanders Connected
            </span>
            <h2 id="battle-countdown-title" className="almendra-font mt-1.5 text-2xl sm:text-4xl font-bold tracking-[0.14em] text-pure-snow uppercase">
              {battleCountdown > 0 ? 'Battle Commences In' : 'Battle Commences!'}
            </h2>

            <div className="relative flex items-center justify-center my-8">
              {battleCountdown > 0 ? (
                <span
                  key={battleCountdown}
                  className="rye-font text-7xl sm:text-8xl font-black text-ember-gold tabular-nums drop-shadow-[0_0_32px_rgba(245,158,11,0.75)] animate-pulse"
                >
                  {battleCountdown}
                </span>
              ) : (
                <span className="font-label-caps tracking-[0.3em] text-lg sm:text-2xl font-bold text-ice-light uppercase drop-shadow-[0_0_24px_rgba(165,243,252,0.7)] animate-pulse">
                  Frost Commands First
                </span>
              )}
            </div>

            <div aria-hidden="true" className="h-px w-32 bg-gradient-to-r from-transparent via-outline/40 to-transparent" />
            <p className="mt-4 text-on-surface-variant/85 font-label-caps text-[10px] sm:text-xs tracking-[0.26em] uppercase">
              {battleCountdown > 0 ? 'Synchronizing elemental battlefield...' : 'The war for dominion begins!'}
            </p>
          </div>
        </div>
      )}

      {/* Disconnect Overlay */}
      {isOpponentDisconnected && (
        <div
          id="disconnectModal"
          ref={disconnectDialogRef}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="disconnectMessage"
          tabIndex={-1}
          className="fixed inset-0 z-[10000] flex flex-col items-center justify-center overflow-hidden bg-void-black/92 backdrop-blur-md p-6"
        >
          {/* Single seamless ambient magma backdrop */}
          <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
            <div
              className="absolute -inset-[25%]"
              style={{
                background:
                  'radial-gradient(circle at 50% 45%, rgba(249,115,22,0.22) 0%, rgba(239,68,68,0.08) 36%, transparent 66%)'
              }}
            />
          </div>

          <div className="relative z-10 flex w-full max-w-md flex-col items-center text-center">
            <WifiOff
              className="mb-4 h-12 w-12 text-magma-core animate-pulse drop-shadow-[0_0_20px_rgba(249,115,22,0.55)]"
              aria-hidden="true"
            />
            <p className="font-label-caps text-[10px] tracking-[0.34em] text-magma-core/85 uppercase">
              Connection Lost
            </p>
            <h2
              id="disconnectMessage"
              className="almendra-font mt-1.5 text-2xl sm:text-4xl font-bold tracking-[0.12em] text-pure-snow uppercase"
            >
              Opponent Disconnected
            </h2>
            <p className="font-label-caps mt-3 text-xs tracking-[0.26em] text-on-surface-variant uppercase">
              Closing in <span className="text-ember-gold tabular-nums">{disconnectTimeout}s</span>
            </p>

            {/* Crisp countdown bar */}
            <div
              aria-hidden="true"
              className="mt-5 h-[2px] w-full max-w-xs overflow-hidden rounded-full bg-outline/25"
            >
              <div
                className="h-full bg-magma-core shadow-[0_0_14px_rgba(249,115,22,0.75)] transition-all duration-1000 ease-linear"
                style={{ width: `${Math.max(0, Math.min(100, (disconnectTimeout / 60) * 100))}%` }}
              />
            </div>

            <button
              id="mainMenuBtn"
              type="button"
              onClick={handleExitToLobby}
              className="mt-8 flex min-h-12 cursor-pointer items-center justify-center rounded-full bg-white/[0.06] hover:bg-magma-core/25 px-9 py-3 font-label-caps text-xs font-bold tracking-[0.24em] text-pure-snow uppercase transition-all duration-200 hover:scale-[1.03] active:scale-[0.98]"
            >
              Go to Main Menu
            </button>
          </div>
        </div>
      )}

      <AiSetupOverlay
        battleFormat={format}
        visible={Boolean(isLocal && !roomId && vsAI && gameState && !gameState.gameOver && (showAiSettings || !gameState.gameStarted))}
        backLabel={showAiSettings ? 'Back to Game' : 'Back to Modes'}
        onBack={() => {
          if (showAiSettings) closeAiSettings();
          else handleExitToLobby();
        }}
        onStart={(cfg) => {
          setAiSetup(cfg);
          aiSetupRef.current = cfg;
          setMyTeam(cfg.side);
          myTeamRef.current = cfg.side;
          saveAiConfig(cfg);
          showAiSettingsRef.current = false;
          setShowAiSettings(false);
          handleStartReset({ autoStart: true, side: cfg.side });
        }}
      />

      {/* Ascension Modal */}
      {gameState?.pendingAscension && (
        <Suspense fallback={null}>
          <AscensionModal gameState={gameState} sendAction={sendAction} isLocal={isLocal} myTeam={myTeam} />
        </Suspense>
      )}

      {/* Floating Flash Toast Notification */}
      {flashMessage && (
        <div id="flashMessage" className={`floating-flash-toast-container${flashMessage.exiting ? ' exiting' : ''}`} role="status" aria-live="polite">
          <span className="toast-chain toast-chain-left" aria-hidden="true" />
          <span className="toast-chain toast-chain-right" aria-hidden="true" />
          <div className={`floating-flash-toast ${
            flashMessage.type === 'snow' ? 'snow' : 
            flashMessage.type === 'ash' ? 'ash' : 
            flashMessage.type === 'error' ? 'error' : 'neutral'
          }`}>
            <AlertCircle className="flash-toast-icon" aria-hidden="true" />
            <span className="flash-toast-text">{flashMessage.msg}</span>
            <button 
              type="button"
              className="flash-toast-close"
              aria-label="Dismiss alert"
              onClick={() => setFlashMessage(null)}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Ability / Tether / Hit-and-Run Prompt Action Banner */}
      {(() => {
        const isHitAndRunPending = !!gameState?.pendingHitAndRun && isMyTurn;
        const isTargeting = gameState?.currentState === 'ABILITY_TARGETING' ||
          gameState?.currentState === 'WALL_PLACEMENT_FIRST' ||
          gameState?.currentState === 'WALL_PLACEMENT_SECOND' ||
          gameState?.currentState === 'WALL_PLACEMENT_THIRD';

        if ((!isTargeting && !isHitAndRunPending) || !isMyTurn) return null;

        const currentAbilityKey = gameState?.abilityContext?.abilityKey || selectedPiece?.ability?.key;
        const abilityDef = C.ABILITIES[currentAbilityKey] || {};
        const abilityDisplayName = isHitAndRunPending
          ? 'Hit and Run'
          : (abilityDef.name || selectedPiece?.ability?.name || 'Target Ability');

        const promptText =
          actionPresentation.state === PRESENTATION_STATES.TARGETING ||
          actionPresentation.state === PRESENTATION_STATES.FOLLOW_UP
            ? actionPresentation.prompt
            : 'Select a target.';

        const bannerTeam = selectedPiece?.team || gameState?.currentTurn || 'neutral';

        return (
          <div className="targeting-banner-wrapper" role="region" aria-label={isHitAndRunPending ? 'Hit and Run reposition active' : 'Ability targeting active'}>
            <span className="toast-chain toast-chain-left" aria-hidden="true" />
            <span className="toast-chain toast-chain-right" aria-hidden="true" />
            <div className={`targeting-banner ${bannerTeam}`}>
              <div className="targeting-banner-left">
                <div className="targeting-pulse-ring">
                  <Crosshair className="targeting-icon" aria-hidden="true" />
                </div>
                <div className="targeting-info">
                  <span className="targeting-ability-title">{abilityDisplayName}</span>
                  <span className="targeting-prompt-subtitle">{promptText}</span>
                </div>
              </div>
              <button
                type="button"
                className="targeting-cancel-btn"
                onClick={() => {
                  triggerHaptic('light');
                  if (isHitAndRunPending) {
                    sendAction('CANCEL_HIT_AND_RUN', {});
                  } else {
                    sendAction('SELECT_PIECE', { pieceId: null });
                  }
                }}
                title={isHitAndRunPending ? 'End turn without repositioning' : 'Cancel ability targeting'}
              >
                <X className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
                <span>{isHitAndRunPending ? 'Stay Here' : 'Cancel'}</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* Game Over Modal — Full-Screen Victory Presentation with Animated Heraldic Banners */}
      {showGameOverModal && gameState?.gameOver && (() => {
        const isWinnerSnow = gameState.winner === 'snow';
        const voronoi = gameState?.voronoiData || computePowerDiagram(gameState?.pieces || []);
        const winnerShare = isWinnerSnow ? voronoi.frostShare : voronoi.ashShare;
        const loserShare = isWinnerSnow ? voronoi.ashShare : voronoi.frostShare;

        return (
          <Suspense fallback={null}>
            <VictoryScreen
              team={isWinnerSnow ? 'frost' : 'ash'}
              isLocal={isLocal}
              myTeam={myTeam}
              modalVisible={modalVisible}
              winnerShare={winnerShare}
              loserShare={loserShare}
              neutralShare={voronoi.neutralShare || 0}
              onPlayAgain={handleStartReset}
              onMainMenu={handleExitToLobby}
            />
          </Suspense>
        );
      })()}

      <div
        className="arena-scale-container"
        style={isCompactLayout ? { width: '100%' } : {
          width: `${1536 * arenaScale}px`,
          height: `${arenaHeight * arenaScale}px`,
          margin: '0 auto',
          position: 'relative',
          flexShrink: 0,
          '--arena-height': `${arenaHeight}px`,
        }}
      >
        <div
          id="game-wrapper"
          className="relative z-10"
          style={isCompactLayout ? {} : {
            transform: `scale(${arenaScale})`,
            transformOrigin: 'top left',
            width: '1536px',
            height: `${arenaHeight}px`,
            position: 'absolute',
            top: 0,
            left: 0,
          }}
        >
          <div id="mobileHeader" className="mobile-only-header">
            <div className="mobile-header-left">
              <button id="menuButton-mobile" className="top-menu-btn icon-btn" aria-label="Return to main menu" onClick={handleExitToLobby}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Menu</span>
              </button>
            </div>

            <div className="mobile-header-center">
              {vsAI ? (
                <button
                  type="button"
                  id="aiMobileStatus"
                  role="status"
                  aria-live="polite"
                  onClick={openAiSettings}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-ember-gold/35 bg-void-black/70 text-[10px] font-label-caps tracking-widest uppercase text-pure-snow cursor-pointer"
                >
                  {aiThinking ? (
                    <>
                      <span className="h-2 w-2 rounded-full bg-ember-gold animate-pulse" aria-hidden="true" />
                      <span className="text-ember-gold">AI Thinking…</span>
                    </>
                  ) : (
                    <>
                      <span className={`h-2 w-2 rounded-full ${gameState?.currentTurn === 'snow' ? 'bg-ice-light' : 'bg-magma-core'}`} aria-hidden="true" />
                      <span>{gameState?.currentTurn === myTeam ? 'Your Turn' : 'AI Turn'}</span>
                      <span className="opacity-50">·</span>
                      <span className="text-ember-gold">{aiSetup.level}</span>
                    </>
                  )}
                </button>
              ) : (
                <div className="mobile-timer-stack" title="Remaining match timers">
                  <div className={`mobile-timer-card snow-card ${gameState?.currentTurn === 'snow' ? 'active' : ''}`}>
                    <span className="mobile-timer-name">Frost</span>
                    <span id="miniTimerSnow" className="mobile-timer-val">{formatTime(timers?.snow ?? gameState?.timers?.snow)}</span>
                  </div>
                  <span className="mobile-timer-vs">VS</span>
                  <div className={`mobile-timer-card ash-card ${gameState?.currentTurn === 'ash' ? 'active' : ''}`}>
                    <span className="mobile-timer-name">Ash</span>
                    <span id="miniTimerAsh" className="mobile-timer-val">{formatTime(timers?.ash ?? gameState?.timers?.ash)}</span>
                  </div>
                </div>
              )}
            </div>

            <div className="mobile-header-right header-action-group">
              {isLocal && !vsAI && (
                <button id="startResetBtn-mobile" className="menu-btn start-btn-mobile" onClick={handleStartReset}>
                  {gameState?.gameStarted ? <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
                  <span>{gameState?.gameStarted ? 'Reset' : 'Start'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="main-layout">
            <div id="left-column" className="ui-column primal-snow">
              <div className="battle-controls-heading">
                <div className="battle-controls-title">
                  <Swords className="h-4 w-4 text-ice-light" aria-hidden="true" />
                  <span>Battle Controls</span>
                </div>
              </div>

              <button id="menuButton" className="top-menu-btn" onClick={handleExitToLobby}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Main menu</span>
              </button>

              {isLocal && !vsAI && (
                <button id="startResetBtn" className="top-menu-btn" onClick={handleStartReset}>
                  {gameState?.gameStarted ? <RotateCcw className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
                  <span>{gameState?.gameStarted ? 'Reset battle' : 'Start battle'}</span>
                </button>
              )}

              {vsAI ? (
                <div id="aiMatchStatusCard" className="border-t border-outline/20 pt-3.5 pb-1 space-y-3 font-label-caps">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] tracking-[0.26em] text-on-surface-variant uppercase">{formatLabel(format)}</span>
                    <span
                      role="status"
                      aria-live="polite"
                      className={`inline-flex items-center gap-1.5 text-[9px] tracking-[0.22em] uppercase font-semibold ${
                        aiThinking
                          ? 'text-ember-gold'
                          : gameState?.currentTurn === 'snow'
                            ? 'text-ice-light'
                            : 'text-magma-core'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          aiThinking
                            ? 'bg-ember-gold animate-pulse'
                            : gameState?.currentTurn === 'snow'
                              ? 'bg-ice-light'
                              : 'bg-magma-core'
                        }`}
                        aria-hidden="true"
                      />
                      {aiThinking ? 'AI Thinking…' : gameState?.currentTurn === myTeam ? 'Your Turn' : 'AI Turn'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 divide-x divide-outline/20 text-center text-[9px] tracking-[0.18em]">
                    <div className="py-1 px-1">
                      <div className="text-on-surface-variant/70 text-[8px] uppercase">Side</div>
                      <div className={`font-bold uppercase mt-0.5 ${aiSetup.side === 'snow' ? 'text-ice-light' : 'text-magma-core'}`}>
                        {aiSetup.side === 'snow' ? 'Frost' : 'Ash'}
                      </div>
                    </div>
                    <div className="py-1 px-1">
                      <div className="text-on-surface-variant/70 text-[8px] uppercase">Level</div>
                      <div className="font-bold uppercase text-ember-gold mt-0.5">{aiSetup.level}</div>
                    </div>
                    <div className="py-1 px-1">
                      <div className="text-on-surface-variant/70 text-[8px] uppercase">Style</div>
                      <div className="font-bold uppercase text-pure-snow mt-0.5 truncate">{aiSetup.personality}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    id="changeAiSettingsBtn"
                    onClick={openAiSettings}
                    className="w-full cursor-pointer rounded-full bg-white/[0.05] hover:bg-ember-gold/20 border border-outline/25 hover:border-ember-gold/50 py-2 text-[10px] font-label-caps tracking-[0.22em] text-pure-snow/90 hover:text-ember-gold uppercase transition-colors"
                  >
                    Change settings
                  </button>
                </div>
              ) : (
                <div className="timer-stack">
                  <div className={`timer-card snow-card ${gameState?.currentTurn === 'snow' ? 'active' : ''}`}>
                    <span className="timer-faction-name">Frost</span>
                    <div id="snowTimer" className="timer-display">{formatTime(timers?.snow ?? gameState?.timers?.snow)}</div>
                  </div>
                  <div className={`timer-card ash-card ${gameState?.currentTurn === 'ash' ? 'active' : ''}`}>
                    <span className="timer-faction-name">Ash</span>
                    <div id="ashTimer" className="timer-display">{formatTime(timers?.ash ?? gameState?.timers?.ash)}</div>
                  </div>
                </div>
              )}

              <div id="ability-info-panel" className="ability-panel">
                <div
                  id="nextInputPrompt"
                  role="status"
                  aria-live="polite"
                  className="mb-2.5 pb-2 border-b border-white/10 text-left"
                >
                  <div className="text-[11px] font-semibold leading-snug text-pure-snow">
                    {actionPresentation.prompt}
                  </div>
                  {(hoveredAttackPreview?.compactLine || actionPresentation.subtext) && (
                    <div className={`mt-0.5 text-[10px] leading-snug ${hoveredAttackPreview ? 'text-ember-gold font-medium' : 'text-on-surface-variant/85'}`}>
                      {hoveredAttackPreview ? hoveredAttackPreview.compactLine : actionPresentation.subtext}
                    </div>
                  )}
                  {isLocal && showControlHelp && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px]">
                      <button
                        type="button"
                        style={{ all: 'unset', cursor: 'pointer' }}
                        className="text-ember-gold underline underline-offset-2 hover:text-amber-200 focus-visible:outline focus-visible:outline-1 focus-visible:outline-ember-gold"
                        onClick={() => setControlsHintExpanded((v) => !v)}
                      >
                        {controlsHintExpanded ? 'Hide controls' : 'Show controls'}
                      </button>
                      <button
                        type="button"
                        style={{ all: 'unset', cursor: 'pointer' }}
                        className="text-on-surface-variant/75 hover:text-pure-snow focus-visible:outline focus-visible:outline-1 focus-visible:outline-ember-gold"
                        onClick={() => {
                          setControlHelpShownKey(null);
                          setControlsHintExpanded(false);
                        }}
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        style={{ all: 'unset', cursor: 'pointer' }}
                        className="text-on-surface-variant/65 hover:text-pure-snow focus-visible:outline focus-visible:outline-1 focus-visible:outline-ember-gold"
                        onClick={() => {
                          setControlHelpEnabled(false);
                          setControlHelpEnabledState(false);
                          setControlHelpShownKey(null);
                          setControlsHintExpanded(false);
                        }}
                      >
                        Don&apos;t show again
                      </button>
                      {controlsHintExpanded && (
                        <div className="w-full pt-0.5 text-[10px] leading-snug text-on-surface-variant/90">
                          Click a unit to select, click a marked tile to move or attack, press Escape to cancel targeting.
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="selected-unit-heading">
                  <span className="panel-kicker">Selected unit</span>
                  <div className="unit-name-container">
                    {selectedPiece ? (
                      <h3 key={selectedPiece.id} id="ability-name" className="unit-name-active">{selectedPieceName}</h3>
                    ) : (
                      <span key="no-unit" className="no-unit-text">No unit selected</span>
                    )}
                  </div>
                </div>

                <div className={`ability-actions-wrapper ${selectedPiece && (hasPrimaryAbility || hasSecondaryAbility || selectedPiece.isTrapped || canDespawn || gameState?.pendingHitAndRun?.pieceId === selectedPiece?.id || actionPresentation.state === PRESENTATION_STATES.TARGETING) ? 'open' : ''}`}>
                  <div className="ability-actions-inner">
                    {hasPrimaryAbility && !selectedPiece.isTrapped && (
                      <button
                        id="abilityBtn"
                        className={!isMyTurn || (selectedPiece.ability.cooldown || 0) > 0 ? 'disabled' : ''}
                        title={getAbilitySummary(selectedPiece.ability.key, selectedPiece.ability.name).shortEffect}
                        onClick={() => {
                          if (isMyTurn && (selectedPiece.ability.cooldown || 0) <= 0) {
                            setHoveredAbilityKey(null);
                            setDrawerExpanded(false);
                            sendAction('ABILITY', { pieceId: selectedPiece.id, abilityKey: selectedPiece.ability.key });
                          }
                        }}
                        onMouseEnter={() => setHoveredAbilityKey(selectedPiece.ability.key)}
                        onMouseLeave={() => setHoveredAbilityKey(null)}
                        disabled={!isMyTurn || (selectedPiece.ability.cooldown || 0) > 0}
                      >
                        {selectedPiece.ability.name || 'Use Ability'}
                        {(selectedPiece.ability.cooldown || 0) > 0 ? ` (CD: ${selectedPiece.ability.cooldown})` : ''}
                      </button>
                    )}
                    {hasSecondaryAbility && !selectedPiece.isTrapped && (
                      <button
                        id="secondaryAbilityBtn"
                        className={!isMyTurn || (selectedPiece.secondaryAbilityCooldown || 0) > 0 ? 'disabled' : ''}
                        onClick={() => {
                          if (isMyTurn && (selectedPiece.secondaryAbilityCooldown || 0) <= 0) {
                            setHoveredAbilityKey(null);
                            setDrawerExpanded(false);
                            sendAction('ABILITY', { pieceId: selectedPiece.id, abilityKey: selectedPiece.secondaryAbilityKey });
                          }
                        }}
                        onMouseEnter={() => setHoveredAbilityKey(selectedPiece.secondaryAbilityKey)}
                        onMouseLeave={() => setHoveredAbilityKey(null)}
                        disabled={!isMyTurn || (selectedPiece.secondaryAbilityCooldown || 0) > 0}
                      >
                        {C.ABILITIES[selectedPiece.secondaryAbilityKey]?.name || selectedPiece.secondaryAbilityKey}
                        {(selectedPiece.secondaryAbilityCooldown || 0) > 0 ? ` (CD: ${selectedPiece.secondaryAbilityCooldown})` : ''}
                      </button>
                    )}
                    {selectedPiece?.isTrapped && (
                      <>
                        <button
                          id="sacrificeBtn"
                          className={!isMyTurn ? 'disabled' : ''}
                          onClick={() => isMyTurn && sendAction('SACRIFICE', { pieceId: selectedPiece.id })}
                          disabled={!isMyTurn}
                        >
                          Sacrifice for Ascension
                        </button>
                        <button
                          id="releaseBtn"
                          className={!isMyTurn ? 'disabled' : ''}
                          onClick={() => isMyTurn && sendAction('RELEASE', { pieceId: selectedPiece.id })}
                          disabled={!isMyTurn}
                        >
                          Release from Shrine
                        </button>
                      </>
                    )}
                    {canDespawn && !gameState?.pendingHitAndRun && (
                      <button
                        id="despawnBtn"
                        className={!isMyTurn ? 'disabled' : ''}
                        onClick={() => isMyTurn && sendAction('DESPAWN', { pieceId: selectedPiece.id })}
                        disabled={!isMyTurn}
                      >
                        Despawn
                      </button>
                    )}
                    {gameState?.pendingHitAndRun?.pieceId === selectedPiece?.id && (
                      <button
                        id="stayHitAndRunBtn"
                        className={!isMyTurn ? 'disabled' : ''}
                        onClick={() => isMyTurn && sendAction('CANCEL_HIT_AND_RUN', {})}
                        disabled={!isMyTurn}
                      >
                        Stay Here (End Turn)
                      </button>
                    )}
                    {actionPresentation.state === PRESENTATION_STATES.TARGETING && actionPresentation.canCancel && (
                      <button
                        id="cancelTargetingBtn"
                        type="button"
                        onClick={() => sendAction('CANCEL_TARGETING', {})}
                        aria-label="Cancel targeting"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div id="fallenUnitsPanel" className="fallen-units-panel">
                <div className="fallen-units-header">
                  <div className="fallen-units-title">
                    <Skull className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    <span>Fallen Units</span>
                  </div>
                  <div className="fallen-units-counts flex items-center gap-2.5">
                    <span className="frost-count inline-flex items-center gap-1"><Snowflake className="h-3 w-3 shrink-0" aria-hidden="true" />{fallenSnow.length}</span>
                    <span className="ash-count inline-flex items-center gap-1"><Flame className="h-3 w-3 shrink-0" aria-hidden="true" />{fallenAsh.length}</span>
                  </div>
                </div>

                <div className="fallen-units-columns">
                  {/* Frost Casualties */}
                  <div className="fallen-column snow-column">
                    <div className="fallen-column-label">Frost ({armySize - fallenSnow.length}/{armySize})</div>
                    <div className="fallen-list">
                      {fallenSnow.length === 0 ? (
                        <div className="fallen-empty-card">
                          <span className="empty-sub">Vanguard Intact</span>
                          <span className="empty-count">{armySize} Active</span>
                        </div>
                      ) : (
                        fallenSnow.map(key => {
                          const info = C.PIECE_TYPES[key] || {};
                          const imgPath = C.IMAGES[key] ? `/${C.IMAGES[key]}` : null;
                          return (
                            <div key={key} className="fallen-unit-card snow" title={info.name || key}>
                              {imgPath && <img src={imgPath} alt={info.name || key} className="fallen-unit-avatar" />}
                              <span className="fallen-unit-name">{info.name || key}</span>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Ash Casualties */}
                  <div className="fallen-column ash-column">
                    <div className="fallen-column-label">Ash ({armySize - fallenAsh.length}/{armySize})</div>
                    <div className="fallen-list">
                      {fallenAsh.length === 0 ? (
                        <div className="fallen-empty-card">
                          <span className="empty-sub">Vanguard Intact</span>
                          <span className="empty-count">{armySize} Active</span>
                        </div>
                      ) : (
                        fallenAsh.map(key => {
                          const info = C.PIECE_TYPES[key] || {};
                          const imgPath = C.IMAGES[key] ? `/${C.IMAGES[key]}` : null;
                          return (
                            <div key={key} className="fallen-unit-card ash" title={info.name || key}>
                              {imgPath && <img src={imgPath} alt={info.name || key} className="fallen-unit-avatar" />}
                              <span className="fallen-unit-name">{info.name || key}</span>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="game-container">
              {showEvalBar && <EvalBar gameState={gameState} />}
              <Board
                gameState={gameState}
                myTeam={myTeam}
                hoveredAbilityKey={hoveredAbilityKey}
                onCellClick={handleCellClick}
                onBoardClick={handleBoardClick}
                onPieceClick={handlePieceClick}
                onMouseEnterPiece={handleMouseEnterPiece}
                onMouseMovePiece={handleMouseMovePiece}
                onMouseLeavePiece={handleMouseLeavePiece}
                onLungeComplete={handleLungeComplete}
              />
              <div className="labels-bar">
                <div id="snowLabel" className="label snow">
                  <span>Frost Control</span>
                  <strong>{terrScores.snow.toFixed(1)}%</strong>
                </div>

                <div id="turnLabel" className={`label turn ${gameState?.currentTurn || 'snow'}`}>
                  <div className="turn-content">
                    <div key={turnLabel} className="turn-main">
                      <Clock3 className="turn-clock-icon" aria-hidden="true" />
                      <span>{turnLabel}</span>
                    </div>
                    {terrScores.neutral !== undefined && terrScores.neutral > 0 && (
                      <span className="uncontested-label">
                        Uncontested: {terrScores.neutral.toFixed(1)}%
                      </span>
                    )}
                  </div>
                </div>

                <div id="ashLabel" className="label ash">
                  <span>Ash Control</span>
                  <strong>{terrScores.ash.toFixed(1)}%</strong>
                </div>
              </div>
            </div>

            <GameActionDrawer
              gameState={gameState}
              eventLog={eventLog}
              isLocal={isLocal}
              playerCount={playerCount}
              isOpponentDisconnected={isOpponentDisconnected}
              disconnectTimeout={disconnectTimeout}
              drawerExpanded={drawerExpanded}
              setDrawerExpanded={setDrawerExpanded}
              selectedPiece={selectedPiece}
              selectedPieceName={selectedPieceName}
              hasPrimaryAbility={hasPrimaryAbility}
              canDespawn={canDespawn}
              isMyTurn={isMyTurn}
              sendAction={sendAction}
              setHoveredAbilityKey={setHoveredAbilityKey}
              fallenSnow={fallenSnow}
              fallenAsh={fallenAsh}
              pendingHitAndRun={gameState?.pendingHitAndRun}
              actionPresentation={actionPresentation}
            />
          </div>
        </div>
      </div>

      <PieceTooltip hoveredPiece={hoveredPiece} gameState={gameState} initialMousePos={hoveredMousePos} />
    </div>
  );
}
