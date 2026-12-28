// SECTION: IMPORTS
import React, { useState, useEffect } from 'react';
import { ScrollText } from "lucide-react";
import { BookOpen } from "lucide-react";
import { Settings } from "lucide-react";
import { hasUnreadPatchNotes } from '../../services/patchTracking.js';

// SECTION: COMPONENT
function LobbyFooter({
  footerLinksRef,
  handleNavigate,
  onWarm
}) {
  const [unreadNotes, setUnreadNotes] = useState(() => hasUnreadPatchNotes());

  useEffect(() => {
    const onPatchViewed = () => setUnreadNotes(false);
    window.addEventListener('mt_patch_viewed', onPatchViewed);
    return () => window.removeEventListener('mt_patch_viewed', onPatchViewed);
  }, []);

  return (
    <footer className="relative z-10 w-full flex flex-col items-center px-4 sm:px-8 pt-6 pb-[calc(0.95rem+env(safe-area-inset-bottom,0px))] sm:pb-6 gap-2.5 sm:gap-3.5 font-label-caps bg-gradient-to-t from-void-black/65 via-void-black/25 to-transparent">
      <div aria-hidden="true" className="h-px w-full max-w-md bg-gradient-to-r from-transparent via-white/30 to-transparent" />
      <nav ref={footerLinksRef} aria-label="Game resources" className="flex flex-wrap justify-center gap-1.5 sm:gap-3 items-center">
        <a
          href="/notes"
          className="relative inline-flex min-h-9 items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] sm:text-xs font-semibold tracking-[0.2em] uppercase text-pure-snow/90 hover:text-ember-gold hover:bg-white/[0.06] transition-colors duration-200"
          style={{ textShadow: '0 1px 4px rgba(0,0,0,0.95)' }}
          onClick={(e) => { e.preventDefault(); handleNavigate('NOTES'); }}
          onMouseEnter={() => onWarm?.('NOTES')}
        >
          <ScrollText className="h-4 w-4 text-ember-gold" aria-hidden="true" />
          <span>Patch Notes</span>
          {unreadNotes && (
            <span
              className="absolute top-1 right-1 flex h-2 w-2"
              title="New update available"
            >
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500" />
            </span>
          )}
        </a>
        <a
          href="/rules"
          className="inline-flex min-h-9 items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] sm:text-xs font-semibold tracking-[0.2em] uppercase text-pure-snow/90 hover:text-ice-light hover:bg-white/[0.06] transition-colors duration-200"
          style={{ textShadow: '0 1px 4px rgba(0,0,0,0.95)' }}
          onClick={(e) => { e.preventDefault(); handleNavigate('GUIDE'); }}
          onMouseEnter={() => onWarm?.('GUIDE')}
        >
          <BookOpen className="h-4 w-4 text-ice-light" aria-hidden="true" />
          <span>Rulebook</span>
        </a>
        <button
          className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] sm:text-xs font-semibold tracking-[0.2em] uppercase text-pure-snow/90 hover:text-pure-snow hover:bg-white/[0.06] transition-colors duration-200"
          style={{ textShadow: '0 1px 4px rgba(0,0,0,0.95)' }}
          onClick={() => handleNavigate('SETTINGS')}
          onMouseEnter={() => onWarm?.('SETTINGS')}
        >
          <Settings className="h-4 w-4 text-slate-200" aria-hidden="true" />
          <span>Settings</span>
        </button>
      </nav>
      <div
        className="text-[10px] sm:text-[11px] font-medium tracking-[0.2em] uppercase text-slate-200/80"
        style={{ textShadow: '0 1px 4px rgba(0,0,0,0.95)' }}
      >
        © 2025–2026 Mythic Territories
      </div>
    </footer>
  );
}

export default React.memo(LobbyFooter);