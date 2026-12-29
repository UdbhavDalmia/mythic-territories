// SECTION: IMPORTS
import * as C from '@shared/constants.js';

// SECTION: CONSTANTS
export const PRESENTATION_STATES = Object.freeze({
  GAME_OVER: 'GAME_OVER',
  DISCONNECTED: 'DISCONNECTED',
  PENDING_ACTION: 'PENDING_ACTION',
  COUNTDOWN: 'COUNTDOWN',
  OPPONENT_TURN: 'OPPONENT_TURN',
  FORCED_CHOICE: 'FORCED_CHOICE',
  FOLLOW_UP: 'FOLLOW_UP',
  TARGETING: 'TARGETING',
  SELECTED: 'SELECTED',
  IDLE: 'IDLE'
});

/**
 * Single source of truth for concise ability presentation used across
 * mobile Command Deck, desktop action panel, tooltips, tutorial, and Rulebook.
 * Values describe player-facing intent; exact mechanics come from ABILITY_DESCRIPTIONS
 * and live engine helpers.
 */
export const ABILITY_SUMMARY = Object.freeze({
  CounterStance: {
    verb: 'Enter stance',
    shortEffect: 'Gain defense & reflect, lose movement',
    targetLabel: 'Instant · Self',
    instant: true
  },
  GlacialWall: {
    verb: 'Raise wall',
    shortEffect: 'Place 3 connected ice wall tiles',
    targetLabel: '3 empty tiles',
    instant: false
  },
  ObsidianPillar: {
    verb: 'Raise pillar',
    shortEffect: 'Cover, knock back enemies, shield allies',
    targetLabel: 'Tile in range 2',
    instant: false
  },
  GlacialFracture: {
    verb: 'Blast area',
    shortEffect: 'Damage area and leave frost zone',
    targetLabel: 'Area in range 2.5',
    instant: false
  },
  SummonIceWisp: {
    verb: 'Summon wisp',
    shortEffect: 'Place an Ice Wisp on an empty tile',
    targetLabel: 'Empty tile in range 4',
    instant: false
  },
  UnstableGround: {
    verb: 'Mark hazard',
    shortEffect: 'Make an empty tile hazardous',
    targetLabel: 'Empty tile in range 4',
    instant: false
  },
  FateLink: {
    verb: 'Link units',
    shortEffect: 'Share damage taken by ally to enemy',
    targetLabel: 'Ally, then enemy',
    instant: false
  },
  TheReapersToll: {
    verb: 'Steal stats',
    shortEffect: 'Drain enemy defense and agility',
    targetLabel: 'Enemy in range 3',
    instant: false
  },
  ReignOfFire: {
    verb: 'Unleash cone',
    shortEffect: 'Damage enemies, empower allies in cone',
    targetLabel: 'Directional cone',
    instant: false
  },
  FrostfallBlessing: {
    verb: 'Bless area',
    shortEffect: 'Pulse damage to enemies, heal & shield allies',
    targetLabel: 'Area in range 2.5',
    instant: false
  },
  GroundStomp: {
    verb: 'Stomp area',
    shortEffect: 'Damage, daze, and chill nearby enemies',
    targetLabel: 'Area in range 1.5',
    instant: false
  },
  ChainOfDeath: {
    verb: 'Hook enemy',
    shortEffect: 'Pull enemy adjacent, damage, and root',
    targetLabel: 'Enemy in range 3.5',
    instant: false
  },
  FrostShower: {
    verb: 'Rain arrows',
    shortEffect: 'Area damage and claim center tile',
    targetLabel: 'Area in range 3.2',
    instant: false
  },
  FireStorm: {
    verb: 'Call fire',
    shortEffect: 'Area damage, shred defense, leave hazard',
    targetLabel: 'Area in range 3.2',
    instant: false
  },
  Shatterstrike: {
    verb: 'Strike',
    shortEffect: 'Ignore defense and steal strength',
    targetLabel: 'Adjacent enemy',
    instant: false
  },
  AvalancheCharge: {
    verb: 'Charge line',
    shortEffect: 'Smash walls, knock back, and daze enemies',
    targetLabel: 'Straight line',
    instant: false
  },
  FurnaceBeam: {
    verb: 'Fire beam',
    shortEffect: 'Straight-line beam spending all Heat',
    targetLabel: 'Straight line',
    instant: false
  },
  MoltenTether: {
    verb: 'Tether enemy',
    shortEffect: 'Pull enemy to nearest foe and link them',
    targetLabel: 'Enemy in range 3',
    instant: false
  },
  ShadowProjection: {
    verb: 'Spawn clone',
    shortEffect: 'Summon an Ash Clone on an adjacent tile',
    targetLabel: 'Adjacent empty tile',
    instant: false
  },
  CinderSwarm: {
    verb: 'Fire wave',
    shortEffect: 'Damage enemies in line and heal per hit',
    targetLabel: 'Line in range 3.5',
    instant: false
  }
});

