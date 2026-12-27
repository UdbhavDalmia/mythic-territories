/**
 * shared/ai/ctx.js
 *
 * Builds the pure, immutable-input EvalCtx object from the real game state
 * for AI evaluation terms. Never mutates `gs`, never calls getValidMoves,
 * hasLineOfSight, computePowerDiagram, updateVoronoiState, or applyAction.
 *
 * Exports:
 *   buildCtx(gs) -> EvalCtx
 */

import * as C from '../constants.js';
import { UNIT_REGISTRY } from '../units/registry.js';
import {
  getEffectiveStrength,
  getEffectiveDefense,
  getEffectiveAgility,
  getSynergyTier
} from '../utils.js';

import { alive, isLeaderKey } from './helpers.js';

// Module-level constant: full-health EHP of each team's starting roster
// from UNIT_REGISTRY (max HP and base DEF).
function computeRosterMaxEhp(layout) {
  let total = 0;
  for (let i = 0; i < layout.length; i++) {
    const key = layout[i][2];
    const stats = C.PIECE_TYPES[key]?.stats;
    if (!stats) continue;
    const hp = stats.hp ?? 5;
    const def = stats.def ?? 0;
    total += hp * (def + 6) / 6;
  }
  return total;
}

const TEAM_MAX_EHP = Object.freeze({
  snow: computeRosterMaxEhp(C.SHAPES.bottomLayout),
  ash: computeRosterMaxEhp(C.SHAPES.topLayout)
});

// Unit value lookup normalized so a Leader = 1.0 (registry value / 1000).
const UNIT_VALUE = Object.create(null);
for (const [k, u] of Object.entries(UNIT_REGISTRY)) {
  UNIT_VALUE[k] = (u?.value ?? 0) / 1000;
}

// Center of the 2x2 shrine area ([[4,4],[4,5],[5,4],[5,5]]).
const SHRINE_AREA = C.SHAPES.shrineArea;
const SHRINE_CENTER = Array.isArray(SHRINE_AREA) && SHRINE_AREA.length > 0
  ? Object.freeze({
      row: SHRINE_AREA.reduce((s, p) => s + p[0], 0) / SHRINE_AREA.length,
      col: SHRINE_AREA.reduce((s, p) => s + p[1], 0) / SHRINE_AREA.length
    })
  : null;

function computeTeamSynergy(idxs, units, tiers) {
  const len = idxs.length;
  for (let a = 0; a < len; a++) {
    const i = idxs[a];
    const tier = tiers[i];
    if (tier === 'apex' || tier === 'summon') continue;
    const u = units[i];
    const pr = u.row;
    const pc = u.col;
    if (typeof pr !== 'number' || typeof pc !== 'number') continue;
    let apexCount = 0;
    let vanguardCount = 0;
    let lightCount = 0;
    for (let b = 0; b < len; b++) {
      if (a === b) continue;
      const j = idxs[b];
      const allyTier = tiers[j];
      if (allyTier === 'summon') continue;
      const o = units[j];
      if (typeof o.row !== 'number' || typeof o.col !== 'number') continue;
      const dr = o.row - pr;
      if (dr > 2.5 || dr < -2.5) continue;
      const dc = o.col - pc;
      if (dc > 2.5 || dc < -2.5) continue;
      const dSq = dr * dr + dc * dc;
      if (dSq <= 0.0001 || dSq > 6.25) continue;
      if (allyTier === 'apex') apexCount++;
      else if (allyTier === 'vanguard') vanguardCount++;
      else if (allyTier === 'light') lightCount++;
    }
    if (tier === 'vanguard') {
      u.synergyActive = apexCount >= 1 || vanguardCount >= 2;
    } else {
      u.synergyActive = (apexCount >= 1 && vanguardCount >= 1 && lightCount >= 1)
        || (vanguardCount >= 1 && lightCount >= 1)
        || lightCount >= 2;
    }
  }
}

function hasActiveAbility(p) {
  if (!p) return false;
  if (p.ability && p.ability.key && p.ability.key !== 'None') return true;
  const reg = UNIT_REGISTRY[p.key];
  const regAb = reg?.stats?.ability || reg?.ability;
  return Boolean(regAb && regAb.key && regAb.key !== 'None');
}

