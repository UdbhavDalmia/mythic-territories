import React, { useRef, useState, useEffect } from 'react';
import { Plus } from "lucide-react";
import { SlidersHorizontal } from "lucide-react";
import { Minus } from "lucide-react";
import { ChevronDown } from "lucide-react";
import { BookOpen } from "lucide-react";

export const UPCOMING_PATCHES = [
  {
    version: "2.1",
    title: "Path of the Tactician",
    date: "Upcoming",
    tags: ["Upcoming", "Major Update"],
    colorTheme: "gold",
    summary: "A swifter, sharper age of warfare arrives. Version 2.1 introduces compact Quick (8×8) skirmishes and refined Classic (9×9) wars, an interactive Learn to Play training hall, live combat previews before you commit a strike, and cleaner guidance across desktop and mobile.",
    highlights: [
      {
        text: "Quick Battle (8×8 Skirmish): Every clash doesn't need to be a marathon siege. Quick Battle reshapes the arena into a tight 8×8 grid with 6 champions per side, pulling both armies straight into the decisive frontline within moments. Outer-ring stalling and shrine overload traps are removed so the path to victory stays fierce and readable: position smartly, seize tempo, and shatter the opposing leader. Each format keeps its own independent local save slots so your Quick duels never overwrite Classic campaigns.",
        type: "Added"
      },
      {
        text: "Both armies begin with two turns of cooldown on active abilities. Basic attack reach drops by 0.1 tiles for melee and 0.4 for ranged units. Movement is unchanged. Frostfall Blessing shields one ally on cast and heals up to one ally per healing pulse. Frost Shower deals 3.8 base damage before defense. Classic protects up to two allies and retains 4 base damage.",
        type: "Reworked"
      },
      {
        text: "Classic Format (9×9 War): The full strategic war has been honed onto a sharper 9×9 battlefield with 8 champions per side, a 5-tile central shrine cross, and a 25-tile territory threshold to unlock faction passives. Every step toward the center carries real weight, forcing earlier contests over shrine charges, traps, and border control.",
        type: "Added"
      },
      {
        text: "Learn to Play (Interactive Tutorial): New commanders can now learn directly on the board instead of wading through walls of text. Accessible from the Home screen, Mode Select, and Rulebook, the lazy-loaded training hall features 7 core Quick lessons covering leaders, movement, reading damage, attacking, abilities, winning, and an open opening move. Optional tracks let you command from the rotated Ash perspective and practice Classic 9×9 territory, shrine captures, and trap choices. All progress is stored locally without touching timers, accounts, or battle saves.",
        type: "Added"
      },
      {
        text: "Staged Replies & Live Attack Previews: Lessons keep the battlefield visible when complete so you see the exact aftermath of your strike, and scripted enemy replies unfold on a clear beat so turn handoffs feel natural. In live matches, hovering or tapping an enemy with an attacker selected previews projected damage, shield absorption, remaining HP, and conditional passive warnings before you commit — without mutating the turn or locking you in.",
        type: "Added"
      },
      {
        text: "Command Deck Guidance & Turn Summary: A single live prompt on desktop and inside the mobile Command Deck header tells you exactly what your next click does, whether you're picking a unit, choosing a destination, targeting an ability, or backing out with Escape or Cancel. After every action, the command strip summarizes what just happened and whose banner moves next, while ability buttons clearly show concise effects and cooldown reasons.",
        type: "Reworked"
      },
      {
        text: "Optional Control Help & Leader-Duel Pursuit: Local matches now offer a quiet, dismissible Show Controls link after 12 seconds of inactivity with a persistent opt-out once you're comfortable. Underneath, the AI also gained sharper endgame instincts: when only the two opposing leaders remain standing, it presses forward to close the gap rather than circling endlessly into stalled draws.",
        type: "Added"
      },
      {
        text: "Mobile Layout & Viewport Scrolling Fixes: Viewport clipping on the Home, Settings, and Tutorial screens has been cleared so smaller phones scroll smoothly without hidden buttons or cropped copy. The tutorial arena automatically scales and centers inside every viewport while keeping the header and Command Deck comfortably reachable.",
        type: "Reworked"
      }
    ]
  }
];

