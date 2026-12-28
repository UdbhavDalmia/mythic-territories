// SECTION: IMPORTS
import React, { useState } from 'react';
import { Sparkles, Shield } from 'lucide-react';

// SECTION: CONSTANTS
const FROST_LORD_QUOTE = 'Where my shadow falls, even fire forgets how to burn.';

// SECTION: CORNER SUB-COMPONENT
function CrystalCorner({ className = '' }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 64 64"
      className={`pointer-events-none absolute w-14 h-14 z-20 drop-shadow-[0_0_6px_rgba(56,189,248,0.65)] ${className}`}
      fill="none"
    >
      {/* Main corner bevel plate */}
      <path d="M1 1 L36 1 L26 7 L14 7 L7 14 L7 26 L1 36 Z" fill="rgba(14,116,144,0.32)" stroke="rgba(186,230,253,0.9)" strokeWidth="1.2" />
      {/* Sculpted ice shards */}
      <path d="M4 4 L22 4 L15 11 L4 15 Z" fill="rgba(165,243,252,0.45)" stroke="rgba(224,242,254,0.9)" strokeWidth="0.8" />
      <path d="M4 4 L15 4 L11 15 L4 22 Z" fill="rgba(56,189,248,0.28)" stroke="rgba(186,230,253,0.75)" strokeWidth="0.8" />
      {/* Secondary tapering side spikes */}
      <path d="M24 2 L46 3 L30 7 L18 6 Z" fill="rgba(125,211,252,0.25)" stroke="rgba(186,230,253,0.7)" strokeWidth="0.8" />
      <path d="M2 24 L3 46 L7 30 L6 18 Z" fill="rgba(125,211,252,0.25)" stroke="rgba(186,230,253,0.7)" strokeWidth="0.8" />
      {/* Center faceted gem */}
      <polygon points="6,6 15,8 12,12 8,15" fill="rgba(224,242,254,0.92)" stroke="rgba(56,189,248,0.9)" strokeWidth="0.6" />
    </svg>
  );
}

