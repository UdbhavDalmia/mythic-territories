import * as C from '@shared/constants.js';
import { getValidMoves, getEffectiveStrength, getEffectiveDefense, previewDamage, isCaptureSuccessful } from '@shared/utils.js';
import { estimateTerritoryScores } from '@shared/voronoi.js';
import { RENDER_STATE_KEYS, isRenderStateKey } from '@shared/stateCache.js';

// Worker-side piece counter for simulations
let workerPieceIdCounter = 1000;

// --- Evaluation Functions ---

// Performs a high-performance deep clone of the game state for safe simulation using structuredClone.
export function deepClone(obj) {
    if (!obj) return obj;

    let newState;
    if (typeof structuredClone === 'function') {
        try {
            newState = structuredClone(obj);
        } catch (e) {
            newState = JSON.parse(JSON.stringify(obj, (k, v) => (v instanceof Set ? Array.from(v) : v)));
        }
    } else {
        newState = JSON.parse(JSON.stringify(obj, (k, v) => (v instanceof Set ? Array.from(v) : v)));
    }

    // Ensure territory sets are valid Set instances
    if (newState.snowTerritory) newState.snowTerritory = new Set(newState.snowTerritory);
    if (newState.ashTerritory) newState.ashTerritory = new Set(newState.ashTerritory);

    // Re-link pieces by ID post-cloning
    const pieceMap = new Map((newState.pieces || []).filter(Boolean).map(p => [p.id, p]));

    if (Array.isArray(newState.temporaryBoosts)) {
        newState.temporaryBoosts.forEach(b => {
            if (b.pieceId != null && pieceMap.has(b.pieceId)) b.piece = pieceMap.get(b.pieceId);
        });
    }
    if (Array.isArray(newState.debuffs)) {
        newState.debuffs.forEach(d => {
            if (d.pieceId != null && pieceMap.has(d.pieceId)) d.piece = pieceMap.get(d.pieceId);
        });
    }
    if (Array.isArray(newState.markedPieces)) {
        newState.markedPieces.forEach(m => {
            if (m.targetId != null && pieceMap.has(m.targetId)) m.target = pieceMap.get(m.targetId);
        });
    }
    if (Array.isArray(newState.shields)) {
        newState.shields.forEach(s => {
            if (s.pieceId != null && pieceMap.has(s.pieceId)) s.piece = pieceMap.get(s.pieceId);
        });
    }
    if (Array.isArray(newState.unstableGrounds)) {
        newState.unstableGrounds.forEach(g => {
            const creatorId = (typeof g.creator === 'object' && g.creator !== null) ? g.creator.id : g.creator;
            if (creatorId != null && pieceMap.has(creatorId)) {
                g.creator = pieceMap.get(creatorId);
            }
        });
    }

    return newState;
}

// High-speed lightweight state cloner specifically for search simulations (avoids structuredClone overhead)
// Never copies UI-only render state keys and enables quiet mode so emit/flash are skipped.
export function cloneStateForSimulation(gameState, { cloneAll = true } = {}) {
    if (!gameState) return gameState;
    const base = {};
    for (const key in gameState) {
        if (!Object.prototype.hasOwnProperty.call(gameState, key)) continue;
        if (isRenderStateKey(key)) continue;
        if (key === 'voronoiData' || key === '_voronoiKey' || key === '_piecesKey') continue;
        base[key] = gameState[key];
    }

    const pieces = (gameState.pieces || []).map(p => ({
        ...p,
        ability: p.ability ? { ...p.ability } : undefined
    }));
    base.pieces = pieces;
    base.quiet = true;
    base.events = [];

    if (!cloneAll) {
        return base;
    }
    const pieceMap = new Map(pieces.map(p => [p.id, p]));

    base.snowTerritory = gameState.snowTerritory ? new Set(gameState.snowTerritory) : new Set();
    base.ashTerritory = gameState.ashTerritory ? new Set(gameState.ashTerritory) : new Set();
    base.specialTerrains = gameState.specialTerrains ? gameState.specialTerrains.map(t => ({ ...t })) : [];
    base.glacialWalls = gameState.glacialWalls ? gameState.glacialWalls.map(w => ({ ...w })) : [];
    base.unstableGrounds = gameState.unstableGrounds ? gameState.unstableGrounds.map(g => {
        const creatorId = (typeof g.creator === 'object' && g.creator !== null) ? g.creator.id : g.creator;
        return {
            ...g,
            creator: (creatorId != null && pieceMap.has(creatorId)) ? pieceMap.get(creatorId) : g.creator
        };
    }) : [];
    base.temporaryBoosts = gameState.temporaryBoosts ? gameState.temporaryBoosts.map(b => ({
        ...b,
        piece: b.pieceId != null ? pieceMap.get(b.pieceId) : b.piece
    })) : [];
    base.debuffs = gameState.debuffs ? gameState.debuffs.map(d => ({
        ...d,
        piece: d.pieceId != null ? pieceMap.get(d.pieceId) : d.piece
    })) : [];
    base.markedPieces = gameState.markedPieces ? gameState.markedPieces.map(m => ({
        ...m,
        target: m.targetId != null ? pieceMap.get(m.targetId) : m.target
    })) : [];
    base.shields = gameState.shields ? gameState.shields.map(s => ({
        ...s,
        piece: s.pieceId != null ? pieceMap.get(s.pieceId) : s.piece
    })) : [];

    return base;
}