// SECTION: HELPERS
export function getSideDisplayName(team) {
  if (team === 'snow') return 'Frost';
  if (team === 'ash') return 'Ash';
  return 'Unknown';
}

export function getLeaderName(team) {
  if (team === 'snow') return 'Frost Lord';
  if (team === 'ash') return 'Ash Tyrant';
  return 'Leader';
}

export function getUnitDisplayName(piece) {
  if (!piece) return 'Unit';
  if (piece.name) return piece.name;
  return C.PIECE_TYPES?.[piece.key]?.name || piece.key || 'Unit';
}

export function getAbilitySummary(abilityKey, fallbackName = null) {
  const def = abilityKey ? C.ABILITIES?.[abilityKey] : null;
  const meta = abilityKey ? ABILITY_SUMMARY[abilityKey] : null;
  const name = fallbackName || def?.name || abilityKey || 'Ability';
  const instant = meta ? meta.instant : def?.requiresTargeting === false;
  return {
    key: abilityKey || null,
    name,
    verb: meta?.verb || (instant ? 'Activate' : 'Target'),
    shortEffect: meta?.shortEffect || (instant ? 'Instant effect' : 'Select a valid target'),
    targetLabel: meta?.targetLabel || (instant ? 'Instant' : 'Choose target'),
    instant,
    description: (abilityKey && C.ABILITY_DESCRIPTIONS?.[abilityKey]) || ''
  };
}

function getTargetPrompt(abilityContext) {
  const { abilityKey, step, target1 } = abilityContext || {};
  const def = abilityKey ? C.ABILITIES?.[abilityKey] : null;
  const summary = getAbilitySummary(abilityKey);

  if (abilityKey === 'GlacialWall') {
    const stateStep =
      abilityContext.currentState === 'WALL_PLACEMENT_SECOND' ? 1
      : abilityContext.currentState === 'WALL_PLACEMENT_THIRD' ? 2
      : 0;
    const placed = Array.isArray(abilityContext.wallPoints) ? abilityContext.wallPoints.length : stateStep;
    const remaining = Math.max(1, 3 - placed);
    return {
      prompt: `Place Glacial Wall · ${remaining} tile${remaining === 1 ? '' : 's'} left`,
      subtext: 'Choose an adjacent empty tile or Cancel.'
    };
  }

  if (abilityKey === 'FateLink' && step === 2 && target1) {
    const firstIsAlly = abilityContext.casterTeam ? target1.team === abilityContext.casterTeam : true;
    return {
      prompt: firstIsAlly ? `${summary.name} · Choose an enemy in range` : `${summary.name} · Choose an ally in range`,
      subtext: firstIsAlly ? 'First ally selected. Cancel exits targeting.' : 'First enemy selected. Cancel exits targeting.'
    };
  }

  if (abilityKey === 'FateLink') {
    return {
      prompt: `${summary.name} · Choose an ally in range`,
      subtext: 'Select a friendly target first, or Cancel.'
    };
  }

  if (step === 2) {
    return {
      prompt: `${summary.name} · Choose the next target`,
      subtext: 'First target kept. Cancel exits targeting.'
    };
  }

  const targetType = def?.targetType;
  if (targetType === 'enemy') {
    return {
      prompt: `Choose an enemy in range`,
      subtext: `${summary.name} · ${summary.shortEffect}`
    };
  }
  if (targetType === 'ally') {
    return {
      prompt: `Choose an ally in range`,
      subtext: `${summary.name} · ${summary.shortEffect}`
    };
  }
  if (targetType === 'empty') {
    return {
      prompt: `Choose an empty tile in range`,
      subtext: `${summary.name} · ${summary.shortEffect}`
    };
  }
  return {
    prompt: `${summary.name} · ${summary.targetLabel}`,
    subtext: summary.shortEffect
  };
}

