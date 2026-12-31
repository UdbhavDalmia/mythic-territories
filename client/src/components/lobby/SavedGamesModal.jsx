import { formatLabel } from '../../services/localSaves.js';
// SECTION: IMPORTS
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Bot, Play, Trash2, Users } from 'lucide-react';
import useDialogFocus from '../../hooks/useDialogFocus.js';
import { formatRelativeTime, SAVE_LIMIT_DISCLAIMER } from '../../services/localSaves.js';

// SECTION: HELPERS
function capitalize(value) {
  if (!value) return '';
  return value.charAt(0).toUpperCase() + value.slice(1);
}

// SECTION: COMPONENT
function SavedGamesModal({
  open,
  saves = [],
  onClose,
  onResume,
  onDelete
}) {
  const overlayRef = useRef(null);
  const exitTimerRef = useRef(null);
  const exitingRef = useRef(false);
  const deleteTimersRef = useRef(new Map());
  const [entered, setEntered] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [deletingIds, setDeletingIds] = useState(() => new Set());
  useDialogFocus(open && !exiting, overlayRef);

  const handleDeleteRow = useCallback((id) => {
    setDeletingIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    if (deleteTimersRef.current.has(id)) return;
    const t = setTimeout(() => {
      deleteTimersRef.current.delete(id);
      setDeletingIds((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      onDelete?.(id);
    }, 280);
    deleteTimersRef.current.set(id, t);
  }, [onDelete]);

  useEffect(() => {
    const timers = deleteTimersRef.current;
    return () => {
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
    };
  }, []);

  const triggerExit = useCallback((cb) => {
    if (exitingRef.current) return;
    exitingRef.current = true;
    setExiting(true);
    exitTimerRef.current = setTimeout(() => {
      exitTimerRef.current = null;
      exitingRef.current = false;
      setExiting(false);
      setEntered(false);
      cb?.();
    }, 340);
  }, []);

  useEffect(() => {
    if (!open) {
      exitingRef.current = false;
      return undefined;
    }
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setEntered(true));
    });
    const handleKey = (e) => {
      if (e.key === 'Escape') triggerExit(onClose);
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
      window.removeEventListener('keydown', handleKey);
      if (exitTimerRef.current) {
        clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      exitingRef.current = false;
    };
  }, [open, onClose, triggerExit]);

  if (!open) return null;
  const isShown = entered && !exiting;

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="saved-games-title"
      tabIndex={-1}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-void-black/92 backdrop-blur-md transition-opacity ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isShown ? 'opacity-100 duration-[360ms]' : 'opacity-0 duration-[320ms]'
      }`}
      onClick={(e) => {
        if (e.target === overlayRef.current) triggerExit(onClose);
      }}
    >
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute -inset-[25%]"
          style={{
            background:
              'radial-gradient(ellipse 46% 52% at 24% 46%, rgba(56,189,248,0.12) 0%, transparent 70%), radial-gradient(ellipse 42% 48% at 50% 42%, rgba(245,158,11,0.09) 0%, transparent 68%), radial-gradient(ellipse 46% 52% at 76% 52%, rgba(249,115,22,0.11) 0%, transparent 70%)'
          }}
        />
      </div>

      <div className="relative z-10 w-full max-w-2xl mx-auto px-5 py-6 sm:px-10 flex flex-col">
        <div
          className={`text-center mb-6 sm:mb-8 transition-[opacity,transform] ${
            isShown
              ? 'translate-y-0 opacity-100 duration-[340ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
              : exiting
                ? 'translate-y-2 opacity-0 duration-[260ms] delay-[40ms] ease-[cubic-bezier(0.4,0,0.2,1)]'
                : 'translate-y-3.5 opacity-0 duration-0'
          }`}
        >
          <p className="font-label-caps text-[10px] tracking-[0.34em] text-ember-gold/80 uppercase">
            Local Chronicles
          </p>
          <h2
            id="saved-games-title"
            className="almendra-font mt-1 text-3xl sm:text-5xl text-pure-snow tracking-[0.14em] uppercase font-bold"
          >
            Saved Battles
          </h2>
          <p className="font-body-md mt-1 text-xs sm:text-sm text-on-surface-variant/75">
            Resume an ongoing match stored on this device.
          </p>
        </div>

        <div
          className={`transition-[opacity,transform] ${
            isShown
              ? 'translate-y-0 opacity-100 duration-[380ms] delay-[50ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
              : exiting
                ? 'translate-y-2.5 opacity-0 duration-[260ms] delay-[20ms] ease-[cubic-bezier(0.4,0,0.2,1)]'
                : 'translate-y-4 opacity-0 duration-0'
          }`}
        >
        {saves.length === 0 ? (
          <div className="py-10 border-t border-b border-outline/20 text-center">
            <p className="font-body-md text-sm text-on-surface-variant/80">
              No active saved battles on this device.
            </p>
          </div>
        ) : (
          <div className="border-t border-b border-outline/20 divide-y divide-outline/20 max-h-[55vh] overflow-y-auto">
            {saves.map((save) => {
              const isAi = save.mode === 'ai';
              const Icon = isAi ? Bot : Users;
              const sideLabel = save.playerTeam === 'ash' ? 'Ash' : 'Frost';
              const turnLabel = save.currentTurn === 'ash' ? 'Ash' : 'Frost';
              const title = isAi
                ? `Ancient Trials · ${capitalize(save.aiLevel || 'normal')}`
                : 'Pass & Play';

              const isDeleting = deletingIds.has(save.id);

              return (
                <div
                  key={save.id}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-white/[0.02] px-1 overflow-hidden transition-[opacity,transform,max-height,padding] duration-[280ms] ease-[cubic-bezier(0.4,0,0.2,1)] ${
                    isDeleting
                      ? 'opacity-0 -translate-x-5 max-h-0 py-0 pointer-events-none'
                      : 'opacity-100 translate-x-0 max-h-40 py-4 sm:py-5'
                  }`}
                >
                  <div className="flex items-start sm:items-center gap-3.5 min-w-0 text-left">
                    <Icon
                      className={`h-5 w-5 shrink-0 mt-0.5 sm:mt-0 ${isAi ? 'text-ember-gold' : 'text-ice-light'}`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <span className="font-label-caps text-xs sm:text-sm text-pure-snow font-bold tracking-[0.2em] uppercase">
                          {formatLabel(save.battleFormat)} · {title}
                        </span>
                        <span className="font-mono text-[10px] text-on-surface-variant/75">
                          {formatRelativeTime(save.updatedAt)}
                        </span>
                      </div>
                      <p className="text-[11px] sm:text-xs text-on-surface-variant/85 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>Turn {save.turnCount || 1}</span>
                        <span aria-hidden="true" className="text-outline/40">·</span>
                        <span>
                          <strong className={save.currentTurn === 'ash' ? 'text-magma-core' : 'text-ice-light'}>
                            {turnLabel}
                          </strong>{' '}
                          to move
                        </span>
                        <span aria-hidden="true" className="text-outline/40">·</span>
                        <span>
                          Frost {save.snowAlive ?? '–'} vs Ash {save.ashAlive ?? '–'}
                        </span>
                        {isAi && (
                          <>
                            <span aria-hidden="true" className="text-outline/40">·</span>
                            <span>You: {sideLabel}</span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => triggerExit(() => onResume?.(save))}
                      className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-full px-5 py-2 bg-ember-gold hover:bg-amber-400 text-void-black font-bold text-[10px] tracking-[0.22em] uppercase shadow-[0_0_18px_rgba(245,158,11,0.3)] active:scale-95 transition-all font-label-caps cursor-pointer"
                    >
                      <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                      Resume
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteRow(save.id)}
                      disabled={isDeleting}
                      className="inline-flex items-center justify-center rounded-full p-2 text-on-surface-variant/80 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer disabled:pointer-events-none"
                      aria-label={`Delete saved ${formatLabel(save.battleFormat)} · ${title} battle`}
                      title="Delete save"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </div>

        <div
          className={`transition-[opacity,transform] ${
            isShown
              ? 'translate-y-0 opacity-100 duration-[320ms] delay-[95ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
              : exiting
                ? 'translate-y-2 opacity-0 duration-[240ms] delay-0 ease-[cubic-bezier(0.4,0,0.2,1)]'
                : 'translate-y-2.5 opacity-0 duration-0'
          }`}
        >
          <p className="mt-4 text-center font-body-md text-[11px] sm:text-xs text-on-surface-variant/75 leading-relaxed">
            {SAVE_LIMIT_DISCLAIMER}
          </p>

          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={() => triggerExit(onClose)}
              className="inline-flex items-center gap-2 px-4 py-2 text-on-surface-variant hover:text-pure-snow font-label-caps text-[10px] tracking-[0.24em] uppercase transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default React.memo(SavedGamesModal);