// Evaluates piece abilities, cooldowns, and active effects.
function evaluateAbilityStatus(gameState, aiTeam, opponentTeam, aiConfig, evalIndex) {
    let score = 0;
    const hasBoost = evalIndex ? (id) => evalIndex.boostedPieceIds.has(id) : (id) => (gameState.temporaryBoosts || []).some(b => b.pieceId === id);
    const hasDebuffOrMark = evalIndex
        ? (id) => evalIndex.debuffedPieceIds.has(id) || evalIndex.markedPieceIds.has(id)
        : (id) => (gameState.debuffs || []).some(d => d.pieceId === id) || (gameState.markedPieces || []).some(m => m.targetId === id);
    const hasShield = evalIndex ? (id) => evalIndex.shieldedPieceIds.has(id) : (id) => (gameState.shields || []).some(s => s.pieceId === id);

    gameState.pieces.forEach(p => {
        const valueModifier = (C.PIECE_VALUES[p.key] || 200) / 1000;
        if (p.team === aiTeam) {
            if (p.ability?.cooldown > 0) score -= p.ability.cooldown * 50 * valueModifier;
            if (hasBoost(p.id)) score += 300 * valueModifier;
            if (hasDebuffOrMark(p.id)) score -= 400 * valueModifier;
            if (hasShield(p.id)) score += 350 * valueModifier;
            if (p.ability && !p.ability.cooldown) score += 50 * valueModifier;
        } else {
            if (p.ability?.cooldown > 0) score += p.ability.cooldown * 30 * valueModifier;
            if (hasBoost(p.id)) score -= 300 * valueModifier;
            if (hasDebuffOrMark(p.id)) score += 400 * valueModifier;
            if (hasShield(p.id)) score -= 350 * valueModifier;
            if (p.ability && !p.ability.cooldown) score -= 50 * valueModifier;
        }
    });
    return score;
}

// Evaluates score based on placed hazards (walls, unstable ground, snares).
function evaluateBoardHazards(gameState, aiTeam, opponentTeam, aiConfig) {
    let hazardScore = 0;
    const opponentLeader = gameState.pieces.find(p => p.team === opponentTeam && (p.key.includes('Lord') || p.key.includes('Tyrant')));
    const aiLeader = gameState.pieces.find(p => p.team === aiTeam && (p.key.includes('Lord') || p.key.includes('Tyrant')));

    for (const wall of (gameState.glacialWalls || [])) {
        if (opponentLeader && Math.max(Math.abs(wall.row - opponentLeader.row), Math.abs(wall.col - opponentLeader.col)) <= 2) {
            hazardScore += 150;
        }
        if (aiLeader && Math.max(Math.abs(wall.row - aiLeader.row), Math.abs(wall.col - aiLeader.col)) <= 1) {
            hazardScore += 100;
        }
    }

    for (const ground of (gameState.unstableGrounds || [])) {
        let nearbyEnemies = 0;
        for (const piece of gameState.pieces) {
            if (piece.team === opponentTeam && Math.max(Math.abs(ground.row - piece.row), Math.abs(ground.col - piece.col)) <= 1) {
                nearbyEnemies++;
            }
        }
        hazardScore += nearbyEnemies * 75;
        if (C.SHAPES.shrineArea.some(([r, c]) => r === ground.row && c === ground.col)) {
            hazardScore += 100;
        }
    }

    for (const trap of (gameState.specialTerrains || [])) {
        let nearbyEnemies = 0;
        for (const piece of gameState.pieces) {
            if (piece.team === opponentTeam && Math.max(Math.abs(trap.row - piece.row), Math.abs(trap.col - piece.col)) <= 1) {
                nearbyEnemies++;
            }
        }
        hazardScore += nearbyEnemies * 100;
        if (C.SHAPES.shrineArea.some(([r, c]) => r === trap.row && c === trap.col)) {
            hazardScore += 150;
        }
    }

    return hazardScore;
}

