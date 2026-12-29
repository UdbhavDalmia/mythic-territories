import { formatLabel } from '../../services/localSaves.js';
// SECTION: IMPORTS
import React from 'react';
import FactionBanner from '../FactionBanner.jsx';
import { Copy } from "lucide-react";
import { Check } from "lucide-react";
import { Clock } from "lucide-react";
import { ArrowLeft } from "lucide-react";
import { Shield } from "lucide-react";
import { ChevronRight } from "lucide-react";
import { Lock } from "lucide-react";
import { Flame } from "lucide-react";
import { Snowflake } from "lucide-react";
import { Swords } from "lucide-react";
import useDialogFocus from '../../hooks/useDialogFocus.js';

// SECTION: COMPONENT
function FactionSelectionOverlay({
  showFactionSelection,
  factionOverlayRef,
  currentRoomId,
  battleFormat,
  copiedLink,
  handleCopyInviteLink,
  disbandCountdown,
  playersList,
  snowCardRef,
  ashCardRef,
  hoveredFaction,
  setHoveredFaction,
  handleSelectFaction,
  factionBackRef,
  handleCancelFaction,
  currentMode,
  snowBtnState,
  ashBtnState
}) {
  useDialogFocus(showFactionSelection, factionOverlayRef);
  if (!showFactionSelection) return null;

  const isSnowHot = hoveredFaction === 'snow' || snowBtnState.status === 'mine';
  const isAshHot = hoveredFaction === 'ash' || ashBtnState.status === 'mine';

  const snowBtnCls = snowBtnState.status === 'mine'
    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/70 shadow-[0_0_22px_rgba(52,211,153,0.28)] cursor-default'
    : snowBtnState.status === 'occupied'
      ? 'bg-white/[0.03] text-on-surface-variant/40 border border-outline/20 cursor-not-allowed'
      : 'bg-ice-light/15 hover:bg-ice-light text-ice-light hover:text-void-black border border-ice-light/50 hover:border-ice-light hover:shadow-[0_0_26px_rgba(165,243,252,0.45)] cursor-pointer active:scale-[0.98]';

  const ashBtnCls = ashBtnState.status === 'mine'
    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/70 shadow-[0_0_22px_rgba(52,211,153,0.28)] cursor-default'
    : ashBtnState.status === 'occupied'
      ? 'bg-white/[0.03] text-on-surface-variant/40 border border-outline/20 cursor-not-allowed'
      : 'bg-magma-core/15 hover:bg-magma-core text-magma-core hover:text-void-black border border-magma-core/50 hover:border-magma-core hover:shadow-[0_0_26px_rgba(249,115,22,0.45)] cursor-pointer active:scale-[0.98]';

  return (
    <div
      ref={factionOverlayRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="faction-select-title"
      tabIndex={-1}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-y-auto overflow-x-hidden bg-void-black/92 backdrop-blur-md px-5 py-6 sm:px-10 sm:py-8"
      style={{ opacity: 0 }}
    >
      {/* Single seamless full-screen ambient backdrop with smooth sway on hover/selection */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className={`absolute -inset-[25%] transition-opacity duration-500 ease-out ${
            isSnowHot && !isAshHot ? 'opacity-100' : 'opacity-45'
          }`}
          style={{
            background: 'radial-gradient(circle at 28% 48%, rgba(56,189,248,0.24) 0%, rgba(14,165,233,0.08) 34%, transparent 66%)'
          }}
        />
        <div
          className={`absolute -inset-[25%] transition-opacity duration-500 ease-out ${
            isAshHot && !isSnowHot ? 'opacity-100' : 'opacity-45'
          }`}
          style={{
            background: 'radial-gradient(circle at 72% 48%, rgba(249,115,22,0.24) 0%, rgba(239,68,68,0.08) 34%, transparent 66%)'
          }}
        />
      </div>

      <div className="modal-content relative z-10 w-full max-w-5xl flex flex-col items-center justify-center">
        {/* Header */}
        <div className="text-center">
          <div className="flex items-center justify-center gap-2 font-label-caps text-[10px] tracking-[0.34em] text-ember-gold/80 uppercase">
            <Swords className="h-3 w-3" aria-hidden="true" />
            <span>{currentRoomId ? formatLabel(battleFormat) : 'Clash of Realms'}</span>
            <Swords className="h-3 w-3" aria-hidden="true" />
          </div>
          <h2 id="faction-select-title" className="almendra-font mt-1 text-3xl sm:text-5xl text-pure-snow tracking-[0.14em] uppercase font-bold">
            Choose Your Faction
          </h2>
          <p className="font-body-md mt-1 text-xs sm:text-sm text-on-surface-variant/75">
            Command your legion · Conquer elemental territory
          </p>
        </div>

        {/* Open Realm & Status Bar */}
        {currentRoomId && (
          <div className="mt-4 sm:mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-b border-outline/20 py-2.5 px-4 w-full max-w-2xl font-label-caps text-[10px] sm:text-[11px] tracking-[0.2em]">
            <div className="flex items-center gap-2">
              <Shield className="h-3.5 w-3.5 text-ember-gold shrink-0" aria-hidden="true" />
              <span className="text-on-surface-variant uppercase">Realm</span>
              <strong className="font-mono text-xs text-ember-gold tracking-[0.16em] select-all">
                {currentRoomId}
              </strong>
              <button
                type="button"
                className="ml-1 inline-flex items-center gap-1 rounded-full bg-ember-gold/15 hover:bg-ember-gold/30 px-2.5 py-1 text-[9px] text-ember-gold uppercase cursor-pointer transition-colors"
                onClick={() => handleCopyInviteLink(currentRoomId)}
                title="Copy Realm Invite Link"
              >
                {copiedLink ? <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" /> : <Copy className="h-3 w-3" aria-hidden="true" />}
                <span>{copiedLink ? 'Copied' : 'Invite'}</span>
              </button>
            </div>

            <div className="inline-flex items-center gap-2 uppercase">
              <span className={`inline-block h-2 w-2 rounded-full ${playersList.length >= 2 ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-amber-400 animate-pulse'}`} aria-hidden="true" />
              <span className={playersList.length >= 2 ? 'text-emerald-400 font-semibold' : 'text-on-surface-variant flex items-center gap-1.5'}>
                {playersList.length >= 2 ? (
                  '2 Connected'
                ) : (
                  <>
                    <Clock className="h-3 w-3 text-ember-gold/80" aria-hidden="true" />
                    <span>Waiting ({Math.floor(disbandCountdown / 60)}:{(disbandCountdown % 60).toString().padStart(2, '0')})</span>
                  </>
                )}
              </span>
            </div>
          </div>
        )}

        {/* Open 2-column faction split (mobile stacked, desktop side-by-side) */}
        <div className="my-5 sm:my-8 grid grid-cols-1 md:grid-cols-2 w-full divide-y divide-outline/20 md:divide-y-0 md:divide-x md:divide-outline/20">
          {/* FROST */}
          <div
            ref={snowCardRef}
            className={`group relative flex flex-row md:flex-col items-center text-left md:text-center justify-between gap-4 sm:gap-5 px-2 py-5 sm:px-6 md:px-10 md:py-6 transition-opacity duration-300 ${
              snowBtnState.status === 'occupied' ? 'opacity-50 grayscale-[35%]' : 'opacity-100'
            }`}
            style={{ opacity: 0 }}
            onMouseEnter={() => setHoveredFaction('snow')}
            onMouseLeave={() => setHoveredFaction(null)}
          >
            {/* Status Kicker */}
            {snowBtnState.status === 'mine' && (
              <div className="absolute top-3 left-3 md:left-6 flex items-center gap-1 font-label-caps text-[9px] tracking-[0.26em] text-emerald-300 uppercase">
                <Check className="h-3 w-3" aria-hidden="true" />
                <span>Chosen</span>
              </div>
            )}
            {snowBtnState.status === 'occupied' && (
              <div className="absolute top-3 left-3 md:left-6 flex items-center gap-1 font-label-caps text-[9px] tracking-[0.26em] text-on-surface-variant uppercase">
                <Lock className="h-3 w-3 text-magma-core" aria-hidden="true" />
                <span>Occupied</span>
              </div>
            )}

            <div className={`w-24 sm:w-28 md:w-36 h-32 sm:h-36 md:h-48 shrink-0 flex items-center justify-center transition-transform duration-500 ease-out ${hoveredFaction === 'snow' ? 'scale-105 -translate-y-1' : ''}`}>
              <FactionBanner faction="frost" idPrefix="lobby-frost" className="h-full w-auto" />
            </div>

            <div className="flex-1 flex flex-col items-start md:items-center min-w-0">
              <div className="flex items-center gap-2">
                <Snowflake className="h-4 w-4 sm:h-5 sm:w-5 text-ice-light" aria-hidden="true" />
                <h3 className="almendra-font text-xl sm:text-3xl text-ice-light tracking-[0.14em] uppercase font-bold">
                  Frost Domain
                </h3>
              </div>
              <p className="mt-1.5 text-on-surface-variant/80 text-xs sm:text-sm leading-relaxed max-w-xs">
                Absolute order and crystalline control. Freeze enemies, raise glacial walls, and claim eternal winter.
              </p>
              <button
                type="button"
                className={`mt-4 inline-flex min-h-10 min-w-[170px] sm:min-w-[210px] items-center justify-center gap-2 rounded-full px-6 py-2 font-label-caps text-[11px] font-bold tracking-[0.22em] uppercase transition-all duration-300 ${snowBtnCls}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!snowBtnState.disabled) handleSelectFaction('snow');
                }}
                disabled={snowBtnState.disabled}
              >
                {snowBtnState.status === 'mine' && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{snowBtnState.label}</span>
                {snowBtnState.status === 'available' && <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />}
              </button>
            </div>
          </div>

          {/* ASH */}
          <div
            ref={ashCardRef}
            className={`group relative flex flex-row md:flex-col items-center text-left md:text-center justify-between gap-4 sm:gap-5 px-2 py-5 sm:px-6 md:px-10 md:py-6 transition-opacity duration-300 ${
              ashBtnState.status === 'occupied' ? 'opacity-50 grayscale-[35%]' : 'opacity-100'
            }`}
            style={{ opacity: 0 }}
            onMouseEnter={() => setHoveredFaction('ash')}
            onMouseLeave={() => setHoveredFaction(null)}
          >
            {/* Status Kicker */}
            {ashBtnState.status === 'mine' && (
              <div className="absolute top-3 left-3 md:left-auto md:right-6 flex items-center gap-1 font-label-caps text-[9px] tracking-[0.26em] text-emerald-300 uppercase">
                <Check className="h-3 w-3" aria-hidden="true" />
                <span>Chosen</span>
              </div>
            )}
            {ashBtnState.status === 'occupied' && (
              <div className="absolute top-3 left-3 md:left-auto md:right-6 flex items-center gap-1 font-label-caps text-[9px] tracking-[0.26em] text-on-surface-variant uppercase">
                <Lock className="h-3 w-3 text-magma-core" aria-hidden="true" />
                <span>Occupied</span>
              </div>
            )}

            <div className={`w-24 sm:w-28 md:w-36 h-32 sm:h-36 md:h-48 shrink-0 flex items-center justify-center transition-transform duration-500 ease-out ${hoveredFaction === 'ash' ? 'scale-105 -translate-y-1' : ''}`}>
              <FactionBanner faction="ash" idPrefix="lobby-ash" className="h-full w-auto" />
            </div>

            <div className="flex-1 flex flex-col items-start md:items-center min-w-0">
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 sm:h-5 sm:w-5 text-magma-core" aria-hidden="true" />
                <h3 className="almendra-font text-xl sm:text-3xl text-magma-core tracking-[0.14em] uppercase font-bold">
                  Ash Domain
                </h3>
              </div>
              <p className="mt-1.5 text-on-surface-variant/80 text-xs sm:text-sm leading-relaxed max-w-xs">
                Explosive pressure and volcanic power. Shatter enemy lines with lava bursts and scorched earth.
              </p>
              <button
                type="button"
                className={`mt-4 inline-flex min-h-10 min-w-[170px] sm:min-w-[210px] items-center justify-center gap-2 rounded-full px-6 py-2 font-label-caps text-[11px] font-bold tracking-[0.22em] uppercase transition-all duration-300 ${ashBtnCls}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!ashBtnState.disabled) handleSelectFaction('ash');
                }}
                disabled={ashBtnState.disabled}
              >
                {ashBtnState.status === 'mine' && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{ashBtnState.label}</span>
                {ashBtnState.status === 'available' && <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />}
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Action Bar */}
        <div className="modal-footer w-full flex items-center justify-center border-t border-outline/20 pt-4 sm:pt-5">
          <button
            ref={factionBackRef}
            className="min-h-10 px-5 rounded-full text-on-surface-variant hover:text-ember-gold hover:bg-white/[0.04] transition-colors flex items-center justify-center gap-2 group cursor-pointer font-label-caps tracking-[0.24em] text-xs uppercase"
            onClick={handleCancelFaction}
          >
            <ArrowLeft className="h-4 w-4 back-arrow-icon" aria-hidden="true" />
            <span>{currentMode === 'online' ? 'Leave Realm' : 'Return to Modes'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default React.memo(FactionSelectionOverlay);