export const PATCHES = [
  {
    version: "2.0",
    title: "Dawn of the Ascendants",
    date: "26/12/2026",
    tags: ["Latest", "Major Release"],
    colorTheme: "ice",
    summary: "Mythic Territories v2.0 is live! Two rebuilt factions clash under a smarter, faster AI commander. Pick your opponent's doctrine, watch the tide of war shift in real time, and carry unfinished battles right where you left them.",
    highlights: [
      {
        text: "Solo vs AI Commanders & Doctrines: The single-player war returns completely forged from scratch. Challenge Easy, Normal, or Hard AI opponents across three distinct battlefield personalities: Balanced adapts cleanly to both offense and defense, Aggressor hunts your leader relentlessly across the board, and Turtle fortifies key lanes to punish reckless dives. Each move runs on a dedicated tactical search designed to keep pressure fair and engaging without endless waits.",
        type: "Added"
      },
      {
        text: "Rebuilt AI Search Engine & Device Efficiency: Core board cloning, territory syncing, formation synergy checks, and tactical evaluation were refactored to eliminate redundant calculations across thousands of simulated branches. Hard commanders search substantially deeper inside the same turn budget while staying smooth and responsive on both desktop browsers and mid-range phones.",
        type: "Reworked"
      },
      {
        text: "Saved Battles (Local Auto-Save & Resume): Long campaigns no longer vanish when you close a tab. Unfinished local matches automatically persist on your device in dedicated slots — 2 for Pass & Play and 1 for each AI difficulty — so you can pause a fierce siege, inspect the lobby, and jump straight back onto the exact turn where you left off.",
        type: "Added"
      },
      {
        text: "Live Evaluation Bar: In local battles, a live momentum bar tracks which army currently holds the advantage after every single move, helping you spot blunders and turning points as they happen. During online PvP, the evaluation stays sealed until the final blow lands so psychological pressure and hidden bluffs stay completely intact.",
        type: "Added"
      },
      {
        text: "Frost & Ash Sustain Rebalance: To sharpen pacing and keep protracted heals from dragging matches into attrition stalemates, key sustain and chip numbers were tuned across both realms. Frostfall Blessing zone damage dropped from 2 to 1.5 across its pulses, Glacial Fracture's damaging remnant shortened from 2 turns to 1, and A Cold Farewell's storm was trimmed from 4 turns (1 HP/turn) down to 3 turns (0.5 HP/turn). Soul Linker's Cold Snap heal fell from 2 to 1 HP (Soul Anchor from 3 to 1.5 HP), while Ash's Siphoning Embers Ascension doubled its kill heal from 0.5 to 1 HP.",
        type: "Reworked"
      },
      {
        text: "Status Effects, Animations & Pillar Readability: Combat feedback took a major leap forward with a dedicated Dazed status icon and warning toasts, upgraded ranged projectile animations for Slag Mortar and Obsidian Binder, and tightened Obsidian Pillar shield targeting so defensive barriers protect allies where they actually absorb real threats.",
        type: "Added"
      },
      {
        text: "Territory Control & Formation Overhaul: Unit positioning matters more than ever. Every step claims map ground and feeds dynamic formation synergies between nearby allies within 2.5 tiles, rewarding disciplined combined-arms lines while keeping Frost and Ash rosters updated across stats, abilities, and veteran upgrades.",
        type: "Reworked"
      },
      {
        text: "Battlefield Presentation & Visual Polish: From dynamic viewport height scaling to refreshed obsidian-and-ember framing, unit portraits, and spell effects, the entire interface was tightened to keep the board sharp, legible, and atmospheric across every screen size.",
        type: "Reworked"
      }
    ]
  },
  {
    version: "1.9",
    title: "The Royal Primal Overhaul",
    date: "12/05/2026",
    tags: ["Update"],
    colorTheme: "ice",
    summary: "The two sovereigns take center stage with a sweeping visual transformation, introducing a dramatic 3D clash intro, reworked royal commander artwork, and the darker obsidian theme that defines the modern arena.",
    highlights: [
      {
        text: "3D Clash Arena Intro: Opening a match now sweeps across a 3D perspective arena before settling into the tactical grid, setting the stage for the duel between Frost and Ash before the first command is ever given.",
        type: "Added",
        icon: "celebration",
        color: "text-ice-light"
      },
      {
        text: "Royal Commander Artwork & Silhouettes: Both the Frost Lord and Ash Tyrant received completely reworked portraits and board visuals so the two opposing leaders read immediately across crowded mid-game fights.",
        type: "Reworked",
        icon: "portrait",
        color: "text-ice-light"
      },
      {
        text: "Obsidian Interface Theme: Replaced legacy bright borders and panels with a darker obsidian foundation. The higher contrast makes health bars, target highlights, faction borders, and spell effects pop effortlessly.",
        type: "Reworked",
        icon: "palette",
        color: "text-ice-light"
      }
    ]
  },
  {
    version: "1.8",
    title: "Realms United: Online Multiplayer",
    date: "29/04/2026",
    tags: ["Multiplayer"],
    colorTheme: "magma",
    summary: "Commanders across the realms can finally clash face to face. Real-time online rooms, matchmaking, touch-friendly controls, and haptic feedback brought Mythic Territories into live PvP.",
    highlights: [
      {
        text: "Online Multiplayer Rooms & Matchmaking: Players can now host private rooms with shareable codes, jump straight into live matchmaking, and play synchronized turn-by-turn matches with reconnect support if a connection dips mid-battle.",
        type: "Added",
        icon: "language",
        color: "text-magma-core"
      },
      {
        text: "Legacy AI Retired for Overhaul: The original single-player AI was temporarily pulled from the lobby to clear the way for the far stronger, personality-driven v2.0 tactical engine.",
        type: "Removed",
        icon: "smart_toy",
        color: "text-magma-core"
      },
      {
        text: "Mobile Touch Controls & Haptics: Introduced a touch-tuned control layout with responsive hit targets and optional haptic feedback so selecting units, navigating tiles, and landing strikes feels crisp on phones.",
        type: "Added",
        icon: "devices",
        color: "text-magma-core"
      }
    ]
  },
  {
    version: "1.6",
    title: "The Architect's Rebirth",
    date: "30/03/2026",
    tags: ["Major Milestone"],
    colorTheme: "gold",
    summary: "The battlefield itself became a living weapon. Contested rifts, collapsing terrain, Sacred Ascension paths, and Veteran promotions reshaped every match into a high-stakes contest for ancient power.",
    highlights: [
      {
        text: "Abyssal Forge & Elemental Cores: Dynamic rifts now reward armies bold enough to hold contested ground. Dominating a rift unlocks Elemental Cores that swing momentum in favor of the side controlling the center.",
        type: "Added",
        icon: "security",
        color: "text-ember-gold"
      },
      {
        text: "Void Collapse: When contested conduits expire, unstable ground gives way and fractures into hazardous terrain, cutting off old lanes and forcing both commanders to adapt their formations on the fly.",
        type: "Added",
        icon: "volcano",
        color: "text-magma-core"
      },
      {
        text: "Sacred Ascension Paths: At the altar, armies can choose between branching Ascension upgrades tailored to their surviving champions, letting you pivot into aggressive, defensive, or utility-heavy endgame doctrines.",
        type: "Added",
        icon: "star",
        color: "text-ice-light"
      },
      {
        text: "Veteran Ranks: Champions who prove themselves through multiple eliminations rise to Veteran status, unlocking permanent passive enhancements that make protecting your seasoned fighters genuinely thrilling.",
        type: "Added",
        icon: "military_tech",
        color: "text-ember-gold"
      },
      {
        text: "Leader Auras & Ultimate Effects: Reworked both sovereigns' visual effects and passive auras so their presence radiates across nearby allies and clearly telegraphs threat zones on the board.",
        type: "Reworked",
        icon: "energy_savings_leaf",
        color: "text-secondary"
      }
    ]
  }
];