// Main function to calculate the board state's value.
function evaluateBoardState(gameState, aiTeam, aiConfig) {
    let score = 0;
    const opponentTeam = aiTeam === 'snow' ? 'ash' : 'snow';

    const aiLeader = gameState.pieces.find(p => p.team === aiTeam && (p.key.includes('Lord') || p.key.includes('Tyrant')));
    const opponentLeader = gameState.pieces.find(p => p.team === opponentTeam && (p.key.includes('Lord') || p.key.includes('Tyrant')));
    if (!opponentLeader) return 1000000;
    if (!aiLeader) return -1000000;

    for (const p of gameState.pieces) {
        if (p.team === aiTeam) {
            if (p.isRooted) {
                score += aiConfig.W_ROOTED_PENALTY;
            }
            if ((p.stuck || 0) > 0) {
                score += aiConfig.W_STUCK_PENALTY;
            }
        }
    }

    // Pre-index status effects for O(1) membership lookups (Optimization 4)
    const evalIndex = {
        boostedPieceIds: new Set((gameState.temporaryBoosts || []).map(b => b.pieceId)),
        debuffedPieceIds: new Set((gameState.debuffs || []).map(d => d.pieceId)),
        markedPieceIds: new Set((gameState.markedPieces || []).map(m => m.targetId)),
        shieldedPieceIds: new Set((gameState.shields || []).map(s => s.pieceId)),
        hamstrungIds: new Set((gameState.debuffs || [])
            .filter(d => d.name === 'Hamstrung')
            .map(d => d.pieceId)
        )
    };

    // Cache valid moves computed during this board evaluation (Optimization 1)
    const movesCache = new Map();
    const getMoves = (piece) => {
        if (!piece) return [];
        let m = movesCache.get(piece.id);
        if (!m) {
            m = getValidMoves(piece, gameState);
            movesCache.set(piece.id, m);
        }
        return m;
    };

    const W_LEADER_SAFETY = aiConfig.W_LEADER_SAFETY;
    const W_PIECE_SAFETY = aiConfig.W_PIECE_SAFETY;
    const W_LEADER_THREAT = aiConfig.W_LEADER_THREAT;
    const W_NET_VALUE = aiConfig.W_NET_VALUE;
    const W_NET_POWER = aiConfig.W_NET_POWER;
    const W_SIPHON = aiConfig.W_SIPHON;
    const W_SHRINE = aiConfig.W_SHRINE;
    const W_ABILITY = aiConfig.W_ABILITY;
    const W_TERR_MOB = aiConfig.W_TERR_MOB;
    const W_POSITIONAL = aiConfig.W_POSITIONAL;
    const W_HAZARDS = aiConfig.W_HAZARDS;

    score += evaluateLeaderSafety(aiLeader, opponentTeam, gameState, aiConfig, getMoves, evalIndex) * W_LEADER_SAFETY;
    score += evaluatePieceSafety(gameState, aiTeam, opponentTeam, aiConfig, getMoves, evalIndex) * W_PIECE_SAFETY;
    score += evaluateOpponentLeaderThreat(opponentLeader, aiTeam, gameState, aiConfig, getMoves) * W_LEADER_THREAT;
    score += evaluateNetPieceValue(gameState, aiTeam, opponentTeam, aiConfig) * W_NET_VALUE;
    score += evaluateNetEffectivePower(gameState, aiTeam, opponentTeam, aiConfig) * W_NET_POWER;
    score += evaluateShrine(gameState, aiTeam, opponentTeam, aiConfig) * W_SHRINE;
    score += evaluateAbilityStatus(gameState, aiTeam, opponentTeam, aiConfig, evalIndex) * W_ABILITY;
    score += evaluateTerritoryAndMobility(gameState, aiTeam, opponentTeam, aiConfig, getMoves) * W_TERR_MOB;
    score += evaluatePositionalValue(gameState, aiTeam, opponentTeam, aiConfig) * W_POSITIONAL;
    score += evaluateBoardHazards(gameState, aiTeam, opponentTeam, aiConfig) * W_HAZARDS;

    return score;
}

// Evaluates the safety of the AI's leader.
function evaluateLeaderSafety(leader, opponentTeam, gameState, aiConfig, getMoves, evalIndex) {
    if (!leader) return -1000000;

    let safetyScore = 0;
    const dangerZone = new Set();
    const immediateThreats = [];

    for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
            if (dr === 0 && dc === 0) continue;
            dangerZone.add(`${leader.row + dr},${leader.col + dc}`);
        }
    }

    const opponentPieces = gameState.pieces.filter(p => p.team === opponentTeam);

    for (const enemy of opponentPieces) {
        const enemyMoves = getMoves ? getMoves(enemy) : getValidMoves(enemy, gameState);

        if (Math.max(Math.abs(leader.row - enemy.row), Math.abs(leader.col - enemy.col)) <= 1) {
            safetyScore -= 10000 + getEffectiveStrength(enemy, gameState, leader) * 100;
            immediateThreats.push(enemy);
        } else if (enemyMoves.some(move => move.row === leader.row && move.col === leader.col)) {
            safetyScore -= 5000 + getEffectiveStrength(enemy, gameState, leader) * 50;
            immediateThreats.push(enemy);
        } else if (enemyMoves.some(move => dangerZone.has(`${move.row},${move.col}`))) {
            safetyScore -= 500 + getEffectiveStrength(enemy, gameState, leader) * 10;
        }
    }

    const hasHamstrung = evalIndex ? evalIndex.hamstrungIds.has(leader.id) : (gameState.debuffs || []).some(d => d.pieceId === leader.id && d.name === 'Hamstrung');
    if (hasHamstrung) {
        safetyScore -= 1000;
    }
    if ((leader.stuck || 0) > 0) {
        safetyScore -= 3000;
    }

    if (immediateThreats.length === 0) safetyScore += 1000;
    if (immediateThreats.length > 1) safetyScore -= immediateThreats.length * 2000;

    return safetyScore;
}

// Calculates the difference in total effective combat strength, HP, and defense.
function evaluateNetEffectivePower(gameState, aiTeam, opponentTeam, aiConfig) {
    let aiPower = 0, opponentPower = 0;
    gameState.pieces.forEach(p => {
        const hasHp = typeof p.currentHp === 'number';
        const str = getEffectiveStrength(p, gameState, null);
        const def = hasHp ? getEffectiveDefense(p, gameState) : 0;
        const hpRatio = hasHp ? (p.currentHp / (p.maxHp || C.PIECE_TYPES[p.key]?.stats?.hp || 6)) : 1;
        const unitCombatScore = (str * 1.2 + def * 0.6) * (0.4 + 0.6 * Math.max(0, hpRatio));
        if (p.team === aiTeam) aiPower += unitCombatScore;
        else if (p.team === opponentTeam) opponentPower += unitCombatScore;
    });
    return (aiPower - opponentPower) * 150;
}

// Calculates the difference in total piece value.
function evaluateNetPieceValue(gameState, aiTeam, opponentTeam, aiConfig) {
    let aiValue = 0, opponentValue = 0;
    gameState.pieces.forEach(p => {
        const value = C.PIECE_VALUES[p.key] || 0;
        if (p.team === aiTeam) aiValue += value;
        else if (p.team === opponentTeam) opponentValue += value;
    });
    return (aiValue - opponentValue) * 2.0;
}

