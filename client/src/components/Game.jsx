import React, { useState, useEffect, useRef, useMemo, useCallback, lazy, Suspense } from 'react';
import { soundEngine } from '@sounds';
import { formatTime, cloneGameState as cloneState } from '../utils/gameStateClone.js';
import { applyGameAction } from '@shared/actions.js';
import '@/styles/game.css';
import { ArrowLeft } from "lucide-react";
import { ChevronDown } from "lucide-react";
import { ChevronUp } from "lucide-react";
import { Clock3 } from "lucide-react";
import { FlaskConical } from "lucide-react";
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
const AscensionModal = lazy(() => import('./AscensionModal.jsx'));
const VictoryScreen = lazy(() => import('./VictoryScreen.jsx'));
import PieceTooltip from './game/PieceTooltip.jsx';
import GameActionDrawer from './game/GameActionDrawer.jsx';
import { triggerHaptic } from '../services/haptics.js';
import { computePowerDiagram } from '@shared/voronoi.js';
import * as Logic from '@shared/logic.js';
import * as C from '@shared/constants.js';
import * as E from '@shared/utils.js';
import * as Effects from '@/effects';
import { spawnCastAnimation } from '../services/spriteAnimator.js';
import { getSpriteSheetConfig, getSpriteSheetDurationMs } from '../services/spriteSheets.js';
import {
  getOrCreatePlayerId,
  saveActiveSession,
  clearActiveSession
} from '../services/roomCode.js';
import {
  subscribeToRoom,
  dispatchGameAction,
  validatePeerAction,
  leaveRoom,
  disbandRoom,
  updatePlayerHeartbeat
} from '../services/multiplayer.js';
import {
  calculateDynamicTerritoryAreas,
  getFallenUnits,
  resetTerritoryCache
} from '../services/gameTerritory.js';
import { loadGsap } from '../services/gsap.js';
import { getMotionPreference } from '../services/motionPreference.js';
import useDialogFocus from '../hooks/useDialogFocus.js';

const AI_LEVEL_TIME_MS = Object.freeze({ easy: 300, normal: 1000, hard: 3000 });
const AI_PERSONALITIES = ['balanced', 'aggressor', 'turtle'];
const AI_CONFIG_STORAGE_KEY = 'mythic_territories_ai_config';

// Lightweight local copy avoids pulling the entire AI bundle onto the main UI thread.
function aiBoardSig(gs) {
  let s = `${gs.currentTurn}|${gs.pendingAscension ? 1 : 0}|${gs.pendingHitAndRun ? 1 : 0}|${gs.gameOver ? 1 : 0}`;
  const pieces = gs.pieces || [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p) s += `;${p.id}:${p.row},${p.col},${p.currentHp}`;
  }
  return s;
}

