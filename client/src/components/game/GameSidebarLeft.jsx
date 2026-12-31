import React from 'react';
import { ArrowLeft, Flame, Play, RotateCcw, Skull, Snowflake, Swords } from 'lucide-react';
import * as C from '@shared/constants.js';
import { formatTime } from '../../utils/gameStateClone.js';
import { formatLabel } from '../../services/localSaves.js';
import {
  PRESENTATION_STATES,
  getAbilitySummary
} from '../../services/actionPresentation.js';
import { setControlHelpEnabled } from '../../services/feedbackHelpers.js';

function GameSidebarLeft({
  gameState,
  isLocal,
  vsAI,
  format,
  armySize,
  myTeam,
  isMyTurn,
  aiThinking,
  aiSetup,
  timers,
  selectedPiece,
  selectedPieceName,
  hasPrimaryAbility,
  hasSecondaryAbility,
  canDespawn,
  actionPresentation,
  hoveredAttackPreview,
  showControlHelp,
  controlsHintExpanded,
  setControlsHintExpanded,
  setControlHelpShownKey,
  setControlHelpEnabledState,
  setHoveredAbilityKey,
  setDrawerExpanded,
  fallenSnow,
  fallenAsh,
  handleExitToLobby,
  handleStartReset,
  openAiSettings,
  sendAction
}) {
  return (
    <div id="left-column" className="ui-column primal-snow">
      <div className="battle-controls-heading">
        <div className="battle-controls-title">
          <Swords className="h-4 w-4 text-ice-light" aria-hidden="true" />
          <span>Battle Controls</span>
        </div>
      </div>

      <button id="menuButton" className="top-menu-btn" onClick={handleExitToLobby}>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>Main menu</span>
      </button>

      {isLocal && !vsAI && (
        <button id="startResetBtn" className="top-menu-btn" onClick={() => handleStartReset()}>
          {gameState?.gameStarted ? <RotateCcw className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
          <span>{gameState?.gameStarted ? 'Reset battle' : 'Start battle'}</span>
        </button>
      )}

      {vsAI ? (
        <div id="aiMatchStatusCard" className="border-t border-outline/20 pt-3.5 pb-1 space-y-3 font-label-caps">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] tracking-[0.26em] text-on-surface-variant uppercase">{formatLabel(format)}</span>
            <span
              role="status"
              aria-live="polite"
              className={`inline-flex items-center gap-1.5 text-[9px] tracking-[0.22em] uppercase font-semibold ${
                aiThinking
                  ? 'text-ember-gold'
                  : gameState?.currentTurn === 'snow'
                    ? 'text-ice-light'
                    : 'text-magma-core'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  aiThinking
                    ? 'bg-ember-gold animate-pulse'
                    : gameState?.currentTurn === 'snow'
                      ? 'bg-ice-light'
                      : 'bg-magma-core'
                }`}
                aria-hidden="true"
              />
              {aiThinking ? 'AI Thinking…' : gameState?.currentTurn === myTeam ? 'Your Turn' : 'AI Turn'}
            </span>
          </div>
          <div className="grid grid-cols-3 divide-x divide-outline/20 text-center text-[9px] tracking-[0.18em]">
            <div className="py-1 px-1">
              <div className="text-on-surface-variant/70 text-[8px] uppercase">Side</div>
              <div className={`font-bold uppercase mt-0.5 ${aiSetup.side === 'snow' ? 'text-ice-light' : 'text-magma-core'}`}>
                {aiSetup.side === 'snow' ? 'Frost' : 'Ash'}
              </div>
            </div>
            <div className="py-1 px-1">
              <div className="text-on-surface-variant/70 text-[8px] uppercase">Level</div>
              <div className="font-bold uppercase text-ember-gold mt-0.5">{aiSetup.level}</div>
            </div>
            <div className="py-1 px-1">
              <div className="text-on-surface-variant/70 text-[8px] uppercase">Style</div>
              <div className="font-bold uppercase text-pure-snow mt-0.5 truncate">{aiSetup.personality}</div>
            </div>
          </div>
          <button
            type="button"
            id="changeAiSettingsBtn"
            onClick={openAiSettings}
            className="w-full cursor-pointer rounded-full bg-white/[0.05] hover:bg-ember-gold/20 border border-outline/25 hover:border-ember-gold/50 py-2 text-[10px] font-label-caps tracking-[0.22em] text-pure-snow/90 hover:text-ember-gold uppercase transition-colors"
          >
            Change settings
          </button>
        </div>
      ) : (
        <div className="timer-stack">
          <div className={`timer-card snow-card ${gameState?.currentTurn === 'snow' ? 'active' : ''}`}>
            <span className="timer-faction-name">Frost</span>
            <div id="snowTimer" className="timer-display">{formatTime(timers?.snow ?? gameState?.timers?.snow)}</div>
          </div>
          <div className={`timer-card ash-card ${gameState?.currentTurn === 'ash' ? 'active' : ''}`}>
            <span className="timer-faction-name">Ash</span>
            <div id="ashTimer" className="timer-display">{formatTime(timers?.ash ?? gameState?.timers?.ash)}</div>
          </div>
        </div>
      )}

      <div id="ability-info-panel" className="ability-panel">
        <div
          id="nextInputPrompt"
          role="status"
          aria-live="polite"
          className="mb-2.5 pb-2 border-b border-white/10 text-left"
        >
          <div className="text-[11px] font-semibold leading-snug text-pure-snow">
            {actionPresentation.prompt}
          </div>
          {(hoveredAttackPreview?.compactLine || actionPresentation.subtext) && (
            <div className={`mt-0.5 text-[10px] leading-snug ${hoveredAttackPreview ? 'text-ember-gold font-medium' : 'text-on-surface-variant/85'}`}>
              {hoveredAttackPreview ? hoveredAttackPreview.compactLine : actionPresentation.subtext}
            </div>
          )}
          {isLocal && showControlHelp && (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px]">
              <button
                type="button"
                style={{ all: 'unset', cursor: 'pointer' }}
                className="text-ember-gold underline underline-offset-2 hover:text-amber-200 focus-visible:outline focus-visible:outline-1 focus-visible:outline-ember-gold"
                onClick={() => setControlsHintExpanded((v) => !v)}
              >
                {controlsHintExpanded ? 'Hide controls' : 'Show controls'}
              </button>
              <button
                type="button"
                style={{ all: 'unset', cursor: 'pointer' }}
                className="text-on-surface-variant/75 hover:text-pure-snow focus-visible:outline focus-visible:outline-1 focus-visible:outline-ember-gold"
                onClick={() => {
                  setControlHelpShownKey(null);
                  setControlsHintExpanded(false);
                }}
              >
                Dismiss
              </button>
              <button
                type="button"
                style={{ all: 'unset', cursor: 'pointer' }}
                className="text-on-surface-variant/65 hover:text-pure-snow focus-visible:outline focus-visible:outline-1 focus-visible:outline-ember-gold"
                onClick={() => {
                  setControlHelpEnabled(false);
                  setControlHelpEnabledState(false);
                  setControlHelpShownKey(null);
                  setControlsHintExpanded(false);
                }}
              >
                Don&apos;t show again
              </button>
              {controlsHintExpanded && (
                <div className="w-full pt-0.5 text-[10px] leading-snug text-on-surface-variant/90">
                  Click a unit to select, click a marked tile to move or attack, press Escape to cancel targeting.
                </div>
              )}
            </div>
          )}
        </div>

        <div className="selected-unit-heading">
          <span className="panel-kicker">Selected unit</span>
          <div className="unit-name-container">
            {selectedPiece ? (
              <h3 key={selectedPiece.id} id="ability-name" className="unit-name-active">{selectedPieceName}</h3>
            ) : (
              <span key="no-unit" className="no-unit-text">No unit selected</span>
            )}
          </div>
        </div>

        <div className={`ability-actions-wrapper ${selectedPiece && (hasPrimaryAbility || hasSecondaryAbility || selectedPiece.isTrapped || canDespawn || gameState?.pendingHitAndRun?.pieceId === selectedPiece?.id || actionPresentation.state === PRESENTATION_STATES.TARGETING) ? 'open' : ''}`}>
          <div className="ability-actions-inner">
            {hasPrimaryAbility && !selectedPiece.isTrapped && (
              <button
                id="abilityBtn"
                className={!isMyTurn || (selectedPiece.ability.cooldown || 0) > 0 ? 'disabled' : ''}
                title={getAbilitySummary(selectedPiece.ability.key, selectedPiece.ability.name).shortEffect}
                onClick={() => {
                  if (isMyTurn && (selectedPiece.ability.cooldown || 0) <= 0) {
                    setHoveredAbilityKey(null);
                    setDrawerExpanded(false);
                    sendAction('ABILITY', { pieceId: selectedPiece.id, abilityKey: selectedPiece.ability.key });
                  }
                }}
                onMouseEnter={() => setHoveredAbilityKey(selectedPiece.ability.key)}
                onMouseLeave={() => setHoveredAbilityKey(null)}
                disabled={!isMyTurn || (selectedPiece.ability.cooldown || 0) > 0}
              >
                {selectedPiece.ability.name || 'Use Ability'}
                {(selectedPiece.ability.cooldown || 0) > 0 ? ` (CD: ${selectedPiece.ability.cooldown})` : ''}
              </button>
            )}
            {hasSecondaryAbility && !selectedPiece.isTrapped && (
              <button
                id="secondaryAbilityBtn"
                className={!isMyTurn || (selectedPiece.secondaryAbilityCooldown || 0) > 0 ? 'disabled' : ''}
                onClick={() => {
                  if (isMyTurn && (selectedPiece.secondaryAbilityCooldown || 0) <= 0) {
                    setHoveredAbilityKey(null);
                    setDrawerExpanded(false);
                    sendAction('ABILITY', { pieceId: selectedPiece.id, abilityKey: selectedPiece.secondaryAbilityKey });
                  }
                }}
                onMouseEnter={() => setHoveredAbilityKey(selectedPiece.secondaryAbilityKey)}
                onMouseLeave={() => setHoveredAbilityKey(null)}
                disabled={!isMyTurn || (selectedPiece.secondaryAbilityCooldown || 0) > 0}
              >
                {C.ABILITIES[selectedPiece.secondaryAbilityKey]?.name || selectedPiece.secondaryAbilityKey}
                {(selectedPiece.secondaryAbilityCooldown || 0) > 0 ? ` (CD: ${selectedPiece.secondaryAbilityCooldown})` : ''}
              </button>
            )}
            {selectedPiece?.isTrapped && (
              <>
                <button
                  id="sacrificeBtn"
                  className={!isMyTurn ? 'disabled' : ''}
                  onClick={() => isMyTurn && sendAction('SACRIFICE', { pieceId: selectedPiece.id })}
                  disabled={!isMyTurn}
                >
                  Sacrifice for Ascension
                </button>
                <button
                  id="releaseBtn"
                  className={!isMyTurn ? 'disabled' : ''}
                  onClick={() => isMyTurn && sendAction('RELEASE', { pieceId: selectedPiece.id })}
                  disabled={!isMyTurn}
                >
                  Release from Shrine
                </button>
              </>
            )}
            {canDespawn && !gameState?.pendingHitAndRun && (
              <button
                id="despawnBtn"
                className={!isMyTurn ? 'disabled' : ''}
                onClick={() => isMyTurn && sendAction('DESPAWN', { pieceId: selectedPiece.id })}
                disabled={!isMyTurn}
              >
                Despawn
              </button>
            )}
            {gameState?.pendingHitAndRun?.pieceId === selectedPiece?.id && (
              <button
                id="stayHitAndRunBtn"
                className={!isMyTurn ? 'disabled' : ''}
                onClick={() => isMyTurn && sendAction('CANCEL_HIT_AND_RUN', {})}
                disabled={!isMyTurn}
              >
                Stay Here (End Turn)
              </button>
            )}
            {actionPresentation.state === PRESENTATION_STATES.TARGETING && actionPresentation.canCancel && (
              <button
                id="cancelTargetingBtn"
                type="button"
                onClick={() => sendAction('CANCEL_TARGETING', {})}
                aria-label="Cancel targeting"
              >
                Cancel
              </button>
            )}
          </div>
        </div>
      </div>

      <div id="fallenUnitsPanel" className="fallen-units-panel">
        <div className="fallen-units-header">
          <div className="fallen-units-title">
            <Skull className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span>Fallen Units</span>
          </div>
          <div className="fallen-units-counts flex items-center gap-2.5">
            <span className="frost-count inline-flex items-center gap-1"><Snowflake className="h-3 w-3 shrink-0" aria-hidden="true" />{fallenSnow.length}</span>
            <span className="ash-count inline-flex items-center gap-1"><Flame className="h-3 w-3 shrink-0" aria-hidden="true" />{fallenAsh.length}</span>
          </div>
        </div>

        <div className="fallen-units-columns">
          {[
            { team: 'snow', label: 'Frost', fallen: fallenSnow },
            { team: 'ash', label: 'Ash', fallen: fallenAsh }
          ].map(({ team, label, fallen }) => (
            <div key={team} className={`fallen-column ${team}-column`}>
              <div className="fallen-column-label">{label} ({armySize - fallen.length}/{armySize})</div>
              <div className="fallen-list">
                {fallen.length === 0 ? (
                  <div className="fallen-empty-card">
                    <span className="empty-sub">Vanguard Intact</span>
                    <span className="empty-count">{armySize} Active</span>
                  </div>
                ) : (
                  fallen.map((key) => {
                    const info = C.PIECE_TYPES[key] || {};
                    const imgPath = C.IMAGES[key] ? `/${C.IMAGES[key]}` : null;
                    return (
                      <div key={key} className={`fallen-unit-card ${team}`} title={info.name || key}>
                        {imgPath && <img src={imgPath} alt={info.name || key} className="fallen-unit-avatar" />}
                        <span className="fallen-unit-name">{info.name || key}</span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default React.memo(GameSidebarLeft);