// Evaluates the threat posed by the opponent's leader.
function evaluateOpponentLeaderThreat(opponentLeader, aiTeam, gameState, aiConfig, getMoves) {
    let threatScore = 0;
    if (!opponentLeader) return 1000000;

    const aiPieces = gameState.pieces.filter(p => p.team === aiTeam);

    for (const piece of aiPieces) {
        const moves = getMoves ? getMoves(piece) : getValidMoves(piece, gameState);
        if (moves.some(move => move.row === opponentLeader.row && move.col === opponentLeader.col)) {
            threatScore += 20000 + (C.PIECE_VALUES[piece.key] || 0) * 5;
        } else if (moves.some(move => Math.max(Math.abs(move.row - opponentLeader.row), Math.abs(move.col - opponentLeader.col)) <= 1)) {
            threatScore += 500 + (C.PIECE_VALUES[piece.key] || 0);
        }
    }
    return threatScore;
}

// Evaluates the safety of non-leader pieces.
function evaluatePieceSafety(gameState, aiTeam, opponentTeam, aiConfig, getMoves, evalIndex) {
    let safetyScore = 0;
    const aiPieces = gameState.pieces.filter(p => p.team === aiTeam);
    const opponentPieces = gameState.pieces.filter(p => p.team === opponentTeam);

    // Build reachability threat set from enemy moves (Optimization 1)
    const enemyThreatSquares = new Set();
    for (const enemyPiece of opponentPieces) {
        const moves = getMoves ? getMoves(enemyPiece) : getValidMoves(enemyPiece, gameState);
        for (const m of moves) {
            enemyThreatSquares.add(`${m.row},${m.col}`);
        }
    }

    for (const myPiece of aiPieces) {
        if (myPiece.key.includes('Lord') || myPiece.key.includes('Tyrant')) continue;

        const hasShield = evalIndex ? evalIndex.shieldedPieceIds.has(myPiece.id) : (gameState.shields || []).some(s => s.pieceId === myPiece.id);
        if (hasShield) {
            safetyScore += 150;
        }

        const isThreatened = enemyThreatSquares.has(`${myPiece.row},${myPiece.col}`);
        if (isThreatened) {
            safetyScore -= (C.PIECE_VALUES[myPiece.key] || 50) * 1.5;
        } else {
            safetyScore += (C.PIECE_VALUES[myPiece.key] || 50) * 0.1;
        }
    }
    return safetyScore;
}

// Evaluates piece positioning on the board (center control, deep territory).
function evaluatePositionalValue(gameState, aiTeam, opponentTeam, aiConfig) {
    let score = 0;
    const centerSquares = [[4, 4], [4, 5], [5, 4], [5, 5], [3, 4], [3, 5], [6, 4], [6, 5], [4, 3], [5, 3], [4, 6], [5, 6]];

    gameState.pieces.forEach(p => {
        const valueModifier = (C.PIECE_VALUES[p.key] || 100) / 500;
        let positionBonus = 0;

        if (centerSquares.some(([r, c]) => r === p.row && c === p.col)) positionBonus += 150;
        else if (centerSquares.some(([r, c]) => Math.max(Math.abs(r - p.row), Math.abs(c - p.col)) <= 1)) positionBonus += 50;

        if (p.team === aiTeam) score += positionBonus * valueModifier;
        else score -= positionBonus * valueModifier;

        if ((p.team === 'snow' && p.row >= 8) || (p.team === 'ash' && p.row <= 1)) {
            if (!(p.key.includes('Lord') || p.key.includes('Tyrant'))) {
                if (p.team === aiTeam) score -= 30 * valueModifier;
                else score += 30 * valueModifier;
            }
        }
    });

    return score;
}

// Evaluates the current state of the Shrine.
function evaluateShrine(gameState, aiTeam, opponentTeam, aiConfig) {
    let score = gameState.shrineChargeLevel * 300;

    if (gameState.shrineIsOverloaded) {
        const trappedPiece = gameState.pieces.find(p => p.id === gameState.trappedPiece);
        if (trappedPiece) {
            if (trappedPiece.team === aiTeam) score -= 500;
            else score += 1000;
        } else {
            score += 200;
        }
    }

    const aiControl = C.SHAPES.shrineArea.filter(([r, c]) => C.getPieceAt(r, c, gameState.pieces)?.team === aiTeam).length;
    const oppControl = C.SHAPES.shrineArea.filter(([r, c]) => C.getPieceAt(r, c, gameState.pieces)?.team === opponentTeam).length;
    score += (aiControl - oppControl) * 200;

    return score;
}

// Evaluates the difference in territory control and piece mobility.
// Uses the fast 100-cell nearest-weighted-seed estimate instead of polygon clipping.
function evaluateTerritoryAndMobility(gameState, aiTeam, opponentTeam, aiConfig, getMoves) {
    const est = estimateTerritoryScores(gameState);
    const territoryScore = est.net * 50 * (aiTeam === 'snow' ? 1 : -1);

    let aiMoves = 0, opponentMoves = 0;
    gameState.pieces.forEach(p => {
        if (!(p.key.includes('Lord') || p.key.includes('Tyrant'))) {
            const count = getMoves ? getMoves(p).length : getValidMoves(p, gameState).length;
            if (p.team === aiTeam) aiMoves += count;
            else if (p.team === opponentTeam) opponentMoves += count;
        }
    });
    const mobilityScore = (aiMoves - opponentMoves) * 25;

    return territoryScore + mobilityScore;
}

