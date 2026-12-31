// SECTION: IMPORTS
import { useState, useEffect, useRef, useCallback } from 'react';
import {
  formatRoomCodeInput,
  isValidRoomCode,
  generateRoomCode,
  getPlayerId,
  getActiveSession,
  clearActiveSession
} from '../services/roomCode.js';
import { triggerHaptic } from '../services/haptics.js';

const loadMultiplayer = () => import('../services/multiplayer.js');

// SECTION: COMPONENT
export function useLobbyMatchmaking({
  showMultiplayer,
  showFactionSelection,
  setShowFactionSelection,
  setShowMultiplayer,
  setShowModes,
  navigateTo,
  onNotify
}) {
  const [roomCode, setRoomCode] = useState('');
  const [currentMode, setCurrentMode] = useState(null);
  const [currentRoomId, setCurrentRoomId] = useState(null);
  const [currentRoomData, setCurrentRoomData] = useState(null);
  const [mySelectedFaction, setMySelectedFaction] = useState(null);
  const [playersList, setPlayersList] = useState([]);

  const [mpPanel, setMpPanel] = useState(null);
  const [openRooms, setOpenRooms] = useState([]);
  const [isLoadingRooms, setIsLoadingRooms] = useState(false);
  const [isMatching, setIsMatching] = useState(false);
  const [isHosting, setIsHosting] = useState(false);
  const [hostIsPublic, setHostIsPublic] = useState(true);
  const [hostAutoCode, setHostAutoCode] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [disbandCountdown, setDisbandCountdown] = useState(180);
  const [recoverableSession, setRecoverableSession] = useState(null);
  const [lobbyNotice, setLobbyNotice] = useState(null);

  const mountedRef = useRef(true);
  const roomUnsubRef = useRef(null);
  const openRoomsUnsubRef = useRef(null);
  const copiedTimerRef = useRef(null);
  const didAutoJoinRef = useRef(false);
  const playersListRef = useRef([]);
  const mySelectedFactionRef = useRef(null);

  const notify = useCallback((message, type = 'error', copyText = null) => {
    if (onNotify) {
      onNotify(message, type, copyText);
    } else if (mountedRef.current) {
      setLobbyNotice({ message, type, copyText });
    }
  }, [onNotify]);

  const clearLobbyNotice = useCallback(() => {
    setLobbyNotice(null);
  }, []);

  // SECTION: ACTIVE BATTLE RECOVERY
  useEffect(() => {
    const session = getActiveSession();
    if (!session || !session.roomId) return;

    const timer = setTimeout(() => {
      loadMultiplayer().then(async ({ checkRoomStatus }) => {
        if (!mountedRef.current) return;
        const pId = getPlayerId();
        const status = await checkRoomStatus(session.roomId, pId);
        if (!mountedRef.current) return;
        if (status.exists && status.active) {
          setRecoverableSession({
            roomId: session.roomId,
            team: status.team || status.myTeam || session.team || 'snow'
          });
        } else {
          clearActiveSession();
        }
      }).catch(() => { });
    }, 1500);

    return () => clearTimeout(timer);
  }, []);

  // SECTION: SESSION RESUME & ABANDON
  const handleResumeSession = () => {
    if (!recoverableSession) return;
    triggerHaptic('medium');
    navigateTo('GAME', { room: recoverableSession.roomId, team: recoverableSession.team });
  };

  const handleAbandonSession = async () => {
    if (!recoverableSession) return;
    triggerHaptic('light');
    const targetRoom = recoverableSession.roomId;
    clearActiveSession();
    setRecoverableSession(null);
    try {
      const { leaveRoom } = await loadMultiplayer();
      await leaveRoom(targetRoom, getPlayerId());
    } catch { /* ignore */ }
  };

  // SECTION: CLEANUP ON UNMOUNT
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (roomUnsubRef.current) {
        roomUnsubRef.current();
        roomUnsubRef.current = null;
      }
      if (openRoomsUnsubRef.current) {
        openRoomsUnsubRef.current();
        openRoomsUnsubRef.current = null;
      }
      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
    };
  }, []);

  // SECTION: OPEN ROOMS SUBSCRIPTION
  useEffect(() => {
    if (!showMultiplayer) {
      if (openRoomsUnsubRef.current) {
        openRoomsUnsubRef.current();
        openRoomsUnsubRef.current = null;
      }
      return;
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsLoadingRooms(true);
    let isCurrent = true;

    loadMultiplayer().then(({ subscribeToOpenRooms, generateRoomCode }) => {
      if (!isCurrent) return;
      setHostAutoCode(generateRoomCode());

      openRoomsUnsubRef.current = subscribeToOpenRooms((rooms) => {
        if (isCurrent) {
          setOpenRooms(rooms);
          setIsLoadingRooms(false);
        }
      }, (err) => {
        console.warn('Open rooms subscription error:', err);
        if (isCurrent) setIsLoadingRooms(false);
      });
    });

    return () => {
      isCurrent = false;
      if (openRoomsUnsubRef.current) {
        openRoomsUnsubRef.current();
        openRoomsUnsubRef.current = null;
      }
    };
  }, [showMultiplayer]);

  // SECTION: ROOM SUBSCRIPTION ATTACH
  const attachRoomSubscription = useCallback((code, playerId) => {
    if (roomUnsubRef.current) {
      roomUnsubRef.current();
      roomUnsubRef.current = null;
    }

    loadMultiplayer().then(({ subscribeToRoom }) => {
      if (!mountedRef.current) return;
      roomUnsubRef.current = subscribeToRoom(code, (roomData) => {
        if (!mountedRef.current || !roomData) return;

        if (roomData.status === 'DISBANDED') {
          if (roomUnsubRef.current) {
            roomUnsubRef.current();
            roomUnsubRef.current = null;
          }
          const reasonText = roomData.disbandReason === 'HOST_LEFT'
            ? 'The host has left the realm. The battle has been disbanded.'
            : 'This realm was disbanded due to inactivity.';
          notify(reasonText, 'error');
          setShowFactionSelection(false);
          setMySelectedFaction(null);
          setCurrentRoomId(null);
          setCurrentRoomData(null);
          setShowModes(true);
          return;
        }

        setCurrentRoomData(roomData);
        const players = roomData.players || [];
        playersListRef.current = players;
        setPlayersList(players);

        const me = players.find(p => p.id === playerId);
        if (me && me.team) {
          mySelectedFactionRef.current = me.team;
          setMySelectedFaction(me.team);
        } else {
          mySelectedFactionRef.current = null;
          setMySelectedFaction(null);
        }

        if (roomData.gameState?.gameStarted) {
          const assignedTeam = me?.team || mySelectedFactionRef.current || 'snow';
          if (roomUnsubRef.current) {
            roomUnsubRef.current();
            roomUnsubRef.current = null;
          }
          navigateTo('GAME', { room: code, team: assignedTeam });
        }
      }, (err) => {
        console.error('Room subscription error:', err);
      });
    });
  }, [navigateTo, notify, setShowFactionSelection, setShowModes]);

  // SECTION: JOIN SPECIFIC ROOM
  const handleJoinSpecificRoom = useCallback(async (rawCode) => {
    const code = (rawCode || '').trim().toUpperCase();
    if (!isValidRoomCode(code)) {
      notify('Please enter a valid realm code (e.g. FROST-K7M4-Q9PX).', 'error');
      return;
    }

    try {
      const { joinOrCreateRoom, getOrCreatePlayerId } = await loadMultiplayer();
      const playerId = getOrCreatePlayerId();
      setCurrentRoomId(code);

      const res = await joinOrCreateRoom(code, playerId);
      if (!res.success) {
        setCurrentRoomId(null);
        notify(res.error || 'Failed to enter realm.', 'error');
        return;
      }

      setCurrentRoomData(res.room);

      if (res.room.gameState?.gameStarted && res.team) {
        navigateTo('GAME', { room: code, team: res.team });
        return;
      }

      setPlayersList(res.room.players || []);
      playersListRef.current = res.room.players || [];

      attachRoomSubscription(code, playerId);

      setShowModes(false);
      setShowMultiplayer(false);
      setShowFactionSelection(true);
    } catch (err) {
      console.error('Join room error:', err);
      notify('Failed to connect to the realm.', 'error');
      setCurrentRoomId(null);
    }
  }, [attachRoomSubscription, navigateTo, notify, setShowFactionSelection, setShowModes, setShowMultiplayer]);

  // SECTION: URL INVITE JOIN
  useEffect(() => {
    if (didAutoJoinRef.current) return;
    const p = new URLSearchParams(window.location.search);
    const roomFromUrl = p.get('room');
    if (roomFromUrl && !p.get('team')) {
      didAutoJoinRef.current = true;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCurrentMode('online');
      handleJoinSpecificRoom(roomFromUrl);
    }
  }, [handleJoinSpecificRoom]);

  // SECTION: HEARTBEAT & INACTIVITY COUNTDOWN
  useEffect(() => {
    if (!showFactionSelection || !currentRoomId) return;

    const playerId = getPlayerId();
    loadMultiplayer().then(({ updatePlayerHeartbeat }) => {
      updatePlayerHeartbeat(currentRoomId, playerId);
    });

    const heartbeatInterval = setInterval(() => {
      loadMultiplayer().then(({ updatePlayerHeartbeat }) => {
        updatePlayerHeartbeat(currentRoomId, playerId);
      });
    }, 15000);

    let remaining = 180;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDisbandCountdown(remaining);
    const countdownInterval = setInterval(() => {
      if (playersListRef.current.length >= 2) {
        remaining = 180;
        setDisbandCountdown(remaining);
        return;
      }
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(countdownInterval);
        setDisbandCountdown(0);
        loadMultiplayer().then(({ disbandRoom }) => {
          disbandRoom(currentRoomId, 'WAIT_TIMEOUT');
        });
        if (roomUnsubRef.current) {
          roomUnsubRef.current();
          roomUnsubRef.current = null;
        }
        notify('Realm was disbanded due to inactivity (no opponent joined within 3 minutes).', 'error');
        setShowFactionSelection(false);
        setMySelectedFaction(null);
        setCurrentRoomId(null);
        setCurrentRoomData(null);
        setShowModes(true);
        return;
      }
      setDisbandCountdown(remaining);
    }, 1000);

    return () => {
      clearInterval(heartbeatInterval);
      clearInterval(countdownInterval);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showFactionSelection, currentRoomId]);

  // SECTION: QUICK MATCH
  const handleQuickMatch = async (battleFormat) => {
    triggerHaptic('medium');
    setIsMatching(true);

    try {
      const { quickMatch, findQuickMatch, getOrCreatePlayerId } = await loadMultiplayer();
      const playerId = getOrCreatePlayerId();
      const matchFn = quickMatch || findQuickMatch;
      const result = await matchFn(playerId, battleFormat);

      if (result.success) {
        setIsMatching(false);
        setCurrentRoomId(result.roomId);
        setCurrentRoomData(result.room);
        setPlayersList(result.room.players || []);
        playersListRef.current = result.room.players || [];

        attachRoomSubscription(result.roomId, playerId);

        setShowModes(false);
        setShowMultiplayer(false);
        setShowFactionSelection(true);
      } else {
        notify('Matchmaking failed. Please try again.', 'error');
        setIsMatching(false);
      }
    } catch (err) {
      console.error('QuickMatch Error:', err);
      notify('Error finding a match.', 'error');
      setIsMatching(false);
    }
  };

  // SECTION: HOST REALM
  const handleHostRealm = async (battleFormat) => {
    triggerHaptic('medium');
    const codeToUse = hostAutoCode;
    if (!isValidRoomCode(codeToUse)) {
      notify('A secure realm code is still being generated. Please try again.', 'error');
      return;
    }

    setIsHosting(true);
    try {
      const { createRoom, createCustomRoom, getOrCreatePlayerId } = await loadMultiplayer();
      const playerId = getOrCreatePlayerId();
      const makeRoom = createRoom
        ? (pId, opts) => createRoom(pId, opts)
        : (pId, opts) => createCustomRoom(opts.customCode, opts.isPublic, pId, opts.battleFormat);
      const res = await makeRoom(playerId, {
        battleFormat,
        isPublic: hostIsPublic,
        customCode: codeToUse
      });

      if (res.success) {
        setCurrentRoomId(codeToUse);
        setCurrentRoomData(res.room);
        setPlayersList(res.room.players || []);
        playersListRef.current = res.room.players || [];

        attachRoomSubscription(codeToUse, playerId);

        setShowModes(false);
        setShowMultiplayer(false);
        setShowFactionSelection(true);
      } else {
        notify(res.error || 'Failed to create realm.', 'error');
      }
    } catch {
      notify('Could not establish realm. Please check connectivity.', 'error');
    } finally {
      setIsHosting(false);
    }
  };

  // SECTION: CODE UTILITIES
  const handleRerollCode = () => {
    triggerHaptic('light');
    setHostAutoCode(generateRoomCode());
  };

  const handleRoomCodeChange = (e) => {
    setRoomCode(formatRoomCodeInput(e.target.value, roomCode));
  };

  const handlePasteCode = async () => {
    triggerHaptic('light');
    try {
      if (navigator.clipboard?.readText) {
        const text = await navigator.clipboard.readText();
        if (text) {
          const formatted = formatRoomCodeInput(text, roomCode);
          setRoomCode(formatted);
        }
      }
    } catch { /* ignore */ }
  };

  const handleCopyInviteLink = (code) => {
    triggerHaptic('light');
    const target = code || currentRoomId;
    if (!target) return;
    const url = `${window.location.origin}/?room=${encodeURIComponent(target)}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(() => {
        if (!mountedRef.current) return;
        setCopiedLink(true);
        if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = setTimeout(() => {
          copiedTimerRef.current = null;
          if (mountedRef.current) setCopiedLink(false);
        }, 2200);
      }).catch(() => {
        notify('Copy this invite link to share:', 'info', url);
      });
    } else {
      notify('Copy this invite link to share:', 'info', url);
    }
  };

  // SECTION: FACTION SELECTION
  const handleSelectFaction = async (faction) => {
    triggerHaptic('select');

    if (currentMode === 'ai') {
      navigateTo('GAME', { mode: 'local', ai: '1', team: faction });
    } else if (currentMode === 'online') {
      mySelectedFactionRef.current = faction;
      setMySelectedFaction(faction);
      try {
        const { selectFaction, getOrCreatePlayerId } = await loadMultiplayer();
        await selectFaction(currentRoomId, getOrCreatePlayerId(), faction);
      } catch (err) {
        notify(err.message || 'Failed to claim faction.', 'error');
        mySelectedFactionRef.current = null;
        setMySelectedFaction(null);
      }
    }
  };

  const handleCancelFaction = async () => {
    if (roomUnsubRef.current) {
      roomUnsubRef.current();
      roomUnsubRef.current = null;
    }
    if (currentRoomId) {
      try {
        const { leaveRoom, getOrCreatePlayerId } = await loadMultiplayer();
        await leaveRoom(currentRoomId, getOrCreatePlayerId());
      } catch { /* ignore */ }
    }
    setShowFactionSelection(false);
    setMySelectedFaction(null);
    setCurrentRoomId(null);
    setCurrentRoomData(null);
    setPlayersList([]);
    playersListRef.current = [];
    if (currentMode === 'online') { setShowMultiplayer(true); setMpPanel(null); }
    else setShowModes(true);
  };

  // SECTION: FACTION BUTTON STATE
  const getFactionBtnState = (faction) => {
    const pId = getPlayerId();
    const myPlayer = playersList.find(p => p.id === pId);
    const otherPlayer = playersList.find(p => p.id !== pId);

    const isMySelection = myPlayer?.team === faction || mySelectedFaction === faction;
    const isOtherSelection = otherPlayer?.team === faction;

    if (isMySelection) return { label: 'FACTION SELECTED', disabled: true, status: 'mine' };
    if (isOtherSelection) return { label: 'OCCUPIED BY ENEMY', disabled: true, status: 'occupied' };
    if (mySelectedFaction && mySelectedFaction !== faction) return { label: 'LOCKED', disabled: true, status: 'locked' };
    return { label: 'SELECT FACTION', disabled: false, status: 'available' };
  };

  const snowBtnState = getFactionBtnState('snow');
  const ashBtnState = getFactionBtnState('ash');

  // SECTION: RETURN
  return {
    roomCode,
    setRoomCode,
    currentMode,
    setCurrentMode,
    currentRoomId,
    currentRoomData,
    mySelectedFaction,
    playersList,
    mpPanel,
    setMpPanel,
    openRooms,
    isLoadingRooms,
    isMatching,
    isHosting,
    hostIsPublic,
    setHostIsPublic,
    hostAutoCode,
    copiedLink,
    disbandCountdown,
    recoverableSession,
    lobbyNotice,
    clearLobbyNotice,
    handleResumeSession,
    handleAbandonSession,
    handleJoinSpecificRoom,
    handleQuickMatch,
    handleHostRealm,
    handleRerollCode,
    handleRoomCodeChange,
    handlePasteCode,
    handleCopyInviteLink,
    handleSelectFaction,
    handleCancelFaction,
    snowBtnState,
    ashBtnState
  };
}
