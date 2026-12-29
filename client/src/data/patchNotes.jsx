import React from 'react';
import { Plus } from "lucide-react";
import { SlidersHorizontal } from "lucide-react";
import { Wrench } from "lucide-react";
import { Minus } from "lucide-react";
import { Sparkles } from "lucide-react";
import { CircleAlert } from "lucide-react";
import { CalendarDays } from "lucide-react";
import { ChevronDown } from "lucide-react";
import { BookOpen } from "lucide-react";

export const UPCOMING_PATCHES = [
  {
    version: "2.1",
    title: "Path of the Tactician",
    date: "Upcoming",
    tags: ["Upcoming", "Major Update"],
    colorTheme: "gold",
    summary: "Coming next: faster Quick (8×8) and Classic (9×9) battle formats, an interactive Learn to Play tutorial, clearer next-step prompts, live attack previews, and mobile layout fixes.",
    highlights: [
      { text: "Quick Battle (8×8) & Classic (9×9): Choose a faster 6-unit Quick skirmish or the updated 9×9 Classic format with a centered shrine. Existing 10×10 saves and rooms keep their original rules.", type: "Added" },
      { text: "Interactive Tutorial (Learn to Play): Accessible directly from the Home screen, Mode Select, and Rulebook. Practice locally with 7 core Quick lessons plus optional Play as Ash and Classic 9×9 lessons — no timers, accounts, or battle saves affected.", type: "Added" },
      { text: "Animated Lesson Flow & In-Place Feedback: Lessons keep the board visible on completion so you see the exact result, stage scripted opponent replies on a readable beat, and highlight tapped unit stats and attack previews.", type: "Added" },
      { text: "Clearer Next-Input Guidance: A single live prompt on desktop and in the mobile Command Deck header explains what to do next, with Escape/Cancel targeting unwind, explicit Stay Here follow-up, and concise ability effects and cooldown reasons.", type: "Reworked" },
      { text: "Live Attack Previews: Hover an enemy with a friendly unit selected to preview projected damage, remaining HP, shield absorption, and conditional passive warnings without mutating the turn.", type: "Added" },
      { text: "Turn Summary & Optional Control Help: After each action, the command area summarizes the result and whose turn follows. Local matches offer a quiet, dismissible Show Controls link after 12 seconds of inactivity with a persistent opt-out.", type: "Added" },
      { text: "Mobile Scrolling & Layout Fixes: Removed viewport clipping on Home, Settings, and Tutorial screens so smaller phones scroll cleanly and the tutorial board fits centered inside every viewport.", type: "Reworked" }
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
    summary: "Mythic Territories v2.0 is live! Challenge a new AI opponent, command reworked Frost and Ash armies, and pick up unfinished battles right where you left off.",
    highlights: [
      { text: "Solo vs AI: Choose Easy, Normal or Hard, then face a Balanced commander, an Aggressor who hunts your leader or a Turtle who plays for defense.", type: "Added" },
      { text: "Saved Battles: Save a local match and resume it from the lobby on the same device.", type: "Added" },
      { text: "Live evaluation: In local battles, watch the balance of power shift as each side moves. Online matches reveal the evaluation after the game ends.", type: "Added" },
      { text: "Frost and Ash: Both armies have updated stats, abilities and formation bonuses. Open the Rulebook to check your favorite units before you deploy.", type: "Reworked" },
      { text: "Territory control: Unit placement and formation bonuses shape how much ground your army controls.", type: "Reworked" },
      { text: "Battlefield visuals: Updated the interface, unit portraits and combat effects across the game.", type: "Reworked" }
    ]
  },
  {
    version: "1.9",
    title: "The Royal Primal Overhaul",
    date: "12/05/2026",
    tags: ["Update"],
    colorTheme: "ice",
    highlights: [
      { text: "3D Clash Arena: Added a new 3D perspective arena intro for matches.", type: "Added", icon: "celebration", color: "text-ice-light" },
      { text: "Commander Visuals: Reworked Frost Lord and Ash Tyrant artwork and models.", type: "Reworked", icon: "portrait", color: "text-ice-light" },
      { text: "UI Theme: Reworked overall interface styling to a darker obsidian theme.", type: "Reworked", icon: "palette", color: "text-ice-light" }
    ]
  },
  {
    version: "1.8",
    title: "Realms United: Online Multiplayer",
    date: "29/04/2026",
    tags: ["Multiplayer"],
    colorTheme: "magma",
    highlights: [
      { text: "Online Multiplayer: Added real-time online rooms and matchmaking.", type: "Added", icon: "language", color: "text-magma-core" },
      { text: "AI Mode: Removed AI mode temporarily from the lobby while being reworked.", type: "Removed", icon: "smart_toy", color: "text-magma-core" },
      { text: "Mobile Controls: Added touch-friendly layout and haptic feedback.", type: "Added", icon: "devices", color: "text-magma-core" }
    ]
  },
  {
    version: "1.6",
    title: "The Architect's Rebirth",
    date: "30/03/2026",
    tags: ["Major Milestone"],
    colorTheme: "gold",
    highlights: [
      { text: "Abyssal Forge: Added Rift dominance rewards and Elemental Cores.", type: "Added", icon: "security", color: "text-ember-gold" },
      { text: "Void Collapse: Added territory collapse when contested conduits expire.", type: "Added", icon: "volcano", color: "text-magma-core" },
      { text: "Sacred Ascension: Added unit ascension paths at the altar.", type: "Added", icon: "star", color: "text-ice-light" },
      { text: "Veteran Ranks: Added veteran upgrades for units with multiple eliminations.", type: "Added", icon: "military_tech", color: "text-ember-gold" },
      { text: "Leader Auras: Reworked commander ultimate visual effects and auras.", type: "Reworked", icon: "energy_savings_leaf", color: "text-secondary" }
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
      { prefix: "Specialist Roster: Reworked standard units into unique specialist roles.", type: "Reworked", color: "text-ice-light" },
      { prefix: "Contested Conduit: Reworked Conduit Link behavior when an enemy enters a rift.", type: "Reworked", color: "text-ice-light" }
    ]
  },
  {
    version: "1.4.1",
    title: "Primal Reckoning",
    date: "08/11/2025",
    colorTheme: "magma",
    bullets: [
      { prefix: "Shrine Trap & Sacrifice: Reworked Overloaded Shrine into a trap and choice mechanic.", type: "Reworked", color: "text-magma-core" },
      { prefix: "Steal Sacrifice: Added the ability for opponents to claim a trapped sacrifice.", type: "Added", color: "text-magma-core" },
      { prefix: "Ability Synergies: Added new cross-ability elemental synergies.", type: "Added", color: "text-magma-core" }
    ]
  },
  {
    version: "1.4",
    title: "The Maker's Gaze",
    date: "30/10/2025",
    colorTheme: "gold",
    bullets: [
      { prefix: "AI Opponent: Added single-player AI battle mode.", type: "Added", color: "text-ember-gold" },
      { prefix: "Battlefield Visuals: Reworked ability animations and particle effects.", type: "Reworked", color: "text-ember-gold" },
      { prefix: "Balance Pass: Reworked cooldowns and balance across key abilities.", type: "Reworked", color: "text-ember-gold" }
    ]
  },
  {
    version: "1.3.1",
    title: "QoL & Balance Pass",
    date: "10/10/2025",
    colorTheme: "ice",
    bullets: [
      { prefix: "Mobile UI: Reworked mobile layout order and fixed display issues.", type: "Reworked", color: "text-ice-light" },
      { prefix: "Shrine Stalemate: Added a draw outcome when both leaders fall simultaneously.", type: "Added", color: "text-ice-light" },
      { prefix: "Rift Assault: Reworked ability downside to include a turn penalty.", type: "Reworked", color: "text-ice-light" }
    ]
  },
  {
    version: "1.3",
    title: "The Awakened Conduit",
    date: "07/10/2025",
    colorTheme: "gold",
    bullets: [
      { prefix: "Unit Artwork: Reworked all unit portraits and visual assets.", type: "Reworked", color: "text-ember-gold" },
      { prefix: "Responsive UI: Reworked interface to support mobile and desktop screens.", type: "Reworked", color: "text-ember-gold" },
      { prefix: "Conduit Link: Added linked rift teleportation and anchor buffs.", type: "Added", color: "text-ember-gold" }
    ]
  },
  {
    version: "1.2",
    title: "Realms of Chaos",
    date: "28/09/2025",
    colorTheme: "magma",
    bullets: [
      { prefix: "Arcane Rifts: Added dynamic rift zones to the battlefield.", type: "Added", color: "text-magma-core" },
      { prefix: "Shrine Crucible: Reworked the central shrine with overload effects.", type: "Reworked", color: "text-magma-core" },
      { prefix: "Event Log: Added an in-game log for major match actions.", type: "Added", color: "text-magma-core" }
    ]
  },
  {
    version: "1.1",
    title: "Winds of Time",
    date: "22/09/2025",
    colorTheme: "ice",
    bullets: [
      { prefix: "Visual Theme: Reworked the battlefield's overall visual style.", type: "Reworked", color: "text-ice-light" },
      { prefix: "Turn Timer: Added a competitive play timer.", type: "Added", color: "text-ice-light" }
    ]
  },
  {
    version: "1.0",
    title: "Awakening of the Realms",
    date: "21/09/2025",
    colorTheme: "gold",
    bullets: [
      { prefix: "Initial Release: Added core turn-based tactical combat between Frost and Ash.", type: "Added", color: "text-ember-gold" }
    ]
  }
];

const CATEGORY_STYLES = {
  Added: {
    icon: Plus,
    className: 'border-ice-light/25 bg-ice-light/10 text-ice-light'
  },
  Reworked: {
    icon: SlidersHorizontal,
    className: 'border-ember-gold/25 bg-ember-gold/10 text-ember-gold'
  },
  Removed: {
    icon: Minus,
    className: 'border-magma-core/25 bg-magma-core/10 text-magma-core'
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
  if (/(visual|animation|interface|mobile|portrait|aesthetic|performance)/.test(value)) return 'Presentation';
  if (/(multiplayer|ai |artificial intelligence|matchmaking|room)/.test(value)) return 'Game modes';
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
    <li className="grid gap-3 rounded-xl border border-outline-variant/20 bg-void-black/35 p-4 sm:grid-cols-[auto_1fr]">
      <span className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${categoryStyle.className}`}>
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div>
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <h4 className="font-label-caps text-xs tracking-wider text-on-surface">{title}</h4>
          <span className={`rounded-full border px-2 py-0.5 font-label-caps text-[8px] tracking-widest ${categoryStyle.className}`}>
            {category}
          </span>
          <span className="font-label-caps text-[8px] tracking-widest text-on-surface-variant/60">{scope}</span>
        </div>
        <p className="text-sm leading-relaxed text-on-surface-variant">{description}</p>
      </div>
    </li>
  );
}

export function ReleaseCard({ patch, expanded, onToggle, onViewRules, featured = false, upcoming = false, archived = false, targeted = false }) {
  const changes = patch.highlights?.map((item) => ({ text: item.text, type: item.type })) || patch.bullets?.map((item) => ({ text: item.prefix, type: item.type })) || [];
  const summary = patch.summary || (changes.length ? splitChange(changes[0].text).description : '');

  return (
    <article
      id={versionId(patch.version)}
      className={`scroll-mt-24 group transition-all duration-300 ${targeted ? 'ring-1 ring-inset ring-amber-400/50 rounded-xl px-4 -mx-4 bg-amber-400/5 shadow-[0_0_20px_rgba(245,158,11,0.1)]' : ''}`}
    >
      <button
        className="w-full py-5 text-left focus:outline-hidden cursor-pointer flex items-start justify-between gap-4"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={`${versionId(patch.version)}-changes`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5 mb-1.5">
            <span className="font-mono text-xs font-bold text-amber-400 tracking-wider">
              v{patch.version}
            </span>
            {upcoming && (
              <span className="text-[9px] uppercase font-bold tracking-[0.18em] px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-400/35">
                Upcoming
              </span>
            )}
            {featured && (
              <span className="text-[9px] uppercase font-bold tracking-[0.18em] px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-300 border border-amber-400/30">
                Latest Release
              </span>
            )}
            {archived && (
              <span className="text-[9px] uppercase font-bold tracking-[0.18em] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700">
                Legacy
              </span>
            )}
            <span className="text-slate-500 text-xs">•</span>
            <time className="text-xs text-slate-400 font-mono tracking-wide">{patch.date}</time>
          </div>

          <h3 className="font-almendra text-xl sm:text-2xl font-bold text-white group-hover:text-amber-300 transition-colors tracking-wide">
            {patch.title}
          </h3>

          {(patch.summary || !expanded) && summary && (
            <p className={`mt-1.5 text-slate-300/90 leading-relaxed max-w-xl lg:max-w-3xl ${patch.summary ? 'text-sm' : 'text-xs line-clamp-1'}`}>
              {summary}
            </p>
          )}
        </div>

        <span className={`mt-1.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-700/80 bg-slate-800/80 text-slate-300 transition-all duration-200 ${expanded ? 'text-amber-400 border-amber-400/50 rotate-180 bg-amber-400/10' : 'group-hover:text-white group-hover:border-slate-500'}`}>
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        </span>
      </button>

      <div
        id={`${versionId(patch.version)}-changes`}
        className={`note-accordion-wrapper ${expanded ? 'open' : ''}`}
        aria-hidden={!expanded}
      >
        <div className="note-accordion-inner">
          <div className="note-accordion-content pb-6 pt-1 text-slate-200">
            <ul className="space-y-3.5 border-l-2 border-slate-700/80 pl-4 ml-1">
              {changes.map((change, index) => <ChangeRow key={`${patch.version}-${index}`} text={change.text} type={change.type} />)}
            </ul>
            {onViewRules && (
              <div className="mt-4 flex justify-end">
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