// Finds the cloned piece object in the simulated state.
function findPieceInState(state, originalPiece) {
    return originalPiece ? state.pieces.find(p => p.id === originalPiece.id) : null;
}

// Generates and orders all possible actions for a team.
function getOrderedActions(gameState, team) {
    const possibleActions = [];
    const opponentTeam = team === 'snow' ? 'ash' : 'snow';

    if (gameState.pendingHitAndRun?.team === team) {
        const hrPiece = (gameState.pieces || []).find((p) => p.id === gameState.pendingHitAndRun.pieceId);
        if (hrPiece) {
            getValidMoves(hrPiece, gameState).forEach((move) => {
                possibleActions.push({ type: 'move', piece: hrPiece, target: move });
            });
            possibleActions.push({ type: 'cancelHitAndRun', piece: hrPiece });
            possibleActions.sort((a, b) => scoreActionHeuristically(b, gameState, team) - scoreActionHeuristically(a, gameState, team));
            return possibleActions;
        }
    }

    gameState.pieces
        .filter(p => p.team === team && !p.isRooted && (p.stuck || 0) <= 0)
        .forEach(p => {
            getValidMoves(p, gameState).forEach(move => {
                possibleActions.push({ type: 'move', piece: p, target: move });
            });

            const abilityTargetIsValid = (ability, p, r, c) => {
                if (!ability) return false;
                const distance = Math.max(Math.abs(p.row - r), Math.abs(p.col - c));
                if (ability.range >= 0 && distance > ability.range) return false;
                if (ability.canBeBlocked && !['FrostfallBlessing', 'ReignOfFire', 'GlacialFracture'].includes(ability.key || ability.name)) {
                    const los = C.hasLineOfSight(p.row, p.col, r, c, gameState, { ignoredPieceId: p.id });
                    if (!los.hasLos) return false;
                }
                if (ability.specialTargeting) return ability.specialTargeting(p, { r, c }, gameState);
                const targetPiece = C.getPieceAt(r, c, gameState.pieces);
                switch (ability.targetType) {
                    case 'enemy': return !!targetPiece && targetPiece.team === opponentTeam;
                    case 'friendly': return !!targetPiece && targetPiece.team === team;
                    case 'empty': return !targetPiece;
                    case 'any': {
                        if (targetPiece) {
                            return targetPiece.team === team || targetPiece.team === opponentTeam;
                        }
                        const isWall = (gameState.glacialWalls || []).some(w => w.row === r && w.col === c);
                        const isVoid = (gameState.voidSquares || []).some(v => v.row === r && v.col === c);
                        const isCrater = (gameState.specialTerrains || []).some(t => t.type === 'crater' && Math.round(t.row) === r && Math.round(t.col) === c);
                        return !isWall && !isVoid && !isCrater;
                    }
                    default: return false;
                }
            };

            if (p.ability && (p.ability.cooldown || 0) <= 0) {
                const ability = C.ABILITIES[p.ability.key];
                if (ability) {
                    if (!ability.requiresTargeting) possibleActions.push({ type: 'ability', piece: p, abilityKey: p.ability.key, target: null });
                    else if (p.ability.key !== 'FateLink' && p.ability.key !== 'GlacialWall') {
                        for (let r = 0; r < C.ROWS; r++) {
                            for (let c = 0; c < C.COLS; c++) {
                                if (!abilityTargetIsValid(ability, p, r, c)) continue;
                                const targetPiece = C.getPieceAt(r, c, gameState.pieces);
                                if (ability.canBeBlocked && (targetPiece?.hasPriestsWard || targetPiece?.hasDefensiveWard)) continue;
                                possibleActions.push({ type: 'ability', piece: p, abilityKey: p.ability.key, target: { r, c } });
                            }
                        }
                    }
                }
            }
        });

    possibleActions.sort((a, b) => {
        const scoreA = scoreActionHeuristically(a, gameState, team);
        const scoreB = scoreActionHeuristically(b, gameState, team);
        return scoreB - scoreA;
    });

    return possibleActions;
}

// Main search function using iterative deepening.
function iterativeDeepeningSearch(gameState, timeLimit, aiConfig) {
    const startTime = performance.now();
    const aiTeam = gameState.currentTurn;
    const opponentTeam = aiTeam === 'snow' ? 'ash' : 'snow';

    let bestActionOverall = null;
    let currentDepth = 1;
    const maxPossibleDepth = 10;

    while (currentDepth <= maxPossibleDepth) {
        if (performance.now() - startTime > timeLimit) break;

        let bestActionAtThisDepth = null;
        let bestScoreAtThisDepth = -Infinity;
        let alpha = -Infinity;
        let timedOutThisDepth = false;

        const possibleActions = getOrderedActions(gameState, aiTeam);
        if (possibleActions.length === 0) return null;

        for (const aiAction of possibleActions) {
            if (performance.now() - startTime > timeLimit) {
                timedOutThisDepth = true;
                break;
            }

            const tempState = simulateAction(gameState, aiAction);
            const score = minimaxMin(tempState, aiTeam, opponentTeam, alpha, Infinity, 1, currentDepth, startTime, timeLimit, aiConfig);

            if (score === -Infinity && (performance.now() - startTime > timeLimit)) {
                timedOutThisDepth = true;
                break;
            }

            if (score > bestScoreAtThisDepth) {
                bestScoreAtThisDepth = score;
                bestActionAtThisDepth = aiAction;
            }

            alpha = Math.max(alpha, bestScoreAtThisDepth);
        }

        if (timedOutThisDepth) break;

        bestActionOverall = bestActionAtThisDepth;
        currentDepth++;
    }

    if (!bestActionOverall) {
        const fallbackActions = getOrderedActions(gameState, gameState.currentTurn);
        return fallbackActions.length > 0 ? fallbackActions[0] : null;
    }

    return bestActionOverall;
}

