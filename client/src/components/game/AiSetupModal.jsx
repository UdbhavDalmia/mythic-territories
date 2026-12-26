import React from 'react';
import { ArrowLeft, Crosshair, Flame, Play, Shield, Snowflake, Swords } from 'lucide-react';

export default function AiSetupModal({ visible, aiSetup, setAiSetup, setMyTeam, myTeamRef, aiSetupRef, saveAiConfig, handleExitToLobby, handleStartReset }) {
  return (
    <>
      {visible && (
        <div
          id="aiSetupModal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-setup-title"
          className="fixed inset-0 z-[9998] flex items-center justify-center bg-void-black/82 backdrop-blur-md p-4 overflow-y-auto"
        >
          <div className="w-full max-w-lg my-auto glass-obsidian border border-ember-gold/40 p-6 sm:p-7 rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.85),0_0_40px_rgba(245,158,11,0.12)] relative overflow-hidden modal-pop-in">
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-ember-gold/80 to-transparent" />

            <div className="text-center mb-6">
              <p className="font-label-caps text-[10px] tracking-[0.32em] text-ember-gold/80 uppercase mb-1.5">
                Ancient Trials · vs AI
              </p>
              <h2 id="ai-setup-title" className="almendra-font text-2xl sm:text-3xl font-bold tracking-widest text-pure-snow uppercase">
                Configure Battle
              </h2>
            </div>

            <div className="space-y-5 font-label-caps text-xs tracking-wider text-pure-snow">
              {/* Side Selector */}
              <div>
                <div className="text-[10px] text-on-surface-variant tracking-[0.22em] uppercase mb-2">Your Faction</div>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { id: 'snow', label: 'Frost', sub: 'Moves first', Icon: Snowflake, active: 'bg-ice-light/18 border-ice-light text-ice-light shadow-[0_0_20px_rgba(165,243,252,0.2)]' },
                    { id: 'ash', label: 'Ash', sub: 'Moves second', Icon: Flame, active: 'bg-magma-core/18 border-magma-core text-magma-core shadow-[0_0_20px_rgba(239,68,68,0.2)]' }
                  ].map(({ id, label, sub, Icon, active }) => {
                    const selected = aiSetup.side === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          const next = { ...aiSetup, side: id };
                          setAiSetup(next);
                          setMyTeam(id);
                          saveAiConfig(next);
                        }}
                        className={`flex items-center gap-3 p-3 rounded-xl border transition-all cursor-pointer text-left ${
                          selected
                            ? active
                            : 'bg-void-black/45 border-outline/25 text-on-surface-variant hover:border-outline/50 hover:text-pure-snow'
                        }`}
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-current/30 bg-current/10">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-bold uppercase tracking-widest leading-tight">{label}</span>
                          <span className="block text-[9px] opacity-75 tracking-wider normal-case font-body-md mt-0.5">{sub}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Difficulty Selector */}
              <div>
                <div className="text-[10px] text-on-surface-variant tracking-[0.22em] uppercase mb-2">Difficulty</div>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { id: 'easy', label: 'Easy', meta: '0.5s think' },
                    { id: 'normal', label: 'Normal', meta: '1.5s think' },
                    { id: 'hard', label: 'Hard', meta: '3.0s think' }
                  ].map(({ id, label, meta }) => {
                    const selected = aiSetup.level === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          const next = { ...aiSetup, level: id };
                          setAiSetup(next);
                          saveAiConfig(next);
                        }}
                        className={`py-2.5 px-2 rounded-xl border transition-all cursor-pointer text-center ${
                          selected
                            ? 'bg-ember-gold/20 border-ember-gold text-ember-gold shadow-[0_0_18px_rgba(245,158,11,0.18)]'
                            : 'bg-void-black/45 border-outline/25 text-on-surface-variant hover:border-outline/50 hover:text-pure-snow'
                        }`}
                      >
                        <span className="block text-xs font-bold uppercase tracking-widest">{label}</span>
                        <span className="block text-[9px] opacity-70 normal-case font-body-md mt-0.5">{meta}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Personality Selector */}
              <div>
                <div className="text-[10px] text-on-surface-variant tracking-[0.22em] uppercase mb-2">AI Style</div>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { id: 'balanced', label: 'Balanced', meta: 'All-round', Icon: Swords },
                    { id: 'aggressor', label: 'Aggressor', meta: 'Leader rush', Icon: Crosshair },
                    { id: 'turtle', label: 'Turtle', meta: 'Defensive', Icon: Shield }
                  ].map(({ id, label, meta, Icon }) => {
                    const selected = aiSetup.personality === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          const next = { ...aiSetup, personality: id };
                          setAiSetup(next);
                          saveAiConfig(next);
                        }}
                        className={`py-2.5 px-2 rounded-xl border transition-all cursor-pointer flex flex-col items-center gap-1 ${
                          selected
                            ? 'bg-ember-gold/20 border-ember-gold text-ember-gold shadow-[0_0_18px_rgba(245,158,11,0.18)]'
                            : 'bg-void-black/45 border-outline/25 text-on-surface-variant hover:border-outline/50 hover:text-pure-snow'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="block text-[11px] font-bold uppercase tracking-wider">{label}</span>
                        <span className="block text-[9px] opacity-70 normal-case font-body-md">{meta}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Live Summary Strip */}
              <div className="rounded-xl border border-outline/20 bg-void-black/55 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                <span className="text-on-surface-variant uppercase tracking-[0.2em]">Selected</span>
                <span className="text-pure-snow tracking-wider">
                  <strong className={aiSetup.side === 'snow' ? 'text-ice-light' : 'text-magma-core'}>
                    {aiSetup.side === 'snow' ? 'Frost' : 'Ash'}
                  </strong>
                  {' vs '}
                  <strong className={aiSetup.side === 'snow' ? 'text-magma-core' : 'text-ice-light'}>
                    {aiSetup.side === 'snow' ? 'Ash AI' : 'Frost AI'}
                  </strong>
                  {' · '}
                  <span className="text-ember-gold">{aiSetup.level}</span>
                  {' · '}
                  <span className="text-ember-gold">{aiSetup.personality}</span>
                </span>
              </div>
            </div>

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={handleExitToLobby}
                className="px-4 py-3 rounded-xl border border-outline/30 bg-void-black/40 hover:border-outline/60 text-on-surface-variant hover:text-pure-snow font-label-caps text-xs tracking-widest uppercase transition-all cursor-pointer flex items-center gap-1.5"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Menu</span>
              </button>
              <button
                id="startAiGameBtn"
                type="button"
                onClick={() => {
                  setMyTeam(aiSetup.side);
                  myTeamRef.current = aiSetup.side;
                  aiSetupRef.current = aiSetup;
                  saveAiConfig(aiSetup);
                  handleStartReset();
                }}
                className="flex-1 py-3 rounded-xl bg-gradient-to-r from-ember-gold via-amber-500 to-magma-core text-void-black font-label-caps text-sm font-bold tracking-widest uppercase shadow-[0_0_24px_rgba(245,158,11,0.3)] hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>Start Battle</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </>
  );
}
