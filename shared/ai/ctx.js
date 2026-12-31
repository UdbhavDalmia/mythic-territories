import { isQuick, insideBoard, QUICK_LAYOUT, CLASSIC9_LAYOUT, boardFor, territoryThreshold } from '../modes/battleConfig.js';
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

import { EvaluationBoard } from './compactBoard.js';
import { pillarValue, saveReady } from './tactics.js';
import * as C from '../constants.js';
import { UNIT_REGISTRY, getUnitDynamicStats } from '../units/registry.js';
import {
  getEffectiveStrength, attackLimit, getPieceAttackRadius,
  boardFormationBonuses, ZERO_SYNERGY_BONUS,
  getEffectiveDefense,
  getEffectiveAgility
} from '../utils.js';

import { alive, isDazed, isLeaderKey, isRooted, isStuck, NON_SACRIFICE_KEYS, sumActiveShields } from './helpers.js';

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

const maxEhp = layout => Object.freeze({
  snow: computeRosterMaxEhp(layout.bottomLayout),
  ash: computeRosterMaxEhp(layout.topLayout)
});
const QUICK_MAX_EHP = maxEhp(QUICK_LAYOUT);
const CLASSIC9_MAX_EHP = maxEhp(CLASSIC9_LAYOUT);

// Unit value lookup normalized so a Leader = 1.0 (registry value / 1000).
const UNIT_VALUE = Object.create(null);
for (const [k, u] of Object.entries(UNIT_REGISTRY)) {
  UNIT_VALUE[k] = (u?.value ?? 0) / 1000;
}

function hasActiveAbility(p) {
  if (!p) return false;
  if (p.ability && p.ability.key && p.ability.key !== 'None') return true;
  const reg = UNIT_REGISTRY[p.key];
  const regAb = reg?.stats?.ability || reg?.ability;
  return Boolean(regAb && regAb.key && regAb.key !== 'None');
}

function isTileOpenOnBoard(gs, occupied, r, c) {
  if (!insideBoard(gs, r, c)) return false;
  if (Number.isInteger(r) && Number.isInteger(c) && occupied[r * 10 + c]) return false;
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
}