// Max node for minimax search.
function minimaxMax(simulatedState, aiTeam, opponentTeam, alpha, beta, depth, maxDepth, startTime, timeLimit, aiConfig) {
    if (performance.now() - startTime > timeLimit) return -Infinity;
    if (depth >= maxDepth) return evaluateBoardState(simulatedState, aiTeam, aiConfig);

    const aiActions = getOrderedActions(simulatedState, aiTeam);
    if (aiActions.length === 0) return -1000000;

    let maxScore = -Infinity;
    for (const aiAction of aiActions) {
        const nextState = simulateAction(simulatedState, aiAction);
        const score = minimaxMin(nextState, aiTeam, opponentTeam, alpha, beta, depth + 1, maxDepth, startTime, timeLimit, aiConfig);
        if (score === -Infinity) return -Infinity;
        maxScore = Math.max(maxScore, score);
        alpha = Math.max(alpha, maxScore);
        if (beta <= alpha) break;
    }
    return maxScore;
}

// Min node for minimax search.
function minimaxMin(simulatedState, aiTeam, opponentTeam, alpha, beta, depth, maxDepth, startTime, timeLimit, aiConfig) {
    if (performance.now() - startTime > timeLimit) return -Infinity;
    if (depth >= maxDepth) return evaluateBoardState(simulatedState, aiTeam, aiConfig);

    const opponentActions = getOrderedActions(simulatedState, opponentTeam);
    if (opponentActions.length === 0) return 1000000;

    let minScore = Infinity;
    for (const opponentAction of opponentActions) {
        const finalState = simulateAction(simulatedState, opponentAction);
        const score = minimaxMax(finalState, aiTeam, opponentTeam, alpha, beta, depth + 1, maxDepth, startTime, timeLimit, aiConfig);
        if (score === -Infinity) return -Infinity;
        minScore = Math.min(minScore, score);
        beta = Math.min(beta, minScore);
        if (beta <= alpha) break;
    }
    return minScore;
}