// SECTION: FRAME SUB-COMPONENT
function FrostFrame() {
  return (
    <>
      {/* Outer metallic ice rim */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-2xl border-[1.5px] border-cyan-200/75 shadow-[inset_0_0_26px_rgba(56,189,248,0.22),inset_0_0_0_1px_rgba(14,165,233,0.3)] z-20"
      />
      {/* Inner recessed hairline frame */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-[6px] rounded-[11px] border border-cyan-200/30 z-20"
      />
      {/* Top-center regal glacial crown notch */}
      <svg
        aria-hidden="true"
        viewBox="0 0 80 18"
        className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-20 h-[18px] z-20 drop-shadow-[0_0_6px_rgba(125,211,252,0.75)]"
        fill="none"
      >
        <path d="M4 1 H76 L62 8 L40 16 L18 8 Z" fill="rgba(12,74,110,0.65)" stroke="rgba(186,230,253,0.9)" strokeWidth="1" />
        <polygon points="40,4 44,9 40,13 36,9" fill="rgba(224,242,254,0.95)" />
      </svg>
      {/* Top & bottom glowing crest bars */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-12 top-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-100 to-transparent z-20"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-12 bottom-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-200/90 to-transparent z-20"
      />
      {/* Subtle mid-side ice filigree ticks */}
      <span aria-hidden="true" className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 h-16 w-[2px] bg-gradient-to-b from-transparent via-cyan-200/80 to-transparent z-20" />
      <span aria-hidden="true" className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 h-16 w-[2px] bg-gradient-to-b from-transparent via-cyan-200/80 to-transparent z-20" />
      <span aria-hidden="true" className="pointer-events-none absolute left-[3px] top-1/2 -translate-y-1/2 h-2 w-2 rotate-45 border border-cyan-100/90 bg-cyan-300/40 shadow-[0_0_6px_rgba(125,211,252,0.85)] z-20" />
      <span aria-hidden="true" className="pointer-events-none absolute right-[3px] top-1/2 -translate-y-1/2 h-2 w-2 rotate-45 border border-cyan-100/90 bg-cyan-300/40 shadow-[0_0_6px_rgba(125,211,252,0.85)] z-20" />
      {/* 4 corner crystal flourishes */}
      <CrystalCorner className="top-0 left-0" />
      <CrystalCorner className="top-0 right-0 -scale-x-100" />
      <CrystalCorner className="bottom-0 left-0 -scale-y-100" />
      <CrystalCorner className="bottom-0 right-0 -scale-x-100 -scale-y-100" />
    </>
  );
}

// SECTION: MAIN COMPONENT
export default function FrostLordCard({ unit }) {
  const [flipped, setFlipped] = useState(false);

  const toggleFlip = () => setFlipped((prev) => !prev);
  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggleFlip();
    }
  };

  return (
    <article
      id="unit-snow-frost-lord"
      className="tcg-card-scene scroll-mt-36 cursor-pointer select-none focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-cyan-300 rounded-2xl"
      role="button"
      tabIndex={0}
      aria-pressed={flipped}
      aria-label={`Frost Lord TCG card. ${flipped ? 'Showing abilities and back face.' : 'Showing stats and quote.'} Click or press Enter to flip.`}
      onClick={toggleFlip}
      onKeyDown={handleKeyDown}
    >
      <div className={`tcg-card-inner ${flipped ? 'is-flipped' : ''}`}>
        {/* ── FRONT FACE ── */}
        <div className="tcg-card-face rounded-2xl bg-slate-950 shadow-[0_18px_50px_rgba(0,0,0,0.65),0_0_28px_rgba(56,189,248,0.2)] flex flex-col justify-end">
          <img
            src="/units/cards/frostLord-art.webp"
            alt="Frost Lord"
            className="absolute inset-0 w-full h-full object-cover object-top pointer-events-none"
            loading="lazy"
            decoding="async"
          />

          {/* Subtle bottom fade behind info box */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-slate-950/85 via-slate-950/30 to-transparent"
          />

          <FrostFrame />

          {/* Bottom Overlapping Nameplate Pill + Translucent Info Box */}
          <div className="relative z-10 px-3.5 pb-3.5 flex flex-col">
            <div className="relative z-20 -mb-3.5 flex justify-center">
              <h2 className="almendra-font px-5 py-1 rounded-full border border-cyan-200/60 bg-gradient-to-b from-slate-800/95 to-slate-950/95 backdrop-blur-md text-lg sm:text-xl font-bold tracking-wider text-white shadow-[0_6px_18px_rgba(0,0,0,0.75),0_0_12px_rgba(56,189,248,0.25)]">
                {unit.name}
              </h2>
            </div>

            <div className="relative z-10 rounded-xl border border-cyan-300/25 bg-slate-950/55 backdrop-blur-md px-4 pt-5 pb-3 flex flex-col gap-2 text-center shadow-inner">
              <p className="text-[10px] uppercase tracking-[0.14em] text-cyan-200/90 font-semibold leading-snug">
                {unit.title}
              </p>
              <blockquote className="text-[11px] italic text-slate-200/95 leading-snug">
                “{FROST_LORD_QUOTE}”
              </blockquote>
              <div className="grid grid-cols-5 divide-x divide-cyan-200/15 pt-2 border-t border-cyan-200/20">
                {Object.entries(unit.stats).map(([key, val]) => (
                  <div key={key} className="flex flex-col">
                    <span className="text-[9px] font-semibold uppercase tracking-wider text-cyan-300/85">
                      {key}
                    </span>
                    <span className="text-sm font-mono font-bold text-white leading-tight">
                      {val}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* ── BACK FACE ── */}
        <div className="tcg-card-face tcg-card-face--back rounded-2xl bg-slate-950 shadow-[0_18px_50px_rgba(0,0,0,0.65),0_0_28px_rgba(56,189,248,0.2)] flex flex-col justify-between px-5 py-6">
          <img
            src="/units/cards/frostLord-back.webp"
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
            loading="lazy"
            decoding="async"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/35 via-slate-950/45 to-slate-950/65"
          />

          <FrostFrame />

          {/* Top header */}
          <div className="relative z-10 text-center">
            <h3 className="almendra-font text-2xl font-bold tracking-wider text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
              {unit.name}
            </h3>
            <div className="mx-auto mt-2 h-px w-20 bg-gradient-to-r from-transparent via-cyan-300/70 to-transparent" />
          </div>

          {/* Open, Borderless Abilities List */}
          <div className="relative z-10 my-auto divide-y divide-cyan-200/20">
            {unit.abilities.map((ab) => (
              <div key={ab.name} className="py-4 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                    {ab.type === 'Active' ? (
                      <Sparkles className="h-3.5 w-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                    ) : (
                      <Shield className="h-3.5 w-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                    )}
                    {ab.name}
                  </span>
                  <span className={`text-[9px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded border ${
                    ab.type === 'Active'
                      ? 'border-cyan-300/35 bg-cyan-400/10 text-cyan-200'
                      : 'border-amber-300/35 bg-amber-400/10 text-amber-200'
                  }`}>
                    {ab.type}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-100/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                  {ab.desc}
                </p>
              </div>
            ))}
          </div>

          {/* Footer */}
          <div className="relative z-10 text-center">
            <div className="mx-auto mb-2.5 h-px w-16 bg-gradient-to-r from-transparent via-cyan-300/50 to-transparent" />
            <span className="text-[10px] uppercase tracking-[0.22em] text-cyan-200/80 font-medium">
              Commander &bull; Frost Host
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}