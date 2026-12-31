import { formatLabel } from '../../services/localSaves.js';
import BattleFormatSelector from './BattleFormatSelector.jsx';
// SECTION: IMPORTS
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Zap } from "lucide-react";
import { Swords } from "lucide-react";
import { Snowflake } from "lucide-react";
import { Flame } from "lucide-react";
import { Loader2 } from "lucide-react";
import { Copy } from "lucide-react";
import { Lock } from "lucide-react";
import { Globe2 } from "lucide-react";
import { ArrowLeft } from "lucide-react";
import { PlusCircle } from "lucide-react";
import { RotateCcw } from "lucide-react";
import { Radio } from "lucide-react";
import { X } from "lucide-react";
import { isValidRoomCode } from '../../services/roomCode.js';
import useDialogFocus from '../../hooks/useDialogFocus.js';

// SECTION: UTILITY FUNCTIONS
const formatTimeAgo = (ts) => {
  if (!ts) return 'Just now';
  const ms = typeof ts === 'number' ? ts : (typeof ts?.toMillis === 'function' ? ts.toMillis() : Number(ts));
  if (!Number.isFinite(ms)) return 'Just now';
  const diff = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diff < 60) return `${diff}s ago`;
  const mins = Math.floor(diff / 60);
  return `${mins}m ago`;
};

