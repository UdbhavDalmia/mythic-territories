import { boardFor } from '@shared/modes/battleConfig.js';
import { useState, useEffect, useRef, useMemo, useCallback, lazy, Suspense } from 'react';
import { soundEngine } from '@sounds';
import { formatTime, cloneGameState as cloneState } from '../utils/gameStateClone.js';
import { applyGameAction } from '@shared/actions.js';
import '@/styles/game.css';
import { ArrowLeft, Clock3, Play, RotateCcw, WifiOff } from 'lucide-react';
import Board from './Board.jsx';
import EvalBar from './game/EvalBar.jsx';
const AscensionModal = lazy(() => import('./AscensionModal.jsx'));
const VictoryScreen = lazy(() => import('./VictoryScreen.jsx'));
import PieceTooltip from './game/PieceTooltip.jsx';
import GameActionDrawer from './game/GameActionDrawer.jsx';
import GameSidebarLeft from './game/GameSidebarLeft.jsx';
import GameTargetingBanner from './game/GameTargetingBanner.jsx';
import AiSetupOverlay from './lobby/AiSetupOverlay.jsx';
import { triggerHaptic } from '../services/haptics.js';
import {
  normalizeFormat,
  loadLocalSave,
  parseSavedGameState
} from '../services/localSaves.js';
import {
  loadSavedAiConfig,
  saveAiConfig
} from '../services/aiConfigStorage.js';
import { playVisualParticleAnimation as dispatchVisualParticleAnimation } from '../services/gameVisualEvents.js';
import { computePowerDiagram } from '@shared/voronoi.js';
import * as Logic from '@shared/logic.js';
import * as C from '@shared/constants.js';
import * as E from '@shared/utils.js';
import * as Effects from '@/effects';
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
import { useGameTimers } from '../hooks/useGameTimers.js';
import { useLocalSaveSync } from '../hooks/useLocalSaveSync.js';
import { useAiOpponent, AI_PERSONALITIES } from '../hooks/useAiOpponent.js';
import {
  deriveActionPresentation
} from '../services/actionPresentation.js';
import {
  getLatestResultSummary,
  getControlHelpEnabled,
  INACTIVITY_HELP_MS
} from '../services/feedbackHelpers.js';
import { previewAttack } from '@shared/preview.js';
import { LEVELS } from '@shared/ai/levels.js';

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
  const [aiSetup, setAiSetup] = useState(() => loadSavedAiConfig());
  const [showAiSettings, setShowAiSettings] = useState(false);
  const showAiSettingsRef = useRef(false);
  useEffect(() => {
    showAiSettingsRef.current = showAiSettings;
  }, [showAiSettings]);

  const gameStateRef = useRef(gameState);
  const pageRef = useRef(null);
  const countdownDialogRef = useRef(null);
  const disconnectDialogRef = useRef(null);
  const roomMoveIndexRef = useRef(0);
  const roomTurnStartedAtRef = useRef(null);
  const baseTurnTimersRef = useRef({ snow: 600, ash: 600 });
  const lastTimeoutSentAtRef = useRef(0);
  const flashTimerRef = useRef(null);
  const lungeTimersRef = useRef(new Set());
  const logIdRef = useRef(0);
  const mousePosRef = useRef({ x: 0, y: 0 });
  const preloadedImagesRef = useRef({});
  const renderStateRef = useRef(Logic.createRenderState());
  const myTeamRef = useRef(myTeam);
  const aiSetupRef = useRef(aiSetup);
  useEffect(() => {
    myTeamRef.current = myTeam;
    aiSetupRef.current = aiSetup;
  });
  const processAnimationEventsRef = useRef(null);
  const handleExitToLobbyRef = useRef(null);
  const processLocalActionRef = useRef(null);

  useDialogFocus(battleCountdown !== null, countdownDialogRef);
  useDialogFocus(isOpponentDisconnected, disconnectDialogRef);

  const searchParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const roomId = searchParams.get('room');
  const gameMode = searchParams.get('mode');
  const assignedTeamParam = searchParams.get('team');
  const levelParam = searchParams.get('level');
  const personalityParam = searchParams.get('personality');
  const isLocal = gameMode === 'local';
  const vsAI = isLocal && !roomId && searchParams.get('ai') === '1';
  const resumeSaveId = isLocal ? searchParams.get('resume') : null;
  const [savedRecord] = useState(() => loadLocalSave(resumeSaveId));
  const format = isLocal && !roomId
    ? normalizeFormat(resumeSaveId ? savedRecord?.battleFormat : searchParams.get('format'))
    : normalizeFormat(gameState?.battleFormat);
  const layout = boardFor({ battleFormat: format }).layout;
  const armySize = layout.bottomLayout.length;

  const showEvalBar = Boolean(isLocal || gameState?.gameOver);
  const arenaHeight = showEvalBar ? 1028 : 992;

  const appendLogEntry = useCallback((prev, text, turn, team) => {
    if (prev[0] && prev[0].text === text && prev[0].turn === turn && prev[0].team === team) {
      return prev;
    }
    logIdRef.current += 1;
    return [{ id: logIdRef.current, text, turn, team }, ...prev.slice(0, 49)];
  }, []);

  const showFlash = useCallback((msg, type = 'neutral') => {
    setFlashMessage({ msg, type, exiting: false });
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => {
      setFlashMessage((prev) => (prev ? { ...prev, exiting: true } : null));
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

  const {
    timers,
    localTimersRef,
    syncTimers,
    resetTimers,
    startCountdown,
    stopCountdown
  } = useGameTimers({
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
  });

  const {
    aiThinking,
    clearAiTimers,
    terminateAiWorker,
    resetAiHistory,
    setInitialAiHistory,
    resetAiState,
    recordHumanMove,
    markBackgrounded,
    scheduleAiTurn,
    cancelAiTimeout,
    openAiSettings,
    closeAiSettings
  } = useAiOpponent({
    isLocal,
    roomId,
    vsAI,
    gameStateRef,
    myTeamRef,
    aiSetupRef,
    showAiSettingsRef,
    setShowAiSettings,
    processLocalActionRef
  });

  const {
    rotateLocalSaveId,
    persistGameState,
    discardCurrentSave
  } = useLocalSaveSync({
    isLocal,
    vsAI,
    format,
    resumeSaveId,
    levelParam,
    gameStateRef,
    myTeamRef,
    aiSetupRef,
    localTimersRef,
    onHidden: markBackgrounded
  });

  const { stopHeartbeat, stopSync } = useMultiplayerSync({
    enabled: imagesLoaded && !isLocal,
    roomId,
    assignedTeam: assignedTeamParam || 'snow',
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

  const hoveredPiece = useMemo(() => {
    if (!hoveredPieceSnapshot) return null;
    return gameState?.pieces?.find((p) => p.id === hoveredPieceSnapshot.id) || null;
  }, [hoveredPieceSnapshot, gameState?.pieces]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHoveredAbilityKey(null);
  }, [gameState?.selectedPiece?.id, gameState?.currentState]);

  const prefersReducedMotion = () =>
    getMotionPreference() === 'reduced' ||
    (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  useEffect(() => {
    if (prefersReducedMotion() || !pageRef.current) return;

    let ctx;
    loadGsap().then((gsap) => {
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
      stopHeartbeat();
      terminateAiWorker();
      resetAiHistory();
      const isWinner = gameState.winner === myTeam;
      if (isWinner) triggerHaptic('victory');
      else triggerHaptic('defeat');
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setHoveredPiece(null);
      const timer = setTimeout(() => {
        setShowGameOverModal(true);
        requestAnimationFrame(() => setModalVisible(true));
      }, 400);
      return () => clearTimeout(timer);
    }
    setShowGameOverModal(false);
    setModalVisible(false);
    return undefined;
  }, [gameState?.gameOver, gameState?.winner, myTeam, resetAiHistory, stopHeartbeat, terminateAiWorker]);

  useEffect(() => {
    battleCountdownRef.current = battleCountdown;
  }, [battleCountdown]);

  useEffect(() => {
    gameStateRef.current = gameState;
    if (gameState?.timers) {
      syncTimers(gameState.timers);
    }
  }, [gameState, syncTimers]);

  // Global 5s Battle Countdown when match begins in multiplayer
  useEffect(() => {
    if (!gameState?.gameStarted || gameState?.gameOver || !gameState.battleStartTime) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setBattleCountdown(null);
      return undefined;
    }

    const targetTime = gameState.battleStartTime;
    const checkCountdown = () => {
      const diff = targetTime - Date.now();
      if (diff > 0) setBattleCountdown(Math.ceil(diff / 1000));
      else if (diff > -1000) setBattleCountdown(0);
      else setBattleCountdown(null);
    };

    checkCountdown();
    const interval = setInterval(checkCountdown, 100);
    return () => clearInterval(interval);
  }, [gameState?.gameStarted, gameState?.battleStartTime, gameState?.gameOver]);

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
        setArenaScale(Math.min(availableH / arenaHeight, availableW / 1536, 1));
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

  // 1. Load board textures first, then warm secondary effect assets without blocking play.
  useEffect(() => {
    let cancelled = false;
    let idleTask = null;
    const preferredBoardKey = assignedTeamParam === 'ash'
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

    const lungeTimers = lungeTimersRef.current;
    return () => {
      cancelled = true;
      if (idleTask !== null) {
        if (window.cancelIdleCallback) window.cancelIdleCallback(idleTask);
        else window.clearTimeout(idleTask);
      }
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      lungeTimers.forEach((id) => clearTimeout(id));
      lungeTimers.clear();
      clearAiTimers();
      terminateAiWorker();
      stopCountdown();
      soundEngine.stopAllLoopingSfx(0.25);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Local Game Setup (online sync is handled by useMultiplayerSync)
  useEffect(() => {
    if (!imagesLoaded || !isLocal) return;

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
        syncTimers(gs.timers);
        Logic.updateVoronoiState(gs);
        E.updateBoardMap(gs);
        const resumedClone = cloneState(gs);
        gameStateRef.current = resumedClone;
        setGameState(resumedClone);
        if (vsAI) {
          setInitialAiHistory(resumedClone);
          // No persisted opponent profile or reliable prefix after a resume.
          resetAiHistory(myTeamRef.current, true);
          setInitialAiHistory(resumedClone);
          if (resumedClone.currentTurn !== myTeamRef.current && !resumedClone.gameOver) {
            scheduleAiTurn(350);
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

    renderStateRef.current = Logic.createRenderState();
    Object.assign(gs, renderStateRef.current);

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
      const hasLobbyConfig = Boolean(
        (assignedTeamParam === 'ash' || assignedTeamParam === 'snow') &&
        (levelParam && Object.hasOwn(LEVELS, levelParam))
      );
      const initialSide = assignedTeamParam === 'ash' || assignedTeamParam === 'snow' ? assignedTeamParam : aiSetup.side;
      const initialLevel = levelParam && Object.hasOwn(LEVELS, levelParam) ? levelParam : aiSetup.level;
      const initialPersonality = personalityParam && AI_PERSONALITIES.includes(personalityParam) ? personalityParam : aiSetup.personality;
      resetAiHistory(initialSide);
      myTeamRef.current = initialSide;
      setMyTeam(initialSide);
      if (assignedTeamParam || levelParam || personalityParam) {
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

    gs.playerTeam = assignedTeamParam || 'snow';
    E.updateBoardMap(gs);
    const initialClone = cloneState(gs);
    gameStateRef.current = initialClone;
    setGameState(initialClone);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imagesLoaded]);

  useEffect(() => {
    if (gameState?.gameStarted && !gameState?.gameOver) {
      startCountdown();
    } else {
      stopCountdown();
    }
    return () => stopCountdown();
  }, [gameState?.gameStarted, gameState?.gameOver, startCountdown, stopCountdown]);

  useEffect(() => {
    if (!gameState?.selectedPiece) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDrawerExpanded(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState?.selectedPiece?.id]);

  const piecesKey = useMemo(() => {
    return gameState?.pieces
      ? gameState.pieces.map((p) => `${p.id}:${Number(p.col).toFixed(2)},${Number(p.row).toFixed(2)},${p.currentHp},${p.isVeteran ? 1 : 0}`).join('|')
      : '';
  }, [gameState?.pieces]);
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
    if (roomId) leaveRoom(roomId, getOrCreatePlayerId());

    if (prefersReducedMotion() || !pageRef.current) {
      navigateTo('LOBBY');
      return;
    }

    loadGsap().then((gsap) => {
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

  const processLocalAction = (actionType, data) => {
    const prev = gameStateRef.current;
    if (!prev) return;

    const nextState = cloneState(prev);
    nextState.events = [];
    Logic.initGameState(nextState);

    let turnEnded = false;
    let moveLogText = null;
    const find = (id) => nextState.pieces.find((x) => x.id === id);

    {
      let moveSummary = null;
      const actionResult = applyGameAction(nextState, actionType, data, {
        before: (state, type, payload) => {
          if (type === 'MOVE') {
            const mp = find(payload.pieceId);
            if (mp) {
              const defender = C.getPieceAt(payload.r, payload.c, state.pieces);
              if (defender && defender.team !== mp.team) {
                mp.isAnimating = true;
                if (!C.isRangedAttacker(mp)) {
                  mp.meleeLungeTarget = { row: defender.row, col: defender.col, sourceR: mp.row, sourceC: mp.col };
                }
                const preview = E.previewDamage(mp, defender, state);
                if (preview.isFatal) {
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
            if (cp) cp.isAnimating = true;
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
      setEventLog((prevLog) => appendLogEntry(prevLog, moveLogText.text, prev.turnCount || 1, moveLogText.team));
    }

    const finalState = Logic.getGameState(nextState);
    finalState.images = preloadedImagesRef.current;
    finalState.boardImgs = {
      gameBackgroundSnow: preloadedImagesRef.current.gameBackgroundSnow,
      gameBackgroundAsh: preloadedImagesRef.current.gameBackgroundAsh
    };
    finalState.playerTeam = myTeamRef.current || myTeam || 'snow';

    if (nextState.events && nextState.events.length > 0) {
      processAnimationEvents(nextState.events, finalState);
    }

    const committedState = cloneState(finalState);
    gameStateRef.current = committedState;
    setGameState(committedState);
    persistGameState(committedState);
    recordHumanMove(prev, actionType, data, turnEnded, committedState);

    if (vsAI && finalState.gameStarted && finalState.currentTurn !== myTeamRef.current && !finalState.gameOver) {
      scheduleAiTurn(500);
    }
  };

  const processAnimationEvents = (events, gs) => {
    const stylizeBattleLog = (raw) => {
      if (!raw || typeof raw !== 'string') return raw;
      return raw
        .replace(/\bhealed by\b/gi, 'restored by')
        .replace(/\btook (\d+(?:\.\d+)?) damage\b/gi, 'suffers $1 ruinous damage')
        .replace(/\bdealt (\d+(?:\.\d+)?) damage\b/gi, 'unleashes $1 damage')
        .replace(/\bdestroyed\b/gi, 'shattered')
        .replace(/\bdefeated\b/gi, 'vanquished')
        .replace(/\braised a Glacial Wall!\b/gi, 'raises an unyielding Glacial Wall!')
        .replace(/\bhas secured victory!\b/gi, 'claims dominion over the realm!');
    };

    events.forEach((event) => {
      switch (event.type) {
        case 'TOAST_ERROR':
          showFlash(event.message || 'Invalid action', 'error');
          break;
        case 'FLASH': {
          const msg = stylizeBattleLog(event.message || '');
          const isDirectionPrompt = /^(Wall: Select|Fate Link: Select|Select |Target )/i.test(msg);
          if (!isDirectionPrompt) {
            const team = event.team === 'snow' ? 'snow' : event.team === 'ash' ? 'ash' : 'neutral';
            setEventLog((prev) => appendLogEntry(prev, msg, gs?.turnCount || 1, team));
          }
          break;
        }
        case 'BATTLE_LOG': {
          const styledMsg = stylizeBattleLog(event.message);
          const team = event.team === 'snow' ? 'snow' : event.team === 'ash' ? 'ash' : 'neutral';
          setEventLog((prev) => appendLogEntry(prev, styledMsg, gs?.turnCount || 1, team));
          break;
        }
        case 'GAME_OVER':
          soundEngine.playSfx(isLocal || event.winningTeam === myTeam ? 'victory' : 'defeat');
          setEventLog((prev) => appendLogEntry(
            prev,
            `VICTORY: House ${event.winningTeam === 'snow' ? 'FROST' : 'ASH'} claims dominion over the realm!`,
            gs?.turnCount || 1,
            event.winningTeam === 'snow' ? 'snow' : 'ash'
          ));
          break;
        case 'ANIMATION':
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

  const playVisualParticleAnimation = (anim, gs) => dispatchVisualParticleAnimation(anim, gs, { setGameState });

  useEffect(() => {
    processAnimationEventsRef.current = processAnimationEvents;
    handleExitToLobbyRef.current = handleExitToLobby;
    processLocalActionRef.current = processLocalAction;
  });

  // Automatically start the AI when it is the AI's turn (e.g., player chooses Ash and Snow moves first)
  useEffect(() => {
    if (!imagesLoaded || !isLocal || Boolean(roomId) || !vsAI || !gameState?.gameStarted || gameState?.gameOver || showAiSettings) return undefined;
    if (gameState.currentTurn === myTeam) return undefined;
    const t = scheduleAiTurn(250);
    return () => cancelAiTimeout(t);
  }, [imagesLoaded, isLocal, roomId, vsAI, gameState?.gameStarted, gameState?.gameOver, gameState?.currentTurn, myTeam, showAiSettings, scheduleAiTurn, cancelAiTimeout]);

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
      dispatchGameAction(roomId, playerId, actionType, data, roomMoveIndexRef.current).catch((err) => {
        console.warn('Action dispatch failed:', err);
        showFlash(err?.message || 'Action rejected by server.', 'neutral');
      });
    }
  };

  const handleStartReset = (opts = {}) => {
    if (!isLocal) return;
    const autoStart = Boolean(opts?.autoStart);
    const overrideSide = opts?.side === 'ash' || opts?.side === 'snow' ? opts.side : null;
    if (overrideSide) {
      myTeamRef.current = overrideSide;
      setMyTeam(overrideSide);
    }
    resetAiState();
    resetTimers();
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
        setInitialAiHistory(committed);
        if (committed.currentTurn !== myTeamRef.current && !committed.gameOver) {
          scheduleAiTurn(200);
        }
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
      discardCurrentSave();
      rotateLocalSaveId();
      setEventLog([]);
      const committed = cloneState(nextGs);
      gameStateRef.current = committed;
      setGameState(committed);
      if (autoStart && vsAI) {
        setInitialAiHistory(committed);
        if (committed.currentTurn !== myTeamRef.current && !committed.gameOver) {
          scheduleAiTurn(200);
        }
      }
    }
  };

  const attackPiece = (gs, target, moves = E.getValidMoves(gs.selectedPiece, gs)) => {
    const attacker = gs.selectedPiece;
    const move = moves.find((m) => m.row === target.row && m.col === target.col);
    if (!move?.isIcyHighway && !move?.isAcrobatJump) {
      if (Math.hypot(target.row - attacker.row, target.col - attacker.col) > E.attackLimit(attacker, gs) ||
          (attacker.key !== 'ashSlagMortar' && !C.hasLineOfSight(attacker.row, attacker.col, target.row, target.col, gs, {
            ignoredPieceId: attacker.id, targetPieceId: target.id
          }).hasLos)) {
        triggerHaptic('error');
        return;
      }
    }
    triggerHaptic('capture');
    sendAction('MOVE', { pieceId: attacker.id, r: target.row, c: target.col, isHighway: Boolean(move?.isIcyHighway) });
  };

  const handleBoardClick = (r, c) => {
    if (battleCountdown !== null && battleCountdown > 0) return;
    const currentGs = gameStateRef.current || gameState;
    const isMyTurn = (isLocal && !vsAI) || currentGs?.currentTurn === myTeam;
    if (!isMyTurn || currentGs?.gameOver) return;

    if (currentGs?.pendingHitAndRun) {
      const hrPiece = currentGs.pieces.find((p) => p.id === currentGs.pendingHitAndRun.pieceId);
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
      const matchingCell = validMoves.find((m) => Math.abs(r - ((m.row ?? m.r) + 0.5)) <= 0.55 && Math.abs(c - ((m.col ?? m.c) + 0.5)) <= 0.55);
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
      const alliedPiece = currentGs.pieces.find(
        (p) => p.team === currentGs.selectedPiece.team && Math.hypot((p.row + 0.5) - r, (p.col + 0.5) - c) <= 0.65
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
        const selCenterR = currentGs.selectedPiece.row + 0.5;
        const selCenterC = currentGs.selectedPiece.col + 0.5;
        const dist = Math.hypot(r - selCenterR, c - selCenterC);
        const maxRadius = E.getPieceMoveRadius ? E.getPieceMoveRadius(currentGs.selectedPiece, currentGs) : (currentGs.selectedPiece.agility || 2);
        const attackRadius = E.attackLimit(currentGs.selectedPiece, currentGs);

        const validMoves = E.getValidMoves ? E.getValidMoves(currentGs.selectedPiece, currentGs) : [];
        const matchingLegalCell = validMoves.find((m) => {
          const mr = m.row !== undefined ? m.row : m.r;
          const mc = m.col !== undefined ? m.col : m.c;
          return Math.abs(r - (mr + 0.5)) <= 0.55 && Math.abs(c - (mc + 0.5)) <= 0.55;
        });

        if (dist <= Math.max(maxRadius + 0.15, attackRadius) || matchingLegalCell) {
          const defender = currentGs.pieces.find(
            (p) => p.team !== currentGs.selectedPiece.team && Math.hypot((p.row + 0.5) - r, (p.col + 0.5) - c) <= 0.65
          );

          if (defender) {
            attackPiece(currentGs, defender, validMoves);
          } else if (matchingLegalCell?.isIcyHighway) {
            triggerHaptic('move');
            sendAction('MOVE', { pieceId: currentGs.selectedPiece.id, r: matchingLegalCell.row, c: matchingLegalCell.col, isHighway: true });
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
            sendAction('MOVE', { pieceId: currentGs.selectedPiece.id, r: placeRow, c: placeCol, isHighway: false });
          }
        } else {
          triggerHaptic('light');
          sendAction('SELECT_PIECE', { pieceId: null });
        }
      }
    } else {
      const activeTeam = isLocal ? currentGs.currentTurn : myTeam;
      const clickedAlly = currentGs.pieces.find(
        (p) => p.team === activeTeam && Math.hypot((p.row + 0.5) - r, (p.col + 0.5) - c) <= 0.65
      );
      if (clickedAlly) {
        triggerHaptic('select');
        sendAction('SELECT_PIECE', { pieceId: clickedAlly.id });
      }
    }
  };

  const handleCellClick = (r, c) => handleBoardClick(r, c);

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
      attackPiece(currentGs, piece);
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
    const current = gameStateRef.current;
    const target = current?.pieces?.find((p) => p.id === pieceId);
    if (!target || !target.isAnimating) return;
    const captured = target.meleeLungeTarget?.capturedPiece;

    if (captured && Effects.triggerShatterCapture) {
      const shatterColor = captured.team === 'ash' ? '#ff4400' : '#00ccff';
      Effects.triggerShatterCapture(
        (captured.col + 0.5) * C.CELL_SIZE,
        (captured.row + 0.5) * C.CELL_SIZE,
        shatterColor
      );
    }

    const deathCfg = captured && getMotionPreference() !== 'reduced'
      ? getSpriteSheetConfig(captured.key, 'death')
      : null;

    setGameState((prev) => {
      if (!prev?.pieces) return prev;
      const prevTarget = prev.pieces.find((p) => p.id === pieceId);
      if (!prevTarget || !prevTarget.isAnimating) return prev;
      const next = cloneState(prev);
      const nextTarget = next.pieces.find((p) => p.id === pieceId);
      if (nextTarget) {
        nextTarget.isAnimating = false;
        delete nextTarget.meleeLungeTarget;
      }
      if (captured && Array.isArray(next.dyingPieces)) {
        if (deathCfg) {
          next.dyingPieces = next.dyingPieces.map((dp) =>
            dp.id === captured.id ? { ...dp, isDyingActive: true } : dp
          );
        } else {
          next.dyingPieces = next.dyingPieces.filter((dp) => dp.id !== captured.id);
        }
      }
      return next;
    });

    if (captured && deathCfg && Array.isArray(current.dyingPieces)) {
      const deathDurationMs = getSpriteSheetDurationMs(deathCfg);
      const timerId = setTimeout(() => {
        lungeTimersRef.current.delete(timerId);
        setGameState((p) => {
          if (!p) return p;
          const updatedPieces = p.pieces?.map((piece) => {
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
              ? p.dyingPieces.filter((dp) => dp.id !== captured.id)
              : p.dyingPieces
          };
        });
      }, deathDurationMs);
      lungeTimersRef.current.add(timerId);
    }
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
      timer = setTimeout(() => setControlHelpShownKey(controlHelpKey), INACTIVITY_HELP_MS);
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

  const showAiOverlay = Boolean(isLocal && !roomId && vsAI && gameState && !gameState.gameOver && (showAiSettings || !gameState.gameStarted));
  const isModalActive = Boolean(
    battleCountdown !== null ||
    isOpponentDisconnected ||
    showAiOverlay ||
    gameState?.pendingAscension ||
    (showGameOverModal && gameState?.gameOver)
  );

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
        visible={showAiOverlay}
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

      {gameState?.pendingAscension && (
        <Suspense fallback={null}>
          <AscensionModal gameState={gameState} sendAction={sendAction} isLocal={isLocal} myTeam={myTeam} />
        </Suspense>
      )}

      <GameTargetingBanner
        gameState={gameState}
        isMyTurn={isMyTurn}
        selectedPiece={selectedPiece}
        actionPresentation={actionPresentation}
        flashMessage={flashMessage}
        onDismissFlash={() => setFlashMessage(null)}
        sendAction={sendAction}
      />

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
              onPlayAgain={() => handleStartReset()}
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
          '--arena-height': `${arenaHeight}px`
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
            left: 0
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
                <button id="startResetBtn-mobile" className="menu-btn start-btn-mobile" onClick={() => handleStartReset()}>
                  {gameState?.gameStarted ? <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
                  <span>{gameState?.gameStarted ? 'Reset' : 'Start'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="main-layout">
            <GameSidebarLeft
              gameState={gameState}
              isLocal={isLocal}
              vsAI={vsAI}
              format={format}
              armySize={armySize}
              myTeam={myTeam}
              isMyTurn={isMyTurn}
              aiThinking={aiThinking}
              aiSetup={aiSetup}
              timers={timers}
              selectedPiece={selectedPiece}
              selectedPieceName={selectedPieceName}
              hasPrimaryAbility={hasPrimaryAbility}
              hasSecondaryAbility={hasSecondaryAbility}
              canDespawn={canDespawn}
              actionPresentation={actionPresentation}
              hoveredAttackPreview={hoveredAttackPreview}
              showControlHelp={showControlHelp}
              controlsHintExpanded={controlsHintExpanded}
              setControlsHintExpanded={setControlsHintExpanded}
              setControlHelpShownKey={setControlHelpShownKey}
              setControlHelpEnabledState={setControlHelpEnabledState}
              setHoveredAbilityKey={setHoveredAbilityKey}
              setDrawerExpanded={setDrawerExpanded}
              fallenSnow={fallenSnow}
              fallenAsh={fallenAsh}
              handleExitToLobby={handleExitToLobby}
              handleStartReset={handleStartReset}
              openAiSettings={openAiSettings}
              sendAction={sendAction}
            />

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
              armySize={armySize}
              pendingHitAndRun={gameState?.pendingHitAndRun}
              actionPresentation={actionPresentation}
            />
          </div>
        </div>
      </div>

      <PieceTooltip
        hoveredPiece={hoveredPiece}
        gameState={gameState}
        initialMousePos={hoveredMousePos}
        isModalActive={isModalActive}
      />
    </div>
  );
}