export const HISTORICAL_PATCHES = [
  {
    version: "1.5",
    title: "The Specialist Update",
    date: "12/11/2025",
    colorTheme: "ice",
    bullets: [
      {
        prefix: "Specialist Roster Overhaul: Early generic rank-and-file fighters were rebuilt into distinct specialist roles. Every champion now brings a dedicated tactical job, clearer strengths, and sharper counterplay when paired with allies.",
        type: "Reworked",
        color: "text-ice-light"
      },
      {
        prefix: "Contested Conduit Rules: Refined how Conduit Link resolves when an enemy forces its way into an active rift, closing ambiguous edge cases and keeping teleport pressure fair for both sides.",
        type: "Reworked",
        color: "text-ice-light"
      }
    ]
  },
  {
    version: "1.4.1",
    title: "Primal Reckoning",
    date: "08/11/2025",
    colorTheme: "magma",
    bullets: [
      {
        prefix: "Shrine Trap & Sacrifice Dilemma: Overloading the central shrine now snares a champion inside a dramatic risk-reward choice: Release them safely back to the fight, or pay the irreversible price of Sacrifice for lasting team power.",
        type: "Reworked",
        color: "text-magma-core"
      },
      {
        prefix: "Steal Sacrifice: Opposing commanders can now contest a trapped enemy and seize the sacrifice reward out from under their rival if they move decisively.",
        type: "Added",
        color: "text-magma-core"
      },
      {
        prefix: "Elemental Ability Synergies: Layered fresh interactions across both rosters so combinations of status effects, pulls, walls, and AoE strikes reward clever planning.",
        type: "Added",
        color: "text-magma-core"
      }
    ]
  },
  {
    version: "1.4",
    title: "The Maker's Gaze",
    date: "30/10/2025",
    colorTheme: "gold",
    bullets: [
      {
        prefix: "First Single-Player AI: Launched the original automated opponent so players could test builds, openings, and matchups solo before challenging friends.",
        type: "Added",
        color: "text-ember-gold"
      },
      {
        prefix: "Battlefield Ability Effects: Upgraded animations and elemental particle bursts across signature skills to make heavy hits and area spells feel more impactful.",
        type: "Reworked",
        color: "text-ember-gold"
      },
      {
        prefix: "Cooldown & Balance Tuning: Adjusted early cooldown windows and damage curves to curb repetitive casting loops and widen viable strategies.",
        type: "Reworked",
        color: "text-ember-gold"
      }
    ]
  },
  {
    version: "1.3.1",
    title: "QoL & Balance Pass",
    date: "10/10/2025",
    colorTheme: "ice",
    bullets: [
      {
        prefix: "Mobile Layout Cleanup: Reordered cramped mobile panels and resolved overlapping UI elements so smaller screens stayed legible mid-turn.",
        type: "Reworked",
        color: "text-ice-light"
      },
      {
        prefix: "Shrine Stalemate Rule: Added a formal draw outcome when both opposing leaders fall simultaneously during an explosive exchange.",
        type: "Added",
        color: "text-ice-light"
      },
      {
        prefix: "Rift Assault Cost: Introduced a real turn penalty on aggressive rift dives so high-reward plays always carry meaningful tactical risk.",
        type: "Reworked",
        color: "text-ice-light"
      }
    ]
  },
  {
    version: "1.3",
    title: "The Awakened Conduit",
    date: "07/10/2025",
    colorTheme: "gold",
    bullets: [
      {
        prefix: "Cohesive Unit Artwork: Replaced early placeholder visuals with illustrated unit portraits and sharper tokens across both Frost and Ash.",
        type: "Reworked",
        color: "text-ember-gold"
      },
      {
        prefix: "Responsive Cross-Device Framing: Rebuilt board and HUD framing to scale cleanly between desktop monitors and handheld phones.",
        type: "Reworked",
        color: "text-ember-gold"
      },
      {
        prefix: "Conduit Link Teleportation: Introduced linked rift warping and anchor buffs, opening sudden flank routes across the battlefield.",
        type: "Added",
        color: "text-ember-gold"
      }
    ]
  },
  {
    version: "1.2",
    title: "Realms of Chaos",
    date: "28/09/2025",
    colorTheme: "magma",
    bullets: [
      {
        prefix: "Arcane Rifts: Cracked open dynamic rift zones across the map that draw both armies out of passive positioning and reward bold territorial pushes.",
        type: "Added",
        color: "text-magma-core"
      },
      {
        prefix: "Shrine Crucible Overload: Added escalating overload effects to the central shrine, turning mid-game captures into decisive flashpoints.",
        type: "Reworked",
        color: "text-magma-core"
      },
      {
        prefix: "Battle Event Log: Added a live match log capturing major eliminations, shrine triggers, and turning points as the battle unfolds.",
        type: "Added",
        color: "text-magma-core"
      }
    ]
  },
  {
    version: "1.1",
    title: "Winds of Time",
    date: "22/09/2025",
    colorTheme: "ice",
    bullets: [
      {
        prefix: "First Visual Theme Pass: Unified the early battlefield under a dedicated Frost-and-Ash contrast palette so opposing territory and units read at a glance.",
        type: "Reworked",
        color: "text-ice-light"
      },
      {
        prefix: "Competitive Turn Timer: Added an optional match clock to keep head-to-head tactical duels brisk and decisive.",
        type: "Added",
        color: "text-ice-light"
      }
    ]
  },
  {
    version: "1.0",
    title: "Awakening of the Realms",
    date: "21/09/2025",
    colorTheme: "gold",
    bullets: [
      {
        prefix: "Initial Release: The first playable chapter of Mythic Territories — turn-based tactical warfare between the armies of Frost and Ash, built around smart positioning, territory control, and defeating the opposing leader.",
        type: "Added",
        color: "text-ember-gold"
      }
    ]
  }
];

