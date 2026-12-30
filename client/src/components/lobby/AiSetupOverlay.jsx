import { resolveBudget } from '@shared/ai/levels.js';
import BattleFormatSelector from './BattleFormatSelector.jsx';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Crosshair, Flame, Play, Shield, Snowflake, Swords } from 'lucide-react';
import useDialogFocus from '../../hooks/useDialogFocus.js';

const AI_CONFIG_STORAGE_KEY = 'mythic_territories_ai_config';
const AI_LEVELS = [
  { id: 'easy', label: 'Easy' },
  { id: 'normal', label: 'Normal' },
  { id: 'hard', label: 'Hard' }
];
const AI_STYLES = [
  { id: 'balanced', label: 'Balanced', meta: 'All-round', Icon: Swords },
  { id: 'aggressor', label: 'Aggressor', meta: 'Leader rush', Icon: Crosshair },
  { id: 'turtle', label: 'Turtle', meta: 'Defensive', Icon: Shield }
];

function loadSavedAiSetup() {
  try {
    const raw = typeof window !== 'undefined' && window.localStorage?.getItem(AI_CONFIG_STORAGE_KEY);
    if (!raw) return { side: 'snow', level: 'normal', personality: 'balanced' };
    const parsed = JSON.parse(raw);
    const side = parsed?.side === 'ash' ? 'ash' : 'snow';
    const level = AI_LEVELS.some((l) => l.id === parsed?.level) ? parsed.level : 'normal';
    const personality = AI_STYLES.some((s) => s.id === parsed?.personality) ? parsed.personality : 'balanced';
    return { side, level, personality };
  } catch {
    return { side: 'snow', level: 'normal', personality: 'balanced' };
  }
}

function saveAiSetup(cfg) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(AI_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
    }
  } catch {
    // Ignore storage quota/privacy errors
  }
}

