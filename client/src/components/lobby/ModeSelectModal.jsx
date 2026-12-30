// SECTION: IMPORTS
import React, { useState } from 'react';
import { Users } from "lucide-react";
import { Globe2 } from "lucide-react";
import { Bot } from "lucide-react";
import { ArrowLeft } from "lucide-react";
import useDialogFocus from '../../hooks/useDialogFocus.js';
import { resolveAiMode } from '../../services/aiTelemetry.js';

// SECTION: COMPONENT
function ModeSelectModal({
  showModes,
  showMultiplayer,
  modesOverlayRef,
  modeCardsRef,
  modesBackRef,
  isTransitioningRef,
  handleCloseModes,
  handleModesToMultiplayer,
  loadMultiplayer,
  navigateTo,
  onOpenAiSetup
}) {
  useDialogFocus(showModes && !showMultiplayer, modesOverlayRef);
  const [hovered, setHovered] = useState(null);
  if (!showModes) return null;
  const aiEnabled = resolveAiMode() !== 'off';

  return (
    <div
      ref={modesOverlayRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="mode-select-title"
      tabIndex={-1}
      className={`fixed inset-0 z-50 flex flex-col items-center overflow-x-hidden overflow-y-auto bg-void-black/92 backdrop-blur-md ${showModes && showMultiplayer ? 'pointer-events-none' : ''}`}
      style={{ opacity: 0 }}
      onClick={(e) => {
        if (e.target === modesOverlayRef.current && !isTransitioningRef.current) handleCloseModes();
      }}
    >
      {/* Single seamless full-screen ambient backdrop + lightweight desktop hover tint */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className={`absolute -inset-[25%] transition-opacity duration-500 ease-out ${hovered === null ? 'opacity-100' : 'opacity-40'}`}
          style={{
            background:
              'radial-gradient(ellipse 46% 52% at 22% 48%, rgba(56,189,248,0.14) 0%, transparent 70%), radial-gradient(ellipse 42% 48% at 50% 42%, rgba(245,158,11,0.10) 0%, transparent 68%), radial-gradient(ellipse 46% 52% at 78% 48%, rgba(249,115,22,0.13) 0%, transparent 70%)'
          }}
        />
        <div
          className={`hidden md:block absolute -inset-[25%] transition-opacity duration-500 ease-out ${hovered === 0 ? 'opacity-100' : 'opacity-0'}`}
          style={{
            background: 'radial-gradient(circle at 30% 48%, rgba(56,189,248,0.24) 0%, rgba(14,165,233,0.08) 38%, transparent 68%)'
          }}
        />
        <div
          className={`hidden md:block absolute -inset-[25%] transition-opacity duration-500 ease-out ${hovered === 1 ? 'opacity-100' : 'opacity-0'}`}
          style={{
            background: 'radial-gradient(circle at 50% 48%, rgba(249,115,22,0.24) 0%, rgba(239,68,68,0.08) 38%, transparent 68%)'
          }}
        />
        <div
          className={`hidden md:block absolute -inset-[25%] transition-opacity duration-500 ease-out ${hovered === 2 ? 'opacity-100' : 'opacity-0'}`}
          style={{
            background: 'radial-gradient(circle at 70% 48%, rgba(245,158,11,0.24) 0%, rgba(217,119,6,0.08) 38%, transparent 68%)'
          }}
        />
      </div>

      <div className="modal-content relative z-10 my-auto w-full shrink-0 flex flex-col items-center justify-center max-w-5xl mx-auto px-5 py-5 sm:px-10 sm:py-6">
        {/* Header */}
        <div className="text-center">
          <p className="font-label-caps text-[10px] tracking-[0.34em] text-ember-gold/80 uppercase">
            Enter The Conflict
          </p>
          <h2 id="mode-select-title" className="almendra-font mt-1 text-3xl sm:text-5xl text-pure-snow tracking-[0.14em] uppercase font-bold">
            Select Mode
          </h2>
          <p className="font-body-md mt-1 text-xs sm:text-sm text-on-surface-variant/75">
            Choose how you enter the battleground.
          </p>
        </div>

        {/* Open 3-mode editorial layout */}
        <div className={`my-5 sm:my-9 grid grid-cols-1 ${aiEnabled ? 'md:grid-cols-3' : 'md:grid-cols-2'} w-full divide-y divide-outline/20 md:divide-y-0 md:divide-x md:divide-outline/20`}>
          {/* Pass & Play */}
          <button
            ref={el => modeCardsRef.current[0] = el}
            className="group relative flex flex-row md:flex-col items-center text-left md:text-center justify-start md:justify-center gap-5 md:gap-4 px-2 py-5 sm:px-6 md:px-8 md:py-8 cursor-pointer bg-transparent hover:bg-white/[0.025] focus-visible:outline-none focus-visible:bg-white/[0.03] transition-colors duration-300"
            style={{ opacity: 0 }}
            data-no-sfx
            onClick={() => onOpenAiSetup('local')}
            onMouseEnter={() => setHovered(0)}
            onMouseLeave={() => setHovered(null)}
          >
            <Users
              className="h-7 w-7 sm:h-9 sm:w-9 text-ice-light shrink-0 transition-all duration-300 ease-out group-hover:scale-110 group-hover:drop-shadow-[0_0_16px_rgba(165,243,252,0.55)]"
              aria-hidden="true"
            />
            <div className="flex flex-col items-start md:items-center min-w-0">
              <h3 className="font-label-caps text-pure-snow group-hover:text-ice-light transition-colors text-sm sm:text-base md:text-xl tracking-[0.22em]">
                PASS &amp; PLAY
              </h3>
              <p className="font-body-md text-on-surface-variant/75 text-xs sm:text-sm mt-1">
                Two commanders, one device
              </p>
              <span className="mt-2.5 font-label-caps text-[9px] tracking-[0.28em] text-ice-light/70 uppercase">
                Local Match
              </span>
            </div>
            <div
              aria-hidden="true"
              className="hidden md:block mt-2 h-[2px] w-10 bg-ice-light/50 group-hover:w-20 group-hover:bg-ice-light group-hover:shadow-[0_0_16px_rgba(165,243,252,0.75)] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            />
          </button>

          {/* Online Realm */}
          <button
            ref={el => modeCardsRef.current[1] = el}
            className="group relative flex flex-row md:flex-col items-center text-left md:text-center justify-start md:justify-center gap-5 md:gap-4 px-2 py-5 sm:px-6 md:px-8 md:py-8 cursor-pointer bg-transparent hover:bg-white/[0.025] focus-visible:outline-none focus-visible:bg-white/[0.03] transition-colors duration-300"
            style={{ opacity: 0 }}
            onClick={handleModesToMultiplayer}
            onMouseEnter={() => { setHovered(1); loadMultiplayer(); }}
            onMouseLeave={() => setHovered(null)}
          >
            <Globe2
              className="h-7 w-7 sm:h-9 sm:w-9 text-magma-core shrink-0 transition-all duration-300 ease-out group-hover:scale-110 group-hover:drop-shadow-[0_0_16px_rgba(249,115,22,0.55)]"
              aria-hidden="true"
            />
            <div className="flex flex-col items-start md:items-center min-w-0">
              <h3 className="font-label-caps text-pure-snow group-hover:text-magma-core transition-colors text-sm sm:text-base md:text-xl tracking-[0.22em]">
                ONLINE REALM
              </h3>
              <p className="font-body-md text-on-surface-variant/75 text-xs sm:text-sm mt-1">
                Create or join with a realm code
              </p>
              <span className="mt-2.5 font-label-caps text-[9px] tracking-[0.28em] text-magma-core/75 uppercase">
                Live PvP
              </span>
            </div>
            <div
              aria-hidden="true"
              className="hidden md:block mt-2 h-[2px] w-10 bg-magma-core/50 group-hover:w-20 group-hover:bg-magma-core group-hover:shadow-[0_0_16px_rgba(249,115,22,0.75)] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            />
          </button>

          {/* Ancient Trials */}
          {aiEnabled && (
            <button
              ref={el => modeCardsRef.current[2] = el}
              className="group relative flex flex-row md:flex-col items-center text-left md:text-center justify-start md:justify-center gap-5 md:gap-4 px-2 py-5 sm:px-6 md:px-8 md:py-8 cursor-pointer bg-transparent hover:bg-white/[0.025] focus-visible:outline-none focus-visible:bg-white/[0.03] transition-colors duration-300"
              style={{ opacity: 0 }}
              data-no-sfx
              onClick={() => (onOpenAiSetup ? onOpenAiSetup() : navigateTo('GAME', { mode: 'local', ai: '1' }))}
              onMouseEnter={() => setHovered(2)}
              onMouseLeave={() => setHovered(null)}
            >
              <Bot
                className="h-7 w-7 sm:h-9 sm:w-9 text-ember-gold shrink-0 transition-all duration-300 ease-out group-hover:scale-110 group-hover:drop-shadow-[0_0_16px_rgba(245,158,11,0.55)]"
                aria-hidden="true"
              />
              <div className="flex flex-col items-start md:items-center min-w-0">
                <h3 className="font-label-caps text-pure-snow group-hover:text-ember-gold transition-colors text-sm sm:text-base md:text-xl tracking-[0.22em]">
                  ANCIENT TRIALS
                </h3>
                <p className="font-body-md text-on-surface-variant/75 text-xs sm:text-sm mt-1">
                  Test your tactics against the AI
                </p>
                <span className="mt-2.5 font-label-caps text-[9px] tracking-[0.28em] text-ember-gold/75 uppercase">
                  Solo vs AI
                </span>
              </div>
              <div
                aria-hidden="true"
                className="hidden md:block mt-2 h-[2px] w-10 bg-ember-gold/50 group-hover:w-20 group-hover:bg-ember-gold group-hover:shadow-[0_0_16px_rgba(245,158,11,0.75)] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              />
            </button>
          )}
        </div>

        {/* Bottom Action Bar */}
        <div className="modal-footer w-full flex flex-wrap items-center justify-center gap-3 border-t border-outline/20 pt-5 sm:pt-6">
          <button
            type="button"
            className="min-h-10 px-5 rounded-full text-ember-gold hover:text-amber-200 hover:bg-ember-gold/10 transition-colors flex items-center justify-center cursor-pointer font-label-caps tracking-[0.22em] text-xs uppercase border border-ember-gold/30"
            onClick={() => navigateTo('TUTORIAL')}
          >
            <span>Learn to Play</span>
          </button>
          <button
            ref={modesBackRef}
            className="min-h-10 px-5 rounded-full text-on-surface-variant hover:text-ember-gold hover:bg-white/[0.04] transition-colors flex items-center justify-center gap-2 group cursor-pointer font-label-caps tracking-[0.24em] text-xs uppercase"
            onClick={handleCloseModes}
          >
            <ArrowLeft className="h-4 w-4 back-arrow-icon" aria-hidden="true" />
            <span>Return to Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default React.memo(ModeSelectModal);