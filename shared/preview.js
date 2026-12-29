// SECTION: IMPORTS
import * as C from './constants.js';
import * as E from './utils.js';
import { applyShieldAbsorption } from './combatHelpers.js';
import { shrineTiles } from './modes/battleConfig.js';

// SECTION: FORMATTING HELPERS
function round1(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  const r = Math.round(n * 10) / 10;
  return Object.is(r, -0) ? 0 : r;
}

function getUnitName(piece) {
  if (!piece) return 'Unit';
  return piece.name || C.PIECE_TYPES?.[piece.key]?.name || piece.key || 'Unit';
}

function getUnitHp(piece) {
  if (!piece) return 0;
  if (typeof piece.currentHp === 'number') return round1(piece.currentHp);
  return round1(piece.maxHp ?? C.PIECE_TYPES?.[piece.key]?.stats?.hp ?? 5);
}

function distance(r1, c1, r2, c2) {
  return Math.hypot(r1 - r2, c1 - c2);
}

function listVisibleAttackers(piece, r, c, gameState) {
  const attackers = [];
  if (!piece || !Array.isArray(gameState?.pieces)) return attackers;
  for (const enemy of gameState.pieces) {
    if (!enemy || enemy.team === piece.team) continue;
    if (typeof enemy.currentHp === 'number' && enemy.currentHp <= 0) continue;
    if (enemy.isTrapped) continue;
    const attackRange = E.getPieceAttackRadius(enemy, gameState);
    if (attackRange <= 0) continue;
    const d = distance(enemy.row, enemy.col, r, c);
    if (d <= attackRange + 0.05) {
      attackers.push({ id: enemy.id, name: getUnitName(enemy), key: enemy.key });
    }
  }
  return attackers;
}

function getTerrainNotes(r, c, gameState) {
  const notes = [];
  const shrines = shrineTiles(gameState, C.SHAPES.shrineArea || []);
  if (shrines.some(([sr, sc]) => sr === r && sc === c)) {
    notes.push('Shrine tile');
  }
  if ((gameState?.unstableGrounds || []).some((u) => u && u.row === r && u.col === c)) {
    notes.push('Hazardous ground');
  }
  if ((gameState?.specialTerrains || []).some((t) => t && t.row === r && t.col === c && t.type === 'frostZone')) {
    notes.push('Frost zone');
  }
  if ((gameState?.specialTerrains || []).some((t) => t && t.row === r && t.col === c && t.type === 'magmaShards')) {
    notes.push('Magma shards');
  }
  return notes;
}

// SECTION: ATTACK PREVIEW
function isInvulnerable(piece) {
  if (!piece) return false;
  return Boolean(
    (piece.key === 'snowFrostLord' && piece.hasHelpFromAboveActive) ||
    (piece.key === 'ashAshTyrant' && piece.hasDeathMeteorInvincibility)
  );
}

export function previewAttack(attacker, defender, gameState) {
  if (!attacker || !defender || !gameState) {
    return null;
  }

  const invulnerable = isInvulnerable(defender);
  const beforeHp = getUnitHp(defender);
  const result = E.previewDamage(attacker, defender, gameState);
  const damage = round1(result.dmg);
  const rawDamage = invulnerable
    ? 0
    : round1(E.computeCombatDamage(attacker, defender, gameState));
  const shieldRes = applyShieldAbsorption(defender, rawDamage, gameState, { mutate: false });
  const absorbed = round1(shieldRes.absorbed);
  const afterHp = round1(Math.max(0, beforeHp - damage));

  const conditionalReasons = [];
  if (defender.isCounterStance || defender.counterStanceActive) {
    conditionalReasons.push('Defender Counter-Stance may reflect damage and root');
  }
  if (Array.isArray(gameState.fateLinks) && gameState.fateLinks.some((fl) => fl?.sourceId === defender.id)) {
    conditionalReasons.push('Fate Link shares damage');
  }
  if (gameState.factionPassives?.snow?.ascension?.ChiResonance && defender.team === 'snow') {
    conditionalReasons.push('Chi Resonance may reflect damage');
  }
  if (defender.key === 'ashAshTyrant' && defender.hasDeathMeteorInvincibility) {
    conditionalReasons.push('Invulnerable');
  }
  if (defender.key === 'snowFrostLord' && defender.hasHelpFromAboveActive) {
    conditionalReasons.push('Invulnerable');
  }

  const conditional = conditionalReasons.length > 0;
  const lethal = Boolean(result.isFatal) && !invulnerable;
  const defenderName = getUnitName(defender);

  let compactLine;
  if (lethal) {
    compactLine = conditional ? 'Projected defeat · Conditional' : 'Projected defeat';
  } else if (absorbed > 0 && damage === 0) {
    compactLine = `Absorbed (${absorbed} shield)`;
  } else {
    compactLine = `${damage} damage · ${beforeHp} → ${afterHp} HP`;
  }

  const detailParts = [`${getUnitName(attacker)} → ${defenderName}`];
  if (absorbed > 0) detailParts.push(`${absorbed} absorbed by shield`);
  if (conditionalReasons.length > 0) detailParts.push(...conditionalReasons);

  return {
    kind: 'attack',
    attackerId: attacker.id,
    defenderId: defender.id,
    damage,
    absorbed,
    beforeHp,
    afterHp,
    lethal,
    conditional,
    conditionalReasons,
    compactLine,
    detailLine: detailParts.join(' · '),
    ariaLabel: `${compactLine}. ${detailParts.join('. ')}`
  };
}