// Heuristically scores an action for priority ordering.
function scoreActionHeuristically(action, gameState, aiTeam) {
    let score = 0;
    const opponentTeam = aiTeam === 'snow' ? 'ash' : 'snow';
    const piece = action.piece;
    const target = action.target;
    const opponentLeader = gameState.pieces.find(p => p.team === opponentTeam && (p.key.includes('Lord') || p.key.includes('Tyrant')));

    if (action.type === 'move') {
        const defender = target ? C.getPieceAt(target.row, target.col, gameState.pieces) : null;
        if (defender) {
            const preview = previewDamage(piece, defender, gameState);
            if (preview.isFatal) {
                score += 1000 + (C.PIECE_VALUES[defender.key] || 0) * 10;
            } else {
                score += 200 + preview.dmg * 120;
            }
            if ((C.PIECE_VALUES[piece.key] || 0) < (C.PIECE_VALUES[defender.key] || 0)) score -= 50;
            if ((gameState.shields || []).some(s => s.pieceId === defender.id)) score -= 250;
        }
        const centerDist = Math.max(Math.abs(target.row - 4.5), Math.abs(target.col - 4.5));
        score += (5 - centerDist) * 5;

        if (opponentLeader) {
            const distToLeader = Math.max(Math.abs(target.row - opponentLeader.row), Math.abs(target.col - opponentLeader.col));
            if (distToLeader <= 3) score += (4 - distToLeader) * 20;
        }

        if ((gameState.specialTerrains || []).some(t => t.row === target.row && t.col === target.col)) {
            const trap = gameState.specialTerrains.find(t => t.row === target.row && t.col === target.col);
            if (trap.type === 'magmaShards') {
                if (piece.team === 'snow') {
                    score -= 1000;
                }
            } else if (trap.type === 'beacon' && piece.team !== 'snow') {
                score -= 1000;
            }
        }

    } else if (action.type === 'ability') {
        const abilityKey = action.abilityKey;
        const targetPiece = action.target ? C.getPieceAt(action.target.r, action.target.c, gameState.pieces) : null;

        if (abilityKey === 'Shatterstrike') {
            if (targetPiece && targetPiece.team !== team) {
                const dmg = (action.piece?.strength ?? 2.5) + ((action.piece?.isVeteran || action.piece?.isVeteranWintersEdge) ? 1 : 0);
                const fatal = (targetPiece.currentHp ?? targetPiece.maxHp ?? 7) <= dmg;
                score += (fatal ? 1600 : 880) + (C.PIECE_VALUES[targetPiece.key] || 0) * 2;
                if (targetPiece.key.includes('Tyrant')) score += 4500;
            }
        } else if (abilityKey === 'ChainOfDeath') {
            if (targetPiece && targetPiece.team !== team) {
                score += 820 + (C.PIECE_VALUES[targetPiece.key] || 0) * 1.5;
                if (targetPiece.key.includes('Tyrant') || targetPiece.key.includes('Mage') || targetPiece.key.includes('Spitter')) score += 600;
            }
        } else if (abilityKey === 'FrostShower' && action.target) {
            const rad = (action.piece?.isVeteran || action.piece?.isVeteranEyeOfTheBlizzard) ? 2.0 : 1.5;
            const enemiesHit = (gameState.pieces || []).filter(p => p && p.team !== team && p.currentHp > 0 && Math.hypot(p.row - action.target.r, p.col - action.target.c) <= rad + 0.05);
            score += enemiesHit.length * 520;
            if (enemiesHit.length === 0) score -= 900;
        } else if (abilityKey === 'FireStorm' && action.target) {
            const rad = (action.piece?.isVeteran || action.piece?.isVeteranHeartOfTheInferno) ? 2.0 : 1.5;
            const enemiesHit = (gameState.pieces || []).filter(p => p && p.team !== team && p.currentHp > 0 && Math.hypot(p.row - action.target.r, p.col - action.target.c) <= rad + 0.05);
            score += enemiesHit.length * 540;
            if (enemiesHit.length === 0) score -= 900;
        } else if (abilityKey === 'GroundStomp' && targetPiece && targetPiece.team !== team) {
            const nearbyEnemies = (gameState.pieces || []).filter(p => p && p.team !== team && p.currentHp > 0 && Math.hypot(p.row - targetPiece.row, p.col - targetPiece.col) <= 1.55);
            score += nearbyEnemies.length * 500;
        } else if (abilityKey === 'GlacialFracture' && action.target) {
            const enemiesHit = (gameState.pieces || []).filter(p => p && p.team !== team && p.currentHp > 0 && Math.hypot(p.row - action.target.r, p.col - action.target.c) <= 2.05);
            score += enemiesHit.length * 550 + 250;
        } else if (abilityKey === 'FrostfallBlessing' && action.target) {
            const enemiesHit = (gameState.pieces || []).filter(p => p && p.team !== team && Math.hypot(p.row - action.target.r, p.col - action.target.c) <= 2.05);
            const alliesHit = (gameState.pieces || []).filter(p => p && p.team === team && Math.hypot(p.row - action.target.r, p.col - action.target.c) <= 2.05);
            score += enemiesHit.length * 480 + alliesHit.length * 260;
        } else if (abilityKey === 'AvalancheCharge' && action.target) {
            const enemiesInLine = (gameState.pieces || []).filter(p => p && p.team !== team && p.currentHp > 0 && Math.hypot(p.row - action.target.r, p.col - action.target.c) <= 1.5);
            score += enemiesInLine.length * 460 + 180;
        } else if (abilityKey === 'CounterStance') {
            if (!action.piece?.isCounterStance) {
                const nearbyEnemies = (gameState.pieces || []).filter(p => p && p.team !== team && p.currentHp > 0 && Math.hypot(p.row - action.piece.row, p.col - action.piece.col) <= 3.0);
                score += nearbyEnemies.length >= 2 ? 750 : (nearbyEnemies.length === 1 ? 420 : -300);
            } else {
                score -= 250;
            }
        } else if (abilityKey === 'ObsidianPillar') {
            if (targetPiece) {
                if (targetPiece.team === team) {
                    score += 650 + (targetPiece.currentHp < 5 ? 500 : 0) + (targetPiece.key.includes('Lord') || targetPiece.key.includes('Tyrant') ? 2000 : 0);
                } else {
                    score += 950 + (C.PIECE_VALUES[targetPiece.key] || 0) * 2;
                    if (targetPiece.key.includes('Lord') || targetPiece.key.includes('Tyrant')) score += 5000;
                }
            } else {
                score += 450;
            }
        }
    } else if (action.type === 'cancelHitAndRun') {
        score += 120;
    }
    return score;
}

// Simulates the result of a single action.
function simulateAction(gameState, action) {
    if (action.type === 'move') return simulateMove(gameState, action.piece, action.target);
    if (action.type === 'ability') return simulateAbility(gameState, action.piece, action.abilityKey, action.target);
    if (action.type === 'cancelHitAndRun') {
        const tempState = cloneStateForSimulation(gameState, { cloneAll: false });
        tempState.pendingHitAndRun = null;
        return tempState;
    }
    return gameState;
}

// Simulates the use of an ability.
function simulateAbility(gameState, piece, abilityKey, target = null) {
    const tempState = cloneStateForSimulation(gameState);
    const simPiece = findPieceInState(tempState, piece);
    if (!simPiece) return tempState;

    // Abilities cannot be used by stuck or rooted pieces
    if ((simPiece.stuck || 0) > 0 || simPiece.isRooted) return tempState;

    const ability = C.ABILITIES[abilityKey];
    if (ability?.effect) {
        let canApplyEffect = true;
        if (target && ability.canBeBlocked) {
            const targetPiece = C.getPieceAt(target.r, target.c, tempState.pieces);
            if (targetPiece && (targetPiece.hasPriestsWard || targetPiece.hasDefensiveWard)) {
                canApplyEffect = false;
                targetPiece.hasPriestsWard = false;
            }
        }

        if (canApplyEffect) {
            ability.effect(simPiece, target, tempState, workerCreatePiece);
        }

        if (typeof ability.cost === 'number') {
            simPiece.charges = Math.max(0, (simPiece.charges || 0) - ability.cost);
        }

        if (simPiece.ability?.key === abilityKey) {
            simPiece.ability.cooldown = ability.cooldown || 1;
        }
    }
    return tempState;
}