const CATEGORY_STYLES = {
  Added: {
    icon: Plus,
    className: 'border-ice-light/25 bg-ice-light/10 text-ice-light',
    textClass: 'text-ice-light'
  },
  Reworked: {
    icon: SlidersHorizontal,
    className: 'border-ember-gold/25 bg-ember-gold/10 text-ember-gold',
    textClass: 'text-ember-gold'
  },
  Removed: {
    icon: Minus,
    className: 'border-magma-core/25 bg-magma-core/10 text-magma-core',
    textClass: 'text-magma-core'
  }
};

const getCategory = (text, explicitType) => {
  if (explicitType && CATEGORY_STYLES[explicitType]) return explicitType;
  const value = text.toLowerCase();
  if (value.includes('removed') || value.includes('removal') || value.includes('deleted')) return 'Removed';
  if (value.includes('added') || value.includes('new ') || value.includes('introduced')) return 'Added';
  return 'Reworked';
};

const splitChange = (text) => {
  const separator = text.indexOf(':');
  if (separator === -1) return { title: 'Update', description: text };
  return {
    title: text.slice(0, separator).trim(),
    description: text.slice(separator + 1).trim()
  };
};

const getScope = (text) => {
  const value = text.toLowerCase();
  if (/(visual|animation|interface|mobile|portrait|aesthetic|performance|layout|scrolling|theme)/.test(value)) return 'Presentation';
  if (/(multiplayer|ai |artificial intelligence|matchmaking|room|saved battles|solo vs ai|tutorial)/.test(value)) return 'Game modes';
  return 'Gameplay';
};

