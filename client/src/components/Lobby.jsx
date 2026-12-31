import { useState, useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import LobbyHero from './lobby/LobbyHero.jsx';
import LobbyFooter from './lobby/LobbyFooter.jsx';
import LobbyModals from './lobby/LobbyModals.jsx';
import SavedGamesModal from './lobby/SavedGamesModal.jsx';
import { listLocalSaves, deleteLocalSave } from '../services/localSaves.js';
import { useLobbyMatchmaking } from '../hooks/useLobbyMatchmaking.js';
import { useOverlayTransition } from '../hooks/useOverlayTransition.js';
import '@/styles/menu.css';
import { loadGsap } from '../services/gsap.js';
import {
  prefersReducedMotion,
  getDomElements,
  safeKillTweens,
  animateOverlayClose
} from '../services/lobbyEffects.js';
const loadMultiplayer = () => import('../services/multiplayer.js');

export default function Lobby({ navigateTo, onWarm }) {
  const [showModes, setShowModes] = useState(false);
  const [showMultiplayer, setShowMultiplayer] = useState(false);
  const [showFactionSelection, setShowFactionSelection] = useState(false);
  const [showAiSetup, setShowAiSetup] = useState(false);
  const [showSavedGames, setShowSavedGames] = useState(false);
  const [localSaves, setLocalSaves] = useState(() => listLocalSaves());
  const [hoveredFaction, setHoveredFaction] = useState(null);

  useEffect(() => {
    const syncSaves = () => setLocalSaves(listLocalSaves());
    window.addEventListener('focus', syncSaves);
    window.addEventListener('storage', syncSaves);
    return () => {
      window.removeEventListener('focus', syncSaves);
      window.removeEventListener('storage', syncSaves);
    };
  }, []);

  const handleResumeLocalSave = (save) => {
    if (!save) return;
    setShowSavedGames(false);
    const params = { mode: 'local', resume: save.id };
    if (save.mode === 'ai') {
      params.ai = '1';
      params.team = save.playerTeam || 'snow';
      params.level = save.aiLevel || 'normal';
      params.personality = save.aiPersonality || 'balanced';
    }
    navigateTo('GAME', params);
  };

  const handleDiscardLocalSave = (id) => {
    deleteLocalSave(id);
    setLocalSaves(listLocalSaves());
  };

  const {
    roomCode,
    setRoomCode,
    currentMode,
    setCurrentMode,
    currentRoomId,
    currentRoomData,
    playersList,
    mpPanel,
    setMpPanel,
    openRooms,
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
  } = useLobbyMatchmaking({
    showMultiplayer,
    showFactionSelection,
    setShowFactionSelection,
    setShowMultiplayer,
    setShowModes,
    navigateTo
  });

  const hasAnimatedFactionRef = useRef(false);
  const pageRef = useRef(null);

  const handleNavigate = (dest, params = {}) => {
    if (prefersReducedMotion() || !pageRef.current) {
      navigateTo(dest, params);
      return;
    }
    loadGsap().then((gsap) => {
      if (pageRef.current?.nodeType === 1) {
        gsap.to(pageRef.current, {
          opacity: 0, y: -30, duration: 0.3, ease: 'power2.in',
          onComplete: () => navigateTo(dest, params)
        });
      } else {
        navigateTo(dest, params);
      }
    }).catch(() => navigateTo(dest, params));
  };

  const modesOverlayRef = useRef(null);
  const modeCardsRef = useRef([]);
  const modesBackRef = useRef(null);
  const isClosingModesRef = useRef(false);

  const mpOverlayRef = useRef(null);
  const mpCardsRef = useRef([]);
  const mpBackRef = useRef(null);
  const isClosingMpRef = useRef(false);

  const isTransitioningRef = useRef(false);
  const transitionDirectionRef = useRef(null);

  const factionOverlayRef = useRef(null);
  const snowCardRef = useRef(null);
  const ashCardRef = useRef(null);
  const factionBackRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const warmGsap = () => {
      loadGsap();
      window.removeEventListener('pointerdown', warmGsap);
      window.removeEventListener('keydown', warmGsap);
      window.removeEventListener('scroll', warmGsap);
    };
    window.addEventListener('pointerdown', warmGsap, { passive: true, once: true });
    window.addEventListener('keydown', warmGsap, { passive: true, once: true });
    window.addEventListener('scroll', warmGsap, { passive: true, once: true });
    return () => {
      window.removeEventListener('pointerdown', warmGsap);
      window.removeEventListener('keydown', warmGsap);
      window.removeEventListener('scroll', warmGsap);
    };
  }, []);

  const handleCloseModes = () => animateOverlayClose({
    overlayRef: modesOverlayRef,
    cardsRef: modeCardsRef,
    backRef: modesBackRef,
    isClosingRef: isClosingModesRef,
    isTransitioningRef,
    onFinish: () => setShowModes(false)
  });

  const handleModesToMultiplayer = () => {
    if (isTransitioningRef.current || isClosingModesRef.current) return;
    loadMultiplayer();
    setCurrentMode('online');

    if (prefersReducedMotion() || !modesOverlayRef.current) {
      setShowModes(false);
      setShowMultiplayer(true);
      return;
    }

    isTransitioningRef.current = true;
    transitionDirectionRef.current = 'modes-to-mp';
    setShowMultiplayer(true);
  };

  useOverlayTransition({
    active: showModes,
    overlayRef: modesOverlayRef,
    cardsRef: modeCardsRef,
    backRef: modesBackRef,
    isClosingRef: isClosingModesRef,
    isTransitioningRef,
    transitionDirectionRef,
    expectedSwapDirection: 'mp-to-modes',
    swapDir: -1,
    fromOverlayRef: mpOverlayRef,
    fromCardsRef: mpCardsRef,
    fromBackRef: mpBackRef,
    onSwapComplete: () => {
      setShowMultiplayer(false);
      setMpPanel(null);
    },
    onEscape: handleCloseModes
  });

  const handleCloseMp = (onDone) => animateOverlayClose({
    overlayRef: mpOverlayRef,
    cardsRef: mpCardsRef,
    backRef: mpBackRef,
    isClosingRef: isClosingMpRef,
    isTransitioningRef,
    onFinish: () => {
      setShowMultiplayer(false);
      setMpPanel(null);
      onDone?.();
    }
  });

  const handleMpToModes = () => {
    if (isTransitioningRef.current || isClosingMpRef.current) return;
    setRoomCode('');

    if (prefersReducedMotion() || !mpOverlayRef.current) {
      setShowMultiplayer(false);
      setMpPanel(null);
      setShowModes(true);
      return;
    }

    isTransitioningRef.current = true;
    transitionDirectionRef.current = 'mp-to-modes';
    setShowModes(true);
  };

  useOverlayTransition({
    active: showMultiplayer,
    overlayRef: mpOverlayRef,
    cardsRef: mpCardsRef,
    backRef: mpBackRef,
    isClosingRef: isClosingMpRef,
    isTransitioningRef,
    transitionDirectionRef,
    expectedSwapDirection: 'modes-to-mp',
    swapDir: 1,
    fromOverlayRef: modesOverlayRef,
    fromCardsRef: modeCardsRef,
    fromBackRef: modesBackRef,
    onSwapComplete: () => {
      setShowModes(false);
    },
    onEscape: () => {
      setMpPanel((prev) => {
        if (prev) return null;
        handleCloseMp();
        return null;
      });
    }
  });

  useEffect(() => {
    if (!showFactionSelection) {
      hasAnimatedFactionRef.current = false;
      return;
    }
    if (hasAnimatedFactionRef.current) return;
    hasAnimatedFactionRef.current = true;

    let active = true;
    loadGsap().then((gsap) => {
      if (!active || !factionOverlayRef.current) return;
      const cards = getDomElements([snowCardRef.current, ashCardRef.current]);
      if (prefersReducedMotion()) {
        const targets = getDomElements([factionOverlayRef.current, ...cards]);
        if (targets.length > 0) gsap.set(targets, { opacity: 1, x: 0, scale: 1, clearProps: 'all' });
        return;
      }

      const tl = gsap.timeline({
        onComplete: () => {
          if (cards.length > 0) gsap.set(cards, { clearProps: 'transform,scale,x,y' });
        }
      });

      if (factionOverlayRef.current?.nodeType === 1) {
        tl.fromTo(factionOverlayRef.current, { opacity: 0 }, { opacity: 1, duration: 0.35, ease: 'power2.out' }, 0);
      }
      if (snowCardRef.current?.nodeType === 1) {
        tl.fromTo(snowCardRef.current, { x: -50, opacity: 0, scale: 0.96 }, { x: 0, opacity: 1, scale: 1, duration: 0.6, ease: 'expo.out' }, 0.05);
      }
      if (ashCardRef.current?.nodeType === 1) {
        tl.fromTo(ashCardRef.current, { x: 50, opacity: 0, scale: 0.96 }, { x: 0, opacity: 1, scale: 1, duration: 0.6, ease: 'expo.out' }, 0.05);
      }

      const backArrow = factionBackRef.current?.querySelector?.('.back-arrow-icon');
      if (backArrow?.nodeType === 1) {
        gsap.to(backArrow, { x: -3, repeat: -1, yoyo: true, duration: 0.65, ease: 'sine.inOut' });
      }
    });

    const capturedFactionBack = factionBackRef.current;
    const capturedFactionOverlay = factionOverlayRef.current;
    const capturedSnowCard = snowCardRef.current;
    const capturedAshCard = ashCardRef.current;
    return () => {
      active = false;
      loadGsap().then((gsap) => {
        const backArrow = capturedFactionBack?.querySelector?.('.back-arrow-icon');
        safeKillTweens(gsap, getDomElements([capturedFactionOverlay, capturedSnowCard, capturedAshCard, backArrow]));
        const cards = getDomElements([capturedSnowCard, capturedAshCard]);
        if (cards.length > 0) gsap.set(cards, { clearProps: 'transform,scale,x,y' });
      }).catch(() => {});
    };
  }, [showFactionSelection]);

  return (
    <div ref={pageRef} className="relative min-h-screen min-h-[100dvh] flex flex-col justify-between overflow-x-hidden overflow-y-auto bg-void-black text-on-surface select-none font-body-md">
      {/* Background */}
      <div
        className="fixed inset-0 z-0"
        style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0, width: '100%', height: '100%', zIndex: 0, overflow: 'hidden', pointerEvents: 'none' }}
      >
        <picture className="w-full h-full block pointer-events-none select-none">
          <source media="(max-width: 767px) and (orientation: portrait)" srcSet="/images/menu-bg-mobile.webp" />
          <img
            src="/images/menu-bg.webp"
            alt="Mythic Territories"
            className="w-full h-full object-cover object-center pointer-events-none select-none"
            style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center', display: 'block', pointerEvents: 'none', filter: 'saturate(1.24) contrast(1.1) brightness(1.04)' }}
            fetchPriority="high"
            decoding="async"
          />
        </picture>
        <div
          className="absolute inset-0"
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, background: 'linear-gradient(to top, rgba(11, 16, 25, 0.88) 0%, transparent 34%, transparent 78%, rgba(11, 16, 25, 0.42) 100%)', pointerEvents: 'none' }}
        />
        <div
          className="absolute inset-0"
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, background: 'radial-gradient(ellipse at 50% 48%, rgba(8, 12, 20, 0.36) 0%, transparent 62%)', pointerEvents: 'none' }}
        />
        <div className="absolute inset-y-0 left-0 w-1/2 bg-[radial-gradient(circle_at_0%_55%,rgba(56,189,248,0.22),transparent_64%)]" />
        <div className="absolute inset-y-0 right-0 w-1/2 bg-[radial-gradient(circle_at_100%_55%,rgba(249,115,22,0.22),transparent_64%)]" />
        <div className="home-grid absolute inset-0 opacity-15" />
      </div>

      {/* Non-blocking in-app notice for matchmaking/copy errors */}
      {lobbyNotice && (
        <div
          role={lobbyNotice.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] flex max-w-[92vw] items-center gap-3 rounded-xl border border-ember-gold/40 bg-void-black/92 px-4 py-2.5 text-xs text-pure-snow shadow-2xl backdrop-blur-md"
        >
          <span className="min-w-0">
            <span>{lobbyNotice.message}</span>
            {lobbyNotice.copyText && (
              <input
                type="text"
                readOnly
                value={lobbyNotice.copyText}
                onFocus={(e) => e.currentTarget.select()}
                className="mt-1 block w-full rounded bg-white/10 px-2 py-1 font-mono text-[11px] text-ember-gold"
                aria-label="Invite link"
              />
            )}
          </span>
          <button
            type="button"
            onClick={clearLobbyNotice}
            aria-label="Dismiss notice"
            className="shrink-0 rounded-full p-1 text-on-surface-variant hover:text-pure-snow cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* ── SCREEN 1: MAIN MENU HERO & FOOTER ── */}
      <div
        className="relative z-10 flex min-h-0 flex-1 flex-col"
        aria-hidden={showModes || showMultiplayer || showFactionSelection || Boolean(showAiSetup) || showSavedGames}
        inert={showModes || showMultiplayer || showFactionSelection || Boolean(showAiSetup) || showSavedGames ? true : undefined}
      >
        <LobbyHero
          recoverableSession={recoverableSession}
          handleResumeSession={handleResumeSession}
          handleAbandonSession={handleAbandonSession}
          localSaves={localSaves}
          onResumeLocalSave={handleResumeLocalSave}
          onDiscardLocalSave={handleDiscardLocalSave}
          onOpenSavedGames={() => setShowSavedGames(true)}
          onWarm={onWarm}
          onOpenTutorial={() => navigateTo('TUTORIAL')}
          setShowModes={() => {
            let welcome = false;
            try {
              welcome = !localSaves.length && !recoverableSession &&
                !localStorage.getItem('mythic_territories_ai_config') &&
                !localStorage.getItem('mythic_welcome_seen');
              localStorage.setItem('mythic_welcome_seen', '1');
            } catch { /* Storage is optional. */ }
            if (welcome) setShowAiSetup('welcome');
            else setShowModes(true);
          }}
        />

        <LobbyFooter
          handleNavigate={handleNavigate}
          onWarm={onWarm}
        />
      </div>

      <SavedGamesModal
        open={showSavedGames}
        saves={localSaves}
        onClose={() => setShowSavedGames(false)}
        onResume={handleResumeLocalSave}
        onDelete={handleDiscardLocalSave}
      />

      <LobbyModals
        showModes={showModes}
        showMultiplayer={showMultiplayer}
        showFactionSelection={showFactionSelection}
        showAiSetup={showAiSetup}
        onOpenAiSetup={(kind = 'solo') => {
          setShowModes(false);
          setShowAiSetup(kind);
        }}
        onCloseAiSetup={() => {
          setShowAiSetup(false);
          setShowModes(true);
        }}
        onStartAiGame={(cfg) => {
          setShowAiSetup(false);
          if (showAiSetup === 'local') {
            navigateTo('GAME', { mode: 'local', format: cfg.format });
            return;
          }
          navigateTo('GAME', {
            mode: 'local',
            format: cfg.format,
            ai: '1',
            team: cfg.side,
            level: cfg.level,
            personality: cfg.personality
          });
        }}
        modesOverlayRef={modesOverlayRef}
        modeCardsRef={modeCardsRef}
        modesBackRef={modesBackRef}
        isTransitioningRef={isTransitioningRef}
        handleCloseModes={handleCloseModes}
        handleModesToMultiplayer={handleModesToMultiplayer}
        loadMultiplayer={loadMultiplayer}
        navigateTo={navigateTo}
        mpOverlayRef={mpOverlayRef}
        handleCloseMp={handleCloseMp}
        handleMpToModes={handleMpToModes}
        handleQuickMatch={handleQuickMatch}
        isMatching={isMatching}
        mpCardsRef={mpCardsRef}
        mpBackRef={mpBackRef}
        mpPanel={mpPanel}
        setMpPanel={setMpPanel}
        hostIsPublic={hostIsPublic}
        setHostIsPublic={setHostIsPublic}
        hostAutoCode={hostAutoCode}
        handleRerollCode={handleRerollCode}
        handleHostRealm={handleHostRealm}
        isHosting={isHosting}
        roomCode={roomCode}
        handleRoomCodeChange={handleRoomCodeChange}
        handlePasteCode={handlePasteCode}
        handleJoinSpecificRoom={handleJoinSpecificRoom}
        openRooms={openRooms}
        factionOverlayRef={factionOverlayRef}
        currentRoomId={currentRoomId}
        battleFormat={currentRoomData?.battleFormat}
        copiedLink={copiedLink}
        handleCopyInviteLink={handleCopyInviteLink}
        disbandCountdown={disbandCountdown}
        playersList={playersList}
        snowCardRef={snowCardRef}
        ashCardRef={ashCardRef}
        hoveredFaction={hoveredFaction}
        setHoveredFaction={setHoveredFaction}
        handleSelectFaction={handleSelectFaction}
        factionBackRef={factionBackRef}
        handleCancelFaction={handleCancelFaction}
        currentMode={currentMode}
        snowBtnState={snowBtnState}
        ashBtnState={ashBtnState}
      />
    </div>
  );
}