export function buildCtx(gs, board = new EvaluationBoard()) {
  const geometry = boardFor(gs);
  const rawPieces = gs?.pieces || [];
  board.reset(rawPieces.length);
  const rawShields = gs?.shields;
  let shieldHpByPiece = null;
  if (Array.isArray(rawShields) && rawShields.length > 0) {
    const pieceById = new Map();
    for (let i = 0; i < rawPieces.length; i++) {
      const p = rawPieces[i];
      if (p && p.id !== null && p.id !== undefined) pieceById.set(p.id, p);
    }
    shieldHpByPiece = sumActiveShields(gs, (sh) => {
      if (sh.name !== 'ObsidianPillarShield') return 1;
      const target = pieceById.get(sh.pieceId);
      return target ? pillarValue(target, gs, sh.duration) : null;
    });
  }
  const units = board.units;
  const quick = isQuick(gs);
  const formations = quick ? null : boardFormationBonuses(rawPieces, gs);
  const byTeam = board.byTeam;
  const leaders = { snow: -1, ash: -1 };

  for (let i = 0; i < rawPieces.length; i++) {
    const p = rawPieces[i];
    if (!alive(p)) continue;
    const team = p.team === 'snow' ? 'snow' : 'ash';
    const key = p.key;
    const regStats = C.PIECE_TYPES[key]?.stats;

    const maxHp = p.maxHp ?? regStats?.hp ?? 5;
    const hp = typeof p.currentHp === 'number' ? p.currentHp : maxHp;
    const formation = formations ? formations[i] : ZERO_SYNERGY_BONUS;
    const stats = getUnitDynamicStats(p, gs);
    const str = getEffectiveStrength(p, gs, null, formation, stats);
    const def = getEffectiveDefense(p, gs, formation);
    const agi = getEffectiveAgility(p, gs, stats);
    const rng = typeof p.range === 'number' ? p.range : (regStats?.range ?? 1.5);
    const isRanged = C.isRangedAttacker(p);
    const isLeader = Boolean(p.isLeader === true || isLeaderKey(key));
    const hasActive = hasActiveAbility(p) || Boolean(p.secondaryAbilityKey && p.secondaryAbilityKey !== 'None');
    const incapacitated = Boolean(p.isTrapped || isStuck(p) || isDazed(p));
    const primaryReady = hasActiveAbility(p) && ((p.ability?.cooldown ?? p.cooldown ?? 0) <= 0);
    const secondaryReady = Boolean(p.secondaryAbilityKey && p.secondaryAbilityKey !== 'None' && p.secondaryAbilityKey !== p.ability?.key && (p.secondaryAbilityCooldown || 0) <= 0);
    const activeReady = !incapacitated && (primaryReady || secondaryReady);
    const heat = key === 'ashFurnaceGolem' ? (p.heat || 0) : 0;

    const idx = units.length;
    const shieldHp = shieldHpByPiece?.get(p.id) || 0;
    board.write(idx, p, hp, str, def);
    const unit = board.slots[idx] ??= {};
    unit.id = p.id;
    unit.team = team;
    unit.key = key;
    unit.row = p.row;
    unit.col = p.col;
    unit.hp = hp;
    unit.maxHp = maxHp;
    unit.ehp = (hp + shieldHp) * (def + 6) / 6;
    unit.str = str;
    unit.def = def;
    unit.agi = agi;
    unit.rng = rng;
    unit.reach = attackLimit(p, gs, getPieceAttackRadius(p, gs,
      gs.testMode || p.isCounterStance || gs.pendingHitAndRun ? undefined : agi, stats));
    unit.unableToAttack = Boolean(incapacitated || isRooted(p));
    unit.shieldHp = shieldHp;
    unit.isRanged = isRanged;
    unit.isLeader = isLeader;
    unit.saveReady = isLeader && saveReady(p, gs);
    unit.protected = Boolean(p.hasHelpFromAboveActive || p.hasDeathMeteorInvincibility);
    unit.value = UNIT_VALUE[key] ?? 0;
    unit.hasActive = hasActive;
    unit.activeReady = activeReady;
    unit.heat = heat;
    unit.synergyActive = formation.ctrlBonus > 0;
    units.push(unit);
    byTeam[team].push(idx);
    if (isLeader) leaders[team] = idx;
  }

  const n = units.length;
  const data = board.data;
  const dist = (i, j) => {
    if (i === j) return 0;
    const dr = data[i * 5] - data[j * 5];
    const dc = data[i * 5 + 1] - data[j * 5 + 1];
    return Math.sqrt(dr * dr + dc * dc);
  };

  const dmgFrac = (i, j) => {
    const hp = data[j * 5 + 2];
    const raw = (data[i * 5 + 3] * 6 / (data[j * 5 + 4] + 6)) / (hp > 0 ? hp : 1);
    return raw > 0 ? (raw >= 1 ? 1 : raw) : 0;
  };

  const useEst = Boolean(gs?.searchMode && gs._estSnowCount !== undefined && gs._estAshCount !== undefined);
  const territory = {
    snow: useEst ? gs._estSnowCount : (gs?.snowTerritory?.size ?? gs?.snowTerritory?.length ?? 0),
    ash: useEst ? gs._estAshCount : (gs?.ashTerritory?.size ?? gs?.ashTerritory?.length ?? 0),
    threshold: territoryThreshold(gs, C.TERRITORY_UNLOCK_THRESHOLD),
    area: geometry.area,
    exact: !useEst
  };

  const ascensionChosen = {
    snow: Boolean(gs?.factionPassives?.snow?.ascension?.isChosen),
    ash: Boolean(gs?.factionPassives?.ash?.ascension?.isChosen)
  };

  let shrine;
  {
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
    const isSacrificeEligible = trappedKey && !NON_SACRIFICE_KEYS.has(trappedKey);
    shrine = {
      row: geometry.center,
      col: geometry.center,
      overloaded: Boolean(gs?.shrineIsOverloaded),
      trappedTeam,
      trappedCanSacrifice: Boolean(trappedTeam && isSacrificeEligible && !ascensionChosen[trappedTeam])
    };
  }

  const isTileOpen = (r, c) => isTileOpenOnBoard(gs, board.occupied, r, c);

  return {
    rows: geometry.size,
    cols: geometry.size,
    origin: geometry.min,
    isTileOpen,
    units,
    byTeam,
    leaders,
    quick,
    teamMaxEhp: quick ? QUICK_MAX_EHP : CLASSIC9_MAX_EHP,
    dist,
    dmgFrac,
    territory,
    shrine,
    ascensionChosen,
    turn: gs?.turnCount ?? 0,
    side: gs?.currentTurn ?? 'snow'
  };
}