export function buildCtx(gs) {
  const rawPieces = gs?.pieces || [];
  const shieldHpByPiece = new Map();
  const rawShields = gs?.shields;
  if (Array.isArray(rawShields)) {
    for (let i = 0; i < rawShields.length; i++) {
      const sh = rawShields[i];
      if (!sh || sh.pieceId === null || sh.pieceId === undefined) continue;
      shieldHpByPiece.set(sh.pieceId, (shieldHpByPiece.get(sh.pieceId) || 0) + (sh.hp ?? 1));
    }
  }
  const units = [];
  const byTeam = { snow: [], ash: [] };
  const leaders = { snow: -1, ash: -1 };
  const tiers = [];

  for (let i = 0; i < rawPieces.length; i++) {
    const p = rawPieces[i];
    if (!alive(p)) continue;
    const team = p.team === 'snow' ? 'snow' : 'ash';
    const key = p.key;
    const regStats = C.PIECE_TYPES[key]?.stats;

    const maxHp = p.maxHp ?? regStats?.hp ?? 5;
    const hp = typeof p.currentHp === 'number' ? p.currentHp : maxHp;
    const str = getEffectiveStrength(p, gs);
    const def = getEffectiveDefense(p, gs);
    const agi = getEffectiveAgility(p, gs);
    const rng = typeof p.range === 'number' ? p.range : (regStats?.range ?? 1.5);
    const isRanged = rng >= 2.5;
    const isLeader = Boolean(p.isLeader === true || isLeaderKey(key));
    const hasActive = hasActiveAbility(p);
    const activeReady = hasActive && ((p.ability?.cooldown ?? p.cooldown ?? 0) <= 0) && !(p.stuck > 0);
    const heat = key === 'ashFurnaceGolem' ? (p.heat || 0) : 0;

    const idx = units.length;
    const shieldHp = shieldHpByPiece.get(p.id) || 0;
    units.push({
      id: p.id,
      team,
      key,
      row: p.row,
      col: p.col,
      hp,
      maxHp,
      ehp: (hp + shieldHp) * (def + 6) / 6,
      str,
      def,
      agi,
      rng,
      // Melee: agi; ranged (rng >= 2.5): rng. Ignores Monk Counter-Stance and Blood Wing Coiled Strike extras.
      reach: isRanged ? rng : agi,
      isRanged,
      isLeader,
      value: UNIT_VALUE[key] ?? 0,
      hasActive,
      activeReady,
      heat,
      synergyActive: false
    });
    byTeam[team].push(idx);
    if (isLeader) leaders[team] = idx;
    tiers.push(getSynergyTier(p));
  }

  // Compute synergyActive per unit from precomputed tiers (exact match with getFormationSynergy).
  computeTeamSynergy(byTeam.snow, units, tiers);
  computeTeamSynergy(byTeam.ash, units, tiers);

  // Direct inline dist(i, j) and dmgFrac(i, j) — avoids allocating 2x Float64Array(n*n) per call.
  const n = units.length;
  const dist = (i, j) => {
    if (i === j) return 0;
    const a = units[i];
    const b = units[j];
    const dr = a.row - b.row;
    const dc = a.col - b.col;
    return Math.sqrt(dr * dr + dc * dc);
  };

  const dmgFrac = (i, j) => {
    const a = units[i];
    const b = units[j];
    const hp = b.hp > 0 ? b.hp : 1;
    const raw = (a.str * 6 / (b.def + 6)) / hp;
    return raw <= 0 ? 0 : raw >= 1 ? 1 : raw;
  };

  const useEst = Boolean(gs?.searchMode && gs._estSnowCount !== undefined && gs._estAshCount !== undefined);
  const territory = {
    snow: useEst ? gs._estSnowCount : (gs?.snowTerritory?.size ?? gs?.snowTerritory?.length ?? 0),
    ash: useEst ? gs._estAshCount : (gs?.ashTerritory?.size ?? gs?.ashTerritory?.length ?? 0),
    threshold: C.TERRITORY_UNLOCK_THRESHOLD,
    exact: !useEst
  };

  const ascensionChosen = {
    snow: Boolean(gs?.factionPassives?.snow?.ascension?.isChosen),
    ash: Boolean(gs?.factionPassives?.ash?.ascension?.isChosen)
  };

  let shrine = null;
  if (SHRINE_CENTER) {
    let trappedTeam = null;
    let trappedKey = null;
    if (gs?.trappedPiece !== null && gs?.trappedPiece !== undefined) {
      for (let i = 0; i < n; i++) {
        if (units[i].id === gs.trappedPiece) {
          trappedTeam = units[i].team;
          trappedKey = units[i].key;
          break;
        }
      }
    }
    const isSacrificeEligible = trappedKey && trappedKey !== 'snowFrostLord' && trappedKey !== 'ashAshTyrant' && trappedKey !== 'snowIceWisp' && trappedKey !== 'ashAshClone';
    shrine = {
      row: SHRINE_CENTER.row,
      col: SHRINE_CENTER.col,
      overloaded: Boolean(gs?.shrineIsOverloaded),
      trappedTeam,
      trappedCanSacrifice: Boolean(trappedTeam && isSacrificeEligible && !ascensionChosen[trappedTeam])
    };
  }

  const isTileOpen = (r, c) => {
    if (r < 0 || r >= C.ROWS || c < 0 || c >= C.COLS) return false;
    for (let i = 0; i < n; i++) {
      if (Math.round(units[i].row) === r && Math.round(units[i].col) === c) return false;
    }
    const walls = gs?.glacialWalls;
    if (Array.isArray(walls)) {
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        if (w && (w.duration === undefined || w.duration > 0) && Math.round(w.row) === r && Math.round(w.col) === c) return false;
      }
    }
    const voids = gs?.voidSquares;
    if (Array.isArray(voids)) {
      for (let i = 0; i < voids.length; i++) {
        const v = voids[i];
        if (v && Math.round(v.row) === r && Math.round(v.col) === c) return false;
      }
    }
    const terrains = gs?.specialTerrains;
    if (Array.isArray(terrains)) {
      for (let i = 0; i < terrains.length; i++) {
        const t = terrains[i];
        if (t && t.type === 'crater' && Math.round(t.row) === r && Math.round(t.col) === c) return false;
      }
    }
    return true;
  };

  return {
    rows: C.ROWS,
    cols: C.COLS,
    isTileOpen,
    units,
    byTeam,
    leaders,
    teamMaxEhp: TEAM_MAX_EHP,
    dist,
    dmgFrac,
    territory,
    shrine,
    ascensionChosen,
    turn: gs?.turnCount ?? 0,
    side: gs?.currentTurn ?? 'snow'
  };
}