function getGameOverPrompt(gameState, viewerTeam) {
  const winner = gameState?.winner || null;
  const loser = winner === 'snow' ? 'ash' : winner === 'ash' ? 'snow' : null;
  const reason = gameState?.endReason || gameState?.gameOverReason || null;
  const isVictory = viewerTeam && winner ? winner === viewerTeam : null;
  const prefix = isVictory === true ? 'Victory' : isVictory === false ? 'Defeat' : winner ? `${getSideDisplayName(winner)} wins` : 'Match over';

  let detail = '';
  if (reason === 'timeout') detail = 'Time expired';
  else if (reason === 'forfeit' || reason === 'resign') detail = 'Opponent forfeited';
  else if (loser) detail = `${getLeaderName(loser)} defeated`;

  return {
    prompt: detail ? `${prefix} · ${detail}` : prefix,
    subtext: 'Choose rematch or return to lobby.'
  };
}

function getPieceDisabledReason({ cooldown, isMyTurn, isTrapped, requiresHeat, heat }) {
  if (!isMyTurn) return 'Opponent turn';
  if (isTrapped) return 'Resolve trap first';
  if ((cooldown || 0) > 0) return `Cooldown: ${cooldown} turn${cooldown === 1 ? '' : 's'}`;
  if (requiresHeat && (heat || 0) < 1) return 'Requires at least 1 Heat';
  return null;
}

// SECTION: ACTION DERIVATION
export function getPieceActions(piece, gameState, options = {}) {
  if (!piece) return [];
  const isMyTurn = Boolean(options.isMyTurn);
  const canDespawn = Boolean(options.canDespawn);
  const pendingHitAndRun = gameState?.pendingHitAndRun || null;
  const actions = [];

  if (pendingHitAndRun && pendingHitAndRun.pieceId === piece.id) {
    actions.push({
      id: 'stay',
      actionType: 'CANCEL_HIT_AND_RUN',
      abilityKey: null,
      label: 'Stay Here',
      verb: 'Stay',
      shortEffect: 'Keep this tile and end the turn',
      targetLabel: 'Instant',
      instant: true,
      cooldown: 0,
      enabled: isMyTurn,
      disabledReason: isMyTurn ? null : 'Opponent turn',
      description: 'Skip the optional follow-up move and end your turn on the current tile.'
    });
    return actions;
  }

  if (piece.isTrapped) {
    actions.push({
      id: 'sacrifice',
      actionType: 'SACRIFICE',
      abilityKey: null,
      label: 'Sacrifice for Ascension',
      verb: 'Sacrifice',
      shortEffect: 'Permanently remove this unit to advance Ascension',
      targetLabel: 'Instant · Irreversible',
      instant: true,
      cooldown: 0,
      enabled: isMyTurn,
      disabledReason: isMyTurn ? null : 'Opponent turn',
      description: 'Irreversibly removes the trapped unit to progress your faction Ascension.'
    });
    actions.push({
      id: 'release',
      actionType: 'RELEASE',
      abilityKey: null,
      label: 'Release from Shrine',
      verb: 'Release',
      shortEffect: 'Free the unit from the shrine trap',
      targetLabel: 'Instant',
      instant: true,
      cooldown: 0,
      enabled: isMyTurn,
      disabledReason: isMyTurn ? null : 'Opponent turn',
      description: 'Releases this trapped unit back onto the battlefield without sacrificing it.'
    });
    return actions;
  }

  if (piece.ability && piece.ability.key) {
    const ab = piece.ability;
    const summary = getAbilitySummary(ab.key, ab.name);
    const cooldown = Math.max(0, Number(ab.cooldown || 0));
    const requiresHeat = ab.key === 'FurnaceBeam';
    const disabledReason = getPieceDisabledReason({
      cooldown,
      isMyTurn,
      isTrapped: false,
      requiresHeat,
      heat: piece.heat
    });
    actions.push({
      id: `ability:${ab.key}`,
      actionType: 'ABILITY',
      abilityKey: ab.key,
      label: summary.name,
      verb: summary.verb,
      shortEffect: summary.shortEffect,
      targetLabel: summary.targetLabel,
      instant: summary.instant,
      cooldown,
      enabled: disabledReason === null,
      disabledReason,
      description: summary.description
    });
  }

  if (piece.secondaryAbilityKey && C.ABILITIES?.[piece.secondaryAbilityKey]) {
    const secKey = piece.secondaryAbilityKey;
    const summary = getAbilitySummary(secKey);
    const cooldown = Math.max(0, Number(piece.secondaryAbilityCooldown || 0));
    const disabledReason = getPieceDisabledReason({
      cooldown,
      isMyTurn,
      isTrapped: false,
      requiresHeat: false,
      heat: 0
    });
    actions.push({
      id: `secondary:${secKey}`,
      actionType: 'ABILITY',
      abilityKey: secKey,
      label: summary.name,
      verb: summary.verb,
      shortEffect: summary.shortEffect,
      targetLabel: summary.targetLabel,
      instant: summary.instant,
      cooldown,
      enabled: disabledReason === null,
      disabledReason,
      description: summary.description
    });
  }

  if (canDespawn && !pendingHitAndRun) {
    actions.push({
      id: 'despawn',
      actionType: 'DESPAWN',
      abilityKey: null,
      label: 'Despawn',
      verb: 'Despawn',
      shortEffect: 'Remove this Ice Wisp and end the turn',
      targetLabel: 'Instant',
      instant: true,
      cooldown: 0,
      enabled: isMyTurn,
      disabledReason: isMyTurn ? null : 'Opponent turn',
      description: 'Dismisses the selected Ice Wisp and ends the turn.'
    });
  }

  return actions;
}