function freshAiSeed() {
  return (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
}

function loadSavedAiConfig() {
  try {
    const raw = typeof window !== 'undefined' && window.localStorage?.getItem(AI_CONFIG_STORAGE_KEY);
    if (!raw) return { side: 'snow', level: 'normal', personality: 'balanced' };
    const parsed = JSON.parse(raw);
    const side = parsed?.side === 'ash' ? 'ash' : 'snow';
    const level = AI_LEVEL_TIME_MS[parsed?.level] ? parsed.level : 'normal';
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
      if (heartbeatIntervalRef.current) {
        clearInterval(heartbeatIntervalRef.current);
        heartbeatIntervalRef.current = null;
      }
      if (aiWorkerRef.current) {
        aiWorkerRef.current.terminate();
        aiWorkerRef.current = null;
      }
      aiRequestIdRef.current += 1;
      aiPendingRef.current = false;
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
  }, [gameState?.gameOver, myTeam]);

  useEffect(() => {
    battleCountdownRef.current = battleCountdown;
  }, [battleCountdown]);

  useEffect(() => {
    gameStateRef.current = gameState;
    if (gameState?.timers) {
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

  useEffect(() => {
    const handleResize = () => {
      const compact = window.innerWidth <= 1180 || window.innerHeight <= 700;
      setIsCompactLayout(compact);
      if (!compact) {
        const availableH = window.innerHeight - 8;
        const availableW = window.innerWidth - 8;
        const sY = availableH / 985;
        const sX = availableW / 1536;
        setArenaScale(Math.min(sY, sX, 1));
      } else {
        setArenaScale(1);
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const preloadedImagesRef = useRef({});
  const renderStateRef = useRef(Logic.createRenderState());
  const roomUnsubRef = useRef(null);
  const lastProcessedEventsRef = useRef(null);
  const lastVerifiedGsRef = useRef(null);
  const prevPlayersCountRef = useRef(1);
  const aiWorkerRef = useRef(null);
  const aiRequestIdRef = useRef(0);
  const aiPendingRef = useRef(false);
  const aiGameSeedRef = useRef(freshAiSeed());
  const aiHistoryRef = useRef([]);
  const myTeamRef = useRef(myTeam);
  const aiSetupRef = useRef(aiSetup);
  myTeamRef.current = myTeam;
  aiSetupRef.current = aiSetup;
  const timerIntervalRef = useRef(null);
  const disconnectTimerIntervalRef = useRef(null);
  const heartbeatIntervalRef = useRef(null);

  const params = new URLSearchParams(window.location.search);
  const roomId = params.get('room');
  const gameMode = params.get('mode');
  const isLocal = gameMode === 'local';
  const vsAI = isLocal && !roomId && params.get('ai') === '1';

  // Toast/Flash messages
  const showFlash = (msg, type = 'neutral') => {
    setFlashMessage({ msg, type, exiting: false });
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => {
      setFlashMessage(prev => (prev ? { ...prev, exiting: true } : null));
      flashTimerRef.current = setTimeout(() => {
        flashTimerRef.current = null;
        setFlashMessage(null);
      }, 450);
    }, 2800);
  };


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
      if (roomUnsubRef.current) {
        roomUnsubRef.current();
        roomUnsubRef.current = null;
      }
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (aiWorkerRef.current) aiWorkerRef.current.terminate();
      aiWorkerRef.current = null;
      aiRequestIdRef.current += 1;
      aiPendingRef.current = false;
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      if (disconnectTimerIntervalRef.current) clearInterval(disconnectTimerIntervalRef.current);
    };
  }, []);

  // 2. Main Game Setup and Connections
  useEffect(() => {
    if (!imagesLoaded) return;

    if (isLocal) {
      // Local Play Setup
      const initialGs = {};
      Logic.initGameState(initialGs);
      Logic.initGame(initialGs);
      const gs = Logic.getGameState(initialGs);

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
        const initialSide = teamParam === 'ash' || teamParam === 'snow' ? teamParam : aiSetup.side;
        setMyTeam(initialSide);
        if (teamParam === 'ash' || teamParam === 'snow') {
          setAiSetup((prev) => {
            const next = { ...prev, side: teamParam };
            saveAiConfig(next);
            return next;
          });
        }
        gs.gameStarted = false;
      }

      gs.playerTeam = params.get('team') || 'snow';
      E.updateBoardMap(gs);
      const initialClone = cloneState(gs);
      gameStateRef.current = initialClone;
      setGameState(initialClone);
    } else {
      // Cloud Firestore Online Multiplayer Setup
      const assignedTeam = params.get('team') || 'snow';
      setMyTeam(assignedTeam);

      const playerId = getOrCreatePlayerId();
      let isFirstSync = true;
      updatePlayerHeartbeat(roomId, playerId);
      if (heartbeatIntervalRef.current) clearInterval(heartbeatIntervalRef.current);
      heartbeatIntervalRef.current = setInterval(() => {
        if (!gameStateRef.current?.gameOver) {
          updatePlayerHeartbeat(roomId, playerId);
        } else if (heartbeatIntervalRef.current) {
          clearInterval(heartbeatIntervalRef.current);
          heartbeatIntervalRef.current = null;
        }
      }, 20000);

      roomUnsubRef.current = subscribeToRoom(roomId, (roomData) => {
        if (!roomData) return;

        if (roomData.status === 'DISBANDED') {
          if (roomUnsubRef.current) {
            roomUnsubRef.current();
            roomUnsubRef.current = null;
          }
          alert('This battle realm has been disbanded.');
          handleExitToLobby();
          return;
        }

        const gs = roomData.gameState;
        if (!gs) return;
        roomMoveIndexRef.current = roomData.moveIndex ?? 0;
        roomTurnStartedAtRef.current = roomData.turnStartedAt || null;
        baseTurnTimersRef.current = {
          snow: gs.timers?.snow ?? 600,
          ash: gs.timers?.ash ?? 600
        };
        lastTimeoutSentAtRef.current = 0;

        // Anti-Cheat Peer Move Verification
        if (roomData.lastAction && lastVerifiedGsRef.current) {
          const action = roomData.lastAction;
          if (action.senderId !== playerId && ['MOVE', 'ABILITY', 'HANDLE_CLICK', 'SACRIFICE', 'RELEASE', 'DESPAWN'].includes(action.type)) {
            const verification = validatePeerAction(lastVerifiedGsRef.current, action, gs);
            if (!verification.valid) {
              console.warn('[Anti-Cheat] Flagged invalid opponent action:', verification.reason);
              showFlash(`Anti-Cheat Alert: ${verification.reason}`, 'error');
            }
          }
        }
        lastVerifiedGsRef.current = cloneState(gs);

        const players = roomData.players || [];
        setPlayerCount(players.length);

        // Determine player team
        const me = players.find(p => p.id === playerId);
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
          const selected = gs.pieces.find(piece => piece.id === localState.selectedPiece.id);
          if (selected) {
            gs.selectedPiece = selected;
            gs.currentState = Logic.GameState.PIECE_SELECTED;
          }
        }

        E.updateBoardMap(gs);

        // Process any new events from this update (key on moveIndex so heartbeats don't replay SFX/FX)
        if (gs.events && gs.events.length > 0) {
          const eventsKey = `${roomData.moveIndex ?? 0}_${JSON.stringify(gs.events)}`;
          if (lastProcessedEventsRef.current !== eventsKey) {
            lastProcessedEventsRef.current = eventsKey;
            processAnimationEvents(gs.events, gs);
          }
        }

        setGameState(cloneState(gs));

        if (isFirstSync) {
          isFirstSync = false;
          showFlash(`Joined realm ${roomId} as Team ${effectiveTeam.toUpperCase()}`, 'neutral');
          if (gs.gameStarted && !gs.gameOver) {
            saveActiveSession({ roomId, team: effectiveTeam, mode: 'online' });
          }
        } else {
          if (gs.gameStarted && !gs.gameOver) {
            saveActiveSession({ roomId, team: effectiveTeam, mode: 'online' });
          }
          // Detect player joins / disconnects
          if (players.length > prevPlayersCountRef.current) {
            showFlash('An opponent has entered the realm!', 'neutral');
            setIsOpponentDisconnected(false);
            if (disconnectTimerIntervalRef.current) {
              clearInterval(disconnectTimerIntervalRef.current);
            }
          } else if (players.length < prevPlayersCountRef.current) {
            showFlash('Opponent disconnected from the realm.', 'error');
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
        showFlash('Connection restored. Resyncing realm...', 'neutral');
        updatePlayerHeartbeat(roomId, playerId);
      };
      window.addEventListener('online', handleOnline);

      return () => {
        window.removeEventListener('online', handleOnline);
        if (heartbeatIntervalRef.current) {
          clearInterval(heartbeatIntervalRef.current);
          heartbeatIntervalRef.current = null;
        }
        if (roomUnsubRef.current) {
          roomUnsubRef.current();
          roomUnsubRef.current = null;
        }
      };
    }

    return () => {
      if (heartbeatIntervalRef.current) {
        clearInterval(heartbeatIntervalRef.current);
        heartbeatIntervalRef.current = null;
      }
      if (roomUnsubRef.current) {
        roomUnsubRef.current();
        roomUnsubRef.current = null;
      }
    };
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

      // Hold turn timers during pre-battle countdown
      if (gs.battleStartTime && now < gs.battleStartTime) {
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
  }, [gameState?.gameStarted, gameState?.gameOver]);

  useEffect(() => {
    if (!gameState?.selectedPiece) {
      setDrawerExpanded(false);
    }
  }, [gameState?.selectedPiece?.id]);

  const piecesKey = useMemo(() => {
    return gameState?._piecesKey || (gameState?.pieces ? gameState.pieces.map(p => `${p.id}:${Number(p.col).toFixed(2)},${Number(p.row).toFixed(2)},${p.currentHp},${p.isVeteran ? 1 : 0}`).join('|') : '');
  }, [gameState?.pieces, gameState?._piecesKey]);
  const terrScores = useMemo(() => calculateDynamicTerritoryAreas(gameState), [gameState, piecesKey]);
  const { fallenSnow, fallenAsh } = useMemo(() => getFallenUnits(gameState?.pieces), [piecesKey]);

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
    if (heartbeatIntervalRef.current) {
      clearInterval(heartbeatIntervalRef.current);
      heartbeatIntervalRef.current = null;
    }
    if (roomUnsubRef.current) {
      roomUnsubRef.current();
      roomUnsubRef.current = null;
    }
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

  // Disconnect countdown timer
  const startDisconnectTimer = () => {
    if (disconnectTimerIntervalRef.current) clearInterval(disconnectTimerIntervalRef.current);

    disconnectTimerIntervalRef.current = setInterval(() => {
      setDisconnectTimeout(prev => {
        if (prev <= 1) {
          clearInterval(disconnectTimerIntervalRef.current);
          if (roomId) disbandRoom(roomId, 'DISCONNECT_TIMEOUT');
          alert('Match ended due to player disconnection.');
          handleExitToLobby();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const getOrCreateAiWorker = () => {
    if (!aiWorkerRef.current) {
      aiWorkerRef.current = new Worker(new URL('../workers/ai.worker.js', import.meta.url), { type: 'module' });
    }
    return aiWorkerRef.current;
  };

  // Web Worker AI player decision execution
  const checkAITurn = () => {
    const currentState = gameStateRef.current;
    if (!isLocal || Boolean(roomId) || !vsAI || !currentState || currentState.gameOver || aiPendingRef.current) return;

    const activeMyTeam = myTeamRef.current;
    const activeAiSetup = aiSetupRef.current;
    const aiTeam = activeMyTeam === 'snow' ? 'ash' : 'snow';
    if (currentState.currentTurn !== aiTeam) return;

    const worker = getOrCreateAiWorker();
    const requestId = ++aiRequestIdRef.current;
    aiPendingRef.current = true;
    setAiThinking(true);

    worker.onmessage = (ev) => {
      const { bestAction, requestId: responseId } = ev.data;
      if (responseId !== aiRequestIdRef.current) return;
      aiPendingRef.current = false;
      setAiThinking(false);
      const latestState = gameStateRef.current;
      if (!latestState || latestState.gameOver || latestState.currentTurn !== aiTeam) return;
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
    };
    worker.onerror = () => {
      if (requestId === aiRequestIdRef.current) {
        aiPendingRef.current = false;
        setAiThinking(false);
      }
    };

    const stripForWorker = (val, seen = new WeakMap()) => {
      if (val === null || typeof val !== 'object') return typeof val === 'function' ? undefined : val;
      if (seen.has(val)) return seen.get(val);
      if (Array.isArray(val)) {
        const arr = [];
        seen.set(val, arr);
        for (let i = 0; i < val.length; i++) arr[i] = stripForWorker(val[i], seen);
        return arr;
      }
      if (val instanceof Set) {
        const s = new Set();
        seen.set(val, s);
        for (const item of val) s.add(stripForWorker(item, seen));
        return s;
      }
      if (val instanceof Map) {
        const m = new Map();
        seen.set(val, m);
        for (const [k, v] of val) m.set(stripForWorker(k, seen), stripForWorker(v, seen));
        return m;
      }
      const out = {};
      seen.set(val, out);
      for (const [k, v] of Object.entries(val)) {
        if (typeof v === 'function' || k === 'images' || k === 'boardImgs' || k === 'boardMap') continue;
        out[k] = stripForWorker(v, seen);
      }
      return out;
    };
    const workerState = stripForWorker(cloneState(currentState));
    const level = AI_LEVEL_TIME_MS[activeAiSetup.level] ? activeAiSetup.level : 'normal';
    const personality = AI_PERSONALITIES.includes(activeAiSetup.personality) ? activeAiSetup.personality : 'balanced';
    const timeMs = AI_LEVEL_TIME_MS[level];
    const seed = aiGameSeedRef.current;
    const history = aiHistoryRef.current.slice(-12);
    worker.postMessage({
      requestId,
      gameState: workerState,
      aiConfig: { level, personality, timeMs, seed, history }
    });
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      const gs = gameStateRef.current || gameState;
      const myTurnNow = isLocal || gs?.currentTurn === myTeam;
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
        sendAction('CANCEL_HIT_AND_RUN', {});
      } else if (gs?.selectedPiece || isTargetingState) {
        e.preventDefault();
        triggerHaptic('light');
        sendAction('SELECT_PIECE', { pieceId: null });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isLocal, myTeam, gameState?.gameOver]);

  // Helper to apply local gameplay actions (keeps state transitions pure and runs side effects once outside updater)
  const processLocalAction = (actionType, data) => {
    const prev = gameStateRef.current;
    if (!prev) return;

    const nextState = cloneState(prev);
    nextState.events = [];

    // Load standard Logic engine with current state
    Logic.initGameState(nextState);

    // 1. Apply action via shared dispatcher (keep visual animation flags & TOGGLE_TEST_MODE client-side)
    let turnEnded = false;
    const find = (id) => nextState.pieces.find(x => x.id === id);

    if (actionType === 'TOGGLE_TEST_MODE') {
      nextState.testMode = data.enabled;
      if (nextState.testMode) {
        if (!nextState.originalPieces) {
          nextState.originalPieces = JSON.parse(JSON.stringify(nextState.pieces));
        }
        const testKeys = Object.keys(C.UNIT_REGISTRY || {});
        nextState.pieces = nextState.pieces.filter(x => testKeys.includes(x.key));
        delete nextState._piecesKey;
        delete nextState._voronoiKey;
        Logic.updateVoronoiState(nextState);
      } else {
        if (nextState.originalPieces) {
          nextState.pieces = JSON.parse(JSON.stringify(nextState.originalPieces));
          delete nextState.originalPieces;
        }
        delete nextState._piecesKey;
        delete nextState._voronoiKey;
        Logic.updateVoronoiState(nextState);
        nextState.blizzardStorms = [];
        nextState.glacialFractureAnimations = [];
        nextState.aColdFarewellAnimations = [];
        nextState.farewellVignette = null;
      }
      E.updateBoardMap(nextState);
    } else {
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
              }
            }
          } else if (type === 'ABILITY' && payload.target) {
            const cp = find(payload.pieceId);
            if (cp) cp.isAnimating = true; // Trigger cast pulse lunge
          }
        }
      });
      turnEnded = actionResult.turnEnded;
      E.updateBoardMap(nextState);
    }

    // Sync and retrieve updated state from logic engine
    const finalState = Logic.getGameState(nextState);

    // Keep preloaded image assets intact
    finalState.images = preloadedImagesRef.current;
    finalState.boardImgs = {
      gameBackgroundSnow: preloadedImagesRef.current.gameBackgroundSnow,
      gameBackgroundAsh: preloadedImagesRef.current.gameBackgroundAsh
    };
    finalState.playerTeam = myTeam;

    // Handle visual animation ticks once synchronously
    if (nextState.events && nextState.events.length > 0) {
      processAnimationEvents(nextState.events, finalState);
    }

    const committedState = cloneState(finalState);
    gameStateRef.current = committedState;
    setGameState(committedState);

    if (vsAI && committedState.gameStarted && !committedState.gameOver) {
      const nextHistory = aiHistoryRef.current.slice(-11);
      nextHistory.push(aiBoardSig(committedState));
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
  const playVisualParticleAnimation = (anim, gs) => {
    switch (anim.name) {
      case 'VentEffect':
        Effects.spawnVentEffect(anim.r, anim.c, anim.team, gs);
        break;
      case 'GuardianSave':
        const savedPiece = gs.pieces.find(p => p.id === anim.pieceId);
        Effects.spawnGuardianSaveEffect(savedPiece, gs);
        soundEngine.playSfx('HelpFromAbove');
        break;
      case 'SummonWisp':
        const wisp = gs.pieces.find(p => p.id === anim.wispId);
        Effects.spawnSummonWispEffect(anim.r, anim.c, wisp, gs);
        soundEngine.playSfx('WispSummon');
        break;
      case 'GlacialWallAnchor':
        soundEngine.playSfx('GlacialWallAnchor');
        break;
      case 'GlacialWall':
        Effects.spawnGlacialWallEffect(anim.r, anim.c, gs);
        {
          const now = Date.now();
          if (!gs._lastGlacialWallSfx || now - gs._lastGlacialWallSfx > 250) {
            gs._lastGlacialWallSfx = now;
            soundEngine.playSfx('GlacialWall');
          }
          const casterGW = gs.pieces.find(p => p.id === anim.pieceId);
          if (casterGW) spawnCastAnimation(casterGW, 'GlacialWall', gs);
        }
        break;
      case 'IceShardsAttack':
      case 'FrostArrowAttack':
      case 'ChiOrbAttack':
      case 'FireOrbAttack':
      case 'GlacialBoltAttack':
      case 'MagmaBoltAttack':
        {
          let onImpact = null;
          if (anim.isFatal && anim.capturedPiece) {
            gs.dyingPieces = gs.dyingPieces || [];
            if (!gs.dyingPieces.some(dp => dp.id === anim.capturedPiece.id)) {
              gs.dyingPieces.push({ ...anim.capturedPiece, isDyingPreview: true });
            }
            const deadPiece = anim.capturedPiece;
            const deadId = deadPiece.id;
            const shatterColor = deadPiece.team === 'ash' ? '#ff4400' : '#00ccff';
            const deathCfg = getMotionPreference() !== 'reduced'
              ? getSpriteSheetConfig(deadPiece.key, 'death')
              : null;
            const deathDurationMs = getSpriteSheetDurationMs(deathCfg);
            onImpact = () => {
              if (Effects.triggerShatterCapture) {
                Effects.triggerShatterCapture(
                  (anim.targetC + 0.5) * C.CELL_SIZE,
                  (anim.targetR + 0.5) * C.CELL_SIZE,
                  shatterColor
                );
              }
              setGameState(prev => {
                if (!prev?.dyingPieces?.length) return prev;
                return {
                  ...prev,
                  dyingPieces: deathCfg
                    ? prev.dyingPieces.map(dp => (dp.id === deadId ? { ...dp, isDyingActive: true } : dp))
                    : prev.dyingPieces.filter(dp => dp.id !== deadId)
                };
              });
              if (deathCfg) {
                setTimeout(() => {
                  setGameState(prev => {
                    if (!prev?.dyingPieces?.length) return prev;
                    return {
                      ...prev,
                      dyingPieces: prev.dyingPieces.filter(dp => dp.id !== deadId)
                    };
                  });
                }, deathDurationMs);
              }
            };
          }
          const casterRanged = gs.pieces.find(p => p.id === anim.pieceId);
          if (anim.name === 'IceShardsAttack') {
            Effects.spawnIceShardsAttackEffect(anim.sourceR, anim.sourceC, anim.targetR, anim.targetC, gs, onImpact);
          } else if (anim.name === 'FrostArrowAttack') {
            Effects.spawnFrostArrowAttackEffect(anim.sourceR, anim.sourceC, anim.targetR, anim.targetC, gs, onImpact);
          } else if (anim.name === 'ChiOrbAttack') {
            // Delay projectile launch to release frame (Frames 9–10 of 16 in 560ms ≈ 310ms) inside drawChiOrbAnimations
            Effects.spawnChiOrbAttackEffect(anim.sourceR, anim.sourceC, anim.targetR, anim.targetC, gs, onImpact, casterRanged ? 310 : 0);
          } else if (anim.name === 'FireOrbAttack') {
            Effects.spawnFireOrbAttackEffect(anim.sourceR, anim.sourceC, anim.targetR, anim.targetC, gs, onImpact);
          } else if (anim.name === 'GlacialBoltAttack') {
            Effects.spawnGlacialBoltAttackEffect(anim.sourceR, anim.sourceC, anim.targetR, anim.targetC, gs, onImpact);
          } else {
            Effects.spawnMagmaBoltAttackEffect(anim.sourceR, anim.sourceC, anim.targetR, anim.targetC, gs, onImpact);
          }
          if (casterRanged) {
            if (anim.name === 'ChiOrbAttack') {
              casterRanged.rangedAttackTrigger = `${anim.pieceId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            }
            spawnCastAnimation(casterRanged, anim.name, gs);
          }
        }
        break;
      case 'GroundStomp':
        soundEngine.playSfx('groundStomp');
        if (Effects.spawnGroundStompEffect) {
          Effects.spawnGroundStompEffect(anim.targetR, anim.targetC, gs);
        }
        break;
      case 'ThickHide':
        soundEngine.playSfx('thickHide');
        break;
      case 'ChainOfDeath':
        soundEngine.playSfx('chainOfDeath');
        if (Effects.spawnChainOfDeathEffect) {
          Effects.spawnChainOfDeathEffect(anim.sourceR, anim.sourceC, anim.targetR, anim.targetC, gs, anim.targetId);
        }
        break;
      case 'FrostShower':
        soundEngine.playSfx('frostShower', 0.9, { pitchJitter: 0.04, pan: -0.15 });
        setTimeout(() => soundEngine.playSfx('frostShower', 0.85, { playbackRate: 1.06, pitchJitter: 0.05, pan: 0.15 }), 260);
        setTimeout(() => soundEngine.playSfx('frostShower', 0.75, { playbackRate: 0.96, pitchJitter: 0.05, pan: 0 }), 540);
        if (Effects.spawnFrostShowerEffect) {
          Effects.spawnFrostShowerEffect(anim.targetR, anim.targetC, gs, anim.radius || 1.5);
        }
        break;
      case 'FireStorm':
        soundEngine.playSfx('ReignOfFire');
        if (Effects.spawnFireStormEffect) {
          Effects.spawnFireStormEffect(anim.targetR, anim.targetC, gs, anim.radius || 1.5);
        }
        break;
      case 'AvalancheCharge':
        soundEngine.playSfx('avalancheCharge');
        if (Effects.spawnAvalancheChargeEffect) {
          Effects.spawnAvalancheChargeEffect(anim.sourceR, anim.sourceC, anim.targetR, anim.targetC, gs, anim.knocks || []);
        }
        break;
      case 'Shatterstrike':
        soundEngine.playSfx('shatterstrike');
        if (Effects.spawnShatterstrikeEffect) {
          Effects.spawnShatterstrikeEffect(anim.targetR, anim.targetC, gs, anim.sourceR, anim.sourceC);
        }
        { const casterSS = gs.pieces.find(p => p.id === anim.pieceId); if (casterSS) spawnCastAnimation(casterSS, 'Shatterstrike', gs); }
        break;
      case 'CounterStance': {
        soundEngine.playSfx('counterStance');
        const monkCS = gs.pieces.find(p => p.id === anim.pieceId);
        const r = anim.r ?? monkCS?.row;
        const c = anim.c ?? monkCS?.col;
        if (Effects.spawnCounterStanceEffect && r != null && c != null) {
          Effects.spawnCounterStanceEffect(r, c, gs, anim.active !== false);
        }
        break;
      }
      case 'CounterReflect':
        soundEngine.playSfx('counterStance', 0.85, { playbackRate: 1.18 });
        if (Effects.spawnCounterReflectEffect) {
          Effects.spawnCounterReflectEffect(anim.sourceR, anim.sourceC, anim.targetR, anim.targetC, gs, anim.damage);
        }
        break;
      case 'MeleeAttack':
        {
          if (anim.isFatal && anim.capturedPiece) {
            gs.dyingPieces = gs.dyingPieces || [];
            if (!gs.dyingPieces.some(dp => dp.id === anim.capturedPiece.id)) {
              gs.dyingPieces.push({ ...anim.capturedPiece, isDyingPreview: true });
            }
          }
          const meleeAttacker = gs.pieces.find(p => p.id === anim.pieceId);
          if (meleeAttacker) {
            const victimHasDeathSheet = Boolean(
              anim.isFatal &&
              anim.capturedPiece &&
              getMotionPreference() !== 'reduced' &&
              getSpriteSheetConfig(anim.capturedPiece.key, 'death')
            );
            if (
              victimHasDeathSheet &&
              meleeAttacker.row === anim.targetR &&
              meleeAttacker.col === anim.targetC &&
              (anim.sourceR !== anim.targetR || anim.sourceC !== anim.targetC)
            ) {
              meleeAttacker.deferredCaptureTarget = { row: anim.targetR, col: anim.targetC };
              meleeAttacker.row = anim.sourceR;
              meleeAttacker.col = anim.sourceC;
            }
            meleeAttacker.isAnimating = true;
            meleeAttacker.meleeLungeTarget = {
              row: anim.targetR,
              col: anim.targetC,
              sourceR: anim.sourceR,
              sourceC: anim.sourceC,
              capturedPiece: anim.isFatal ? anim.capturedPiece : null
            };
          }
          const meleeTarget = gs.pieces.find(p => Math.round(p.row) === Math.round(anim.targetR) && Math.round(p.col) === Math.round(anim.targetC))
            || (anim.isFatal ? anim.capturedPiece : null);
          if (meleeAttacker && meleeTarget) {
            Effects.spawnBattleParticles(meleeAttacker, meleeTarget, gs);
          }
        }
        break;
      case 'WallShatter':
        Effects.spawnWallShatterEffect(anim.r, anim.c, gs, anim.wallType === 'obsidianPillar', anim.points);
        if (anim.wallType === 'obsidianPillar') {
          soundEngine.playSfx('ObsidianShatter');
        } else {
          soundEngine.playSfx('GlacialWallFracture');
        }
        break;
      case 'FrostfallBlessing':
        Effects.spawnFrostfallBlessingEffect(anim.targetR, anim.targetC, gs);
        soundEngine.playSfx('FrostfallBlessing');
        { const casterFB = gs.pieces.find(p => p.id === anim.pieceId); if (casterFB) spawnCastAnimation(casterFB, 'FrostfallBlessing', gs); }
        break;
      case 'FateLink':
      case 'FateLinkCast': {
        const casterFL = anim.casterId ? gs.pieces.find(p => p.id === anim.casterId) : null;
        const src = gs.pieces.find(p => p.id === anim.sourceId);
        const dst = gs.pieces.find(p => p.id === anim.targetId);
        Effects.spawnFateLinkCast(src, dst, gs, casterFL);
        soundEngine.playSfx('FateLinkCast');
        if (casterFL || src) spawnCastAnimation(casterFL || src, 'FateLinkCast', gs);
        break;
      }
      case 'FateLinkMirror':
        soundEngine.playSfx('FateLinkMirror');
        break;
      case 'ColdSnap':
        soundEngine.playSfx('ColdSnap');
        break;
      case 'GlacialFracture':
        Effects.spawnGlacialFractureEffect(anim.targetR, anim.targetC, gs);
        soundEngine.playSfx('GlacialFracture');
        { const casterGF = gs.pieces.find(p => p.id === anim.pieceId); if (casterGF) spawnCastAnimation(casterGF, 'GlacialFracture', gs); }
        if (anim.wispId) {
          const spawnedWisp = gs.pieces.find(p => p.id === anim.wispId);
          if (spawnedWisp) {
            soundEngine.playSfx('WispSummon');
            const wispId = spawnedWisp.id;
            Effects.spawnSummonWispEffect(spawnedWisp.row, spawnedWisp.col, spawnedWisp, gs, () => {
              setGameState(prev => {
                if (!prev?.pieces) return prev;
                const w = prev.pieces.find(p => p.id === wispId);
                if (!w) return prev;
                return {
                  ...prev,
                  pieces: prev.pieces.map(p => (p.id === wispId ? { ...p, isSummoning: false } : p))
                };
              });
            });
          }
        }
        break;
      case 'AColdFarewell':
        Effects.spawnAColdFarewellEffect(anim.r, anim.c, gs);
        soundEngine.playSfx('AColdFarewell');
        { const casterAC = gs.pieces.find(p => p.id === anim.pieceId); if (casterAC) spawnCastAnimation(casterAC, 'AColdFarewell', gs); }
        break;
      case 'ReignOfFire':
        const tyrant = gs.pieces.find(p => p.id === anim.pieceId);
        if (tyrant) Effects.spawnReignOfFireEffect(tyrant, anim.targetR, anim.targetC, gs);
        if (tyrant) spawnCastAnimation(tyrant, 'ReignOfFire', gs);
        soundEngine.playSfx('ReignOfFire');
        break;
      case 'DeathMeteor':
        const ashTyrant = (gs.pieces || []).find(p => p.id === anim.pieceId) || (gs.pieces || []).find(p => p.key === 'ashAshTyrant');
        if (ashTyrant) Effects.spawnDeathMeteorEffect(ashTyrant, gs, anim.originR, anim.originC, anim.targetR, anim.targetC);
        if (ashTyrant) spawnCastAnimation(ashTyrant, 'DeathMeteor', gs);
        soundEngine.playSfx('DeathMeteor');
        break;
      case 'ShieldBreak':
        if (Effects.spawnShieldBreakEffect) Effects.spawnShieldBreakEffect(anim.r, anim.c, anim.faction, gs);
        break;
      case 'ObsidianPillarCast':
        if (Effects.spawnObsidianPillarCastEffect) Effects.spawnObsidianPillarCastEffect(anim, gs);
        if (anim.subType === 'shield') {
          soundEngine.playSfx('ObsidianShield');
        } else if (anim.subType === 'knockback' || anim.subType === 'slam') {
          soundEngine.playSfx('ObsidianAttack');
        } else {
          soundEngine.playSfx('ObsidianPillarCast');
        }
        { const casterOP = gs.pieces.find(p => p.id === anim.pieceId); if (casterOP) spawnCastAnimation(casterOP, 'ObsidianPillar', gs); }
        break;
      case 'ObsidianShatter':
        soundEngine.playSfx('ObsidianShatter');
        break;
      case 'TheReapersToll':
        {
          const reaper = gs.pieces.find(p => p.id === anim.pieceId);
          if (Effects.spawnTheReapersTollEffect) Effects.spawnTheReapersTollEffect(reaper, anim.targetR, anim.targetC, gs);
          soundEngine.playSfx('TheReapersToll');
          if (reaper) spawnCastAnimation(reaper, 'TheReapersToll', gs);
        }
        break;
      case 'AshesToAshesNormal':
        soundEngine.playSfx('AshesToAshesNormal');
        break;
      case 'AshesToAshesDamage':
        soundEngine.playSfx('AshesToAshesDamage');
        break;
    }
  };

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
    if (isCountdownActive(gameStateRef.current)) return;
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

  const handleStartReset = () => {
    if (!isLocal) return; // In multiplayer, match start & turns are automated
    if (aiWorkerRef.current) {
      aiWorkerRef.current.terminate();
      aiWorkerRef.current = null;
    }
    aiRequestIdRef.current += 1;
    aiPendingRef.current = false;
    setAiThinking(false);
    aiGameSeedRef.current = freshAiSeed();
    aiHistoryRef.current = [];
    setTimers({ snow: 600, ash: 600 });
    const prev = gameStateRef.current;
    if (!prev) return;
    const gs = cloneState(prev);
    const startingNow = !gs.gameStarted;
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
      Logic.initGame(gs);
      const nextGs = Logic.getGameState(gs);
      if (nextGs.testMode) {
        const freshFullGame = Logic.initGame({});
        nextGs.originalPieces = JSON.parse(JSON.stringify(freshFullGame.pieces));
      }
      nextGs.images = preloadedImagesRef.current;
      nextGs.boardImgs = {
        gameBackgroundSnow: preloadedImagesRef.current.gameBackgroundSnow,
        gameBackgroundAsh: preloadedImagesRef.current.gameBackgroundAsh
      };
      nextGs.playerTeam = myTeam;
      nextGs.gameStarted = false;
      nextGs.timers = { snow: 600, ash: 600 };
      nextGs.frostfallBlessings = [];
      nextGs.deathMeteors = [];
      nextGs.blizzardStorms = [];
      renderStateRef.current = Logic.createRenderState();
      Object.assign(nextGs, renderStateRef.current);
      Effects.initParticles(nextGs);
      resetTerritoryCache();
      E.updateBoardMap(nextGs);
      setEventLog([]);
      const committed = cloneState(nextGs);
      gameStateRef.current = committed;
      setGameState(committed);
    }
  };

  // Board clicking routers
  const handleBoardClick = (r, c) => {
    if (battleCountdown !== null && battleCountdown > 0) return;
    const currentGs = gameStateRef.current || gameState;
    const isMyTurn = isLocal || currentGs?.currentTurn === myTeam;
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
        const attackRadius = E.getPieceAttackRadius ? E.getPieceAttackRadius(currentGs.selectedPiece, currentGs) : maxRadius;

        const validMoves = E.getValidMoves ? E.getValidMoves(currentGs.selectedPiece, currentGs) : [];
        const matchingLegalCell = validMoves.find(m => {
          const mr = m.row !== undefined ? m.row : m.r;
          const mc = m.col !== undefined ? m.col : m.c;
          return Math.abs(r - (mr + 0.5)) <= 0.55 && Math.abs(c - (mc + 0.5)) <= 0.55;
        });

        if (dist <= attackRadius + 0.15 || matchingLegalCell) {
          // Check if clicking near an enemy piece to trigger capture/combat
          const defender = currentGs.pieces.find(
            p => p.team !== currentGs.selectedPiece.team && Math.hypot((p.row + 0.5) - r, (p.col + 0.5) - c) <= 0.65
          );

          if (defender) {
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
            const placeRow = Math.max(0, Math.min(9, r - 0.5));
            const placeCol = Math.max(0, Math.min(9, c - 0.5));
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
        p => (currentGs.testMode || p.team === activeTeam) && Math.hypot((p.row + 0.5) - r, (p.col + 0.5) - c) <= 0.65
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
    const isMyTurn = isLocal || currentGs?.currentTurn === myTeam;
    if (!isMyTurn || currentGs?.gameOver) return;

    const allowedSelectTeam = isLocal ? currentGs.currentTurn : myTeam;
    const isAllowedPiece = currentGs?.testMode || piece.team === allowedSelectTeam;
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
      const attackRadius = E.getPieceAttackRadius
        ? E.getPieceAttackRadius(currentGs.selectedPiece, currentGs)
        : (E.getPieceMoveRadius ? E.getPieceMoveRadius(currentGs.selectedPiece, currentGs) : (currentGs.selectedPiece.agility || 2));

      if (dist <= attackRadius + 0.15) {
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

  // Main UI returns
  if (!imagesLoaded) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-void-black text-on-surface">
        <div className="w-10 h-10 border-4 border-t-ember-gold border-outline/20 rounded-full animate-spin mb-4" />
        <p className="font-label-caps text-xs tracking-widest text-on-surface-variant font-bold">PREPARING THE BATTLEFIELD...</p>
      </div>
    );
  }

  const isMyTurn = isLocal || gameState?.currentTurn === myTeam;
  const turnLabel = gameState?.gameOver
    ? 'GAME OVER'
    : `TURN ${gameState?.turnCount || 1}: ${gameState?.currentTurn === 'ash' ? 'ASH' : 'FROST'}`;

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
          className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-void-black/80 backdrop-blur-md pointer-events-auto transition-opacity duration-300"
        >
          <div className="flex flex-col items-center text-center p-6 sm:p-8 rounded-2xl glass-obsidian border border-ember-gold/40 shadow-[0_0_60px_rgba(245,158,11,0.35)] max-w-sm sm:max-w-md w-full mx-4">
            <span className="font-label-caps text-xs sm:text-sm tracking-[0.3em] text-ember-gold/80 uppercase mb-2">
              Both Commanders Connected
            </span>
            <h2 id="battle-countdown-title" className="almendra-font text-2xl sm:text-3xl font-bold tracking-widest text-pure-snow uppercase mb-4">
              {battleCountdown > 0 ? 'Battle Commences In' : 'Battle Commences!'}
            </h2>

            <div className="relative flex items-center justify-center my-3">
              {battleCountdown > 0 ? (
                <div key={battleCountdown} className="w-24 h-24 sm:w-28 sm:h-28 rounded-full border-2 border-ember-gold/60 bg-ember-gold/15 flex items-center justify-center shadow-[0_0_35px_rgba(245,158,11,0.5)] animate-pulse">
                  <span className="rye-font text-5xl sm:text-6xl font-black text-ember-gold drop-shadow-[0_2px_12px_rgba(245,158,11,0.8)]">
                    {battleCountdown}
                  </span>
                </div>
              ) : (
                <div className="px-6 py-3 rounded-xl bg-emerald-500/20 border-2 border-emerald-400 text-emerald-300 font-label-caps tracking-widest text-base sm:text-xl font-bold shadow-[0_0_30px_rgba(52,211,153,0.5)] animate-bounce">
                  FROST COMMANDS FIRST
                </div>
              )}
            </div>

            <p className="text-on-surface-variant font-label-caps text-[11px] sm:text-xs tracking-wider mt-4">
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
          className="fixed inset-0 z-[10000] flex items-center justify-center bg-void-black/85 backdrop-blur-md p-4"
        >
          <div className="w-full max-w-md glass-obsidian border border-magma-core/30 p-8 rounded-2xl text-center shadow-[0_20px_50px_rgba(0,0,0,0.8)]">
            <WifiOff className="mx-auto mb-4 h-12 w-12 text-magma-core" aria-hidden="true" />
            <div id="disconnectMessage" className="font-display-lg text-lg text-pure-snow tracking-widest mb-6 uppercase">
              Opponent disconnected. Closing in {disconnectTimeout}s
            </div>
            <button id="mainMenuBtn" className="action-btn w-full py-3 bg-magma-core/20 border border-magma-core/50 hover:bg-magma-core/40 transition-all text-pure-snow font-label-caps tracking-widest rounded-lg" onClick={handleExitToLobby}>
              Go to Main Menu
            </button>
          </div>
        </div>
      )}

      {/* Single-Player Bot Setup Overlay (local ?mode=local&ai=1 only; unreachable in online rooms) */}
      {isLocal && !roomId && vsAI && gameState && !gameState.gameStarted && !gameState.gameOver && (
        <div
          id="aiSetupModal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-setup-title"
          className="fixed inset-0 z-[9998] flex items-center justify-center bg-void-black/82 backdrop-blur-md p-4 overflow-y-auto"
        >
          <div className="w-full max-w-lg my-auto glass-obsidian border border-ember-gold/40 p-6 sm:p-7 rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.85),0_0_40px_rgba(245,158,11,0.12)] relative overflow-hidden modal-pop-in">
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-ember-gold/80 to-transparent" />

            <div className="text-center mb-6">
              <p className="font-label-caps text-[10px] tracking-[0.32em] text-ember-gold/80 uppercase mb-1.5">
                Ancient Trials · vs AI
              </p>
              <h2 id="ai-setup-title" className="almendra-font text-2xl sm:text-3xl font-bold tracking-widest text-pure-snow uppercase">
                Configure Battle
              </h2>
            </div>

            <div className="space-y-5 font-label-caps text-xs tracking-wider text-pure-snow">
              {/* Side Selector */}
              <div>
                <div className="text-[10px] text-on-surface-variant tracking-[0.22em] uppercase mb-2">Your Faction</div>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { id: 'snow', label: 'Frost', sub: 'Moves first', Icon: Snowflake, active: 'bg-ice-light/18 border-ice-light text-ice-light shadow-[0_0_20px_rgba(165,243,252,0.2)]' },
                    { id: 'ash', label: 'Ash', sub: 'Moves second', Icon: Flame, active: 'bg-magma-core/18 border-magma-core text-magma-core shadow-[0_0_20px_rgba(239,68,68,0.2)]' }
                  ].map(({ id, label, sub, Icon, active }) => {
                    const selected = aiSetup.side === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          const next = { ...aiSetup, side: id };
                          setAiSetup(next);
                          setMyTeam(id);
                          saveAiConfig(next);
                        }}
                        className={`flex items-center gap-3 p-3 rounded-xl border transition-all cursor-pointer text-left ${
                          selected
                            ? active
                            : 'bg-void-black/45 border-outline/25 text-on-surface-variant hover:border-outline/50 hover:text-pure-snow'
                        }`}
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-current/30 bg-current/10">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-bold uppercase tracking-widest leading-tight">{label}</span>
                          <span className="block text-[9px] opacity-75 tracking-wider normal-case font-body-md mt-0.5">{sub}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Difficulty Selector */}
              <div>
                <div className="text-[10px] text-on-surface-variant tracking-[0.22em] uppercase mb-2">Difficulty</div>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { id: 'easy', label: 'Easy', meta: '0.3s think' },
                    { id: 'normal', label: 'Normal', meta: '1.0s think' },
                    { id: 'hard', label: 'Hard', meta: '3.0s think' }
                  ].map(({ id, label, meta }) => {
                    const selected = aiSetup.level === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          const next = { ...aiSetup, level: id };
                          setAiSetup(next);
                          saveAiConfig(next);
                        }}
                        className={`py-2.5 px-2 rounded-xl border transition-all cursor-pointer text-center ${
                          selected
                            ? 'bg-ember-gold/20 border-ember-gold text-ember-gold shadow-[0_0_18px_rgba(245,158,11,0.18)]'
                            : 'bg-void-black/45 border-outline/25 text-on-surface-variant hover:border-outline/50 hover:text-pure-snow'
                        }`}
                      >
                        <span className="block text-xs font-bold uppercase tracking-widest">{label}</span>
                        <span className="block text-[9px] opacity-70 normal-case font-body-md mt-0.5">{meta}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Personality Selector */}
              <div>
                <div className="text-[10px] text-on-surface-variant tracking-[0.22em] uppercase mb-2">AI Style</div>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { id: 'balanced', label: 'Balanced', meta: 'All-round', Icon: Swords },
                    { id: 'aggressor', label: 'Aggressor', meta: 'Leader rush', Icon: Crosshair },
                    { id: 'turtle', label: 'Turtle', meta: 'Defensive', Icon: Shield }
                  ].map(({ id, label, meta, Icon }) => {
                    const selected = aiSetup.personality === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          const next = { ...aiSetup, personality: id };
                          setAiSetup(next);
                          saveAiConfig(next);
                        }}
                        className={`py-2.5 px-2 rounded-xl border transition-all cursor-pointer flex flex-col items-center gap-1 ${
                          selected
                            ? 'bg-ember-gold/20 border-ember-gold text-ember-gold shadow-[0_0_18px_rgba(245,158,11,0.18)]'
                            : 'bg-void-black/45 border-outline/25 text-on-surface-variant hover:border-outline/50 hover:text-pure-snow'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="block text-[11px] font-bold uppercase tracking-wider">{label}</span>
                        <span className="block text-[9px] opacity-70 normal-case font-body-md">{meta}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Live Summary Strip */}
              <div className="rounded-xl border border-outline/20 bg-void-black/55 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                <span className="text-on-surface-variant uppercase tracking-[0.2em]">Selected</span>
                <span className="text-pure-snow tracking-wider">
                  <strong className={aiSetup.side === 'snow' ? 'text-ice-light' : 'text-magma-core'}>
                    {aiSetup.side === 'snow' ? 'Frost' : 'Ash'}
                  </strong>
                  {' vs '}
                  <strong className={aiSetup.side === 'snow' ? 'text-magma-core' : 'text-ice-light'}>
                    {aiSetup.side === 'snow' ? 'Ash AI' : 'Frost AI'}
                  </strong>
                  {' · '}
                  <span className="text-ember-gold">{aiSetup.level}</span>
                  {' · '}
                  <span className="text-ember-gold">{aiSetup.personality}</span>
                </span>
              </div>
            </div>

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={handleExitToLobby}
                className="px-4 py-3 rounded-xl border border-outline/30 bg-void-black/40 hover:border-outline/60 text-on-surface-variant hover:text-pure-snow font-label-caps text-xs tracking-widest uppercase transition-all cursor-pointer flex items-center gap-1.5"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Menu</span>
              </button>
              <button
                id="startAiGameBtn"
                type="button"
                onClick={() => {
                  setMyTeam(aiSetup.side);
                  myTeamRef.current = aiSetup.side;
                  aiSetupRef.current = aiSetup;
                  saveAiConfig(aiSetup);
                  handleStartReset();
                }}
                className="flex-1 py-3 rounded-xl bg-gradient-to-r from-ember-gold via-amber-500 to-magma-core text-void-black font-label-caps text-sm font-bold tracking-widest uppercase shadow-[0_0_24px_rgba(245,158,11,0.3)] hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>Start Battle</span>
              </button>
            </div>
          </div>
        </div>
      )}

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

        let promptText = 'Select a target.';
        if (isHitAndRunPending) {
          promptText = 'Select a highlighted square to reposition, or stay here to finish.';
        } else if (gameState?.currentState === 'WALL_PLACEMENT_FIRST') {
          promptText = 'Select point 1.';
        } else if (gameState?.currentState === 'WALL_PLACEMENT_SECOND') {
          promptText = 'Select point 2.';
        } else if (gameState?.currentState === 'WALL_PLACEMENT_THIRD') {
          promptText = 'Select point 3.';
        } else if (currentAbilityKey === 'FateLink') {
          if (gameState?.abilityContext?.step === 2) {
            const firstTeam = gameState?.abilityContext?.target1?.team;
            promptText = firstTeam === selectedPiece?.team ? 'Select an enemy.' : 'Select an ally.';
          } else {
            promptText = 'Select first unit.';
          }
        } else if (currentAbilityKey === 'ObsidianPillar') {
          promptText = 'Select tile, ally, or enemy.';
        } else if (currentAbilityKey === 'ChainOfDeath') {
          promptText = 'Select an enemy within Range 3.5 to hook & Root.';
        } else if (currentAbilityKey === 'Shatterstrike') {
          promptText = 'Select an adjacent enemy to bypass DEF & steal STR.';
        } else if (currentAbilityKey === 'AvalancheCharge') {
          promptText = 'Select a straight-line target (Range 4) to charge.';
        } else if (currentAbilityKey === 'FrostShower') {
          promptText = 'Select any zone within Range 3.2 to rain ice arrows.';
        } else if (currentAbilityKey === 'GroundStomp') {
          promptText = 'Select an adjacent enemy to slam & inflict Frostbite.';
        } else if (currentAbilityKey === 'GlacialFracture') {
          promptText = 'Select any zone (Range 2.5, Rad 2) to fracture & summon a Wisp.';
        } else if (currentAbilityKey === 'FrostfallBlessing') {
          promptText = 'Select any zone (Range 2.5, Rad 2) to bless allies & shield.';
        }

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
          height: `${981 * arenaScale}px`,
          margin: '0 auto',
          position: 'relative',
          flexShrink: 0,
        }}
      >
        <div
          id="game-wrapper"
          className="relative z-10"
          style={isCompactLayout ? {} : {
            transform: `scale(${arenaScale})`,
            transformOrigin: 'top left',
            width: '1536px',
            height: '981px',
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
                <div
                  id="aiMobileStatus"
                  role="status"
                  aria-live="polite"
                  className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-ember-gold/35 bg-void-black/70 text-[10px] font-label-caps tracking-widest uppercase text-pure-snow"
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
                </div>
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
              {isLocal && (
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

              {isLocal && (
                <button id="startResetBtn" className="top-menu-btn" onClick={handleStartReset}>
                  {gameState?.gameStarted ? <RotateCcw className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
                  <span>{gameState?.gameStarted ? 'Reset battle' : 'Start battle'}</span>
                </button>
              )}

              {vsAI ? (
                <div id="aiMatchStatusCard" className="rounded-xl border border-ember-gold/30 bg-void-black/55 p-3 space-y-2.5 font-label-caps">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] tracking-[0.22em] text-on-surface-variant uppercase">Ancient Trials</span>
                    <span
                      role="status"
                      aria-live="polite"
                      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[9px] tracking-widest uppercase border ${
                        aiThinking
                          ? 'border-ember-gold/60 bg-ember-gold/15 text-ember-gold'
                          : 'border-outline/25 bg-void-black/50 text-pure-snow/85'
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
                  <div className="grid grid-cols-3 gap-1.5 text-center text-[9px] tracking-wider">
                    <div className="rounded-lg border border-outline/20 bg-void-black/50 py-1.5 px-1">
                      <div className="text-on-surface-variant/75 text-[8px] uppercase">Side</div>
                      <div className={`font-bold uppercase mt-0.5 ${aiSetup.side === 'snow' ? 'text-ice-light' : 'text-magma-core'}`}>
                        {aiSetup.side === 'snow' ? 'Frost' : 'Ash'}
                      </div>
                    </div>
                    <div className="rounded-lg border border-outline/20 bg-void-black/50 py-1.5 px-1">
                      <div className="text-on-surface-variant/75 text-[8px] uppercase">Level</div>
                      <div className="font-bold uppercase text-ember-gold mt-0.5">{aiSetup.level}</div>
                    </div>
                    <div className="rounded-lg border border-outline/20 bg-void-black/50 py-1.5 px-1">
                      <div className="text-on-surface-variant/75 text-[8px] uppercase">Style</div>
                      <div className="font-bold uppercase text-pure-snow mt-0.5 truncate">{aiSetup.personality}</div>
                    </div>
                  </div>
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

                <div className={`ability-actions-wrapper ${selectedPiece && (hasPrimaryAbility || hasSecondaryAbility || selectedPiece.isTrapped || canDespawn) ? 'open' : ''}`}>
                  <div className="ability-actions-inner">
                    {hasPrimaryAbility && !selectedPiece.isTrapped && (
                      <button
                        id="abilityBtn"
                        className={!isMyTurn || (selectedPiece.ability.cooldown || 0) > 0 ? 'disabled' : ''}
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
                    <div className="fallen-column-label">Frost ({10 - fallenSnow.length}/10)</div>
                    <div className="fallen-list">
                      {fallenSnow.length === 0 ? (
                        <div className="fallen-empty-card">
                          <span className="empty-sub">Vanguard Intact</span>
                          <span className="empty-count">10 Active</span>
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
                    <div className="fallen-column-label">Ash ({10 - fallenAsh.length}/10)</div>
                    <div className="fallen-list">
                      {fallenAsh.length === 0 ? (
                        <div className="fallen-empty-card">
                          <span className="empty-sub">Vanguard Intact</span>
                          <span className="empty-count">10 Active</span>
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

              {isLocal && (
                <div id="testModeContainer" className="test-mode-control mt-auto">
                  <FlaskConical className="h-4 w-4" aria-hidden="true" />
                  <input
                    type="checkbox"
                    id="testModeToggle"
                    checked={!!gameState?.testMode}
                    onChange={(e) => sendAction('TOGGLE_TEST_MODE', { enabled: e.target.checked })}
                    style={{ cursor: 'pointer', width: '16px', height: '16px', margin: 0 }}
                  />
                  <label htmlFor="testModeToggle">Test mode</label>
                </div>
              )}
            </div>

            <div className="game-container">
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
            />
          </div>
        </div>
      </div>

      <PieceTooltip hoveredPiece={hoveredPiece} gameState={gameState} initialMousePos={hoveredMousePos} />
    </div>
  );
}
