import React, { useState, useEffect, useRef } from 'react';
import { soundEngine } from '@sounds';
import LobbyHero from './lobby/LobbyHero.jsx';
import LobbyFooter from './lobby/LobbyFooter.jsx';
import LobbyModals from './lobby/LobbyModals.jsx';
import SavedGamesModal from './lobby/SavedGamesModal.jsx';
import { listLocalSaves, deleteLocalSave } from '../services/localSaves.js';
import { useLobbyMatchmaking } from '../hooks/useLobbyMatchmaking.js';
import '@/styles/menu.css';
import { triggerHaptic } from '../services/haptics.js';
import { loadGsap } from '../services/gsap.js';
import { getMotionPreference } from '../services/motionPreference.js';
import {
  prefersReducedMotion,
  getDomElements,
  safeKillTweens,
  handleLobbyCardMouseMove as handleCardMouseMove,
  handleLobbyCardMouseLeave as handleCardMouseLeave,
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

  useEffect(() => {
    const syncSaves = () => setLocalSaves(listLocalSaves());
    syncSaves();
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
  const [hoveredFaction, setHoveredFaction] = useState(null);

  const {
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

  // ── Page ref for exit transition ──────────────────────────────────────────
  const pageRef = useRef(null);

  // Exit — fade + drift up, then navigate
  const handleNavigate = (dest, params = {}) => {
    if (prefersReducedMotion() || !pageRef.current) {
      navigateTo(dest, params);
      return;
    }
    loadGsap().then(gsap => {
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

  // ── Element refs for GSAP ──────────────────────────────────────────────────
  const titleRef = useRef(null);
  const subtitleRef = useRef(null);
  const playBtnRef = useRef(null);
  const footerLinksRef = useRef(null);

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

  // ── Warm up GSAP on first user interaction intent ─────────────────────────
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

  // ── 2. Game-mode overlay entrance & exit ──────────────────────────────────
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

  useEffect(() => {
    if (!showModes) return;
    isClosingModesRef.current = false;

    // Transitioning from Multiplayer back to Modes in sync
    if (transitionDirectionRef.current === 'mp-to-modes') {
      transitionDirectionRef.current = null;
      let active = true;

      loadGsap().then(gsap => {
        if (!active) return;
        if (prefersReducedMotion()) {
          setShowMultiplayer(false);
          setMpPanel(null);
          isTransitioningRef.current = false;
          const targets = getDomElements([modesOverlayRef.current, ...(modeCardsRef.current || [])]);
          if (targets.length > 0) {
            gsap.set(targets, { opacity: 1, y: 0, scale: 1 });
          }
          return;
        }

        const modesCards = getDomElements(modeCardsRef.current);
        const modesContent = modesOverlayRef.current?.querySelector?.('.modal-content');
        const modesHeader = modesContent?.querySelector?.('.text-center');
        const modesFooter = modesContent?.querySelector?.('.modal-footer');
        const modesBack = modesBackRef.current?.nodeType === 1 ? modesBackRef.current : null;
        const modesFoot = modesFooter?.nodeType === 1 ? modesFooter : modesBack;

        const mpCards = getDomElements(mpCardsRef.current);
        const mpContent = mpOverlayRef.current?.querySelector?.('.modal-content');
        const mpHeader = mpContent?.querySelector?.('.text-center');
        const mpFooter = mpContent?.querySelector?.('.modal-footer');
        const mpBack = mpBackRef.current?.nodeType === 1 ? mpBackRef.current : null;
        const mpFoot = mpFooter?.nodeType === 1 ? mpFooter : mpBack;

        if (modesOverlayRef.current?.nodeType === 1) gsap.set(modesOverlayRef.current, { opacity: 1 });
        if (mpOverlayRef.current?.nodeType === 1) gsap.set(mpOverlayRef.current, { opacity: 1 });

        if (modesHeader?.nodeType === 1) gsap.set(modesHeader, { opacity: 0, y: -14 });
        if (modesCards.length > 0) gsap.set(modesCards, { opacity: 0, y: -18, scale: 0.98 });
        if (modesFoot) gsap.set(modesFoot, { opacity: 0, y: -10 });

        const tl = gsap.timeline({
          onComplete: () => {
            setShowMultiplayer(false);
            setMpPanel(null);
            isTransitioningRef.current = false;
            const clearTargets = getDomElements([...modesCards, modesHeader, modesFoot, modesBack]);
            if (clearTargets.length > 0) {
              gsap.set(clearTargets, { clearProps: 'transform' });
            }
          }
        });

        // ── Exit animation of Multiplayer Hub (finishes cleanly before Modes enter) ──
        if (mpCards.length > 0) {
          tl.to(mpCards, {
            y: 18,
            opacity: 0,
            scale: 0.98,
            duration: 0.2,
            stagger: 0.025,
            ease: 'power2.in'
          }, 0);
        }

        const mpHeaderAndBack = getDomElements([mpHeader, mpFoot]);
        if (mpHeaderAndBack.length > 0) {
          tl.to(mpHeaderAndBack, {
            y: 12,
            opacity: 0,
            duration: 0.18,
            ease: 'power2.in'
          }, 0);
        }

        // ── Entry animation of Modes Screen (matched timing & travel, no overlapping titles) ──
        if (modesHeader?.nodeType === 1) {
          tl.to(modesHeader, {
            opacity: 1,
            y: 0,
            duration: 0.32,
            ease: 'power3.out'
          }, 0.18);
        }

        if (modesCards.length > 0) {
          tl.to(modesCards, {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.36,
            stagger: 0.045,
            ease: 'power3.out'
          }, 0.2);
        }

        if (modesFoot) {
          tl.to(modesFoot, {
            opacity: 1,
            y: 0,
            duration: 0.3,
            ease: 'power3.out'
          }, 0.24);
        }

        const backArrow = modesBack?.querySelector?.('.back-arrow-icon');
        if (backArrow?.nodeType === 1) {
          gsap.to(backArrow, { x: -3, repeat: -1, yoyo: true, duration: 0.65, ease: 'sine.inOut' });
        }
      }).catch(() => {
        setShowMultiplayer(false);
        setMpPanel(null);
        isTransitioningRef.current = false;
      });

      const handleKeyDown = (e) => {
        if (e.key === 'Escape' && !isTransitioningRef.current) handleCloseModes();
      };
      window.addEventListener('keydown', handleKeyDown);

      const capturedCards = modeCardsRef.current;
      const capturedOverlay = modesOverlayRef.current;
      const capturedBack = modesBackRef.current;
      return () => {
        active = false;
        window.removeEventListener('keydown', handleKeyDown);
        loadGsap().then(gsap => {
          const cards = getDomElements(capturedCards);
          const header = capturedOverlay?.querySelector?.('.modal-content')?.querySelector?.('.text-center');
          const backArrow = capturedBack?.querySelector?.('.back-arrow-icon');
          safeKillTweens(gsap, [capturedOverlay, ...cards, backArrow, header, capturedBack]);
        }).catch(() => { });
      };
    }

    let active = true;

    loadGsap().then(gsap => {
      if (!active || !modesOverlayRef.current) return;
      const cards = getDomElements(modeCardsRef.current);
      if (prefersReducedMotion()) {
        const targets = getDomElements([modesOverlayRef.current, ...cards]);
        if (targets.length > 0) {
          gsap.set(targets, { opacity: 1, y: 0, scale: 1 });
        }
        return;
      }
      // Stagger cards in from below
      const content = modesOverlayRef.current?.querySelector?.('.modal-content');
      const header = content?.querySelector?.('.text-center');

      const initialTargets = getDomElements([modesOverlayRef.current, ...cards]);
      if (initialTargets.length > 0) gsap.set(initialTargets, { opacity: 0 });
      if (header?.nodeType === 1) gsap.set(header, { opacity: 0, y: 20 });
      if (modesBackRef.current?.nodeType === 1) gsap.set(modesBackRef.current, { opacity: 0, y: 15 });

      const tl = gsap.timeline();

      if (modesOverlayRef.current?.nodeType === 1) {
        tl.to(modesOverlayRef.current, {
          opacity: 1,
          duration: 0.35,
          ease: 'power2.out'
        });
      }

      if (header?.nodeType === 1) {
        tl.to(header, {
          opacity: 1,
          y: 0,
          duration: 0.5,
          ease: 'expo.out'
        }, '-=0.2');
      }

      if (cards.length > 0) {
        tl.fromTo(cards,
          { y: 50, opacity: 0, scale: 0.95 },
          { y: 0, opacity: 1, scale: 1, duration: 0.7, stagger: 0.12, ease: 'expo.out', clearProps: 'transform' },
          (header?.nodeType === 1) ? '-=0.35' : 0
        );
      }

      if (modesBackRef.current?.nodeType === 1) {
        tl.to(modesBackRef.current, {
          opacity: 1,
          y: 0,
          duration: 0.45,
          ease: 'expo.out'
        }, '-=0.4');
      }

      // Back arrow nudge loop
      const backArrow = modesBackRef.current?.querySelector?.('.back-arrow-icon');
      if (backArrow?.nodeType === 1) {
        gsap.to(backArrow, {
          x: -3, repeat: -1, yoyo: true, duration: 0.65, ease: 'sine.inOut'
        });
      }
    });

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isTransitioningRef.current) handleCloseModes();
    };
    window.addEventListener('keydown', handleKeyDown);

    const capturedCards = modeCardsRef.current;
    const capturedOverlay = modesOverlayRef.current;
    const capturedBack = modesBackRef.current;
    return () => {
      active = false;
      window.removeEventListener('keydown', handleKeyDown);
      loadGsap().then(gsap => {
        const cards = getDomElements(capturedCards);
        const header = capturedOverlay?.querySelector?.('.modal-content')?.querySelector?.('.text-center');
        const backArrow = capturedBack?.querySelector?.('.back-arrow-icon');
        safeKillTweens(gsap, [capturedOverlay, ...cards, backArrow, header, capturedBack]);
      }).catch(() => { });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showModes]);

  // ── 3. Multiplayer overlay entrance & exit ────────────────────────────────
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

  useEffect(() => {
    if (!showMultiplayer) return;
    isClosingMpRef.current = false;

    // Transitioning from Modes to Multiplayer in sync
    if (transitionDirectionRef.current === 'modes-to-mp') {
      transitionDirectionRef.current = null;
      let active = true;

      loadGsap().then(gsap => {
        if (!active) return;
        if (prefersReducedMotion()) {
          setShowModes(false);
          isTransitioningRef.current = false;
          const targets = getDomElements([mpOverlayRef.current, ...(mpCardsRef.current || [])]);
          if (targets.length > 0) {
            gsap.set(targets, { opacity: 1, y: 0, scale: 1 });
          }
          return;
        }

        const modesCards = getDomElements(modeCardsRef.current);
        const modesContent = modesOverlayRef.current?.querySelector?.('.modal-content');
        const modesHeader = modesContent?.querySelector?.('.text-center');
        const modesFooter = modesContent?.querySelector?.('.modal-footer');
        const modesBack = modesBackRef.current?.nodeType === 1 ? modesBackRef.current : null;
        const modesFoot = modesFooter?.nodeType === 1 ? modesFooter : modesBack;

        const mpCards = getDomElements(mpCardsRef.current);
        const mpContent = mpOverlayRef.current?.querySelector?.('.modal-content');
        const mpHeader = mpContent?.querySelector?.('.text-center');
        const mpFooter = mpContent?.querySelector?.('.modal-footer');
        const mpBack = mpBackRef.current?.nodeType === 1 ? mpBackRef.current : null;
        const mpFoot = mpFooter?.nodeType === 1 ? mpFooter : mpBack;

        if (modesOverlayRef.current?.nodeType === 1) gsap.set(modesOverlayRef.current, { opacity: 1 });
        if (mpOverlayRef.current?.nodeType === 1) gsap.set(mpOverlayRef.current, { opacity: 1 });

        if (mpHeader?.nodeType === 1) gsap.set(mpHeader, { opacity: 0, y: 14 });
        if (mpCards.length > 0) gsap.set(mpCards, { opacity: 0, y: 18, scale: 0.98 });
        if (mpFoot) gsap.set(mpFoot, { opacity: 0, y: 10 });

        const tl = gsap.timeline({
          onComplete: () => {
            setShowModes(false);
            isTransitioningRef.current = false;
            const clearTargets = getDomElements([...mpCards, mpHeader, mpFoot, mpBack]);
            if (clearTargets.length > 0) {
              gsap.set(clearTargets, { clearProps: 'transform' });
            }
          }
        });

        // ── Exit animation of Modes Screen (finishes cleanly before Multiplayer enters) ──
        if (modesCards.length > 0) {
          tl.to(modesCards, {
            y: -18,
            opacity: 0,
            scale: 0.98,
            duration: 0.2,
            stagger: 0.025,
            ease: 'power2.in'
          }, 0);
        }

        const modesHeaderAndBack = getDomElements([modesHeader, modesFoot]);
        if (modesHeaderAndBack.length > 0) {
          tl.to(modesHeaderAndBack, {
            y: -12,
            opacity: 0,
            duration: 0.18,
            ease: 'power2.in'
          }, 0);
        }

        // ── Entry animation of Multiplayer Lobby (matched timing & travel, no overlapping titles) ──
        if (mpHeader?.nodeType === 1) {
          tl.to(mpHeader, {
            opacity: 1,
            y: 0,
            duration: 0.32,
            ease: 'power3.out'
          }, 0.18);
        }

        if (mpCards.length > 0) {
          tl.to(mpCards, {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.36,
            stagger: 0.045,
            ease: 'power3.out'
          }, 0.2);
        }

        if (mpFoot) {
          tl.to(mpFoot, {
            opacity: 1,
            y: 0,
            duration: 0.3,
            ease: 'power3.out'
          }, 0.24);
        }

        const backArrow = mpBack?.querySelector?.('.back-arrow-icon');
        if (backArrow?.nodeType === 1) {
          gsap.to(backArrow, { x: -3, repeat: -1, yoyo: true, duration: 0.65, ease: 'sine.inOut' });
        }
      }).catch(() => {
        setShowModes(false);
        isTransitioningRef.current = false;
      });

      const handleKeyDown = (e) => {
        if (e.key === 'Escape' && !isTransitioningRef.current) {
          setMpPanel(prev => {
            if (prev) return null;
            handleCloseMp();
            return null;
          });
        }
      };
      window.addEventListener('keydown', handleKeyDown);

      const capturedMpCards = mpCardsRef.current;
      const capturedMpOverlay = mpOverlayRef.current;
      const capturedMpBack = mpBackRef.current;
      return () => {
        active = false;
        window.removeEventListener('keydown', handleKeyDown);
        loadGsap().then(gsap => {
          const cards = getDomElements(capturedMpCards);
          const header = capturedMpOverlay?.querySelector?.('.modal-content')?.querySelector?.('.text-center');
          const backArrow = capturedMpBack?.querySelector?.('.back-arrow-icon');
          safeKillTweens(gsap, [capturedMpOverlay, ...cards, backArrow, header, capturedMpBack]);
        }).catch(() => { });
      };
    }

    let active = true;
    loadGsap().then(gsap => {
      if (!active || !mpOverlayRef.current) return;
      const cards = getDomElements(mpCardsRef.current);
      if (prefersReducedMotion()) {
        const targets = getDomElements([mpOverlayRef.current, ...cards]);
        if (targets.length > 0) {
          gsap.set(targets, { opacity: 1, y: 0, scale: 1 });
        }
        return;
      }
      const content = mpOverlayRef.current?.querySelector?.('.modal-content');
      const header = content?.querySelector?.('.text-center');

      const initialTargets = getDomElements([mpOverlayRef.current, ...cards]);
      if (initialTargets.length > 0) gsap.set(initialTargets, { opacity: 0 });
      if (header?.nodeType === 1) gsap.set(header, { opacity: 0, y: 20 });
      if (mpBackRef.current?.nodeType === 1) gsap.set(mpBackRef.current, { opacity: 0, y: 15 });

      const tl = gsap.timeline();
      if (mpOverlayRef.current?.nodeType === 1) tl.to(mpOverlayRef.current, { opacity: 1, duration: 0.35, ease: 'power2.out' });
      if (header?.nodeType === 1) tl.to(header, { opacity: 1, y: 0, duration: 0.5, ease: 'expo.out' }, '-=0.2');
      if (cards.length > 0) {
        tl.fromTo(cards,
          { y: 50, opacity: 0, scale: 0.95 },
          { y: 0, opacity: 1, scale: 1, duration: 0.7, ease: 'expo.out', clearProps: 'transform' },
          (header?.nodeType === 1) ? '-=0.35' : 0
        );
      }
      if (mpBackRef.current?.nodeType === 1) tl.to(mpBackRef.current, { opacity: 1, y: 0, duration: 0.45, ease: 'expo.out' }, '-=0.4');

      const backArrow = mpBackRef.current?.querySelector?.('.back-arrow-icon');
      if (backArrow?.nodeType === 1) gsap.to(backArrow, { x: -3, repeat: -1, yoyo: true, duration: 0.65, ease: 'sine.inOut' });
    });

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isTransitioningRef.current) {
        setMpPanel(prev => {
          if (prev) return null;
          handleCloseMp();
          return null;
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    const capturedMpCards = mpCardsRef.current;
    const capturedMpOverlay = mpOverlayRef.current;
    const capturedMpBack = mpBackRef.current;
    return () => {
      active = false;
      window.removeEventListener('keydown', handleKeyDown);
      loadGsap().then(gsap => {
        const cards = getDomElements(capturedMpCards);
        const header = capturedMpOverlay?.querySelector?.('.modal-content')?.querySelector?.('.text-center');
        const backArrow = capturedMpBack?.querySelector?.('.back-arrow-icon');
        safeKillTweens(gsap, [capturedMpOverlay, ...cards, backArrow, header, capturedMpBack]);
      }).catch(() => { });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showMultiplayer]);

  // ── 4. Faction selection entrance ─────────────────────────────────────────
  useEffect(() => {
    if (!showFactionSelection) {
      hasAnimatedFactionRef.current = false;
      return;
    }
    if (hasAnimatedFactionRef.current) return;
    hasAnimatedFactionRef.current = true;

    let active = true;
    loadGsap().then(gsap => {
      if (!active || !factionOverlayRef.current) return;
      const cards = getDomElements([snowCardRef.current, ashCardRef.current]);
      if (prefersReducedMotion()) {
        const targets = getDomElements([factionOverlayRef.current, ...cards]);
        if (targets.length > 0) {
          gsap.set(targets, {
            opacity: 1,
            x: 0,
            scale: 1,
            clearProps: 'all'
          });
        }
        return;
      }

      const tl = gsap.timeline({
        onComplete: () => {
          if (cards.length > 0) {
            gsap.set(cards, {
              clearProps: 'transform,scale,x,y'
            });
          }
        }
      });

      if (factionOverlayRef.current?.nodeType === 1) {
        tl.fromTo(factionOverlayRef.current,
          { opacity: 0 },
          { opacity: 1, duration: 0.35, ease: 'power2.out' },
          0
        );
      }

      // Both banners fly in from the sides (Snow from left, Ash from right)
      if (snowCardRef.current?.nodeType === 1) {
        tl.fromTo(snowCardRef.current,
          { x: -50, opacity: 0, scale: 0.96 },
          { x: 0, opacity: 1, scale: 1, duration: 0.6, ease: 'expo.out' },
          0.05
        );
      }
      if (ashCardRef.current?.nodeType === 1) {
        tl.fromTo(ashCardRef.current,
          { x: 50, opacity: 0, scale: 0.96 },
          { x: 0, opacity: 1, scale: 1, duration: 0.6, ease: 'expo.out' },
          0.05
        );
      }

      // Back arrow nudge
      const backArrow = factionBackRef.current?.querySelector?.('.back-arrow-icon');
      if (backArrow?.nodeType === 1) {
        gsap.to(backArrow, {
          x: -3, repeat: -1, yoyo: true, duration: 0.65, ease: 'sine.inOut'
        });
      }
    });

    const capturedFactionBack = factionBackRef.current;
    const capturedFactionOverlay = factionOverlayRef.current;
    const capturedSnowCard = snowCardRef.current;
    const capturedAshCard = ashCardRef.current;
    return () => {
      active = false;
      loadGsap().then(gsap => {
        const backArrow = capturedFactionBack?.querySelector?.('.back-arrow-icon');
        const killTargets = getDomElements([
          capturedFactionOverlay,
          capturedSnowCard,
          capturedAshCard,
          backArrow
        ]);
        safeKillTweens(gsap, killTargets);
        const cards = getDomElements([capturedSnowCard, capturedAshCard]);
        if (cards.length > 0) {
          gsap.set(cards, {
            clearProps: 'transform,scale,x,y'
          });
        }
      }).catch(() => { });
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
        titleRef={titleRef}
        subtitleRef={subtitleRef}
        playBtnRef={playBtnRef}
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
        footerLinksRef={footerLinksRef}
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
        handleCardMouseMove={handleCardMouseMove}
        handleCardMouseLeave={handleCardMouseLeave}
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