// SECTION: MOVE PREVIEW
export function previewMove(piece, r, c, gameState) {
  if (!piece || !gameState) return null;

  const immediateAttackers = listVisibleAttackers(piece, r, c, gameState);
  const terrainNotes = getTerrainNotes(r, c, gameState);
  const inEnemyRange = immediateAttackers.length > 0;

  const compactLine = inEnemyRange
    ? 'Move · In enemy range'
    : terrainNotes.length > 0
      ? `Move · ${terrainNotes[0]}`
      : 'Move';

  const detailParts = [`Row ${r + 1}, Column ${c + 1}`];
  if (terrainNotes.length > 0) detailParts.push(...terrainNotes);
  if (inEnemyRange) {
    const names = immediateAttackers.slice(0, 3).map((a) => a.name).join(', ');
    const extra = immediateAttackers.length > 3 ? ` +${immediateAttackers.length - 3}` : '';
    detailParts.push(`In range of ${names}${extra}`);
  } else {
    detailParts.push('No immediate enemy attack range detected');
  }

  return {
    kind: 'move',
    pieceId: piece.id,
    r,
    c,
    inEnemyRange,
    immediateAttackers,
    terrainNotes,
    conditional: false,
    compactLine,
    detailLine: detailParts.join(' · '),
    ariaLabel: `${compactLine}. ${detailParts.join('. ')}`
  };
}

// SECTION: ABILITY PREVIEW
export function previewAbility(piece, abilityKey, target, gameState) {
  if (!piece || !abilityKey || !gameState) return null;

  const def = C.ABILITIES?.[abilityKey] || {};
  const abilityName = def.name || abilityKey;

  if (def.requiresTargeting === false || abilityKey === 'CounterStance') {
    const isExiting = abilityKey === 'CounterStance' && (piece.isCounterStance || piece.counterStanceActive);
    const compactLine = abilityKey === 'CounterStance'
      ? (isExiting ? 'Exit stance · Restore movement' : 'Activate stance · No movement')
      : `${abilityName} · Instant`;
    const detailLine = C.ABILITY_DESCRIPTIONS?.[abilityKey] || compactLine;
    return {
      kind: 'ability',
      pieceId: piece.id,
      abilityKey,
      instant: true,
      affectedEnemies: 0,
      affectedAllies: 0,
      conditional: false,
      compactLine,
      detailLine,
      ariaLabel: `${compactLine}. ${detailLine}`
    };
  }

  if (!target || typeof target.r !== 'number' || typeof target.c !== 'number') {
    return {
      kind: 'ability',
      pieceId: piece.id,
      abilityKey,
      instant: false,
      affectedEnemies: 0,
      affectedAllies: 0,
      conditional: false,
      compactLine: `${abilityName} · Choose target`,
      detailLine: C.ABILITY_DESCRIPTIONS?.[abilityKey] || 'Select a valid target tile.',
      ariaLabel: `${abilityName}. Choose a valid target.`
    };
  }

  const radius =
    abilityKey === 'FrostShower' || abilityKey === 'FireStorm'
      ? (piece.isVeteran ? 2.0 : 1.5)
      : abilityKey === 'GroundStomp'
        ? 1.5
        : abilityKey === 'GlacialFracture'
          ? 2.0
          : abilityKey === 'FrostfallBlessing'
            ? 1.8
            : 0;

  let affectedEnemies = 0;
  let affectedAllies = 0;
  if (radius > 0 && Array.isArray(gameState.pieces)) {
    for (const p of gameState.pieces) {
      if (!p || (typeof p.currentHp === 'number' && p.currentHp <= 0)) continue;
      if (distance(p.row, p.col, target.r, target.c) <= radius + 0.05) {
        if (p.team === piece.team) affectedAllies++;
        else affectedEnemies++;
      }
    }
  } else if (Array.isArray(gameState.pieces)) {
    const occupant = gameState.pieces.find(
      (p) => p && p.row === target.r && p.col === target.c && !(typeof p.currentHp === 'number' && p.currentHp <= 0)
    );
    if (occupant) {
      if (occupant.team === piece.team) affectedAllies = 1;
      else affectedEnemies = 1;
    }
  }

  const parts = [];
  if (affectedEnemies > 0) parts.push(`Hits ${affectedEnemies} ${affectedEnemies === 1 ? 'enemy' : 'enemies'}`);
  if (affectedAllies > 0) parts.push(`${affectedAllies} ${affectedAllies === 1 ? 'ally' : 'allies'} affected`);
  const compactLine = parts.length > 0 ? parts.join(' · ') : `${abilityName} · Target tile`;
  const detailLine = C.ABILITY_DESCRIPTIONS?.[abilityKey] || compactLine;

  return {
    kind: 'ability',
    pieceId: piece.id,
    abilityKey,
    instant: false,
    affectedEnemies,
    affectedAllies,
    conditional: abilityKey === 'GlacialFracture' || abilityKey === 'ObsidianPillar' || abilityKey === 'MoltenTether',
    compactLine,
    detailLine,
    ariaLabel: `${abilityName}. ${compactLine}`
  };
}

// SECTION: PREVIEW CACHE
export function createPreviewCache() {
  let activeKey = null;
  const entries = new Map();

  return {
    get(boardKey, entryKey) {
      if (boardKey !== activeKey) return undefined;
      return entries.get(entryKey);
    },
    set(boardKey, entryKey, value) {
      if (boardKey !== activeKey) {
        entries.clear();
        activeKey = boardKey;
      }
      entries.set(entryKey, value);
      return value;
    },
    clear() {
      activeKey = null;
      entries.clear();
    },
    size() {
      return entries.size;
    }
  };
}