// SECTION: COMPONENT
function MultiplayerModal({
  showMultiplayer,
  showModes,
  mpOverlayRef,
  isTransitioningRef,
  handleCloseMp,
  handleMpToModes,
  handleQuickMatch,
  isMatching,
  mpCardsRef,
  mpBackRef,
  mpPanel,
  setMpPanel,
  hostIsPublic,
  setHostIsPublic,
  hostAutoCode,
  handleRerollCode,
  handleHostRealm,
  isHosting,
  roomCode,
  handleRoomCodeChange,
  handlePasteCode,
  handleJoinSpecificRoom,
  openRooms
}) {
  const [format, setFormat] = useState('quick');
  const matching = mpPanel === 'match';
  const busy = isMatching || isHosting;
  const panelRef = useRef(null);
  const codeInputRef = useRef(null);
  const panelExitTimerRef = useRef(null);
  const panelExitingRef = useRef(false);
  const [panelEntered, setPanelEntered] = useState(false);
  const [panelExiting, setPanelExiting] = useState(false);
  const [hovered, setHovered] = useState(null);

  const closePanel = useCallback(() => {
    if (panelExitingRef.current) return;
    panelExitingRef.current = true;
    setPanelExiting(true);
    panelExitTimerRef.current = setTimeout(() => {
      panelExitTimerRef.current = null;
      panelExitingRef.current = false;
      setPanelExiting(false);
      setPanelEntered(false);
      setMpPanel(null);
    }, 240);
  }, [setMpPanel]);

  useEffect(() => {
    if (!mpPanel) {
      panelExitingRef.current = false;
      return undefined;
    }
    const raf = requestAnimationFrame(() => setPanelEntered(true));
    const handleKey = (e) => {
      if (e.key === 'Escape') closePanel();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', handleKey);
      if (panelExitTimerRef.current) {
        clearTimeout(panelExitTimerRef.current);
        panelExitTimerRef.current = null;
      }
      panelExitingRef.current = false;
    };
  }, [mpPanel, closePanel]);

  useDialogFocus(showMultiplayer && !showModes && !mpPanel, mpOverlayRef);
  useDialogFocus(Boolean(mpPanel) && !panelExiting, panelRef, mpPanel === 'join' ? codeInputRef : undefined);
  if (!showMultiplayer) return null;
  const panelShown = panelEntered && !panelExiting;

  return (
    <div
      ref={mpOverlayRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="multiplayer-title"
      tabIndex={-1}
      className={`fixed inset-0 z-50 flex flex-col items-center overflow-x-hidden overflow-y-auto ${showModes && showMultiplayer
        ? 'bg-transparent backdrop-blur-none pointer-events-none'
        : 'bg-void-black/92 backdrop-blur-md'
        }`}
      style={{ opacity: 0 }}
      onClick={(e) => {
        if (e.target === mpOverlayRef.current && !isTransitioningRef.current) handleCloseMp();
      }}
    >
      {/* Single seamless full-screen ambient backdrop + lightweight desktop hover tint */}
      {!mpPanel && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 overflow-hidden transition-opacity duration-300 ease-out ${
            showModes && showMultiplayer ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <div
            className={`absolute -inset-[25%] transition-opacity duration-500 ease-out ${hovered === null ? 'opacity-100' : 'opacity-40'}`}
            style={{
              background:
                'radial-gradient(ellipse 46% 52% at 22% 48%, rgba(245,158,11,0.13) 0%, transparent 70%), radial-gradient(ellipse 42% 48% at 50% 42%, rgba(56,189,248,0.12) 0%, transparent 68%), radial-gradient(ellipse 46% 52% at 78% 48%, rgba(249,115,22,0.13) 0%, transparent 70%)'
            }}
          />
          <div
            className={`hidden md:block absolute -inset-[25%] transition-opacity duration-500 ease-out ${hovered === 0 ? 'opacity-100' : 'opacity-0'}`}
            style={{
              background: 'radial-gradient(circle at 30% 48%, rgba(245,158,11,0.24) 0%, rgba(217,119,6,0.08) 38%, transparent 68%)'
            }}
          />
          <div
            className={`hidden md:block absolute -inset-[25%] transition-opacity duration-500 ease-out ${hovered === 1 ? 'opacity-100' : 'opacity-0'}`}
            style={{
              background: 'radial-gradient(circle at 50% 48%, rgba(56,189,248,0.24) 0%, rgba(14,165,233,0.08) 38%, transparent 68%)'
            }}
          />
          <div
            className={`hidden md:block absolute -inset-[25%] transition-opacity duration-500 ease-out ${hovered === 2 ? 'opacity-100' : 'opacity-0'}`}
            style={{
              background: 'radial-gradient(circle at 70% 48%, rgba(249,115,22,0.24) 0%, rgba(239,68,68,0.08) 38%, transparent 68%)'
            }}
          />
        </div>
      )}

      <div
        className="modal-content relative z-10 my-auto w-full shrink-0 flex flex-col items-center justify-center max-w-5xl mx-auto px-5 py-5 sm:px-10 sm:py-6"
        aria-hidden={Boolean(mpPanel)}
        inert={mpPanel ? true : undefined}
      >
        {/* Header */}
        <div className="text-center">
          <p className="font-label-caps text-[10px] tracking-[0.34em] text-magma-core/85 uppercase">
            Online PvP
          </p>
          <h2 id="multiplayer-title" className="almendra-font mt-1 text-3xl sm:text-5xl text-pure-snow tracking-[0.14em] uppercase font-bold">
            Multiplayer Realm
          </h2>
          <p className="font-body-md mt-1 text-xs sm:text-sm text-on-surface-variant/75">
            Match instantly, host a battle, or join with a code.
          </p>
        </div>

        {/* Open 3-mode editorial layout */}
        <div className="my-5 sm:my-9 grid grid-cols-1 md:grid-cols-3 w-full divide-y divide-outline/20 md:divide-y-0 md:divide-x md:divide-outline/20">
          {/* Quick Match */}
          <button
            ref={el => mpCardsRef.current[0] = el}
            className={`group relative flex flex-row md:flex-col items-center text-left md:text-center justify-start md:justify-center gap-5 md:gap-4 px-2 py-5 sm:px-6 md:px-8 md:py-8 cursor-pointer focus-visible:outline-none focus-visible:bg-white/[0.03] transition-colors duration-300 ${
              isMatching ? 'bg-ember-gold/[0.06]' : 'bg-transparent hover:bg-white/[0.025]'
            }`}
            style={{ opacity: 0 }}
            onClick={() => setMpPanel('match')}
            disabled={isMatching}
            onMouseEnter={() => setHovered(0)}
            onMouseLeave={() => setHovered(null)}
          >
            <Zap
              className={`h-7 w-7 sm:h-9 sm:w-9 text-ember-gold shrink-0 transition-all duration-300 ease-out group-hover:scale-110 group-hover:drop-shadow-[0_0_16px_rgba(245,158,11,0.55)] ${isMatching ? 'animate-bounce' : ''}`}
              aria-hidden="true"
            />
            <div className="flex flex-col items-start md:items-center min-w-0">
              <h3 className="font-label-caps text-pure-snow group-hover:text-ember-gold transition-colors text-sm sm:text-base md:text-xl tracking-[0.22em]">
                QUICK MATCH
              </h3>
              <p className="font-body-md text-on-surface-variant/75 text-xs sm:text-sm mt-1">
                {isMatching ? 'Entering active realm...' : 'Auto-match with an available player'}
              </p>
              <span className="mt-2.5 font-label-caps text-[9px] tracking-[0.28em] text-ember-gold/75 uppercase">
                {isMatching ? 'Matching...' : openRooms.length > 0 ? `${openRooms.length} realm${openRooms.length !== 1 ? 's' : ''} open` : 'Instant Action'}
              </span>
            </div>
            <div
              aria-hidden="true"
              className={`hidden md:block mt-2 h-[2px] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isMatching
                  ? 'w-20 bg-ember-gold shadow-[0_0_16px_rgba(245,158,11,0.75)]'
                  : 'w-10 bg-ember-gold/50 group-hover:w-20 group-hover:bg-ember-gold group-hover:shadow-[0_0_16px_rgba(245,158,11,0.75)]'
              }`}
            />
          </button>

          {/* Host Realm */}
          <button
            ref={el => mpCardsRef.current[1] = el}
            className={`group relative flex flex-row md:flex-col items-center text-left md:text-center justify-start md:justify-center gap-5 md:gap-4 px-2 py-5 sm:px-6 md:px-8 md:py-8 cursor-pointer focus-visible:outline-none focus-visible:bg-white/[0.03] transition-colors duration-300 ${
              mpPanel === 'host' ? 'bg-ice-light/[0.06]' : 'bg-transparent hover:bg-white/[0.025]'
            }`}
            style={{ opacity: 0 }}
            onClick={() => { setMpPanel(mpPanel === 'host' ? null : 'host'); if (!hostAutoCode) handleRerollCode(); }}
            onMouseEnter={() => setHovered(1)}
            onMouseLeave={() => setHovered(null)}
          >
            <PlusCircle
              className="h-7 w-7 sm:h-9 sm:w-9 text-ice-light shrink-0 transition-all duration-300 ease-out group-hover:scale-110 group-hover:drop-shadow-[0_0_16px_rgba(165,243,252,0.55)]"
              aria-hidden="true"
            />
            <div className="flex flex-col items-start md:items-center min-w-0">
              <h3 className="font-label-caps text-pure-snow group-hover:text-ice-light transition-colors text-sm sm:text-base md:text-xl tracking-[0.22em]">
                HOST REALM
              </h3>
              <p className="font-body-md text-on-surface-variant/75 text-xs sm:text-sm mt-1">
                Create a battle and invite your rival
              </p>
              <span className="mt-2.5 font-label-caps text-[9px] tracking-[0.28em] text-ice-light/70 uppercase">
                {mpPanel === 'host' ? 'Configuring' : 'Public or Private'}
              </span>
            </div>
            <div
              aria-hidden="true"
              className={`hidden md:block mt-2 h-[2px] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                mpPanel === 'host'
                  ? 'w-20 bg-ice-light shadow-[0_0_16px_rgba(165,243,252,0.75)]'
                  : 'w-10 bg-ice-light/50 group-hover:w-20 group-hover:bg-ice-light group-hover:shadow-[0_0_16px_rgba(165,243,252,0.75)]'
              }`}
            />
          </button>

          {/* Join Realm */}
          <button
            ref={el => mpCardsRef.current[2] = el}
            className={`group relative flex flex-row md:flex-col items-center text-left md:text-center justify-start md:justify-center gap-5 md:gap-4 px-2 py-5 sm:px-6 md:px-8 md:py-8 cursor-pointer focus-visible:outline-none focus-visible:bg-white/[0.03] transition-colors duration-300 ${
              mpPanel === 'join' ? 'bg-magma-core/[0.06]' : 'bg-transparent hover:bg-white/[0.025]'
            }`}
            style={{ opacity: 0 }}
            onClick={() => setMpPanel(mpPanel === 'join' ? null : 'join')}
            onMouseEnter={() => setHovered(2)}
            onMouseLeave={() => setHovered(null)}
          >
            <Lock
              className="h-7 w-7 sm:h-9 sm:w-9 text-magma-core shrink-0 transition-all duration-300 ease-out group-hover:scale-110 group-hover:drop-shadow-[0_0_16px_rgba(249,115,22,0.55)]"
              aria-hidden="true"
            />
            <div className="flex flex-col items-start md:items-center min-w-0">
              <h3 className="font-label-caps text-pure-snow group-hover:text-magma-core transition-colors text-sm sm:text-base md:text-xl tracking-[0.22em]">
                JOIN REALM
              </h3>
              <p className="font-body-md text-on-surface-variant/75 text-xs sm:text-sm mt-1">
                Enter a realm code or browse open battles
              </p>
              <span className="mt-2.5 font-label-caps text-[9px] tracking-[0.28em] text-magma-core/75 uppercase">
                {mpPanel === 'join' ? 'Entering Code' : 'Direct Entry'}
              </span>
            </div>
            <div
              aria-hidden="true"
              className={`hidden md:block mt-2 h-[2px] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                mpPanel === 'join'
                  ? 'w-20 bg-magma-core shadow-[0_0_16px_rgba(249,115,22,0.75)]'
                  : 'w-10 bg-magma-core/50 group-hover:w-20 group-hover:bg-magma-core group-hover:shadow-[0_0_16px_rgba(249,115,22,0.75)]'
              }`}
            />
          </button>
        </div>

        {/* Bottom Action Bar */}
        <div className="modal-footer w-full flex items-center justify-center border-t border-outline/20 pt-5 sm:pt-6">
          <button
            ref={mpBackRef}
            className="min-h-10 px-5 rounded-full text-on-surface-variant hover:text-ember-gold hover:bg-white/[0.04] transition-colors flex items-center justify-center gap-2 group cursor-pointer font-label-caps tracking-[0.24em] text-xs uppercase"
            onClick={handleMpToModes}
          >
            <ArrowLeft className="h-4 w-4 back-arrow-icon" aria-hidden="true" />
            <span>Return to Modes</span>
          </button>
        </div>
      </div>

      {/* Modal Overlay for Host Realm / Join Realm (outside inert ancestor) */}
      {mpPanel && (
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${mpPanel}-realm-title`}
            tabIndex={-1}
            className={`fixed inset-0 z-[60] flex flex-col overflow-y-auto overflow-x-hidden bg-void-black/95 backdrop-blur-md transition-opacity duration-300 ease-out ${
              panelShown ? 'opacity-100' : 'opacity-0'
            }`}
            onClick={(e) => {
              if (e.target === e.currentTarget) closePanel();
            }}
          >
            {/* Single seamless full-screen ambient backdrop (never trapped inside transformed child) */}
            <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
              <div
                className="absolute -inset-[25%] transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  background:
                    mpPanel === 'host'
                      ? 'radial-gradient(circle at 50% 42%, rgba(56,189,248,0.22) 0%, rgba(245,158,11,0.08) 38%, transparent 66%)'
                      : 'radial-gradient(circle at 50% 42%, rgba(249,115,22,0.22) 0%, rgba(239,68,68,0.08) 38%, transparent 66%)'
                }}
              />
            </div>

            {/* Host Realm Open View */}
            {(mpPanel === 'host' || matching) && (
              <div
                className={`relative z-10 w-full min-h-full flex flex-col justify-between max-w-3xl mx-auto px-5 py-6 sm:px-10 sm:py-10 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  panelShown ? 'translate-y-0 opacity-100 scale-100' : 'translate-y-4 opacity-0 scale-[0.985]'
                }`}
              >
                {/* Header */}
                <div className="text-center">
                  <p className="font-label-caps text-[10px] tracking-[0.34em] text-ice-light/80 uppercase">
                    Online Realm · {matching ? 'Matchmaking' : 'Host'}
                  </p>
                  <h3 id={`${mpPanel}-realm-title`} className="almendra-font mt-1.5 text-3xl sm:text-5xl text-pure-snow tracking-[0.14em] uppercase font-bold">
                    {matching ? 'Quick Match' : 'Host Realm'}
                  </h3>
                  <p className="font-body-md mt-1.5 text-xs sm:text-sm text-on-surface-variant/80">
                    {matching ? 'Choose a format to find an opponent or open a public realm.'
                      : 'Share your code or open the realm for anyone to join.'}
                  </p>
                </div>

                {/* Open Controls */}
                <div className="my-8 sm:my-12 space-y-8 sm:space-y-10">
                  <BattleFormatSelector format={format} setFormat={setFormat} disabled={busy} />
                  {!matching && <>
                  {/* Assigned Code Section */}
                  <div className="flex flex-col items-center gap-3">
                    <span className="font-label-caps text-[10px] tracking-[0.3em] text-on-surface-variant uppercase">
                      Realm Code
                    </span>
                    <div className="w-full max-w-lg border-b-2 border-ember-gold/55 pb-3 flex items-center justify-center gap-2.5 sm:gap-3">
                      <span className="font-mono whitespace-nowrap text-base sm:text-2xl md:text-3xl font-bold text-ember-gold tracking-[0.1em] sm:tracking-[0.16em] select-all">
                        {hostAutoCode || 'GENERATING...'}
                      </span>
                      <button
                        type="button"
                        onClick={handleRerollCode}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-on-surface-variant hover:text-ember-gold hover:bg-ember-gold/15 transition-colors cursor-pointer"
                        title="Roll a new realm code"
                        aria-label="Reroll realm code"
                      >
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div aria-hidden="true" className="h-px w-full bg-gradient-to-r from-transparent via-outline/25 to-transparent" />

                  {/* Visibility Segmented Underline Toggle */}
                  <div className="flex flex-col items-center gap-3">
                    <span className="font-label-caps text-[10px] tracking-[0.3em] text-on-surface-variant uppercase">
                      Realm Visibility
                    </span>
                    <div role="group" aria-label="Realm visibility" className="relative grid grid-cols-2 w-full max-w-sm">
                      <button
                        type="button"
                        onClick={() => setHostIsPublic(true)}
                        aria-pressed={hostIsPublic}
                        className={`pb-3 px-4 text-sm font-label-caps tracking-[0.2em] uppercase transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                          hostIsPublic ? 'text-ice-light font-bold' : 'text-on-surface-variant hover:text-pure-snow'
                        }`}
                      >
                        <Globe2 className="h-4 w-4" aria-hidden="true" />
                        <span>Public</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setHostIsPublic(false)}
                        aria-pressed={!hostIsPublic}
                        className={`pb-3 px-4 text-sm font-label-caps tracking-[0.2em] uppercase transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                          !hostIsPublic ? 'text-ember-gold font-bold' : 'text-on-surface-variant hover:text-pure-snow'
                        }`}
                      >
                        <Lock className="h-4 w-4" aria-hidden="true" />
                        <span>Private</span>
                      </button>
                      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-outline/20">
                        <div
                          className={`h-full w-1/2 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            hostIsPublic
                              ? 'translate-x-0 bg-ice-light shadow-[0_0_20px_rgba(165,243,252,0.75)]'
                              : 'translate-x-full bg-ember-gold shadow-[0_0_20px_rgba(245,158,11,0.75)]'
                          }`}
                        />
                      </div>
                    </div>
                    <p className="text-xs text-on-surface-variant/75 text-center">
                      {hostIsPublic
                        ? 'Listed in Open Battles and available for Quick Match.'
                        : 'Joinable only via invite link or realm code.'}
                    </p>
                  </div>
                  </>}
                </div>

                {/* Bottom Action Bar */}
                <div className="flex flex-col-reverse items-center justify-between gap-4 border-t border-outline/20 pt-5 sm:flex-row sm:pt-6">
                  <button
                    type="button"
                    onClick={closePanel}
                    className="flex min-h-10 cursor-pointer items-center gap-2 font-label-caps text-xs tracking-[0.22em] text-on-surface-variant uppercase transition-colors hover:text-pure-snow"
                    aria-label={`Close ${mpPanel} realm dialog`}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    <span>Cancel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => matching ? handleQuickMatch(format) : handleHostRealm(format)}
                    disabled={busy}
                    className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full bg-ember-gold px-9 py-3 font-label-caps text-xs font-bold tracking-[0.24em] text-void-black uppercase shadow-[0_0_28px_rgba(245,158,11,0.4)] transition-all hover:scale-[1.03] hover:bg-amber-400 active:scale-[0.98] disabled:opacity-50"
                  >
                    {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    <span>{matching ? (isMatching ? 'Matching…' : 'Find Opponent') : (isHosting ? 'Creating Realm…' : 'Create Realm')}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Join Realm Open View */}
            {mpPanel === 'join' && (
              <div
                className={`relative z-10 w-full min-h-full flex flex-col justify-between max-w-3xl mx-auto px-5 py-6 sm:px-10 sm:py-10 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  panelShown ? 'translate-y-0 opacity-100 scale-100' : 'translate-y-4 opacity-0 scale-[0.985]'
                }`}
              >
                {/* Header */}
                <div className="text-center">
                  <p className="font-label-caps text-[10px] tracking-[0.34em] text-magma-core/85 uppercase">
                    Online Realm · Join
                  </p>
                  <h3 id="join-realm-title" className="almendra-font mt-1.5 text-3xl sm:text-5xl text-pure-snow tracking-[0.14em] uppercase font-bold">
                    Join Realm
                  </h3>
                  <p className="font-body-md mt-1.5 text-xs sm:text-sm text-on-surface-variant/80">
                    Enter a realm code or step into an open battle below.
                  </p>
                </div>

                {/* Open Controls */}
                <div className="my-8 sm:my-10 space-y-8">
                  {/* Code Input */}
                  <div className="flex flex-col items-center gap-3">
                    <div className="flex items-center gap-3">
                      <span className="font-label-caps text-[10px] tracking-[0.3em] text-on-surface-variant uppercase">
                        Realm Code
                      </span>
                      <button
                        type="button"
                        onClick={handlePasteCode}
                        className="inline-flex items-center gap-1 rounded-full bg-ember-gold/15 px-2.5 py-0.5 text-[10px] font-label-caps text-ember-gold hover:bg-ember-gold/25 transition-colors cursor-pointer"
                        title="Paste from clipboard"
                      >
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        <span>Paste</span>
                      </button>
                    </div>
                    <input
                      ref={codeInputRef}
                      type="text"
                      maxLength={15}
                      value={roomCode}
                      onChange={handleRoomCodeChange}
                      placeholder="FROST-K7M4-Q9PX"
                      className={`w-full max-w-lg bg-transparent border-b-2 text-center whitespace-nowrap text-base sm:text-2xl md:text-3xl tracking-[0.1em] sm:tracking-[0.16em] py-2.5 px-2 font-mono font-bold text-ember-gold outline-hidden uppercase placeholder:text-on-surface-variant/25 transition-colors ${
                        isValidRoomCode(roomCode)
                          ? 'border-emerald-400 focus:border-emerald-300'
                          : 'border-outline/35 focus:border-ember-gold'
                      }`}
                      onKeyDown={(e) => { if (e.key === 'Enter' && isValidRoomCode(roomCode)) handleJoinSpecificRoom(roomCode); }}
                      autoComplete="off"
                      spellCheck="false"
                      aria-label="Realm code"
                    />
                  </div>

                  {/* Active Public Realms List */}
                  {openRooms.length > 0 && (
                    <div className="pt-6 border-t border-outline/20 flex flex-col gap-3">
                      <div className="flex items-center justify-center gap-2">
                        <Radio className="h-3.5 w-3.5 text-emerald-400 animate-pulse" aria-hidden="true" />
                        <span className="font-label-caps text-[10px] tracking-[0.28em] text-pure-snow/90 uppercase">
                          Open Battles ({openRooms.length})
                        </span>
                      </div>
                      <div className="flex flex-col divide-y divide-outline/15 max-h-48 overflow-y-auto px-1">
                        {openRooms.map((r) => (
                          <div
                            key={r.id}
                            className="flex items-center justify-between py-2.5 px-2 hover:bg-white/[0.03] transition-colors gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className={`flex h-7 w-7 shrink-0 items-center justify-center ${
                                r.hostFaction === 'snow'
                                  ? 'text-ice-light'
                                  : r.hostFaction === 'ash'
                                    ? 'text-magma-core'
                                    : 'text-ember-gold'
                              }`}>
                                {r.hostFaction === 'snow' ? (
                                  <Snowflake className="h-4 w-4" aria-hidden="true" />
                                ) : r.hostFaction === 'ash' ? (
                                  <Flame className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                  <Swords className="h-4 w-4" aria-hidden="true" />
                                )}
                              </span>
                              <div className="min-w-0">
                                <div className="font-mono text-sm font-bold text-pure-snow tracking-wider truncate">{r.id}</div>
                                <div className="text-[10px] text-on-surface-variant">{formatLabel(r.battleFormat)} · {formatTimeAgo(r.createdAt)}</div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleJoinSpecificRoom(r.id)}
                              className="min-h-11 px-4 py-1 bg-ember-gold/15 hover:bg-ember-gold/30 text-ember-gold font-bold text-[10px] tracking-[0.2em] rounded-full transition-all active:scale-95 cursor-pointer font-label-caps uppercase shrink-0"
                            >
                              Join
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Bottom Action Bar */}
                <div className="flex flex-col-reverse items-center justify-between gap-4 border-t border-outline/20 pt-5 sm:flex-row sm:pt-6">
                  <button
                    type="button"
                    onClick={closePanel}
                    className="flex min-h-10 cursor-pointer items-center gap-2 font-label-caps text-xs tracking-[0.22em] text-on-surface-variant uppercase transition-colors hover:text-pure-snow"
                    aria-label="Close join realm dialog"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    <span>Cancel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleJoinSpecificRoom(roomCode)}
                    disabled={!isValidRoomCode(roomCode)}
                    className={`flex min-h-12 items-center justify-center rounded-full px-9 py-3 font-label-caps text-xs font-bold tracking-[0.24em] uppercase transition-all ${
                      isValidRoomCode(roomCode)
                        ? 'cursor-pointer bg-ember-gold text-void-black shadow-[0_0_28px_rgba(245,158,11,0.4)] hover:scale-[1.03] hover:bg-amber-400 active:scale-[0.98]'
                        : 'bg-white/5 text-on-surface-variant/40 cursor-not-allowed'
                    }`}
                  >
                    Join Realm
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
    </div>
  );
}

export default React.memo(MultiplayerModal);