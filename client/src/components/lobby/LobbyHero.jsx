// SECTION: IMPORTS
import React from 'react';
import { Swords } from "lucide-react";
import { ChevronRight } from "lucide-react";
import { triggerHaptic } from '../../services/haptics.js';
import RecoverableSessionBanner from './RecoverableSessionBanner.jsx';

// SECTION: COMPONENT
function LobbyHero({
  recoverableSession,
  handleResumeSession,
  handleAbandonSession,
  titleRef,
  subtitleRef,
  playBtnRef,
  onWarm,
  setShowModes
}) {
  const prewarmLobbyFlow = () => {
    onWarm?.('GAME');
    import('gsap');
  };

  return (
    <main className="relative z-10 w-full grow flex flex-col items-center justify-center px-4 py-3 sm:py-6 text-center">
      <RecoverableSessionBanner
        recoverableSession={recoverableSession}
        handleResumeSession={handleResumeSession}
        handleAbandonSession={handleAbandonSession}
      />

      <div className="flex flex-col items-center mb-5 sm:mb-9 text-center">
        <div className="mb-2.5 sm:mb-5 flex items-center gap-3 font-label-caps text-[10px] sm:text-xs tracking-[0.34em] text-on-surface-variant/90 uppercase">
          <span className="h-px w-8 bg-gradient-to-r from-transparent to-ice-light/60" />
          <Swords className="h-3.5 w-3.5 text-ember-gold drop-shadow-[0_0_8px_rgba(245,158,11,0.5)]" aria-hidden="true" />
          <span>Frost versus Ash</span>
          <span className="h-px w-8 bg-gradient-to-l from-transparent to-magma-core/60" />
        </div>
        <h1
          ref={titleRef}
          className="almendra-font animate-title-shimmer uppercase max-w-4xl leading-tight"
          style={{
            background: 'linear-gradient(135deg, rgb(137, 206, 255) 0%, rgb(245, 158, 11) 50%, rgb(137, 206, 255) 100%)',
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            filter: 'drop-shadow(rgba(137, 206, 255, 0.4) 0px 0px 20px) drop-shadow(rgba(245, 158, 11, 0.4) 0px 0px 20px)',
            fontWeight: 700,
            fontSize: 'clamp(42px, 8vw, 78px)'
          }}
        >
          MYTHIC TERRITORIES
        </h1>
        <p
          ref={subtitleRef}
          className="home-subtitle mt-2.5 sm:mt-4 max-w-xl text-sm sm:text-lg md:text-xl leading-relaxed text-slate-200/90"
        >
          Command{' '}
          <span className="home-subtitle-frost">
            Frost
          </span>{' '}
          <span className="text-on-surface-variant/75 italic font-serif text-sm sm:text-base">or</span>{' '}
          <span className="home-subtitle-ash">
            Ash
          </span>{' '}
          in a tactical battle for territory, power, and dominion.
        </p>
      </div>
      <div className="relative flex flex-col items-center">
        <button
          ref={playBtnRef}
          className="home-play-button group flex min-h-13 min-w-52 items-center justify-center gap-3 rounded-full bg-void-black/60 backdrop-blur-sm border border-ember-gold/55 px-11 py-3.5 font-label-caps text-sm sm:text-base font-bold tracking-[0.28em] text-ember-gold uppercase shadow-[0_8px_28px_rgba(0,0,0,0.45),0_0_20px_rgba(245,158,11,0.18)] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-[1.03] hover:bg-ember-gold hover:text-void-black hover:border-ember-gold hover:shadow-[0_0_36px_rgba(245,158,11,0.5)] active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-gold/70 focus-visible:ring-offset-4 focus-visible:ring-offset-void-black"
          onMouseEnter={prewarmLobbyFlow}
          onTouchStart={prewarmLobbyFlow}
          onFocus={prewarmLobbyFlow}
          onClick={() => { triggerHaptic('light'); prewarmLobbyFlow(); setShowModes(true); }}
        >
          <span className="block transition-transform duration-300 group-hover:translate-x-0.5">
            Play
          </span>
          <ChevronRight className="h-5 w-5 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
        </button>
        <p
          className="mt-3 sm:mt-4 font-label-caps text-[11px] sm:text-xs font-bold tracking-[0.26em] uppercase"
          style={{
            color: '#fff4d6',
            textShadow: '0 1px 3px rgba(0,0,0,0.98), 0 0 10px rgba(0,0,0,0.9), 0 2px 14px rgba(0,0,0,0.85)'
          }}
        >
          Local &amp; Online Battles
        </p>
      </div>
    </main>
  );
}

export default React.memo(LobbyHero);