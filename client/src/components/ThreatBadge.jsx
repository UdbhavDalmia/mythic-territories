import React from 'react';
import { PIECE_TYPES, PIECE_VALUES } from '@shared/constants.js';
import { getEffectiveDefense, getEffectiveStrength } from '@shared/utils.js';

/**
 * Computes a live 0–7 Threat / Tier rating from unit value, live Strength/Defense
 * modifiers, Veteran/Shield status, and remaining HP.
 */
export function getThreatTier(piece, gameState) {
  if (!piece) return 0;
  const val = PIECE_VALUES[piece.key] ?? 200;

  let baseTier = 2;
  if (val <= 60) baseTier = 0;
  else if (val <= 160) baseTier = 1;
  else if (val <= 220) baseTier = 2;
  else if (val <= 280) baseTier = 3;
  else if (val <= 380) baseTier = 4;
  else if (val <= 550) baseTier = 5;
  else if (val <= 800) baseTier = 6;
  else baseTier = 7;

  const baseStats = PIECE_TYPES[piece.key]?.stats || {};
  const baseStr = baseStats.strength ?? piece.power ?? 2;
  const baseDef = baseStats.def ?? 1;
  const effStr = getEffectiveStrength(piece, gameState) ?? baseStr;
  const effDef = getEffectiveDefense(piece, gameState) ?? baseDef;

  let delta = (effStr - baseStr) * 0.65 + (effDef - baseDef) * 0.65;
  if (piece.isVeteran) delta += 0.75;
  if (piece.hasHelpFromAboveActive || piece.hasDeathMeteorInvincibility) delta += 0.75;

  const maxHp = piece.maxHp || baseStats.hp || 5;
  const hpRatio = maxHp > 0 ? (piece.currentHp ?? maxHp) / maxHp : 1;
  if (hpRatio <= 0.3 && baseTier > 1) delta -= 0.85;

  return Math.max(0, Math.min(7, Math.round(baseTier + delta)));
}

const PALETTES = {
  snow: {
    rimBright: '#f0f9ff',
    rimLight: '#7dd3fc',
    rimMid: '#0ea5e9',
    rimDark: '#0369a1',
    metalBright: '#f1f5f9',
    metalMid: '#64748b',
    metalDark: '#0f172a',
    coreTop: '#2563eb',
    coreMid: '#0f172a',
    coreBottom: '#030712',
    accent: '#38bdf8',
    stroke: '#020617',
    glow: 'rgba(56, 189, 248, 0.95)'
  },
  ash: {
    rimBright: '#fef9c3',
    rimLight: '#fdba74',
    rimMid: '#f97316',
    rimDark: '#991b1b',
    metalBright: '#f5f5f4',
    metalMid: '#78716c',
    metalDark: '#1c1917',
    coreTop: '#c2410c',
    coreMid: '#2a0e07',
    coreBottom: '#0f0302',
    accent: '#fb923c',
    stroke: '#140302',
    glow: 'rgba(249, 115, 22, 0.95)'
  }
};

/**
 * High-craft multi-layered inline SVG Threat/Tier emblems (0–7) with 3D metallic
 * bevels, faceted crystal/flame wings, inlaid gems, crowns, and radiant cores.
 */
