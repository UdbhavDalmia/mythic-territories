import { formatLabel } from '../../services/localSaves.js';
// SECTION: IMPORTS
import React, { useEffect, useRef, useState } from 'react';
import { Bot, Swords, Users } from "lucide-react";
import { formatRelativeTime } from '../../services/localSaves.js';

// SECTION: HELPERS
function capitalize(value) {
  if (!value) return '';
  return value.charAt(0).toUpperCase() + value.slice(1);
}

// SECTION: COMPONENT
function RecoverableSessionBanner({
  recoverableSession,
  handleResumeSession,
  handleAbandonSession,
  localSaves = [],
  onResumeLocalSave,
  onDiscardLocalSave,
  onOpenSavedGames,
  onDiscardStateChange
}) {
  const latestLocal = localSaves?.[0] || null;
  const [abandoning, setAbandoning] = useState(false);
  const [discardingId, setDiscardingId] = useState(null);
  const abandonTimerRef = useRef(null);
  const discardTimerRef = useRef(null);

  useEffect(() => () => {
    if (abandonTimerRef.current) clearTimeout(abandonTimerRef.current);
    if (discardTimerRef.current) clearTimeout(discardTimerRef.current);
  }, []);

  if (!recoverableSession && !latestLocal) return null;
  const isDiscardingLatest = Boolean(latestLocal && discardingId === latestLocal.id);
  const triggerAbandon = () => {
    if (abandoning) return;
    setAbandoning(true);
    abandonTimerRef.current = setTimeout(() => {
      setAbandoning(false);
      handleAbandonSession?.();
    }, 280);
  };
  const triggerDiscard = (id) => {
    if (discardingId === id) return;
    setDiscardingId(id);
    if (localSaves.length === 1) onDiscardStateChange?.(true);
    discardTimerRef.current = setTimeout(() => {
      setDiscardingId(null);
      onDiscardStateChange?.(false);
      onDiscardLocalSave?.(id);
    }, 280);
  };

  return (
    <div className="w-full max-w-xl mx-auto mb-6 flex flex-col gap-2.5 z-20">
      {recoverableSession && (
        <div
          className={`w-full px-4 border-t border-b border-ember-gold/35 bg-void-black/55 backdrop-blur-sm flex flex-col sm:flex-row items-center justify-between gap-3 overflow-hidden transition-[opacity,transform,max-height,padding,border-width] duration-[280ms] ease-[cubic-bezier(0.4,0,0.2,1)] ${
            abandoning
              ? 'opacity-0 -translate-y-2 max-h-0 py-0 border-t-0 border-b-0 pointer-events-none'
              : 'opacity-100 translate-y-0 max-h-40 py-3 animate-fade-in'
          }`}
        >
          <div className="flex items-center gap-3 text-left">
            <Swords className="h-5 w-5 text-ember-gold shrink-0 animate-pulse drop-shadow-[0_0_12px_rgba(245,158,11,0.5)]" aria-hidden="true" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-label-caps text-[10px] text-ember-gold font-bold tracking-[0.24em] uppercase">
                  Active Realm
                </span>
                <span className="font-mono text-[11px] font-semibold text-pure-snow tracking-wider">
                  {recoverableSession.roomId}
                </span>
              </div>
              <p className="text-[11px] text-on-surface-variant/90 mt-0.5">
                Ongoing battle as <strong className={recoverableSession.team === 'snow' ? 'text-ice-light' : 'text-magma-core'}>{recoverableSession.team === 'snow' ? 'Frost' : 'Ash'}</strong>. Reconnect to resume command.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={handleResumeSession}
              className="flex-1 sm:flex-none rounded-full px-5 py-2 bg-ember-gold hover:bg-amber-400 text-void-black font-bold text-[10px] tracking-[0.22em] uppercase shadow-[0_0_20px_rgba(245,158,11,0.35)] active:scale-95 transition-all font-label-caps cursor-pointer"
            >
              Rejoin
            </button>
            <button
              type="button"
              onClick={triggerAbandon}
              disabled={abandoning}
              className="px-3 py-2 text-on-surface-variant hover:text-rose-400 text-[10px] tracking-[0.2em] uppercase transition-colors font-label-caps cursor-pointer disabled:pointer-events-none"
              title="Abandon match"
            >
              Abandon
            </button>
          </div>
        </div>
      )}

      {latestLocal && (
        <div
          className={`w-full px-4 border-t border-b border-outline/30 bg-void-black/50 backdrop-blur-sm flex flex-col sm:flex-row items-center justify-between gap-3 overflow-hidden transition-[opacity,transform,max-height,padding,border-width] duration-[280ms] ease-[cubic-bezier(0.4,0,0.2,1)] ${
            isDiscardingLatest
              ? 'opacity-0 -translate-y-2 max-h-0 py-0 border-t-0 border-b-0 pointer-events-none'
              : 'opacity-100 translate-y-0 max-h-40 py-3 animate-fade-in'
          }`}
        >
          <div className="flex items-center gap-3 text-left">
            {latestLocal.mode === 'ai' ? (
              <Bot className="h-5 w-5 text-ember-gold shrink-0 drop-shadow-[0_0_10px_rgba(245,158,11,0.4)]" aria-hidden="true" />
            ) : (
              <Users className="h-5 w-5 text-ice-light shrink-0 drop-shadow-[0_0_10px_rgba(165,243,252,0.4)]" aria-hidden="true" />
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-label-caps text-[10px] text-pure-snow font-bold tracking-[0.22em] uppercase">
                  {latestLocal.mode === 'ai'
                    ? `Ancient Trials · ${capitalize(latestLocal.aiLevel || 'normal')}`
                    : 'Pass & Play'}
                </span>
                <span className="font-mono text-[10px] text-on-surface-variant/75">
                  {formatRelativeTime(latestLocal.updatedAt)}
                </span>
              </div>
              <p className="text-[11px] text-on-surface-variant/90 mt-0.5">
                {formatLabel(latestLocal.battleFormat)} · Turn {latestLocal.turnCount || 1} · Frost {latestLocal.snowAlive ?? '–'} vs Ash {latestLocal.ashAlive ?? '–'} ·{' '}
                <strong className={latestLocal.currentTurn === 'ash' ? 'text-magma-core' : 'text-ice-light'}>
                  {latestLocal.currentTurn === 'ash' ? 'Ash' : 'Frost'}
                </strong>{' '}
                to move
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => onResumeLocalSave?.(latestLocal)}
              className="flex-1 sm:flex-none rounded-full px-5 py-2 bg-ember-gold hover:bg-amber-400 text-void-black font-bold text-[10px] tracking-[0.22em] uppercase shadow-[0_0_18px_rgba(245,158,11,0.3)] active:scale-95 transition-all font-label-caps cursor-pointer"
            >
              Resume
            </button>
            {localSaves.length > 1 && (
              <button
                type="button"
                onClick={onOpenSavedGames}
                className="px-2.5 py-2 text-on-surface-variant hover:text-ember-gold text-[10px] tracking-[0.18em] uppercase transition-colors font-label-caps cursor-pointer"
                title="View all saved battles"
              >
                All ({localSaves.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => triggerDiscard(latestLocal.id)}
              disabled={isDiscardingLatest}
              className="px-2.5 py-2 text-on-surface-variant hover:text-rose-400 text-[10px] tracking-[0.18em] uppercase transition-colors font-label-caps cursor-pointer disabled:pointer-events-none"
              title="Discard saved battle"
            >
              Discard
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default React.memo(RecoverableSessionBanner);