// SECTION: IMPORTS
import { lazy, Suspense, useState, useEffect, useCallback, useRef } from 'react';
import { flushSync } from 'react-dom';
import Lobby from './components/Lobby.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import useDialogFocus from './hooks/useDialogFocus.js';
import { soundEngine } from '@sounds';

// SECTION: LAZY ROUTES
const loadGame = () => import('./components/Game.jsx');
const loadGuide = () => import('./components/Guide.jsx');
const loadNotes = () => import('./components/Notes.jsx');
const loadSettings = () => import('./components/Settings.jsx');
const loadTutorial = () => import('./tutorial/TutorialScreen.jsx');

const Game = lazy(loadGame);
const Guide = lazy(loadGuide);
const Notes = lazy(loadNotes);
const Settings = lazy(loadSettings);
const Tutorial = lazy(loadTutorial);

// SECTION: ASSET LOADING
const loadSecondaryFonts = () => {
  if (typeof document === 'undefined') return;
  if (document.querySelector('link[data-secondary-fonts]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Cinzel:wght@700&family=Cinzel+Decorative:wght@700&family=Exo+2:wght@400;600;700&family=Rajdhani:wght@600;700&family=Fira+Sans:wght@400;600&family=Space+Grotesk:wght@400;600;700&display=swap';
  link.dataset.secondaryFonts = 'true';
  document.head.appendChild(link);
};

const warmGameAssets = () => {
  loadSecondaryFonts();
  ['/images/bg-game.webp', '/images/bg-game2.webp'].forEach((href) => {
    if (document.head.querySelector(`link[data-game-asset="${href}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.as = 'image';
    link.href = href;
    link.type = 'image/webp';
    link.dataset.gameAsset = href;
    document.head.appendChild(link);
  });
};

// SECTION: ROUTE METADATA
const ROUTE_METADATA = {
  LOBBY: {
    title: 'Mythic Territories — Elemental Turn-Based Strategy Game',
    description: 'Command elemental factions in Mythic Territories — free browser turn-based strategy. Deploy unique units, master abilities, and battle for dominion.',
    canonical: 'https://mythic-territories.xyz/',
    robots: 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1'
  },
  GUIDE: {
    title: 'Rulebook & Unit Guide — Mythic Territories',
    description: 'Master Mythic Territories rules, unit combat stats, faction traits, movement ranges, and special abilities for Frost and Ash.',
    canonical: 'https://mythic-territories.xyz/rules',
    robots: 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1'
  },
  NOTES: {
    title: 'Patch Notes & Changelog — Mythic Territories',
    description: 'Official patch notes, balance adjustments, unit reworks, and feature updates for Mythic Territories.',
    canonical: 'https://mythic-territories.xyz/notes',
    robots: 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1'
  },
  SETTINGS: {
    title: 'Settings — Mythic Territories',
    description: 'Configure display, audio, animation, and accessibility settings for Mythic Territories.',
    canonical: 'https://mythic-territories.xyz/?page=settings',
    robots: 'noindex, nofollow'
  },
  GAME: {
    title: 'Battlefield — Mythic Territories',
    description: 'Active tactical match in Mythic Territories — command your elemental units and battle for dominion.',
    canonical: 'https://mythic-territories.xyz/',
    robots: 'noindex, nofollow'
  },
  TUTORIAL: {
    title: 'Learn to Play — Mythic Territories',
    description: 'Interactive local tutorial for Mythic Territories.',
    canonical: 'https://mythic-territories.xyz/?page=tutorial',
    robots: 'noindex, nofollow'
  }
};

// SECTION: COMPONENTS
function ScreenLoader() {
  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-void-black text-on-surface">
      <div className="flex flex-col items-center gap-4" role="status" aria-live="polite">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-outline/20 border-t-ember-gold motion-reduce:animate-none" />
        <span className="font-label-caps text-[10px] tracking-[0.25em] text-on-surface-variant">Entering the realm</span>
      </div>
    </div>
  );
}

// SECTION: ROUTE HELPERS
const parseCurrentView = () => {
  const params = new URLSearchParams(window.location.search);
  const page = params.get('page')?.toLowerCase();
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();

  if (page === 'rules' || page === 'guide' || path.endsWith('/rules') || path.endsWith('/guide')) return 'GUIDE';
  if (page === 'notes' || path.endsWith('/notes')) return 'NOTES';
  if (page === 'settings' || path.endsWith('/settings')) return 'SETTINGS';
  if ((params.get('room') && params.get('team')) || params.get('mode') === 'local') return 'GAME';
  if (page === 'tutorial') return 'TUTORIAL';
  return 'LOBBY';
};

// SECTION: APP
export default function App() {
  const [view, setView] = useState(parseCurrentView);
  const [showAudioGate, setShowAudioGate] = useState(() => {
    if (view === 'GUIDE' || view === 'NOTES' || view === 'TUTORIAL' || view === 'SETTINGS') {
      return false;
    }
    return !soundEngine.isUnlocked && !soundEngine.getBgmMuted() && soundEngine.getBgmVolume() > 0;
  });
  const [gateFading, setGateFading] = useState(false);

  const gateTimerRef = useRef(null);
  const gateRef = useRef(null);
  useDialogFocus(showAudioGate, gateRef);

  const dismissAudioGate = useCallback((muteAudio = false) => {
    if (gateFading || !showAudioGate) return;
    if (muteAudio) {
      soundEngine.setBgmMuted(true);
    } else {
      soundEngine.unlock();
    }
    setGateFading(true);
    if (gateTimerRef.current) clearTimeout(gateTimerRef.current);
    gateTimerRef.current = setTimeout(() => {
      setShowAudioGate(false);
      gateTimerRef.current = null;
    }, 450);
  }, [gateFading, showAudioGate]);

  useEffect(() => () => {
    if (gateTimerRef.current) clearTimeout(gateTimerRef.current);
  }, []);

  useEffect(() => {
    if (!showAudioGate) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        dismissAudioGate(true);
        return;
      }
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const target = e.target;
      if (target && typeof target.closest === 'function' && target.closest('button')) return;
      dismissAudioGate(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAudioGate, dismissAudioGate]);

  useEffect(() => {
    if (typeof document === 'undefined' || view === 'GAME' || showAudioGate) return;
    const handleMenuClick = (e) => {
      const btn = e.target?.closest?.('button, [role="button"], a');
      if (!btn || btn.disabled || btn.getAttribute('aria-disabled') === 'true' || btn.dataset.noSfx !== undefined) return;
      soundEngine.playSfx('entry', 0.35);
    };
    document.addEventListener('click', handleMenuClick, true);
    return () => document.removeEventListener('click', handleMenuClick, true);
  }, [view, showAudioGate]);

  const transitionView = useCallback((nextView) => {
    const prefersReduced =
      typeof document !== 'undefined' &&
      (document.documentElement.classList.contains('reduced-motion') ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

    if (typeof document !== 'undefined' && typeof document.startViewTransition === 'function' && !prefersReduced) {
      const vt = document.startViewTransition(() => {
        flushSync(() => setView(nextView));
      });
      vt?.ready?.catch(() => {});
      vt?.finished?.catch(() => {});
    } else {
      setView(nextView);
    }
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const v = parseCurrentView();
      if (v !== 'LOBBY') loadSecondaryFonts();
      transitionView(v);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [transitionView]);

  useEffect(() => {
    if (view !== 'LOBBY') {
      loadSecondaryFonts();
    }
  }, [view]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const hiddenViews = ['GAME'];
    const hidden = hiddenViews.includes(view);
    document.documentElement.classList.toggle('overflow-hidden', hidden);
    document.body.classList.toggle('overflow-hidden', hidden);
    document.documentElement.style.overflow = hidden ? 'hidden' : '';
    document.body.style.overflow = hidden ? 'hidden' : '';
  }, [view]);

  useEffect(() => {
    if (view === 'GAME') {
      soundEngine.stopBgm(0.6);
    } else {
      soundEngine.playBgm('mainMenu', 1.8);
    }
  }, [view]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const meta = ROUTE_METADATA[view] || ROUTE_METADATA.LOBBY;

    document.title = meta.title;

    const setMeta = (name, content) => {
      const el = document.querySelector(`meta[name="${name}"]`);
      if (el) el.setAttribute('content', content);
    };
    setMeta('description', meta.description);

    const setProp = (prop, content) => {
      const el = document.querySelector(`meta[property="${prop}"]`);
      if (el) el.setAttribute('content', content);
    };
    setProp('og:title', meta.title);
    setProp('og:description', meta.description);
    setProp('og:url', meta.canonical);

    const setName = (name, content) => {
      const el = document.querySelector(`meta[name="${name}"]`);
      if (el) el.setAttribute('content', content);
    };
    setName('twitter:title', meta.title);
    setName('twitter:description', meta.description);

    const robotsEl = document.querySelector('meta[name="robots"]');
    if (robotsEl && meta.robots) robotsEl.setAttribute('content', meta.robots);

    const canonicalEl = document.querySelector('link[rel="canonical"]');
    if (canonicalEl) canonicalEl.setAttribute('href', meta.canonical);

    document.querySelectorAll('link[rel="alternate"][hreflang]').forEach((el) => {
      el.setAttribute('href', meta.canonical);
    });
  }, [view]);

  const warmRoute = (target) => {
    if (target === 'GAME') {
      loadSecondaryFonts();
      warmGameAssets();
      loadGame();
    } else if (target === 'NOTES') {
      loadNotes();
    } else if (target === 'GUIDE') {
      loadSecondaryFonts();
      loadGuide();
    } else if (target === 'SETTINGS') {
      loadSecondaryFonts();
      loadSettings();
    } else if (target === 'TUTORIAL') {
      loadSecondaryFonts();
      loadTutorial();
    }
  };

  const navigateTo = (newView, params = {}) => {
    const pathMap = {
      LOBBY: '/',
      GUIDE: '/rules',
      NOTES: '/notes',
      SETTINGS: '/',
      GAME: '/',
      TUTORIAL: '/'
    };
    const targetPath = pathMap[newView] ?? window.location.pathname;
    const url = new URL(window.location.origin + targetPath);

    if (newView === 'SETTINGS') {
      url.searchParams.set('page', 'settings');
    } else if (newView === 'TUTORIAL') {
      url.searchParams.set('page', 'tutorial');
    } else if (newView === 'LOBBY') {
      url.search = '';
    }
    Object.entries(params).forEach(([key, val]) => {
      url.searchParams.set(key, val);
    });

    window.history.pushState({}, '', url.toString());
    if (newView === 'GAME' && view !== 'GAME') {
      if (params?.mode === 'local') {
        soundEngine.playSfx('matchmaking');
      } else {
        soundEngine.playSfx('entry');
      }
    } else if (newView === 'LOBBY' && view === 'GAME') {
      soundEngine.playSfx('exit');
    }
    transitionView(newView);
  };

  const isGameView = view === 'GAME';

  return (
    <div className={`w-full flex flex-col ${isGameView ? 'h-screen h-[100dvh] max-h-screen max-h-[100dvh] overflow-hidden' : 'min-h-screen'} ${view === 'GAME' ? 'bg-transparent' : 'bg-surface'} text-on-surface select-none font-body-md`}>
      <ErrorBoundary onReset={() => navigateTo('LOBBY')}>
        <Suspense fallback={<ScreenLoader />}>
          {view === 'LOBBY' && <Lobby navigateTo={navigateTo} onWarm={warmRoute} />}
          {view === 'GAME' && <Game navigateTo={navigateTo} />}
          {view === 'GUIDE' && <Guide navigateTo={navigateTo} />}
          {view === 'NOTES' && <Notes navigateTo={navigateTo} />}
          {view === 'SETTINGS' && <Settings navigateTo={navigateTo} />}
          {view === 'TUTORIAL' && <Tutorial navigateTo={navigateTo} />}
        </Suspense>
      </ErrorBoundary>

      {showAudioGate && (
        <div
          ref={gateRef}
          role="dialog"
          aria-modal="true"
          aria-label="Enter Mythic Territories"
          tabIndex={-1}
          onClick={() => dismissAudioGate(false)}
          className={`fixed inset-0 z-[9998] flex flex-col items-center justify-center bg-slate-950/65 backdrop-blur-md cursor-pointer transition-opacity duration-500 ${
            gateFading ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <div className="flex flex-col items-center text-center px-6 py-8 max-w-md">
            <span className="h-2 w-2 rounded-full bg-amber-400 animate-ping mb-4" />
            <h2 className="font-almendra text-3xl sm:text-4xl font-bold tracking-widest text-white uppercase drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)] mb-2">
              Mythic Territories
            </h2>
            <p className="text-xs sm:text-sm uppercase tracking-[0.28em] text-amber-300/90 font-semibold animate-pulse mb-6">
              Click anywhere or press any key to enter
            </p>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                dismissAudioGate(true);
              }}
              className="text-[11px] uppercase tracking-[0.18em] text-slate-400 hover:text-slate-200 underline underline-offset-4 transition-colors cursor-pointer"
            >
              Enter muted
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