export default function ThreatBadge({ tier = 0, team = 'snow', className = '' }) {
  const t = Math.max(0, Math.min(7, Math.floor(tier)));
  const isSnow = team !== 'ash';
  const pal = isSnow ? PALETTES.snow : PALETTES.ash;
  const uid = `${team}-${t}`;

  const renderEmblem = () => {
    switch (t) {
      case 0:
        return (
          <>
            {/* Carved octagonal beginner medallion with cardinal pips */}
            <polygon
              points="50,13 77,24 88,51 77,78 50,89 23,78 12,51 23,24"
              fill={`url(#metal-${uid})`}
              stroke={pal.stroke}
              strokeWidth="4.2"
              strokeLinejoin="round"
            />
            <polygon
              points="50,19 72,28 81,51 72,74 50,83 28,74 19,51 28,28"
              fill="none"
              stroke={pal.metalBright}
              strokeWidth="1.2"
              strokeOpacity="0.45"
              strokeLinejoin="round"
            />
            <circle cx="50" cy="51" r="24" fill={`url(#core-${uid})`} stroke={pal.rimMid} strokeWidth="2.2" />
            <circle cx="50" cy="51" r="19" fill="none" stroke={pal.rimBright} strokeWidth="1" strokeOpacity="0.3" strokeDasharray="3 3" />
            <circle cx="50" cy="17" r="2.2" fill={pal.rimLight} stroke={pal.stroke} strokeWidth="0.9" />
            <circle cx="50" cy="85" r="2.2" fill={pal.rimLight} stroke={pal.stroke} strokeWidth="0.9" />
            <circle cx="16" cy="51" r="2.2" fill={pal.metalBright} stroke={pal.stroke} strokeWidth="0.9" />
            <circle cx="84" cy="51" r="2.2" fill={pal.metalBright} stroke={pal.stroke} strokeWidth="0.9" />
          </>
        );

      case 1:
        return (
          <>
            {/* 4-point crystal/ember prongs + faceted beveled crest */}
            <path
              d="M50 5 L58 22 L42 22 Z M50 97 L58 80 L42 80 Z M6 51 L22 43 L22 59 Z M94 51 L78 43 L78 59 Z"
              fill={`url(#rim-${uid})`}
              stroke={pal.stroke}
              strokeWidth="3.1"
              strokeLinejoin="round"
            />
            <polygon
              points="50,14 78,26 87,51 78,76 50,88 22,76 13,51 22,26"
              fill={`url(#metal-${uid})`}
              stroke={pal.stroke}
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <circle cx="50" cy="51" r="28" fill={`url(#rim-${uid})`} stroke={pal.stroke} strokeWidth="1.5" />
            <circle cx="50" cy="51" r="22.5" fill={`url(#core-${uid})`} stroke={pal.rimBright} strokeWidth="1.9" strokeOpacity="0.9" />
            <path d="M50 29 A22 22 0 0 1 71 45" fill="none" stroke="#ffffff" strokeWidth="1.4" strokeOpacity="0.35" strokeLinecap="round" />
          </>
        );

      case 2:
        return (
          <>
            {/* Shoulder wing-tabs + top spear finial */}
            <path
              d="M20 33 L7 25 L13 43 L8 53 L21 57 Z M80 33 L93 25 L87 43 L92 53 L79 57 Z"
              fill={`url(#metal-${uid})`}
              stroke={pal.stroke}
              strokeWidth="3.2"
              strokeLinejoin="round"
            />
            <path d="M50 4 L58 19 L42 19 Z" fill={`url(#rim-${uid})`} stroke={pal.stroke} strokeWidth="3" strokeLinejoin="round" />
            <path d="M50 13 L85 27 L79 68 L50 95 L21 68 L15 27 Z" fill={`url(#metal-${uid})`} stroke={pal.stroke} strokeWidth="4.4" strokeLinejoin="round" />
            <path d="M50 19 L79 31 L74 64 L50 87 L26 64 L21 31 Z" fill={`url(#rim-${uid})`} stroke={pal.stroke} strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M50 24 L73 34 L69 61 L50 80 L31 61 L27 34 Z" fill={`url(#core-${uid})`} stroke={pal.rimBright} strokeWidth="1.7" strokeOpacity="0.9" strokeLinejoin="round" />
            <circle cx="24" cy="31" r="2.6" fill={pal.rimBright} stroke={pal.stroke} strokeWidth="1" />
            <circle cx="76" cy="31" r="2.6" fill={pal.rimBright} stroke={pal.stroke} strokeWidth="1" />
          </>
        );

      case 3:
        return (
          <>
            <path d="M21 36 L3 25 L12 46 L2 55 L19 61 L12 71 L29 69 Z M79 36 L97 25 L88 46 L98 55 L81 61 L88 71 L71 69 Z" fill={`url(#metal-${uid})`} stroke={pal.stroke} strokeWidth="3.4" strokeLinejoin="round" />
            <path d="M20 40 L7 31 L14 48 L22 57 Z M80 40 L93 31 L86 48 L78 57 Z" fill={`url(#rim-${uid})`} fillOpacity="0.9" />
            <path d="M50 4 L58 20 L42 20 Z M50 97 L57 81 L43 81 Z" fill={`url(#rim-${uid})`} stroke={pal.stroke} strokeWidth="3" strokeLinejoin="round" />
            <path d="M50 13 L82 29 L76 67 L50 90 L24 67 L18 29 Z" fill={`url(#rim-${uid})`} stroke={pal.stroke} strokeWidth="4.2" strokeLinejoin="round" />
            <path d="M50 21 L74 34 L69 63 L50 81 L31 63 L26 34 Z" fill={`url(#core-${uid})`} stroke={pal.rimBright} strokeWidth="1.8" strokeOpacity="0.9" strokeLinejoin="round" />
            <circle cx="25" cy="34" r="2.5" fill={pal.rimBright} />
            <circle cx="75" cy="34" r="2.5" fill={pal.rimBright} />
          </>
        );

      case 4:
        return (
          <>
            <path d="M24 34 L4 14 L14 41 L4 52 L17 60 L9 73 L29 70 Z M76 34 L96 14 L86 41 L96 52 L83 60 L91 73 L71 70 Z" fill={`url(#metal-${uid})`} stroke={pal.stroke} strokeWidth="3.5" strokeLinejoin="round" />
            <path d="M23 38 L9 22 L16 43 L11 55 L26 64 Z M77 38 L91 22 L84 43 L89 55 L74 64 Z" fill={`url(#rim-${uid})`} fillOpacity="0.85" />
            <path d="M50 3 L60 22 L40 22 Z M50 97 L59 78 L41 78 Z M4 50 L21 42 L21 58 Z M96 50 L79 42 L79 58 Z" fill={`url(#rim-${uid})`} stroke={pal.stroke} strokeWidth="3" strokeLinejoin="round" />
            <circle cx="50" cy="50" r="32" fill={`url(#metal-${uid})`} stroke={pal.stroke} strokeWidth="4.2" />
            <circle cx="50" cy="50" r="27" fill={`url(#rim-${uid})`} stroke={pal.stroke} strokeWidth="1.5" />
            <circle cx="50" cy="50" r="22" fill={`url(#core-${uid})`} stroke={pal.rimBright} strokeWidth="2.1" />
            <circle cx="50" cy="50" r="18" fill="none" stroke={pal.accent} strokeWidth="1" strokeOpacity="0.55" strokeDasharray="4 3" />
          </>
        );

      case 5:
        return (
          <>
            <path d="M23 34 L3 14 L13 39 L3 49 L17 57 L8 70 L25 71 L19 83 L36 77 Z M77 34 L97 14 L87 39 L97 49 L83 57 L92 70 L75 71 L81 83 L64 77 Z" fill={`url(#rim-${uid})`} stroke={pal.stroke} strokeWidth="3.4" strokeLinejoin="round" />
            <path d="M22 39 L9 24 L16 43 L11 54 L24 62 Z M78 39 L91 24 L84 43 L89 54 L76 62 Z" fill={`url(#metal-${uid})`} fillOpacity="0.6" />
            <path d="M50 2 L59 23 L41 23 Z M31 10 L43 25 L29 29 Z M69 10 L57 25 L71 29 Z" fill={`url(#rim-${uid})`} stroke={pal.stroke} strokeWidth="3.1" strokeLinejoin="round" />
            <path d="M50 97 L57 79 L43 79 Z" fill={`url(#rim-${uid})`} stroke={pal.stroke} strokeWidth="3" strokeLinejoin="round" />
            <circle cx="50" cy="52" r="30" fill={`url(#metal-${uid})`} stroke={pal.stroke} strokeWidth="4" />
            <circle cx="50" cy="52" r="25.5" fill={`url(#rim-${uid})`} stroke={pal.stroke} strokeWidth="1.5" />
            <circle cx="50" cy="52" r="21.5" fill={`url(#core-${uid})`} stroke={pal.rimBright} strokeWidth="2.2" />
            <circle cx="50" cy="18" r="2.2" fill={pal.rimBright} />
          </>
        );

      case 6:
        return (
          <>
            <path d="M50 2 L57 22 L76 8 L69 27 L91 20 L76 38 L97 46 L77 56 L93 74 L72 73 L79 92 L59 80 L50 98 L41 80 L21 92 L28 73 L7 74 L23 56 L3 46 L24 38 L9 20 L31 27 L24 8 L43 22 Z" fill={`url(#metal-${uid})`} stroke={pal.stroke} strokeWidth="3" strokeLinejoin="round" />
            <path d="M25 32 L5 15 L15 39 L4 49 L18 58 L8 71 L27 72 Z M75 32 L95 15 L85 39 L96 49 L82 58 L92 71 L73 72 Z" fill={`url(#rim-${uid})`} stroke={pal.stroke} strokeWidth="2.8" strokeLinejoin="round" />
            <path d="M50 2 L59 23 L41 23 Z M32 9 L44 25 L29 29 Z M68 9 L56 25 L71 29 Z" fill={`url(#rim-${uid})`} stroke={pal.stroke} strokeWidth="3.1" strokeLinejoin="round" />
            <circle cx="50" cy="52" r="29" fill={`url(#rim-${uid})`} stroke={pal.stroke} strokeWidth="4" />
            <circle cx="50" cy="52" r="24" fill={`url(#metal-${uid})`} stroke={pal.stroke} strokeWidth="1.5" />
            <circle cx="50" cy="52" r="21" fill={`url(#core-${uid})`} stroke={pal.rimBright} strokeWidth="2.4" />
            <circle cx="50" cy="17" r="2.4" fill={pal.rimBright} stroke={pal.stroke} strokeWidth="0.9" />
          </>
        );

      default:
        return (
          <>
            <path d="M50 1 L57 20 L75 5 L68 24 L95 14 L77 36 L99 46 L78 57 L96 76 L73 74 L82 94 L60 80 L50 99 L40 80 L18 94 L27 74 L4 76 L22 57 L1 46 L23 36 L5 14 L32 24 L25 5 L43 20 Z" fill={`url(#rim-${uid})`} stroke={pal.stroke} strokeWidth="3" strokeLinejoin="round" />
            <path d="M25 36 L6 20 L16 42 L5 52 L19 61 L11 74 L29 74 Z M75 36 L94 20 L84 42 L95 52 L81 61 L89 74 L71 74 Z" fill={`url(#metal-${uid})`} stroke={pal.stroke} strokeWidth="2.6" strokeLinejoin="round" />
            <path d="M26 29 L21 9 L36 21 L42 4 L50 17 L58 4 L64 21 L79 9 L74 29 Z" fill={`url(#rim-${uid})`} stroke={pal.stroke} strokeWidth="3.2" strokeLinejoin="round" />
            <circle cx="50" cy="18" r="2.8" fill={pal.rimBright} stroke={pal.stroke} strokeWidth="1" />
            <circle cx="35" cy="22" r="2" fill={pal.rimBright} />
            <circle cx="65" cy="22" r="2" fill={pal.rimBright} />
            <circle cx="50" cy="54" r="29" fill={`url(#metal-${uid})`} stroke={pal.stroke} strokeWidth="4" />
            <circle cx="50" cy="54" r="24.5" fill={`url(#rim-${uid})`} stroke={pal.stroke} strokeWidth="1.5" />
            <circle cx="50" cy="54" r="20.5" fill={`url(#core-${uid})`} stroke={pal.rimBright} strokeWidth="2.6" />
            <circle cx="50" cy="54" r="17.5" fill="none" stroke={pal.rimBright} strokeWidth="0.9" strokeOpacity="0.5" />
          </>
        );
    }
  };

  const textY = t === 0 ? 52 : t >= 5 ? 54 : 52;

  return (
    <svg
      viewBox="0 0 100 100"
      aria-label={`Threat Tier ${t}`}
      className={className}
      style={t >= 5 ? { filter: `drop-shadow(0 0 ${t >= 7 ? 5 : 3}px ${pal.glow})` } : undefined}
    >
      <defs>
        <linearGradient id={`rim-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={pal.rimBright} />
          <stop offset="38%" stopColor={pal.rimLight} />
          <stop offset="74%" stopColor={pal.rimMid} />
          <stop offset="100%" stopColor={pal.rimDark} />
        </linearGradient>
        <linearGradient id={`metal-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={pal.metalBright} />
          <stop offset="48%" stopColor={pal.metalMid} />
          <stop offset="100%" stopColor={pal.metalDark} />
        </linearGradient>
        <radialGradient id={`core-${uid}`} cx="50%" cy="38%" r="62%">
          <stop offset="0%" stopColor={pal.coreTop} />
          <stop offset="60%" stopColor={pal.coreMid} />
          <stop offset="100%" stopColor={pal.coreBottom} />
        </radialGradient>
      </defs>

      {renderEmblem()}

      {/* Crisp inner top gloss */}
      <ellipse cx="46" cy={textY - 12} rx="11" ry="4" fill="#ffffff" fillOpacity="0.28" />

      {/* Crisp Tier Numeral */}
      <text
        x="50"
        y={textY}
        textAnchor="middle"
        dominantBaseline="central"
        fill="#ffffff"
        stroke={pal.stroke}
        strokeWidth="5.5"
        paintOrder="stroke"
        fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
        fontWeight="900"
        fontSize={t >= 6 ? '36' : '35'}
      >
        {t}
      </text>
    </svg>
  );
}
