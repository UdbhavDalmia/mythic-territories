// SECTION: IMPORTS
import React from 'react';
import { Swords } from "lucide-react";

// SECTION: COMPONENT
function RecoverableSessionBanner({
  recoverableSession,
  handleResumeSession,
  handleAbandonSession
}) {
  if (!recoverableSession) return null;

  return (
    <div className="w-full max-w-xl mx-auto mb-6 py-3 px-4 border-t border-b border-ember-gold/35 bg-void-black/55 backdrop-blur-sm flex flex-col sm:flex-row items-center justify-between gap-3 animate-fade-in z-20">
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
          onClick={handleAbandonSession}
          className="px-3 py-2 text-on-surface-variant hover:text-rose-400 text-[10px] tracking-[0.2em] uppercase transition-colors font-label-caps cursor-pointer"
          title="Abandon match"
        >
          Abandon
        </button>
      </div>
    </div>
  );
}

export default React.memo(RecoverableSessionBanner);