// Simulates a piece movement and potential combat/ground effects.
function simulateMove(gameState, piece, target) {
    const tempState = cloneStateForSimulation(gameState, { cloneAll: false });
    const simPiece = findPieceInState(tempState, piece);
    if (!simPiece) return tempState;

    const defender = C.getPieceAt(target.row, target.col, tempState.pieces);
    if (defender) {
        const captured = isCaptureSuccessful(simPiece, defender, tempState);
        if (!captured) {
            return tempState;
        }
        tempState.pieces = tempState.pieces.filter(p => p.id !== defender.id);
        if (C.isRangedAttacker(simPiece)) {
            return tempState;
        }
    }

    simPiece.row = target.row;
    simPiece.col = target.col;

    const trapIndex = (tempState.specialTerrains || []).findIndex(t => Math.round(t.row) === Math.round(target.row) && Math.round(t.col) === Math.round(target.col));
    if (trapIndex !== -1) {
        tempState.specialTerrains = tempState.specialTerrains.map(t => ({ ...t }));
        const trap = tempState.specialTerrains[trapIndex];
        if (trap.type === 'beacon' && simPiece.team !== 'snow') {
            simPiece.isRooted = true;
            simPiece.rootedFor = 2;
            tempState.specialTerrains.splice(trapIndex, 1);
        } else if (trap.type === 'magmaShards' && simPiece.team === 'snow') {
            const dmg = 1;
            if (typeof simPiece.currentHp === "number") {
                if (!(simPiece.key === 'snowFrostLord' && simPiece.hasHelpFromAboveActive)) {
                    simPiece.currentHp = Math.max(0, simPiece.currentHp - dmg);
                }
            }
            tempState.specialTerrains.splice(trapIndex, 1);
            if (typeof simPiece.currentHp === 'number' && simPiece.currentHp <= 0) {
                tempState.pieces = tempState.pieces.filter(p => p.id !== simPiece.id);
            }
        }
    }

    return tempState;
}

// Worker-side stub for createPiece (used by SummonIceWisp / GlacialFracture in simulations).
function workerCreatePiece(r, c, key, team) {
    const properties = C.PIECE_TYPES[key] || {};
    const stats = properties.stats || {};
    return {
        id: workerPieceIdCounter++,
        row: r,
        col: c,
        key,
        team,
        strength: properties.stats?.strength,
        maxHp: stats.hp ?? 2,
        currentHp: stats.hp ?? 2,
        def: stats.def ?? 1,
        strength: stats.strength ?? 1,
        range: stats.range ?? 1,
        agility: stats.agility ?? 2,
        control: stats.control ?? 0.4,
        ability: {}
    };
}

// --- Worker Message Handler (Entry Point) ---

if (typeof self !== 'undefined') {
    self.onmessage = (event) => {
        const { gameState, aiConfig: receivedConfig, requestId } = event.data;
        const timeLimit = 3000;

        const DEFAULT_AI_CONFIG = {
            W_LEADER_SAFETY: 5.0,
            W_PIECE_SAFETY: 1.5,
            W_LEADER_THREAT: 1.0,
            W_NET_VALUE: 2.0,
            W_NET_POWER: 150,
            W_SIPHON: 200,
            W_SHRINE: 1.0,
            W_ABILITY: 1.0,
            W_TERR_MOB: 1.0,
            W_POSITIONAL: 1.0,
            W_HAZARDS: 1.0,
            W_ROOTED_PENALTY: -1000,
            W_STUCK_PENALTY: -800
        };
        const aiConfig = { ...DEFAULT_AI_CONFIG, ...receivedConfig };

        gameState.snowTerritory = new Set(gameState.snowTerritory);
        gameState.ashTerritory = new Set(gameState.ashTerritory);

        if (gameState.pieces && Array.isArray(gameState.pieces)) {
            const pieceMap = new Map(gameState.pieces.map(p => [p.id, p]));

            if (Array.isArray(gameState.temporaryBoosts)) {
                gameState.temporaryBoosts.forEach(b => {
                    if (b.pieceId && pieceMap.has(b.pieceId)) b.piece = pieceMap.get(b.pieceId);
                });
            }
            if (Array.isArray(gameState.debuffs)) {
                gameState.debuffs.forEach(d => {
                    if (d.pieceId && pieceMap.has(d.pieceId)) d.piece = pieceMap.get(d.pieceId);
                });
            }
            if (Array.isArray(gameState.markedPieces)) {
                gameState.markedPieces.forEach(m => {
                    if (m.targetId && pieceMap.has(m.targetId)) m.target = pieceMap.get(m.targetId);
                });
            }
            if (Array.isArray(gameState.shields)) {
                gameState.shields.forEach(s => {
                    if (s.pieceId && pieceMap.has(s.pieceId)) s.piece = pieceMap.get(s.pieceId);
                });
            }
            if (Array.isArray(gameState.unstableGrounds)) {
                gameState.unstableGrounds.forEach(g => {
                    const creatorId = (typeof g.creator === 'object' && g.creator !== null) ? g.creator.id : g.creator;
                    if (creatorId && pieceMap.has(creatorId)) {
                        g.creator = pieceMap.get(creatorId);
                    }
                });
            }
        }

        const startTime = performance.now();
        gameState.quiet = true;
        const bestAction = iterativeDeepeningSearch(gameState, timeLimit, aiConfig);
        const endTime = performance.now();

        console.log(`Worker: AI decision took ${(endTime - startTime).toFixed(2)} ms.`);
        self.postMessage({ bestAction, requestId });
    };
}
