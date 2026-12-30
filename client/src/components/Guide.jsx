import React, { useState, useEffect, useMemo, useRef } from 'react';
import { loadGsap } from '../services/gsap.js';
import { getMotionPreference } from '../services/motionPreference.js';
import '@/styles/rules.css';
import { ArrowDown, ArrowLeft, ArrowUp, Award, GitMerge, Lock, ZapOff } from "lucide-react";
import ThreatBadge from './ThreatBadge.jsx';
import FrostLordCard from './guide/FrostLordCard.jsx';
import { BookOpen } from "lucide-react";
import { Clock3 } from "lucide-react";
import { Flame } from "lucide-react";
import { Flag } from "lucide-react";
import { Footprints } from "lucide-react";
import { Landmark } from "lucide-react";
import { Map } from "lucide-react";
import { ScrollText } from "lucide-react";
import { Search } from "lucide-react";
import { Settings as SettingsIcon } from "lucide-react";
import { Shield } from "lucide-react";
import { Snowflake } from "lucide-react";
import { Sparkles } from "lucide-react";
import { Swords } from "lucide-react";
import { Target } from "lucide-react";
import { Users } from "lucide-react";
import { X } from "lucide-react";
import { Zap } from "lucide-react";

import {
  UNIT_PROFILES,
  ASCENSION_ROLES,
  QUICK_STEPS,
  RULEBOOK_TABS,
  COMMON_RULES,
  TERRAIN_RULES,
  STATUS_RULES,
  BADGE_LEGEND,
  toRulebookId,
  RULEBOOK_SEARCH_INDEX
} from '../data/guideData.jsx';

const BADGE_ICON_MAP = {
  lock: Lock,
  zapOff: ZapOff,
  swords: Swords,
  shield: Shield,
  tether: GitMerge,
  up: ArrowUp,
  down: ArrowDown,
  award: Award
};