export const versionId = (version) => `version-${String(version).replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase()}`;

export function ChangeRow({ text, type }) {
  const category = getCategory(text, type);
  const scope = getScope(text);
  const { title, description } = splitChange(text);
  const categoryStyle = CATEGORY_STYLES[category];
  const Icon = categoryStyle.icon;

  return (
    <li className="py-6 sm:py-7 first:pt-5 last:pb-3">
      <div className="mb-2.5 flex flex-wrap items-center gap-2.5">
        <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/[0.04] border border-white/10 ${categoryStyle.textClass}`}>
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <h4 className="font-almendra text-lg sm:text-[22px] font-bold tracking-wide text-pure-snow leading-tight">
          {title}
        </h4>
        <span className={`rounded-full px-2 py-0.5 bg-white/[0.05] border border-white/10 font-label-caps text-[9px] tracking-[0.2em] uppercase ${categoryStyle.textClass}`}>
          {category}
        </span>
        <span className="font-label-caps text-[9px] tracking-[0.2em] uppercase text-on-surface-variant/65">
          {scope}
        </span>
      </div>
      <p className="text-sm sm:text-[15px] leading-[1.7] text-slate-300/85 max-w-3xl pl-0 sm:pl-9">
        {description}
      </p>
    </li>
  );
}

export function ReleaseCard({ patch, expanded, onToggle, onViewRules, featured = false, upcoming = false, archived = false }) {
  const changes = patch.highlights?.map((item) => ({ text: item.text, type: item.type })) || patch.bullets?.map((item) => ({ text: item.prefix, type: item.type })) || [];
  const summary = patch.summary || (changes.length ? splitChange(changes[0].text).description : '');
  const articleRef = useRef(null);
  const headerRef = useRef(null);
  const [pinState, setPinState] = useState({ pinned: false, height: 0, edge: 'top' });

  useEffect(() => {
    if (!expanded) return undefined;
    const onScroll = () => {
      const el = articleRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const h = headerRef.current ? headerRef.current.offsetHeight : 96;
      const shouldPin = rect.top < 52 && rect.bottom > 52 + h + 40;
      const edge = rect.top >= 52 ? 'top' : 'bottom';
      setPinState((prev) =>
        prev.pinned === shouldPin && prev.height === h && prev.edge === edge
          ? prev
          : { pinned: shouldPin, height: h, edge }
      );
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [expanded]);

  const pinnedActive = expanded && pinState.pinned;

  const titleInner = (
    <div className="w-full flex items-start justify-between gap-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2.5 mb-2">
          <span className="font-mono text-xs font-bold text-amber-400 tracking-wider px-2 py-0.5 rounded bg-amber-400/10 border border-amber-400/25">
            v{patch.version}
          </span>
          {upcoming && (
            <span className="text-[9px] uppercase font-bold tracking-[0.18em] px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-400/35">
              Upcoming
            </span>
          )}
          {featured && (
            <span className="text-[9px] uppercase font-bold tracking-[0.18em] px-2.5 py-0.5 rounded-full bg-amber-400/15 text-amber-300 border border-amber-400/30">
              Latest Release
            </span>
          )}
          {archived && (
            <span className="text-[9px] uppercase font-bold tracking-[0.18em] px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700">
              Legacy
            </span>
          )}
          <span className="text-slate-600 text-xs">•</span>
          <time className="text-xs text-slate-400 font-mono tracking-wide">{patch.date}</time>
        </div>

        <h3 className="font-almendra text-2xl sm:text-[28px] font-bold text-white group-hover:text-amber-300 transition-colors tracking-wide leading-snug">
          {patch.title}
        </h3>

        {!expanded && summary && (
          <p className="mt-2.5 text-slate-300/80 leading-relaxed max-w-xl lg:max-w-3xl text-sm line-clamp-2">
            {summary}
          </p>
        )}
      </div>

      <span className={`mt-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-700/80 bg-slate-800/80 text-slate-300 transition-all duration-200 ${expanded ? 'text-amber-400 border-amber-400/50 rotate-180 bg-amber-400/10' : 'group-hover:text-white group-hover:border-slate-500'}`}>
        <ChevronDown className="h-4 w-4" aria-hidden="true" />
      </span>
    </div>
  );

  return (
    <article
      ref={articleRef}
      id={versionId(patch.version)}
      className="scroll-mt-16 group py-2 sm:py-3"
    >
      {/* In-flow header always measures height cleanly; fades gently while pinned copy is active */}
      <button
        ref={headerRef}
        type="button"
        className={`w-full py-5 sm:py-6 text-left focus:outline-hidden cursor-pointer bg-transparent transition-opacity duration-200 ${
          pinnedActive ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
        onClick={onToggle}
        aria-expanded={expanded}
        aria-hidden={pinnedActive}
        aria-controls={`${versionId(patch.version)}-changes`}
      >
        {titleInner}
      </button>

      {/* Animated pinned overlay smoothly entering/exiting from top & bottom */}
      {expanded && (
        <div
          style={{
            position: 'fixed',
            top: '52px',
            left: 0,
            right: 0,
            zIndex: 30,
            transform: pinnedActive
              ? 'translateY(0)'
              : pinState.edge === 'bottom'
                ? 'translateY(-14px)'
                : 'translateY(-8px)',
            opacity: pinnedActive ? 1 : 0,
            pointerEvents: pinnedActive ? 'auto' : 'none',
            transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease'
          }}
          aria-hidden={!pinnedActive}
          className="w-full bg-[#0a0e16]/70 backdrop-blur-md border-b border-white/10 motion-reduce:transition-none"
        >
          <div className="max-w-2xl lg:max-w-4xl xl:max-w-5xl w-full mx-auto px-6 sm:px-8">
            <button
              type="button"
              tabIndex={pinnedActive ? 0 : -1}
              className="w-full py-4 text-left focus:outline-hidden cursor-pointer bg-transparent"
              onClick={onToggle}
              aria-expanded={expanded}
              aria-controls={`${versionId(patch.version)}-changes`}
            >
              {titleInner}
            </button>
          </div>
        </div>
      )}

      <div
        id={`${versionId(patch.version)}-changes`}
        className={`note-accordion-wrapper ${expanded ? 'open' : ''}`}
        aria-hidden={!expanded}
      >
        <div className="note-accordion-inner">
          <div className="note-accordion-content pb-10 pt-5 text-slate-200">
            {patch.summary && (
              <p className="mb-6 text-sm sm:text-[15px] leading-relaxed text-slate-200/90 max-w-3xl">
                {patch.summary}
              </p>
            )}
            <ul className="divide-y divide-white/10 pl-0">
              {changes.map((change, index) => <ChangeRow key={`${patch.version}-${index}`} text={change.text} type={change.type} />)}
            </ul>
            {onViewRules && (
              <div className="mt-6 pt-4 border-t border-white/10 flex justify-end">
                <button
                  className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-amber-300 transition-colors cursor-pointer"
                  onClick={onViewRules}
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Consult Rulebook</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
