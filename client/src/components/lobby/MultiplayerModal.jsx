import React, { useRef } from 'react';
import { Zap } from "lucide-react";
import { Swords } from "lucide-react";
import { Snowflake } from "lucide-react";
import { Flame } from "lucide-react";
import { KeyRound } from "lucide-react";
import { Loader2 } from "lucide-react";
import { RefreshCw } from "lucide-react";
import { Copy } from "lucide-react";
import { Check } from "lucide-react";
import { Lock } from "lucide-react";
import { Globe } from "lucide-react";
import { Globe2 } from "lucide-react";
import { AlertCircle } from "lucide-react";
import { ArrowLeft } from "lucide-react";
import { PlusCircle } from "lucide-react";
import { RotateCcw } from "lucide-react";
import { Radio } from "lucide-react";
import { X } from "lucide-react";
import { isValidRoomCode } from '../../services/roomCode.js';
import useDialogFocus from '../../hooks/useDialogFocus.js';

const formatTimeAgo = (ts) => {
  if (!ts) return 'Just now';
  const diff = Math.floor((Date.now() - ts) / 1000);
  if (diff < 60) return `${diff}s ago`;
  const mins = Math.floor(diff / 60);
  return `${mins}m ago`;
};

function MultiplayerModal({
  showMultiplayer,
  showModes,
  mpOverlayRef,
  isTransitioningRef,
  handleCloseMp,
  handleMpToModes,
  handleQuickMatch,
  isMatching,
  handleCardMouseMove,
  handleCardMouseLeave,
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
  const panelRef = useRef(null);
  useDialogFocus(showMultiplayer && !showModes && !mpPanel, mpOverlayRef);
  useDialogFocus(Boolean(mpPanel), panelRef);
  if (!showMultiplayer) return null;

  return (
            <div
          ref={mpOverlayRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="multiplayer-title"
          tabIndex={-1}
          className={`fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 ${showModes && showMultiplayer
            ? 'bg-transparent backdrop-blur-none pointer-events-none overflow-hidden'
            : 'bg-void-black/80 backdrop-blur-md overflow-y-auto'
            }`}
          style={{ opacity: 0 }}
          onClick={(e) => {
            if (e.target === mpOverlayRef.current && !isTransitioningRef.current) handleCloseMp();
          }}
        >
          <div
            className="modal-content w-full max-w-5xl my-auto py-6"
            aria-hidden={Boolean(mpPanel)}
            inert={mpPanel ? true : undefined}
          >
            <div className="flex flex-col items-center">

              {/* Header */}
              <div className="mb-7 md:mb-10 text-center">
                <p className="mb-2 font-label-caps text-[10px] tracking-[0.3em] text-on-surface-variant">Online PvP</p>
                <h2 id="multiplayer-title" className="almendra-font text-xl sm:text-2xl md:text-3xl text-ember-gold tracking-widest uppercase font-bold">
                  Multiplayer Realm
                </h2>
              </div>

              {/* Three action cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6 w-full">

                {/* Quick Match */}
                <button
                  ref={el => mpCardsRef.current[0] = el}
                  className={`card-gold glass-obsidian border p-4 sm:p-6 md:p-8 rounded-xl flex flex-row md:flex-col items-center text-left md:text-center justify-start md:justify-center gap-4 sm:gap-6 group w-full cursor-pointer transition-all ${isMatching ? 'border-ember-gold ring-2 ring-ember-gold/40 shadow-[0_0_25px_rgba(245,158,11,0.25)]' : 'border-outline/20'
                    }`}
                  style={{ opacity: 0 }}
                  onClick={handleQuickMatch}
                  disabled={isMatching}
                  onMouseMove={handleCardMouseMove}
                  onMouseLeave={handleCardMouseLeave}
                >
                  <div className="w-10 h-10 sm:w-16 sm:h-16 rounded-full bg-ember-gold/10 flex items-center justify-center border border-ember-gold/30 group-hover:bg-ember-gold/20 transition-all duration-300 ease-out group-hover:scale-105 shrink-0">
                    <Zap className={`h-5 w-5 sm:h-8 sm:w-8 text-ember-gold ${isMatching ? 'animate-bounce' : ''}`} aria-hidden="true" />
                  </div>
                  <div className="flex flex-col items-start md:items-center">
                    <h3 className="font-label-caps text-pure-snow text-xs sm:text-base md:text-xl tracking-widest mb-0.5 md:mb-2">QUICK MATCH</h3>
                    <p className="font-body-md text-on-surface-variant text-[10px] sm:text-xs md:text-sm opacity-70">
                      {isMatching ? 'Entering active realm...' : 'Auto-match with an available player'}
                    </p>
                    <span className="mt-3 rounded-full border border-ember-gold/20 bg-ember-gold/10 px-2.5 py-1 font-label-caps text-[9px] tracking-widest text-ember-gold">
                      {isMatching ? 'Matching...' : openRooms.length > 0 ? `${openRooms.length} realm${openRooms.length !== 1 ? 's' : ''} open` : 'Instant Action'}
                    </span>
                  </div>
                  <div className="h-1 w-12 bg-ember-gold opacity-0 group-hover:opacity-100 transition-opacity duration-300 hidden md:block rounded-full" />
                </button>

                {/* Host Realm */}
                <button
                  ref={el => mpCardsRef.current[1] = el}
                  className={`card-frost glass-obsidian border p-4 sm:p-6 md:p-8 rounded-xl flex flex-row md:flex-col items-center text-left md:text-center justify-start md:justify-center gap-4 sm:gap-6 group w-full cursor-pointer transition-all ${mpPanel === 'host' ? 'border-ice-light ring-2 ring-ice-light/40 shadow-[0_0_25px_rgba(165,243,252,0.2)]' : 'border-outline/20'
                    }`}
                  style={{ opacity: 0 }}
                  onClick={() => { setMpPanel(mpPanel === 'host' ? null : 'host'); if (!hostAutoCode) handleRerollCode(); }}
                  onMouseMove={handleCardMouseMove}
                  onMouseLeave={handleCardMouseLeave}
                >
                  <div className="w-10 h-10 sm:w-16 sm:h-16 rounded-full bg-ice-light/10 flex items-center justify-center border border-ice-light/30 group-hover:bg-ice-light/20 transition-all duration-300 ease-out group-hover:scale-105 shrink-0">
                    <PlusCircle className="h-5 w-5 sm:h-8 sm:w-8 text-ice-light" aria-hidden="true" />
                  </div>
                  <div className="flex flex-col items-start md:items-center">
                    <h3 className="font-label-caps text-pure-snow text-xs sm:text-base md:text-xl tracking-widest mb-0.5 md:mb-2">HOST REALM</h3>
                    <p className="font-body-md text-on-surface-variant text-[10px] sm:text-xs md:text-sm opacity-70">Create a battle and invite your rival</p>
                    <span className="mt-3 rounded-full border border-ice-light/20 bg-ice-light/10 px-2.5 py-1 font-label-caps text-[9px] tracking-widest text-ice-light">
                      {mpPanel === 'host' ? 'Configuring' : 'Public or Private'}
                    </span>
                  </div>
                  <div className="h-1 w-12 bg-ice-light opacity-0 group-hover:opacity-100 transition-opacity duration-300 hidden md:block rounded-full" />
                </button>

                {/* Join by Code */}
                <button
                  ref={el => mpCardsRef.current[2] = el}
                  className={`card-fire glass-obsidian border p-4 sm:p-6 md:p-8 rounded-xl flex flex-row md:flex-col items-center text-left md:text-center justify-start md:justify-center gap-4 sm:gap-6 group w-full cursor-pointer transition-all ${mpPanel === 'join' ? 'border-magma-core ring-2 ring-magma-core/40 shadow-[0_0_25px_rgba(239,68,68,0.2)]' : 'border-outline/20'
                    }`}
                  style={{ opacity: 0 }}
                  onClick={() => setMpPanel(mpPanel === 'join' ? null : 'join')}
                  onMouseMove={handleCardMouseMove}
                  onMouseLeave={handleCardMouseLeave}
                >
                  <div className="w-10 h-10 sm:w-16 sm:h-16 rounded-full bg-magma-core/10 flex items-center justify-center border border-magma-core/30 group-hover:bg-magma-core/20 transition-all duration-300 ease-out group-hover:scale-105 shrink-0">
                    <Lock className="h-5 w-5 sm:h-8 sm:w-8 text-magma-core" aria-hidden="true" />
                  </div>
                  <div className="flex flex-col items-start md:items-center">
                    <h3 className="font-label-caps text-pure-snow text-xs sm:text-base md:text-xl tracking-widest mb-0.5 md:mb-2">JOIN REALM</h3>
                    <p className="font-body-md text-on-surface-variant text-[10px] sm:text-xs md:text-sm opacity-70">Enter a realm code or browse open battles</p>
                    <span className="mt-3 rounded-full border border-magma-core/20 bg-magma-core/10 px-2.5 py-1 font-label-caps text-[9px] tracking-widest text-magma-core">
                      {mpPanel === 'join' ? 'Entering Code' : 'Direct Entry'}
                    </span>
                  </div>
                  <div className="h-1 w-12 bg-magma-core opacity-0 group-hover:opacity-100 transition-opacity duration-300 hidden md:block rounded-full" />
                </button>

              </div>

              {/* Back button */}
              <button
                ref={mpBackRef}
                className="mt-5 sm:mt-8 md:mt-14 min-h-11 px-3 text-on-surface-variant hover:text-ember-gold transition-colors flex items-center gap-2 group cursor-pointer font-label-caps tracking-widest text-xs sm:text-sm"
                onClick={handleMpToModes}
              >
                <ArrowLeft className="h-4 w-4 sm:h-5 sm:w-5 back-arrow-icon" aria-hidden="true" />
                RETURN TO MODES
              </button>

            </div>
          </div>

          {/* Modal Overlay for Host Realm / Join Realm */}
          {mpPanel && (
            <div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${mpPanel}-realm-title`}
              tabIndex={-1}
              className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-void-black/80 backdrop-blur-md p-4 sm:p-6"
              onClick={(e) => {
                if (e.target === e.currentTarget) setMpPanel(null);
              }}
            >
              {/* Host Realm Dialog */}
              {mpPanel === 'host' && (
                <div className="w-full max-w-sm sm:max-w-md my-auto glass-obsidian border border-ice-light/35 rounded-2xl p-5 sm:p-6 flex flex-col gap-5 shadow-[0_24px_80px_rgba(0,0,0,0.65),0_0_40px_rgba(137,206,255,0.08)] modal-pop-in relative overflow-hidden">
                  <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-ice-light/70 to-transparent" />
                  {/* Header */}
                  <div className="flex items-start justify-between gap-3 border-b border-outline/15 pb-3.5">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-ice-light/30 bg-ice-light/10 text-ice-light">
                        <PlusCircle className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <h3 id="host-realm-title" className="almendra-font text-lg sm:text-xl text-pure-snow tracking-wide font-bold leading-tight">
                          Host Realm
                        </h3>
                        <p className="text-[11px] text-on-surface-variant/80">Create a battle and invite your rival</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMpPanel(null)}
                      className="min-h-9 min-w-9 rounded-lg text-on-surface-variant hover:text-pure-snow hover:bg-white/10 transition-colors cursor-pointer flex items-center justify-center shrink-0"
                      aria-label="Close host realm dialog"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Assigned Code Section */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="font-label-caps text-[10px] sm:text-[11px] text-on-surface-variant tracking-wider uppercase">Realm Code</span>
                      <button
                        type="button"
                        onClick={handleRerollCode}
                        className="inline-flex items-center gap-1 rounded-md border border-ember-gold/25 bg-ember-gold/10 px-2.5 py-1 text-[10px] font-label-caps text-ember-gold hover:bg-ember-gold/20 hover:border-ember-gold/45 transition-colors cursor-pointer"
                        title="Roll a new realm code"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        <span>Reroll</span>
                      </button>
                    </div>
                    <div className="bg-void-black/90 border border-ember-gold/25 rounded-xl py-3.5 px-3 flex items-center justify-center shadow-inner">
                      <span className="font-mono text-lg sm:text-2xl font-bold text-ember-gold tracking-[0.16em] sm:tracking-[0.22em] select-all">
                        {hostAutoCode || 'GENERATING...'}
                      </span>
                    </div>
                  </div>

                  {/* Visibility Segmented Toggle */}
                  <div className="flex flex-col gap-2">
                    <span className="font-label-caps text-[10px] sm:text-[11px] text-on-surface-variant tracking-wider uppercase">Realm Visibility</span>
                    <div role="group" aria-label="Realm visibility" className="relative grid grid-cols-2 bg-void-black/75 p-1 rounded-xl border border-outline/25">
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg border border-ember-gold/40 bg-ember-gold/20 shadow-xs transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          hostIsPublic ? 'translate-x-0' : 'translate-x-full'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setHostIsPublic(true)}
                        aria-pressed={hostIsPublic}
                        className={`relative z-10 min-h-9 py-1.5 px-3 rounded-lg text-xs font-label-caps tracking-wider transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                          hostIsPublic ? 'text-ember-gold font-bold' : 'text-on-surface-variant hover:text-pure-snow'
                        }`}
                      >
                        <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Public</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setHostIsPublic(false)}
                        aria-pressed={!hostIsPublic}
                        className={`relative z-10 min-h-9 py-1.5 px-3 rounded-lg text-xs font-label-caps tracking-wider transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                          !hostIsPublic ? 'text-ember-gold font-bold' : 'text-on-surface-variant hover:text-pure-snow'
                        }`}
                      >
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Private</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-on-surface-variant/75 text-center">
                      {hostIsPublic
                        ? 'Listed in Open Battles and available for Quick Match.'
                        : 'Joinable only via invite link or realm code.'}
                    </p>
                  </div>

                  {/* Create Button */}
                  <button
                    type="button"
                    onClick={handleHostRealm}
                    disabled={isHosting}
                    className="w-full py-3 bg-gradient-to-r from-ice-light/90 via-sky-300 to-ember-gold/90 hover:brightness-110 text-void-black rye-font tracking-widest rounded-xl text-sm font-bold shadow-[0_0_24px_rgba(137,206,255,0.2)] cursor-pointer transition-all active:scale-[0.99] disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {isHosting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    <span>{isHosting ? 'CREATING REALM...' : 'CREATE REALM'}</span>
                  </button>
                </div>
              )}

              {/* Join Realm Dialog */}
              {mpPanel === 'join' && (
                <div className="w-full max-w-sm sm:max-w-md my-auto glass-obsidian border border-magma-core/35 rounded-2xl p-5 sm:p-6 flex flex-col gap-5 shadow-[0_24px_80px_rgba(0,0,0,0.65),0_0_40px_rgba(239,68,68,0.08)] modal-pop-in relative overflow-hidden">
                  <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-magma-core/70 to-transparent" />
                  {/* Header */}
                  <div className="flex items-start justify-between gap-3 border-b border-outline/15 pb-3.5">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-magma-core/30 bg-magma-core/10 text-magma-core">
                        <Lock className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <h3 id="join-realm-title" className="almendra-font text-lg sm:text-xl text-pure-snow tracking-wide font-bold leading-tight">
                          Join Realm
                        </h3>
                        <p className="text-[11px] text-on-surface-variant/80">Enter a realm code or pick an open battle</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMpPanel(null)}
                      className="min-h-9 min-w-9 rounded-lg text-on-surface-variant hover:text-pure-snow hover:bg-white/10 transition-colors cursor-pointer flex items-center justify-center shrink-0"
                      aria-label="Close join realm dialog"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Input with Paste Action */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="font-label-caps text-[10px] sm:text-[11px] text-on-surface-variant tracking-wider uppercase">Realm Code</span>
                      <button
                        type="button"
                        onClick={handlePasteCode}
                        className="inline-flex items-center gap-1 rounded-md border border-ember-gold/25 bg-ember-gold/10 px-2.5 py-1 text-[10px] font-label-caps text-ember-gold hover:bg-ember-gold/20 hover:border-ember-gold/45 transition-colors cursor-pointer"
                        title="Paste from clipboard"
                      >
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        <span>Paste</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      maxLength={15}
                      value={roomCode}
                      onChange={handleRoomCodeChange}
                      placeholder="FROST-K7M4-Q9PX"
                      className={`w-full bg-void-black/90 border text-center text-lg sm:text-xl tracking-[0.14em] sm:tracking-[0.2em] py-3 px-3 rounded-xl font-mono font-bold text-ember-gold outline-hidden uppercase shadow-inner placeholder:text-on-surface-variant/25 transition-colors ${
                        isValidRoomCode(roomCode)
                          ? 'border-emerald-400/60 focus:border-emerald-400'
                          : 'border-outline/25 focus:border-ember-gold/70'
                      }`}
                      onKeyDown={(e) => { if (e.key === 'Enter' && isValidRoomCode(roomCode)) handleJoinSpecificRoom(roomCode); }}
                      autoComplete="off"
                      spellCheck="false"
                      autoFocus
                      aria-label="Realm code"
                    />
                  </div>

                  {/* Join Button */}
                  <button
                    type="button"
                    onClick={() => handleJoinSpecificRoom(roomCode)}
                    disabled={!isValidRoomCode(roomCode)}
                    className={`w-full py-3 transition-all rye-font tracking-widest rounded-xl text-sm font-bold cursor-pointer ${isValidRoomCode(roomCode)
                      ? 'bg-gradient-to-r from-ember-gold via-amber-500 to-magma-core text-void-black shadow-[0_0_24px_rgba(245,158,11,0.3)] hover:brightness-110 active:scale-[0.99]'
                      : 'bg-void-black/60 border border-outline/20 text-on-surface-variant/40 cursor-not-allowed'
                      }`}
                  >
                    JOIN REALM
                  </button>

                  {/* Active Public Realms List */}
                  {openRooms.length > 0 && (
                    <div className="pt-3.5 border-t border-outline/15 flex flex-col gap-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Radio className="h-3.5 w-3.5 text-emerald-400 animate-pulse" aria-hidden="true" />
                          <span className="font-label-caps text-[11px] tracking-wider text-pure-snow font-bold">
                            Open Battles ({openRooms.length})
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-col gap-2 max-h-40 overflow-y-auto pr-1">
                        {openRooms.map((r) => (
                          <div
                            key={r.id}
                            className="flex items-center justify-between p-2.5 rounded-xl border border-outline/20 bg-void-black/70 hover:border-ember-gold/45 transition-all gap-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                                r.hostFaction === 'snow'
                                  ? 'border-ice-light/30 bg-ice-light/10 text-ice-light'
                                  : r.hostFaction === 'ash'
                                    ? 'border-magma-core/30 bg-magma-core/10 text-magma-core'
                                    : 'border-ember-gold/30 bg-ember-gold/10 text-ember-gold'
                              }`}>
                                {r.hostFaction === 'snow' ? (
                                  <Snowflake className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : r.hostFaction === 'ash' ? (
                                  <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                  <Swords className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                              </span>
                              <div className="min-w-0">
                                <div className="font-mono text-xs font-bold text-pure-snow tracking-wider truncate">{r.id}</div>
                                <div className="text-[10px] text-on-surface-variant">{formatTimeAgo(r.createdAt)}</div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleJoinSpecificRoom(r.id)}
                              className="min-h-8 px-3 py-1 bg-ember-gold/15 hover:bg-ember-gold/30 border border-ember-gold/40 text-ember-gold font-bold text-[10px] tracking-wider rounded-lg transition-all active:scale-95 cursor-pointer font-label-caps shrink-0"
                            >
                              JOIN
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

        </div>
      


  );
}

export default React.memo(MultiplayerModal);