export default function Guide({ navigateTo }) {
  const [activeTab, setActiveTab] = useState('QUICK');
  const [activeFaction, setActiveFaction] = useState('snow');
  const [ascFaction, setAscFaction] = useState('snow');
  const [searchQuery, setSearchQuery] = useState('');
  const [isScrolled, setIsScrolled] = useState(false);
  const headerRef = useRef(null);
  const [headerHeight, setHeaderHeight] = useState(146);

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return undefined;
    const measure = () => setHeaderHeight(Math.ceil(el.getBoundingClientRect().height));
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure, { passive: true });
      return () => window.removeEventListener('resize', measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [pendingSearchTarget, setPendingSearchTarget] = useState(null);
  const pageRef = useRef(null);
  const tabNavRef = useRef(null);
  const tabRefs = useRef({});
  const [tabPillStyle, setTabPillStyle] = useState({ left: 0, width: 0, ready: false });

  useEffect(() => {
    const updateTabPill = () => {
      const btn = tabRefs.current[activeTab];
      if (!btn) return;
      setTabPillStyle({ left: btn.offsetLeft, width: btn.offsetWidth, ready: true });
    };
    updateTabPill();
    window.addEventListener('resize', updateTabPill);
    return () => window.removeEventListener('resize', updateTabPill);
  }, [activeTab]);
  const searchResults = useMemo(() => {
    const terms = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    return RULEBOOK_SEARCH_INDEX
      .filter((entry) => {
        const haystack = `${entry.title} ${entry.description} ${entry.keywords}`.toLowerCase();
        return terms.every((term) => haystack.includes(term));
      })
      .slice(0, 10);
  }, [searchQuery]);

  // Entrance — slide up + fade in
  useEffect(() => {
    let active = true;
    let entrance = null;
    if (getMotionPreference() === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (pageRef.current) pageRef.current.style.opacity = '1';
      return;
    }
    loadGsap().then(gsap => {
      if (!active || !pageRef.current) return;
      entrance = gsap.fromTo(pageRef.current,
        { opacity: 0, y: 15 },
        { opacity: 1, y: 0, duration: 0.4, ease: 'power2.out', clearProps: 'transform' }
      );
    }).catch(() => {
      if (active && pageRef.current) pageRef.current.style.opacity = '1';
    });
    return () => {
      active = false;
      if (entrance) entrance.kill();
    };
  }, []);

  useEffect(() => {
    if (!pendingSearchTarget) return;
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(pendingSearchTarget);
      if (!target) return;

      const reduceMotion = getMotionPreference() === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
      if (!reduceMotion) {
        target.animate(
          [
            { boxShadow: '0 0 0 1px rgba(232, 193, 94, 0)', transform: 'translateY(0)' },
            { boxShadow: '0 0 0 2px rgba(232, 193, 94, 0.8), 0 0 35px rgba(232, 193, 94, 0.28)', transform: 'translateY(-2px)' },
            { boxShadow: '0 0 0 1px rgba(232, 193, 94, 0)', transform: 'translateY(0)' }
          ],
          { duration: 1400, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
        );
      }
      setPendingSearchTarget(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeTab, activeFaction, pendingSearchTarget]);

  // Exit — slide down + fade, then navigate
  const handleNavigate = (dest) => {
    if (getMotionPreference() === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      navigateTo(dest);
      return;
    }
    loadGsap().then(gsap => {
      if (pageRef.current) {
        gsap.to(pageRef.current, {
          opacity: 0, y: -15, duration: 0.25, ease: 'power2.in',
          onComplete: () => navigateTo(dest)
        });
      } else {
        navigateTo(dest);
      }
    }).catch(() => navigateTo(dest));
  };

  const handleSearchResult = (result) => {
    setPendingSearchTarget(result.target);
    setActiveTab(result.tab);
    if (result.faction) setActiveFaction(result.faction);
    setSearchQuery('');
  };

  return (
    <>
      {/* Viewport-fixed background rendered outside the page container to prevent any height shifting */}
      <div
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden"
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          width: '100vw',
          height: '100vh',
          zIndex: 0
        }}
      >
        <img
          src="/images/menu-bg.webp"
          alt=""
          className="w-full h-full object-cover object-center pointer-events-none select-none opacity-25"
          style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center' }}
          fetchPriority="high"
          decoding="async"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-slate-900/80 via-slate-900/60 to-slate-900/90" />
        <div className="absolute inset-y-0 left-0 w-1/2 bg-[radial-gradient(circle_at_0%_50%,rgba(137,206,255,0.12),transparent_60%)]" />
        <div className="absolute inset-y-0 right-0 w-1/2 bg-[radial-gradient(circle_at_100%_50%,rgba(249,115,22,0.14),transparent_62%)]" />
      </div>

      <div ref={pageRef} className="relative z-10 min-h-screen flex flex-col text-pure-snow select-text font-sans" style={{ opacity: 0 }}>
        {/* Pinned Navigation, Search & Tabs */}
        <header ref={headerRef} className={`fixed top-0 inset-x-0 w-full z-50 border-b transition-colors duration-300 backdrop-blur-md ${isScrolled ? 'bg-void-black/48 border-outline/15' : 'bg-void-black/90 border-outline/20'}`}>
          <div className="flex justify-between items-center w-full px-4 md:px-12 py-2.5 max-w-6xl mx-auto">
            <a
              href="/"
              onClick={(e) => { e.preventDefault(); handleNavigate('LOBBY'); }}
              className="group flex items-center gap-2 font-label-caps text-xs tracking-[0.22em] uppercase text-on-surface-variant hover:text-ember-gold transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-1" />
              <span>Back</span>
            </a>
            <span className="font-label-caps text-[10px] uppercase tracking-[0.3em] text-on-surface-variant/80">Rulebook</span>
          </div>

          {/* Search Bar */}
          <div className={`w-full border-t border-outline/10 px-4 md:px-12 py-1.5 transition-colors duration-300 ${isScrolled ? 'bg-void-black/30' : 'bg-void-black/55'}`}>
            <div className="max-w-4xl mx-auto relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant" aria-hidden="true" />
              <input
                id="rulebook-search"
                name="rulebook-search"
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search rules, statuses, units, or abilities…"
                className="h-9 w-full bg-transparent border-b border-outline/25 py-1.5 pl-10 pr-20 text-xs sm:text-sm text-pure-snow outline-hidden transition-colors placeholder:text-on-surface-variant/60 focus:border-ember-gold"
                aria-label="Search rules, statuses, units, or abilities"
              />
              {searchQuery && (
                <button
                  className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-1 rounded px-2 py-0.5 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear rulebook search"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Clear</span>
                </button>
              )}

              {searchQuery.trim() && (
                <div className="absolute left-0 right-0 top-full mt-2 overflow-hidden rounded-xl border border-slate-700 bg-slate-900/95 shadow-2xl backdrop-blur-xl z-50">
                  <div className="flex items-center justify-between border-b border-slate-700/80 px-4 py-2.5">
                    <p className="text-xs text-slate-400">
                      {searchResults.length ? `${searchResults.length} matching entries` : 'No matching entries'}
                    </p>
                    <p className="hidden text-xs text-slate-500 sm:block">Click an entry to jump directly</p>
                  </div>
                  {searchResults.length > 0 ? (
                    <div className="max-h-80 overflow-y-auto p-2">
                      {searchResults.map((result, index) => (
                        <button
                          key={`${result.tab}-${result.title}-${index}`}
                          className="flex w-full items-start justify-between gap-3 rounded-lg p-2.5 text-left transition-colors hover:bg-slate-800 cursor-pointer"
                          onClick={() => handleSearchResult(result)}
                        >
                          <div>
                            <span className="font-medium text-xs sm:text-sm text-white">{result.title}</span>
                            <p className="line-clamp-1 text-xs text-slate-400 mt-0.5">{result.description}</p>
                          </div>
                          <span className="shrink-0 text-[10px] uppercase font-semibold tracking-wider text-amber-400 px-2 py-0.5 rounded bg-amber-400/10 border border-amber-400/20">
                            {result.tab}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="p-4 text-center text-xs text-slate-400">
                      No rule or unit found matching "{searchQuery}"
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Pinned Horizontal Slider Tab Navigation */}
          <div className={`w-full border-t border-outline/10 px-2 sm:px-4 md:px-12 py-1.5 transition-colors duration-300 ${isScrolled ? 'bg-void-black/25' : 'bg-transparent'}`}>
            <nav
              ref={tabNavRef}
              aria-label="Rulebook sections"
              className="relative max-w-5xl mx-auto flex items-center gap-1 sm:gap-2 overflow-x-auto scrollbar-hide py-0.5 px-1 sm:justify-center scroll-smooth"
            >
              {tabPillStyle.ready && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0.5 bottom-0.5 rounded-lg bg-amber-400/10 border border-amber-400/30 shadow-xs transition-[left,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{ left: tabPillStyle.left, width: tabPillStyle.width }}
                />
              )}
              {RULEBOOK_TABS.map((tab) => {
                const Icon = tab.icon;
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(element) => { tabRefs.current[tab.id] = element; }}
                    className={`relative z-10 shrink-0 whitespace-nowrap flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-sm font-medium transition-colors duration-200 cursor-pointer rounded-lg ${selected
                      ? 'text-amber-400 font-semibold'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/40'
                      }`}
                    onClick={() => {
                      setActiveTab(tab.id);
                      if (typeof window !== 'undefined') {
                        window.scrollTo({ top: 0, behavior: 'auto' });
                      }
                      tabRefs.current[tab.id]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
                    }}
                    aria-pressed={selected}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </header>

        {/* Main Content */}
        <main
          style={{ paddingTop: `${headerHeight + 16}px` }}
          className="relative z-10 grow pb-20 px-4 md:px-8 max-w-5xl mx-auto w-full"
        >

          {/* ═══════════════════════════ QUICK READ TAB ═══════════════════════════ */}
          {activeTab === 'QUICK' && (
            <div className="space-y-12 animate-[fadeIn_0.3s_ease-out]">
              {/* Header Overview */}
              <div className="border-b border-slate-800 pb-8">
                <div className="flex items-center gap-2 mb-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
                  <span className="text-[10px] uppercase font-bold tracking-[0.25em] text-amber-400">Three-Minute Briefing</span>
                </div>
                <h1 className="font-almendra text-3xl sm:text-4xl lg:text-5xl font-bold text-white tracking-wide">
                  The Battle at a Glance
                </h1>
                <p className="mt-2 text-sm text-slate-300 leading-relaxed max-w-3xl">
                  Mythic Territories is a turn-based contest of positioning and power. Claim ground, unleash faction abilities,
                  control ancient landmarks, and orchestrate the lethal opening that vanquishes the enemy leader.
                </p>
              </div>

              {/* Five Quick Steps - Clean List (Open, Unboxed) */}
              <section aria-labelledby="quick-steps-heading">
                <div className="mb-6 flex items-end justify-between">
                  <div>
                    <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-slate-400">Tactical Fundamentals</span>
                    <h2 id="quick-steps-heading" className="font-almendra text-2xl sm:text-3xl font-bold text-white tracking-wide mt-0.5">
                      Five Rules to Start Playing
                    </h2>
                  </div>
                  <button
                    className="text-xs font-semibold text-amber-400 hover:text-amber-300 transition-colors cursor-pointer hidden sm:block"
                    onClick={() => setActiveTab('RULES')}
                  >
                    Read common rules →
                  </button>
                </div>

                <div className="divide-y divide-slate-800/80">
                  {QUICK_STEPS.map((step) => {
                    const Icon = step.icon;
                    return (
                      <article id={`quick-${toRulebookId(step.title)}`} key={step.number} className="py-4.5 flex items-start gap-4 scroll-mt-36">
                        <span className="font-mono text-base font-bold text-amber-400/90 pt-0.5 shrink-0 w-7">
                          {step.number}
                        </span>
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <Icon className="h-4 w-4 text-slate-300" aria-hidden="true" />
                            <h3 className="font-almendra text-lg font-bold text-white tracking-wide">{step.title}</h3>
                          </div>
                          <p className="mt-1 text-xs text-slate-300 leading-relaxed max-w-2xl">{step.description}</p>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>

              {/* Factions Introduction */}
              <section className="pt-6 border-t border-slate-800">
                <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-slate-400">Warring Domains</span>
                <h2 className="font-almendra text-2xl sm:text-3xl font-bold text-white tracking-wide mt-0.5 mb-6">
                  Choose Your Allegiance
                </h2>

                <div className="grid gap-6 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-800">
                  <div className="pr-0 sm:pr-6 space-y-2">
                    <div className="flex items-center gap-2">
                      <Snowflake className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                      <h3 className="font-almendra text-xl font-bold text-cyan-300 tracking-wide">The Frost Host</h3>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Control space with glacial terrain, defensive wards, healing, and persistent tactical disruption.
                    </p>
                    <button className="text-xs font-semibold text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer inline-flex items-center gap-1 pt-1" onClick={() => { setActiveFaction('snow'); setActiveTab('UNITS'); }}>
                      <span>Explore Frost units</span>
                      <span>→</span>
                    </button>
                  </div>

                  <div className="pt-6 sm:pt-0 sm:pl-6 space-y-2">
                    <div className="flex items-center gap-2">
                      <Flame className="h-4 w-4 text-rose-400" aria-hidden="true" />
                      <h3 className="font-almendra text-xl font-bold text-rose-400 tracking-wide">The Ash Legion</h3>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Break formations with volatile ground hazards, direct damage, forced displacement, and aggressive attacks.
                    </p>
                    <button className="text-xs font-semibold text-rose-400 hover:text-rose-300 transition-colors cursor-pointer inline-flex items-center gap-1 pt-1" onClick={() => { setActiveFaction('ash'); setActiveTab('UNITS'); }}>
                      <span>Explore Ash units</span>
                      <span>→</span>
                    </button>
                  </div>
                </div>
              </section>

              {/* Essential Terms Glossary */}
              <section className="pt-6 border-t border-slate-800">
                <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-slate-400">Core Concepts</span>
                <h2 className="font-almendra text-2xl sm:text-3xl font-bold text-white tracking-wide mt-0.5 mb-4">
                  Glossary
                </h2>
                <div className="divide-y divide-slate-800/80">
                  {[
                    { term: 'Agility', definition: 'How far a unit can move; having ≥ 1.5 more Agility than an attacker triggers Glancing (-15% damage).', icon: Footprints },
                    { term: 'Strength & Defense', definition: 'Combat stats modified by boosts, status, and terrain. Defense reduces damage by DEF / (DEF + 6).', icon: Zap },
                    { term: 'Control', definition: 'Expands territory influence; heavier units with Control ≥ 1.0 resist 1 tile of pushback.', icon: Map },
                    { term: 'Territory', definition: 'Claimed squares showing your faction’s control and presence across the map.', icon: Flag }
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <div key={item.term} className="py-3 flex items-start gap-3">
                        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                        <div>
                          <span className="font-almendra text-sm font-bold text-white tracking-wide">{item.term}</span>
                          <span className="text-xs text-slate-500 mx-2">—</span>
                          <span className="text-xs text-slate-300">{item.definition}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Threat Badges & Status Icons Legend */}
              <section id="rule-badges-legend" className="border-t border-slate-800 pt-8 space-y-6 scroll-mt-36">
                <div>
                  <h2 className="font-almendra text-xl sm:text-2xl font-bold text-white tracking-wide">
                    Threat Badges &amp; Status Icons
                  </h2>
                  <p className="mt-1 text-xs sm:text-sm text-slate-300 leading-relaxed max-w-3xl">
                    Every piece displays its live <span className="text-sky-300 font-semibold">Threat Tier (0–7)</span> and up to 3 active{' '}
                    <span className="text-amber-300 font-semibold">Status &amp; Shield Badges</span> in a single line along its top-right corner.
                  </p>
                </div>

                <div className="space-y-3 rounded-lg border border-slate-700/60 bg-slate-800/40 p-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Threat / Tier Rating (0–7) — Unit Tier + Live Buffs, Veteran, Shield &amp; Low-HP Modifiers
                  </div>
                  <div className="space-y-2.5">
                    {['snow', 'ash'].map((team) => (
                      <div key={team} className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                        <span className={`sm:w-12 shrink-0 text-xs font-bold uppercase tracking-wider ${team === 'snow' ? 'text-sky-300' : 'text-orange-300'}`}>
                          {team}
                        </span>
                        <div className="flex-1 grid grid-cols-8 place-items-center gap-1 sm:gap-2">
                          {[0, 1, 2, 3, 4, 5, 6, 7].map((tier) => (
                            <ThreatBadge key={`${team}-${tier}`} tier={tier} team={team} className="w-7 h-7 sm:w-9 sm:h-9 lg:w-10 lg:h-10" />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {BADGE_LEGEND.map((item) => {
                    const Icon = BADGE_ICON_MAP[item.icon] || Shield;
                    return (
                      <div key={item.name} className="flex items-start gap-2.5 rounded-lg border border-slate-700/60 bg-slate-800/35 px-3 py-2.5">
                        <div className={`mt-0.5 h-5 min-w-5 px-1 rounded-full border flex items-center justify-center gap-0.5 shrink-0 ${item.cls}`}>
                          <Icon className="w-3 h-3 shrink-0" strokeWidth={2.5} aria-hidden="true" />
                          {item.label && <span className="text-[9px] font-black leading-none pr-0.5">{item.label}</span>}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white">{item.name}</div>
                          <div className="text-[11px] text-slate-300 leading-snug">{item.description}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {/* ═══════════════════════════ COMMON RULES TAB ═══════════════════════════ */}
          {activeTab === 'RULES' && (
            <div className="space-y-12 animate-[fadeIn_0.3s_ease-out]">
              {/* Victory Condition */}
              <div className="border-b border-slate-800 pb-8">
                <div className="flex items-center gap-2 mb-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
                  <span className="text-[10px] uppercase font-bold tracking-[0.25em] text-amber-400">Goal of the Game</span>
                </div>
                <h1 className="font-almendra text-3xl sm:text-4xl lg:text-5xl font-bold text-white tracking-wide">
                  Defeat the Enemy Leader
                </h1>
                <p className="mt-2 text-sm text-slate-300 leading-relaxed max-w-3xl">
                  Kill the opposing Frost Lord or Ash Tyrant. Once the enemy leader's HP reaches 0, you win immediately.
                </p>
              </div>

              {/* Shared Foundation Rules */}
              <section aria-labelledby="foundation-heading">
                <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-slate-400">Basic Rules</span>
                <h2 id="foundation-heading" className="font-almendra text-2xl sm:text-3xl font-bold text-white tracking-wide mt-0.5 mb-6">
                  How Turns Work
                </h2>

                <div className="divide-y divide-slate-800/80">
                  {COMMON_RULES.filter((rule) => rule.title !== '3-Tier Formation Synergy').map((rule) => {
                    const Icon = rule.icon;
                    return (
                      <article id={`rule-${toRulebookId(rule.title)}`} key={rule.title} className="py-4.5 flex items-start gap-4 scroll-mt-36">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-amber-400 border border-slate-700/60 mt-0.5">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div>
                          <h3 className="font-almendra text-lg font-bold text-white tracking-wide">{rule.title}</h3>
                          <p className="mt-1 text-xs leading-relaxed text-slate-300 max-w-2xl">{rule.description}</p>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>

              {/* 3-Tier Formation Synergy Section */}
              <section id="rule-3-tier-formation-synergy" className="pt-6 border-t border-slate-800 scroll-mt-36">
                <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-slate-400">Positioning &amp; Grouping</span>
                <h2 className="font-almendra text-2xl sm:text-3xl font-bold text-white tracking-wide mt-0.5 mb-2">
                  3-Tier Formation Synergy
                </h2>
                <p className="text-xs leading-relaxed text-slate-300 max-w-3xl mb-6">
                  Units within 2.5 tiles form tactical synergies (Ice Wisps excluded).
                </p>

                <div className="grid gap-6 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-800">
                  <div className="pt-4 md:pt-0 md:pr-5">
                    <h3 className="font-almendra text-lg font-bold text-amber-300 tracking-wide mb-2">Apex (Top 3)</h3>
                    <p className="text-xs leading-relaxed text-slate-300">
                      Gain no grouping buffs themselves, but enable stronger Vanguard and Combined Arms formations.
                    </p>
                  </div>
                  <div className="pt-4 md:pt-0 md:px-5">
                    <h3 className="font-almendra text-lg font-bold text-sky-300 tracking-wide mb-2">Vanguards (Middle 4)</h3>
                    <p className="text-xs leading-relaxed text-slate-300">
                      Gain <span className="text-white font-semibold">+1 Strength</span>, <span className="text-white font-semibold">+1 Defense</span>, and <span className="text-white font-semibold">+0.1 Control</span> near an Apex or 2 other Vanguards.
                    </p>
                  </div>
                  <div className="pt-4 md:pt-0 md:pl-5">
                    <h3 className="font-almendra text-lg font-bold text-emerald-300 tracking-wide mb-2">Light (Bottom 3)</h3>
                    <ul className="space-y-1.5 text-xs leading-relaxed text-slate-300">
                      <li><span className="text-white font-semibold">Together:</span> +0.2 Control.</li>
                      <li><span className="text-white font-semibold">+ Vanguard:</span> +1 Defense, +0.2 Control.</li>
                      <li><span className="text-white font-semibold">Combined Arms:</span> +1 Strength, +1 Defense, +0.3 Control.</li>
                    </ul>
                  </div>
                </div>
              </section>

              {/* Dynamic Combat & Territory Section */}
              <section className="pt-6 border-t border-slate-800">
                <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-slate-400">Attacking & Board</span>
                <h2 className="font-almendra text-2xl sm:text-3xl font-bold text-white tracking-wide mt-0.5 mb-6">
                  Fighting and Tiles
                </h2>

                <div className="grid gap-8 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-800">
                  {/* Combat */}
                  <div id="rule-effective-strength" className="pr-0 md:pr-6 scroll-mt-36 space-y-4">
                    <div className="flex items-center gap-2.5">
                      <Swords className="h-5 w-5 text-rose-400" aria-hidden="true" />
                      <h3 className="font-almendra text-xl font-bold text-white tracking-wide">Attacking Enemies</h3>
                    </div>

                    <div className="space-y-3 text-xs text-slate-300">
                      <div className="flex items-start gap-2.5">
                        <span className="text-amber-400 font-bold">1.</span>
                        <span className="leading-relaxed">Select an enemy inside the red attack ring. Movement and attack reach can differ. Active abilities become available after your first two turns.</span>
                      </div>
                      <div className="flex items-start gap-2.5">
                        <span className="text-amber-400 font-bold">2.</span>
                        <span className="leading-relaxed">Base damage = <strong className="text-amber-300 font-medium">Strength</strong> × 6 / (<strong className="text-cyan-300 font-medium">Defense</strong> + 6), rounded to 0.1.</span>
                      </div>
                      <div className="flex items-start gap-2.5">
                        <span className="text-amber-400 font-bold">3.</span>
                        <span className="leading-relaxed">Combat modifiers: <strong className="text-emerald-300 font-medium">Momentum (+15%)</strong> for melee charges ≥ 2 tiles, <strong className="text-rose-300 font-medium">Point-Blank (-15%)</strong> for ranged attacks at melee range, and <strong className="text-sky-300 font-medium">Glancing (-15%)</strong> when defender Agility is ≥ 1.5 higher.</span>
                      </div>
                      <div className="flex items-start gap-2.5">
                        <span className="text-amber-400 font-bold">4.</span>
                        <span className="leading-relaxed">Their HP goes down. When HP reaches 0, the unit dies and leaves the board.</span>
                      </div>
                    </div>
                  </div>

                  {/* Territory */}
                  <div className="pt-6 md:pt-0 md:pl-6 space-y-4">
                    <div className="flex items-center gap-2.5">
                      <Map className="h-5 w-5 text-amber-400" aria-hidden="true" />
                      <h3 className="font-almendra text-xl font-bold text-white tracking-wide">Claiming Tiles</h3>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-300">
                      Moving onto an empty square paints it in your team’s color and claims it for your faction.
                    </p>
                    <p className="text-xs text-slate-400 leading-relaxed border-l-2 border-amber-400/50 pl-3">
                      More tiles on the board trigger unit abilities and give your team map control.
                    </p>
                  </div>
                </div>
              </section>

              {/* Landmarks */}
              <section aria-labelledby="landmarks-heading" className="pt-6 border-t border-slate-800">
                <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-slate-400">Special Landmark</span>
                <h2 id="landmarks-heading" className="font-almendra text-2xl sm:text-3xl font-bold text-white tracking-wide mt-0.5 mb-6">
                  The Sacred Shrine
                </h2>

                <article id="rule-sacred-shrine" className="max-w-2xl scroll-mt-36 space-y-4">
                  <div className="flex items-center gap-2.5">
                    <Landmark className="h-5 w-5 text-amber-400" aria-hidden="true" />
                    <h3 className="font-almendra text-xl font-bold text-amber-300 tracking-wide">The Center Shrine</h3>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-300">
                    A 2×2 zone in the exact center of the arena. Slaying an enemy here empowers your unit with permanent <span className="font-semibold text-amber-300">+1 Power</span> and adds 1 sacrificial charge.
                  </p>
                  <div className="space-y-2 text-xs">
                    <div className="border-l-2 border-amber-400/50 pl-3 py-0.5">
                      <span className="font-semibold text-amber-300">At 2 charges:</span>
                      <span className="text-slate-300 ml-1.5">The Shrine overloads and traps the unit upon the altar.</span>
                    </div>
                    <div className="border-l-2 border-rose-400/50 pl-3 py-0.5">
                      <span className="font-semibold text-rose-300">Release:</span>
                      <span className="text-slate-300 ml-1.5">Free the trapped unit: lose 2 HP, 1 Strength, and become Rooted for 3 turns.</span>
                    </div>
                  </div>
                  <button className="text-xs font-semibold text-amber-400 hover:text-amber-300 transition-colors cursor-pointer inline-flex items-center gap-1 pt-1" onClick={() => setActiveTab('ASCENSION')}>
                    <span>See Ascension rewards</span>
                    <span>→</span>
                  </button>
                </article>
              </section>

              {/* Special Terrain & Status Reference */}
              <section className="pt-6 border-t border-slate-800">
                <div className="grid gap-8 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-800">
                  {/* Terrain */}
                  <div className="pr-0 md:pr-6 space-y-4">
                    <div className="flex items-center gap-2.5">
                      <Map className="h-5 w-5 text-cyan-400" aria-hidden="true" />
                      <h3 className="font-almendra text-xl font-bold text-white tracking-wide">Special Terrain</h3>
                    </div>
                    <div className="divide-y divide-slate-800/80">
                      {TERRAIN_RULES.map((terrain) => (
                        <div id={`terrain-${toRulebookId(terrain.name)}`} key={terrain.name} className="py-4 scroll-mt-36">
                          <h4 className={`font-almendra text-sm font-bold tracking-wide ${terrain.color}`}>{terrain.name}</h4>
                          <p className="mt-0.5 text-xs text-slate-300 leading-relaxed">{terrain.description}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Status */}
                  <div className="pt-6 md:pt-0 md:pl-6 space-y-4">
                    <div className="flex items-center gap-2.5">
                      <Shield className="h-5 w-5 text-amber-400" aria-hidden="true" />
                      <h3 className="font-almendra text-xl font-bold text-white tracking-wide">Status Reference</h3>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
                      {STATUS_RULES.map((status) => (
                        <div id={`status-${toRulebookId(status.name)}`} key={status.name} className="py-2.5 border-b border-slate-800/60 scroll-mt-36">
                          <h4 className={`font-almendra text-sm font-bold tracking-wide ${status.color}`}>{status.name}</h4>
                          <p className="mt-0.5 text-xs text-slate-300 leading-relaxed">{status.description}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </section>

              {/* Threat Badges & Status Icons Legend */}
              <section id="rule-badges-legend" className="border-t border-slate-800 pt-8 space-y-6 scroll-mt-36">
                <div>
                  <h2 className="font-almendra text-xl sm:text-2xl font-bold text-white tracking-wide">
                    Threat Badges &amp; Status Icons
                  </h2>
                  <p className="mt-1 text-xs sm:text-sm text-slate-300 leading-relaxed max-w-3xl">
                    Every piece displays its live <span className="text-sky-300 font-semibold">Threat Tier (0–7)</span> and up to 3 active{' '}
                    <span className="text-amber-300 font-semibold">Status &amp; Shield Badges</span> in a single line along its top-right corner.
                  </p>
                </div>

                <div className="space-y-3 rounded-lg border border-slate-700/60 bg-slate-800/40 p-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Threat / Tier Rating (0–7) — Unit Tier + Live Buffs, Veteran, Shield &amp; Low-HP Modifiers
                  </div>
                  <div className="space-y-2.5">
                    {['snow', 'ash'].map((team) => (
                      <div key={team} className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                        <span className={`sm:w-12 shrink-0 text-xs font-bold uppercase tracking-wider ${team === 'snow' ? 'text-sky-300' : 'text-orange-300'}`}>
                          {team}
                        </span>
                        <div className="flex-1 grid grid-cols-8 place-items-center gap-1 sm:gap-2">
                          {[0, 1, 2, 3, 4, 5, 6, 7].map((tier) => (
                            <ThreatBadge key={`${team}-${tier}`} tier={tier} team={team} className="w-7 h-7 sm:w-9 sm:h-9 lg:w-10 lg:h-10" />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {BADGE_LEGEND.map((item) => {
                    const Icon = BADGE_ICON_MAP[item.icon] || Shield;
                    return (
                      <div key={item.name} className="flex items-start gap-2.5 rounded-lg border border-slate-700/60 bg-slate-800/35 px-3 py-2.5">
                        <div className={`mt-0.5 h-5 min-w-5 px-1 rounded-full border flex items-center justify-center gap-0.5 shrink-0 ${item.cls}`}>
                          <Icon className="w-3 h-3 shrink-0" strokeWidth={2.5} aria-hidden="true" />
                          {item.label && <span className="text-[9px] font-black leading-none pr-0.5">{item.label}</span>}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white">{item.name}</div>
                          <div className="text-[11px] text-slate-300 leading-snug">{item.description}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {/* ═══════════════════════════ ASCENSION TAB ═══════════════════════════ */}
          {activeTab === 'ASCENSION' && (
            <div className="space-y-12 animate-[fadeIn_0.3s_ease-out]">
              <div className="border-b border-slate-800 pb-8">
                <div className="flex items-center gap-2 mb-2">
                  <Sparkles className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  <span className="text-xs uppercase tracking-widest text-amber-400 font-semibold">Special Mechanics</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-medium text-white tracking-tight">Ascension Paths</h1>
                <p className="mt-2 text-sm text-slate-300 leading-relaxed max-w-3xl">
                  When a faction's unit is <span className="text-rose-400 font-semibold">Trapped</span> on the Overloaded
                  Shrine, their controller may <span className="text-amber-400 font-semibold">Sacrifice</span> it to unlock
                  a permanent Ascension. Choose between <span className="text-amber-400 font-semibold">Option A</span> (targeted unit upgrade) or{' '}
                  <span className="text-emerald-400 font-semibold">Option B</span> (faction-wide passive buff).
                </p>
              </div>

              {/* Roles List - Clean Line-Separated Entries */}
              <div className="divide-y divide-slate-800/80">
                {[...ASCENSION_ROLES].sort((a, b) => a.unit.localeCompare(b.unit)).map((r) => (
                  <article id={`ascension-${toRulebookId(r.unit)}`} key={r.unit} className="py-6 scroll-mt-36">
                    <div className="flex items-center justify-between gap-4 mb-3">
                      <h2 className="text-lg font-semibold text-white tracking-wide">{r.unit}</h2>
                      <div className="flex gap-3 text-xs">
                        {r.faction === 'snow' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-400/10 border border-cyan-400/25 text-cyan-300 font-medium">
                            <Snowflake className="h-3.5 w-3.5" aria-hidden="true" /> Snow
                          </span>
                        )}
                        {r.faction === 'ash' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-400/10 border border-rose-400/25 text-rose-400 font-medium">
                            <Flame className="h-3.5 w-3.5" aria-hidden="true" /> Ash
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-800/80">
                      <div className="pr-0 sm:pr-4 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-400/15 text-amber-300 uppercase tracking-wide">Option A</span>
                          <span className="text-xs font-semibold text-white">{r.A.name}</span>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed pt-1">
                          {ascFaction === 'snow' ? r.A.snowDesc || r.A.desc
                            : ascFaction === 'ash' ? r.A.ashDesc || r.A.desc
                              : r.A.desc}
                        </p>
                      </div>

                      <div className="pt-4 sm:pt-0 sm:pl-4 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-400/15 text-emerald-300 uppercase tracking-wide">Option B</span>
                          <span className="text-xs font-semibold text-white">{r.B.name}</span>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed pt-1">{r.B.desc}</p>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}

          {/* ═══════════════════════════ UNITS TAB ═══════════════════════════ */}
          {activeTab === 'UNITS' && (
            <div className="space-y-12">
              <div className="border-b border-slate-800 pb-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
                <div key={activeFaction} className="guide-panel-enter">
                  <div className={`flex items-center gap-2 mb-2 ${activeFaction === 'snow' ? 'text-cyan-400' : 'text-rose-400'}`}>
                    {activeFaction === 'snow' ? <Snowflake className="h-4 w-4" aria-hidden="true" /> : <Flame className="h-4 w-4" aria-hidden="true" />}
                    <span className="text-xs uppercase tracking-widest font-semibold">Unit Catalog</span>
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-medium text-white tracking-tight">
                    {activeFaction === 'snow' ? 'The Frost Host' : 'The Ash Legion'}
                  </h1>
                  <p className="mt-2 text-sm text-slate-300 leading-relaxed max-w-2xl">
                    {activeFaction === 'snow'
                      ? 'A disciplined force built around control, protection, healing, and glacial terrain.'
                      : 'An aggressive force built around direct damage, disruption, hazards, and relentless pressure.'}
                  </p>
                </div>

                {/* Faction Segmented Selector */}
                <div role="radiogroup" aria-label="Unit faction" className="relative inline-grid grid-cols-2 rounded-lg bg-slate-800/80 p-1 border border-slate-700/60 self-start md:self-auto shrink-0">
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-md shadow-xs transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      activeFaction === 'snow'
                        ? 'translate-x-0 bg-cyan-400'
                        : 'translate-x-full bg-rose-500'
                    }`}
                  />
                  <button
                    role="radio"
                    aria-checked={activeFaction === 'snow'}
                    className={`relative z-10 min-h-8 flex items-center justify-center gap-1.5 px-4 py-1 rounded-md text-xs font-medium transition-colors duration-200 cursor-pointer ${
                      activeFaction === 'snow'
                        ? 'text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                    onClick={() => setActiveFaction('snow')}
                  >
                    <Snowflake className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Frost Host</span>
                  </button>
                  <button
                    role="radio"
                    aria-checked={activeFaction === 'ash'}
                    className={`relative z-10 min-h-8 flex items-center justify-center gap-1.5 px-4 py-1 rounded-md text-xs font-medium transition-colors duration-200 cursor-pointer ${
                      activeFaction === 'ash'
                        ? 'text-white font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                    onClick={() => setActiveFaction('ash')}
                  >
                    <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Ash Legion</span>
                  </button>
                </div>
              </div>

              {/* Units Grid - Clean Line-Separated Entries with Portrait and Stats */}
              <div key={activeFaction} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 guide-panel-enter">
                {UNIT_PROFILES[activeFaction].map((unit) => (
                  unit.name === 'Frost Lord' ? (
                    <FrostLordCard key={`${activeFaction}-${unit.name}`} unit={unit} />
                  ) : (
                  <article
                    id={`unit-${activeFaction}-${toRulebookId(unit.name)}`}
                    key={`${activeFaction}-${unit.name}`}
                    className="scroll-mt-36 flex flex-col justify-between border-b border-slate-800/80 pb-6"
                  >
                    <div>
                      {/* Portrait Header */}
                      <div className="relative h-44 bg-slate-900/60 rounded-xl overflow-hidden border border-slate-800/80 flex items-center justify-center mb-4">
                        <img
                          src={unit.portrait}
                          alt={unit.name}
                          loading="lazy"
                          decoding="async"
                          className="w-32 h-32 object-contain hover:scale-105 transition-transform duration-300"
                        />
                      </div>

                      {/* Name & Title */}
                      <h2 className="text-lg font-semibold text-white tracking-wide">{unit.name}</h2>
                      <p className="text-xs text-slate-400 italic mt-0.5 mb-3">{unit.title}</p>

                      {/* Stats Inline Bar */}
                      <div className="grid grid-cols-5 gap-1 text-center py-2 border-y border-slate-800/80 mb-4">
                        {Object.entries(unit.stats).map(([stat, val]) => (
                          <div key={stat}>
                            <div className="text-[9px] text-slate-400 uppercase font-medium">{stat}</div>
                            <div className="text-xs font-bold text-white font-mono mt-0.5">{val}</div>
                          </div>
                        ))}
                      </div>

                      {/* Abilities */}
                      <div className="space-y-2">
                        {unit.abilities.map((ability, abIdx) => (
                          <div key={abIdx} className="space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <span className={`text-[9px] px-1 py-0.2 rounded font-semibold uppercase ${
                                ability.type === 'Active'
                                  ? 'text-amber-300'
                                  : ability.type === 'Veteran'
                                    ? 'text-blue-300'
                                    : 'text-emerald-300'
                              }`}>
                                [{ability.type}]
                              </span>
                              <span className="text-xs font-semibold text-slate-200">{ability.name}</span>
                            </div>
                            <p className="text-[11px] text-slate-300 leading-relaxed pl-1">{ability.desc}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </article>
                  )
                ))}
              </div>
            </div>
          )}
        </main>

        {/* Minimal Footer */}
        <footer className="w-full border-t border-outline/20 bg-void-black/60 backdrop-blur-xs py-5 font-label-caps text-[11px] tracking-[0.18em] uppercase text-on-surface-variant mt-auto">
          <div className="max-w-5xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
            <span className="text-on-surface-variant/70">Mythic Territories</span>
            <div className="flex gap-6">
              <a
                href="/rules"
                onClick={(e) => { e.preventDefault(); handleNavigate('GUIDE'); }}
                className="text-ember-gold transition-colors cursor-pointer flex items-center gap-1.5 font-semibold"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Rules</span>
              </a>
              <a
                href="/?page=tutorial"
                onClick={(e) => { e.preventDefault(); handleNavigate('TUTORIAL'); }}
                className="hover:text-ember-gold transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <span>Learn to Play</span>
              </a>
              <a
                href="/notes"
                onClick={(e) => { e.preventDefault(); handleNavigate('NOTES'); }}
                className="hover:text-pure-snow transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <ScrollText className="h-3.5 w-3.5" />
                <span>Updates</span>
              </a>
              <button
                onClick={() => handleNavigate('SETTINGS')}
                className="hover:text-pure-snow transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <SettingsIcon className="h-3.5 w-3.5" />
                <span>Settings</span>
              </button>
            </div>
          </div>
        </footer>
      </div>
    </>
  );
}