export default function AiSetupOverlay({ kind = 'rematch', battleFormat = 'classic9', visible, onBack, onStart, backLabel = 'Back to Modes' }) {
  const overlayRef = useRef(null);
  const exitTimerRef = useRef(null);
  const [setup, setSetup] = useState(() => loadSavedAiSetup());
  const [format, setFormat] = useState('quick');
  const welcome = kind === 'welcome';
  const local = kind === 'local';
  const chooseFormat = local || kind === 'solo';
  const startBattle = () => {
    if (welcome) onStart({ format: 'quick', side: 'snow', level: 'easy', personality: 'balanced' });
    else if (chooseFormat) onStart({ ...setup, format });
    else onStart(setup);
  };
  const [entered, setEntered] = useState(false);
  const [exiting, setExiting] = useState(false);
  useDialogFocus(visible && !exiting, overlayRef);

  const triggerExit = useCallback((cb) => {
    if (exitTimerRef.current !== null) return;
    setExiting(true);
    exitTimerRef.current = setTimeout(() => {
      exitTimerRef.current = null;
      setExiting(false);
      setEntered(false);
      cb?.();
    }, 320);
  }, []);

  // Parent rerenders replace onBack while the exit animation is running.
  // Only hiding or unmounting this dialog should cancel the pending launch.
  useEffect(() => () => {
    clearTimeout(exitTimerRef.current);
    exitTimerRef.current = null;
  }, [visible]);

  useEffect(() => {
    if (!visible) return undefined;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setEntered(true));
    });
    const handleKey = (e) => {
      if (e.key === 'Escape') triggerExit(onBack);
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
      window.removeEventListener('keydown', handleKey);
    };
  }, [visible, onBack, triggerExit]);

  if (!visible) return null;

  const updateSetup = (patch) => {
    setSetup((prev) => {
      const next = { ...prev, ...patch };
      saveAiSetup(next);
      return next;
    });
  };

  const isSnow = setup.side === 'snow';
  const levelIdx = Math.max(0, AI_LEVELS.findIndex((l) => l.id === setup.level));
  const styleIdx = Math.max(0, AI_STYLES.findIndex((s) => s.id === setup.personality));
  const isShown = entered && !exiting;

  return (
    <div
      ref={overlayRef}
      id="lobbyAiSetupOverlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lobby-ai-setup-title"
      tabIndex={-1}
      className={`fixed inset-0 z-50 flex flex-col overflow-y-auto overflow-x-hidden bg-void-black/92 backdrop-blur-md transition-opacity ease-out ${
        isShown ? 'opacity-100 duration-[420ms]' : 'opacity-0 duration-[300ms]'
      }`}
    >
      {/* Seamless full-screen ambient backdrop with smooth sway on faction change (zero hard seam lines) */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className={`absolute -inset-[25%] transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isSnow
              ? 'translate-x-[6%] translate-y-[-2%] scale-105 opacity-100'
              : '-translate-x-[10%] translate-y-[4%] scale-95 opacity-35'
          }`}
          style={{
            background:
              'radial-gradient(circle at 28% 44%, rgba(56,189,248,0.26) 0%, rgba(14,165,233,0.08) 32%, transparent 62%)'
          }}
        />
        <div
          className={`absolute -inset-[25%] transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            !isSnow
              ? '-translate-x-[6%] translate-y-[-2%] scale-105 opacity-100'
              : 'translate-x-[10%] translate-y-[4%] scale-95 opacity-35'
          }`}
          style={{
            background:
              'radial-gradient(circle at 72% 44%, rgba(249,115,22,0.28) 0%, rgba(239,68,68,0.08) 32%, transparent 62%)'
          }}
        />
      </div>

      {/* Open, borderless full-canvas layout (compact on mobile, airy on desktop) */}
      <div className="relative z-10 mx-auto flex min-h-full w-full max-w-4xl flex-col justify-between px-5 py-5 sm:px-10 sm:py-10">
        {/* Header */}
        <div
          className={`text-center transition-[opacity,transform] ${
            isShown
              ? 'translate-y-0 opacity-100 duration-[460ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
              : exiting
                ? 'translate-y-3 opacity-0 duration-[280ms] ease-in'
                : 'translate-y-4 opacity-0 duration-0'
          }`}
        >
          <p className="font-label-caps text-[9px] tracking-[0.34em] text-ember-gold/80 uppercase sm:text-[10px]">
            {local ? 'Pass & Play' : 'Solo vs AI'}
          </p>
          <h2
            id="lobby-ai-setup-title"
            className="almendra-font mt-1 text-2xl font-bold tracking-[0.14em] text-pure-snow uppercase sm:mt-2 sm:text-5xl"
          >
            {welcome ? 'Your First Battle' : local ? 'Local Match' : 'Choose Your Trial'}
          </h2>
          <p className="font-body-md mt-1 text-[11px] text-on-surface-variant/80 sm:mt-2 sm:text-sm">
            {welcome ? 'Lead Frost against Easy AI. Defeat the Ash leader to win.'
              : local ? 'Share one device and take turns commanding Frost and Ash.'
              : 'Choose your side and opponent.'}
          </p>
        </div>

        {/* Open horizontal controls */}
        <div
          className={`my-5 space-y-5 transition-[opacity,transform] sm:my-6 sm:space-y-6 ${
            isShown
              ? 'translate-y-0 opacity-100 duration-[520ms] delay-[70ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
              : exiting
                ? 'translate-y-3.5 opacity-0 duration-[280ms] delay-0 ease-in'
                : 'translate-y-5 opacity-0 duration-0'
          }`}
        >
          {welcome && (
            <p className="text-center text-ice-light">Quick · 8×8 · 6 units per side</p>
          )}
          {chooseFormat && (
            <BattleFormatSelector format={format} setFormat={setFormat} local={local} />
          )}
          {!welcome && !local && <>
          {/* Faction with sliding underline */}
          <div>
            <div className="mb-2.5 text-center font-label-caps text-[9px] tracking-[0.3em] text-on-surface-variant uppercase sm:mb-4 sm:text-[10px]">
              Your Faction
            </div>
            <div className="relative grid grid-cols-2 gap-3 sm:gap-8">
              {[
                {
                  id: 'snow',
                  label: 'Frost',
                  sub: 'Moves first · Control',
                  subDesktop: 'Moves first · Control & sustain',
                  Icon: Snowflake,
                  activeText: 'text-ice-light',
                  activeBg: 'bg-ice-light/[0.07]'
                },
                {
                  id: 'ash',
                  label: 'Ash',
                  sub: 'Moves second · Burst',
                  subDesktop: 'Moves second · Burst & pressure',
                  Icon: Flame,
                  activeText: 'text-magma-core',
                  activeBg: 'bg-magma-core/[0.07]'
                }
              ].map(({ id, label, sub, subDesktop, Icon, activeText, activeBg }) => {
                const selected = setup.side === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => updateSetup({ side: id })}
                    className={`group relative flex cursor-pointer items-center gap-2.5 px-3 py-3 text-left transition-all duration-300 sm:gap-4 sm:px-5 sm:py-5 ${
                      selected
                        ? `${activeBg} ${activeText}`
                        : 'text-on-surface-variant hover:bg-white/[0.03] hover:text-pure-snow'
                    }`}
                  >
                    <Icon className="h-6 w-6 shrink-0 transition-transform duration-300 group-hover:scale-105 sm:h-10 sm:w-10" aria-hidden="true" />
                    <div className="min-w-0">
                      <span className="almendra-font block text-lg font-bold tracking-[0.12em] uppercase sm:text-3xl sm:tracking-[0.14em]">
                        {label}
                      </span>
                      <span className="font-body-md mt-0.5 block text-[10px] opacity-75 sm:hidden">{sub}</span>
                      <span className="font-body-md mt-0.5 hidden text-xs opacity-75 sm:block">{subDesktop}</span>
                    </div>
                  </button>
                );
              })}
              {/* Sliding faction underline */}
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-outline/20">
                <div
                  className={`h-full w-1/2 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isSnow
                      ? 'translate-x-0 bg-ice-light shadow-[0_0_22px_rgba(165,243,252,0.75)]'
                      : 'translate-x-full bg-magma-core shadow-[0_0_22px_rgba(239,68,68,0.75)]'
                  }`}
                />
              </div>
            </div>
          </div>

          <div aria-hidden="true" className="h-px w-full bg-gradient-to-r from-transparent via-outline/25 to-transparent" />

          {/* Difficulty & AI Style with sliding underlines */}
          <div className="grid grid-cols-1 gap-5 mx-auto max-w-md">
            {/* Difficulty */}
            <div>
              <div className="mb-2.5 text-center font-label-caps text-[9px] tracking-[0.3em] text-on-surface-variant uppercase sm:mb-4 sm:text-[10px]">
                Difficulty
              </div>
              <div className="relative grid grid-cols-3">
                {AI_LEVELS.map(({ id, label }) => {
                  const selected = setup.level === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => updateSetup({ level: id })}
                      className={`cursor-pointer pb-2.5 text-center transition-colors duration-200 ${
                        selected ? 'text-ember-gold' : 'text-on-surface-variant hover:text-pure-snow'
                      }`}
                    >
                      <span className="font-label-caps block text-xs font-bold tracking-[0.18em] uppercase sm:text-sm sm:tracking-[0.2em]">
                        {label}
                      </span>
                      <span className="font-body-md mt-0.5 block text-[10px] opacity-70 sm:text-[11px]">{(resolveBudget(id, { battleFormat: kind === 'rematch' ? battleFormat : format }) / 1000).toFixed(1)}s think</span>
                    </button>
                  );
                })}
                <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-outline/20">
                  <div
                    className="h-full w-1/3 bg-ember-gold shadow-[0_0_16px_rgba(245,158,11,0.75)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{ transform: `translateX(${levelIdx * 100}%)` }}
                  />
                </div>
              </div>
            </div>

            {/* AI Style */}
            <div>
              <div className="mb-2.5 text-center font-label-caps text-[9px] tracking-[0.3em] text-on-surface-variant uppercase sm:mb-4 sm:text-[10px]">
                AI Style
              </div>
              <div className="relative grid grid-cols-3">
                {AI_STYLES.map(({ id, label, meta, Icon }) => {
                  const selected = setup.personality === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => updateSetup({ personality: id })}
                      className={`cursor-pointer pb-2.5 text-center transition-colors duration-200 ${
                        selected ? 'text-ember-gold' : 'text-on-surface-variant hover:text-pure-snow'
                      }`}
                    >
                      <span className="flex items-center justify-center gap-1 font-label-caps text-[11px] font-bold tracking-[0.14em] uppercase sm:gap-1.5 sm:text-sm sm:tracking-[0.16em]">
                        <Icon className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                        {label}
                      </span>
                      <span className="font-body-md mt-0.5 block text-[10px] opacity-70 sm:text-[11px]">{meta}</span>
                    </button>
                  );
                })}
                <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-outline/20">
                  <div
                    className="h-full w-1/3 bg-ember-gold shadow-[0_0_16px_rgba(245,158,11,0.75)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{ transform: `translateX(${styleIdx * 100}%)` }}
                  />
                </div>
              </div>
            </div>
          </div>
          </>}
        </div>

        {/* Bottom bar */}
        <div
          className={`flex flex-col-reverse items-center justify-between gap-3 border-t border-outline/20 pt-4 transition-[opacity,transform] sm:flex-row sm:gap-4 sm:pt-6 ${
            isShown
              ? 'translate-y-0 opacity-100 duration-[440ms] delay-[140ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
              : exiting
                ? 'translate-y-2.5 opacity-0 duration-[280ms] delay-0 ease-in'
                : 'translate-y-3 opacity-0 duration-0'
          }`}
        >
          <button
            type="button"
            onClick={() => triggerExit(onBack)}
            className="flex min-h-10 cursor-pointer items-center gap-2 font-label-caps text-[11px] tracking-[0.22em] text-on-surface-variant uppercase transition-colors hover:text-pure-snow sm:min-h-11 sm:text-xs"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {backLabel}
          </button>

          <div className="flex flex-col items-center gap-2.5 sm:flex-row sm:gap-5">
            {!local && !welcome && <span className="font-label-caps text-[9px] tracking-[0.2em] text-on-surface-variant uppercase sm:text-[10px]">
              <strong className={isSnow ? 'text-ice-light' : 'text-magma-core'}>
                {isSnow ? 'Frost' : 'Ash'}
              </strong>
              {' vs '}
              <strong className={isSnow ? 'text-magma-core' : 'text-ice-light'}>
                {isSnow ? 'Ash AI' : 'Frost AI'}
              </strong>
              {' · '}
              <span className="text-ember-gold">{setup.level}</span>
              {' · '}
              <span className="text-ember-gold">{setup.personality}</span>
            </span>}

            <button
              type="button"
              onClick={() => triggerExit(startBattle)}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-ember-gold px-8 py-2.5 font-label-caps text-xs font-bold tracking-[0.24em] text-void-black uppercase shadow-[0_0_28px_rgba(245,158,11,0.42)] transition-all duration-200 hover:scale-[1.03] hover:bg-amber-400 active:scale-[0.98] sm:min-h-12 sm:py-3"
            >
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              {welcome ? 'Play Quick vs Easy' : 'Start Battle'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