// SECTION: MAIN DERIVATION
/**
 * Pure presentation resolver for the current game state.
 * Priority when states overlap:
 *   game over -> disconnected/pending -> countdown -> opponent turn ->
 *   forced choice -> optional follow-up -> targeting -> selection -> idle.
 */
export function deriveActionPresentation(gameState, options = {}) {
  const {
    viewerTeam = null,
    isMyTurn = false,
    isOpponentDisconnected = false,
    isActionPending = false,
    countdownSeconds = null,
    selectedPiece = null,
    canDespawn = false,
    hasLegalMoves = null,
    isFirstPlayableTurn = false,
    lastResultSummary = null,
    invalidTargetReason = null
  } = options;

  const activeTurnTeam = gameState?.currentTurn || viewerTeam || 'snow';
  const myTeam = viewerTeam || activeTurnTeam;
  const enemyTeam = myTeam === 'snow' ? 'ash' : 'snow';

  const base = {
    state: PRESENTATION_STATES.IDLE,
    prompt: 'Choose a unit',
    subtext: lastResultSummary || '',
    isFirstTurnPrompt: false,
    canCancel: false,
    cancelLabel: 'Cancel',
    cancelAction: null,
    activeAbility: null,
    selectedUnit: selectedPiece
      ? { id: selectedPiece.id, key: selectedPiece.key, name: getUnitDisplayName(selectedPiece), team: selectedPiece.team }
      : null,
    actions: [],
    markers: {
      highlightLeaders: false,
      highlightFriendlyReady: false,
      highlightFollowUp: false,
      highlightTargeting: false
    }
  };

  if (!gameState) return base;

  // 1. Game over
  if (gameState.gameOver) {
    const over = getGameOverPrompt(gameState, viewerTeam);
    return {
      ...base,
      state: PRESENTATION_STATES.GAME_OVER,
      prompt: over.prompt,
      subtext: over.subtext
    };
  }

  // 2. Disconnected or pending online action
  if (isOpponentDisconnected) {
    return {
      ...base,
      state: PRESENTATION_STATES.DISCONNECTED,
      prompt: 'Opponent disconnected',
      subtext: 'Waiting for them to reconnect.'
    };
  }

  if (isActionPending) {
    return {
      ...base,
      state: PRESENTATION_STATES.PENDING_ACTION,
      prompt: 'Waiting for confirmation',
      subtext: 'Syncing your last action.'
    };
  }

  // 3. Countdown
  if (typeof countdownSeconds === 'number' && countdownSeconds > 0) {
    return {
      ...base,
      state: PRESENTATION_STATES.COUNTDOWN,
      prompt: `Match starts in ${Math.ceil(countdownSeconds)}`,
      subtext: 'Get ready.'
    };
  }

  // 4. Opponent turn
  if (!isMyTurn) {
    return {
      ...base,
      state: PRESENTATION_STATES.OPPONENT_TURN,
      prompt: `${getSideDisplayName(activeTurnTeam)} to move`,
      subtext: lastResultSummary || 'You can inspect units while waiting.'
    };
  }

  // 5. Forced choice (Ascension or trapped piece)
  if (gameState.pendingAscension) {
    return {
      ...base,
      state: PRESENTATION_STATES.FORCED_CHOICE,
      prompt: 'Choose your Ascension path',
      subtext: 'Select an option to continue the match.'
    };
  }

  if (selectedPiece?.isTrapped) {
    return {
      ...base,
      state: PRESENTATION_STATES.FORCED_CHOICE,
      prompt: 'Choose how to resolve the trap',
      subtext: 'Sacrifice removes this unit permanently.',
      actions: getPieceActions(selectedPiece, gameState, { isMyTurn, canDespawn })
    };
  }

  // 6. Optional follow-up (Hit and Run)
  if (gameState.pendingHitAndRun) {
    const followUpPiece =
      selectedPiece?.id === gameState.pendingHitAndRun.pieceId
        ? selectedPiece
        : (gameState.pieces || []).find((p) => p && p.id === gameState.pendingHitAndRun.pieceId) || null;
    return {
      ...base,
      state: PRESENTATION_STATES.FOLLOW_UP,
      prompt: 'Move again or stay here',
      subtext: 'Choose a marked tile or press Stay Here.',
      canCancel: true,
      cancelLabel: 'Stay Here',
      cancelAction: 'CANCEL_HIT_AND_RUN',
      selectedUnit: followUpPiece
        ? { id: followUpPiece.id, key: followUpPiece.key, name: getUnitDisplayName(followUpPiece), team: followUpPiece.team }
        : base.selectedUnit,
      actions: followUpPiece ? getPieceActions(followUpPiece, gameState, { isMyTurn, canDespawn: false }) : [],
      markers: {
        ...base.markers,
        highlightFollowUp: true
      }
    };
  }

  // 7. Active ability targeting
  const isWallState =
    gameState.currentState === 'WALL_PLACEMENT_FIRST' ||
    gameState.currentState === 'WALL_PLACEMENT_SECOND' ||
    gameState.currentState === 'WALL_PLACEMENT_THIRD';
  const isTargetingState = gameState.currentState === 'ABILITY_TARGETING' || isWallState;
  if (gameState.abilityContext || isTargetingState) {
    const ctx = {
      ...(gameState.abilityContext || {}),
      abilityKey: gameState.abilityContext?.abilityKey || (isWallState ? 'GlacialWall' : selectedPiece?.ability?.key),
      currentState: gameState.currentState,
      casterTeam: selectedPiece?.team || activeTurnTeam,
      wallPoints: gameState.wallPoints
    };
    const summary = getAbilitySummary(ctx.abilityKey);
    const targetCopy = getTargetPrompt(ctx);
    return {
      ...base,
      state: PRESENTATION_STATES.TARGETING,
      prompt: targetCopy.prompt,
      subtext: invalidTargetReason || targetCopy.subtext,
      canCancel: true,
      cancelLabel: 'Cancel',
      cancelAction: 'CANCEL_TARGETING',
      activeAbility: summary,
      actions: selectedPiece ? getPieceActions(selectedPiece, gameState, { isMyTurn, canDespawn }) : [],
      markers: {
        ...base.markers,
        highlightTargeting: true
      }
    };
  }

  // 8. Selected unit
  if (selectedPiece) {
    const unitName = getUnitDisplayName(selectedPiece);
    const isRooted = Boolean(selectedPiece.rootedTurns > 0 || selectedPiece.isRooted);
    const isCounterStance = Boolean(selectedPiece.counterStanceActive);
    const actions = getPieceActions(selectedPiece, gameState, { isMyTurn, canDespawn });

    let prompt = `${unitName} · Choose a destination or target`;
    let subtext = lastResultSummary || 'Tap a marked tile to move or attack.';

    if (isCounterStance) {
      prompt = `${unitName} · In Counter-Stance`;
      subtext = 'Movement unavailable · Ranged attacks and exit ready.';
    } else if (isRooted || hasLegalMoves === false) {
      prompt = isRooted ? `${unitName} · Rooted` : `${unitName} · Movement unavailable`;
      subtext = 'Attacks and ready abilities remain usable.';
    } else if (invalidTargetReason) {
      subtext = invalidTargetReason;
    }

    return {
      ...base,
      state: PRESENTATION_STATES.SELECTED,
      prompt,
      subtext,
      canCancel: true,
      cancelLabel: 'Deselect',
      cancelAction: 'CANCEL_TARGETING',
      actions
    };
  }

  // 9. Idle (first playable turn vs standard idle)
  if (isFirstPlayableTurn) {
    const sideName = getSideDisplayName(myTeam);
    const article = myTeam === 'ash' ? 'an' : 'a';
    return {
      ...base,
      state: PRESENTATION_STATES.IDLE,
      prompt: `Defeat the ${getLeaderName(enemyTeam)}. Select ${article} ${sideName} unit.`,
      subtext: lastResultSummary || '',
      isFirstTurnPrompt: true,
      markers: {
        ...base.markers,
        highlightLeaders: true,
        highlightFriendlyReady: true
      }
    };
  }

  return {
    ...base,
    state: PRESENTATION_STATES.IDLE,
    prompt: 'Choose a unit',
    subtext: lastResultSummary || '',
    markers: {
      ...base.markers,
      highlightFriendlyReady: true
    }
  };
}
