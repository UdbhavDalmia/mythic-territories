// SECTION: IMPORTS
import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as C from '@shared/constants.js';
import useDialogFocus from '../hooks/useDialogFocus.js';

// SECTION: COMPONENT
function AscensionModal({ gameState, sendAction, isLocal = true, myTeam = null }) {
  const dialogRef = useRef(null);
  const exitTimerRef = useRef(null);
  const pending = gameState?.pendingAscension;

  const isPending = Boolean(pending);
  const [exiting, setExiting] = useState(false);
  const [entered, setEntered] = useState(false);

  useDialogFocus(isPending, dialogRef);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      if (isPending) {
        setEntered(true);
      } else {
        setEntered(false);
        setExiting(false);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [isPending]);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    };
  }, []);

  const triggerExit = useCallback((onDone) => {
    if (exiting) return;
    setExiting(true);
    exitTimerRef.current = setTimeout(() => {
      setExiting(false);
      onDone();
    }, 200);
  }, [exiting]);

  if (!pending) return null;

  const unitChoices = C.ASCENSION_CHOICES[pending.sacrificedPieceKey];
  const choices = unitChoices ? [unitChoices.A, unitChoices.B].filter(Boolean) : [];
  const headerTitle = unitChoices?.unitName || pending.sacrificedPieceKey;
  const isSnow = pending.team === 'snow';
  const canChoose = isLocal || !myTeam || pending.team === myTeam;
  const isShown = entered && !exiting;

  const accentText = isSnow ? 'text-ice-light' : 'text-magma-core';
  const accentBtn = isSnow
    ? 'border-sky-300/40 text-ice-light hover:bg-sky-400/15 hover:border-sky-300/75'
    : 'border-orange-400/40 text-magma-core hover:bg-orange-500/15 hover:border-orange-400/75';
  const backdropGlow = isSnow
    ? 'radial-gradient(ellipse 70% 60% at 50% 42%, rgba(30, 80, 130, 0.55) 0%, rgba(7, 13, 24, 0.92) 72%)'
    : 'radial-gradient(ellipse 70% 60% at 50% 42%, rgba(135, 42, 24, 0.55) 0%, rgba(14, 9, 9, 0.92) 72%)';

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ascension-title"
      tabIndex={-1}
      className={`fixed inset-0 z-[var(--z-modal)] flex items-center justify-center overflow-y-auto p-4 sm:p-6 backdrop-blur-md transition-opacity duration-200 ${
        isShown ? 'opacity-100' : 'opacity-0'
      }`}
      style={{ background: backdropGlow }}
    >
      <div
        className={`w-full max-w-lg my-auto flex flex-col gap-5 sm:gap-6 transition-all duration-200 ease-out ${
          isShown ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-3 scale-[0.97] opacity-0'
        }`}
      >
        {/* Open Header */}
        <header className="text-center space-y-1">
          <p className="font-label-caps text-[10px] tracking-[0.26em] text-ember-gold/90 uppercase font-bold">
            Primal Ascension
          </p>
          <h2 id="ascension-title" className="font-almendra text-2xl sm:text-3xl text-pure-snow font-bold tracking-wide leading-tight">
            {headerTitle.toUpperCase()}
          </h2>
          {!canChoose && (
            <p className="text-xs text-pure-snow/60 pt-1">
              Opponent is choosing their Ascension path…
            </p>
          )}
        </header>

        {/* Open Two-Column Path List (no inner cards) */}
        <div
          className={`grid grid-cols-1 ${
            choices.length > 1 ? 'sm:grid-cols-2 sm:divide-x sm:divide-white/10' : ''
          } border-y border-white/10`}
        >
          {choices.map((choice, index) => {
            const descText = choice.passive || (choice.team && choice.team[pending.team]) || '';
            const pathName = choice.name;
            const pathKey = index === 0 ? 'PathA' : 'PathB';
            return (
              <div
                key={pathKey}
                className="py-4 sm:py-5 sm:px-5 first:sm:pl-1 last:sm:pr-1 flex flex-col justify-between gap-4 border-b last:border-b-0 sm:border-b-0 border-white/10"
              >
                <div className="space-y-1.5 text-center sm:text-left">
                  <h3 className={`font-almendra text-lg sm:text-xl font-bold leading-snug ${accentText}`}>
                    {pathName}
                  </h3>
                  <p className="text-xs leading-relaxed text-pure-snow/75">
                    {descText}
                  </p>
                </div>
                {canChoose && (
                  <button
                    type="button"
                    disabled={exiting}
                    onClick={() => triggerExit(() => sendAction('ASCENSION_CHOICE', { choice: pathKey }))}
                    className={`w-full py-2 px-3 rounded-full border bg-transparent text-[11px] font-label-caps tracking-[0.16em] uppercase font-bold transition-all cursor-pointer disabled:opacity-50 ${accentBtn}`}
                  >
                    Choose
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Minimal Cancel Footer */}
        {canChoose && (
          <div className="flex justify-center">
            <button
              type="button"
              disabled={exiting}
              onClick={() => triggerExit(() => sendAction('CANCEL_ASCENSION', {}))}
              className="text-[11px] font-label-caps tracking-[0.22em] uppercase text-pure-snow/55 hover:text-pure-snow transition-colors cursor-pointer py-1 px-3 disabled:opacity-50"
            >
              Cancel Ascension
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default React.memo(AscensionModal);
