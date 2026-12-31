import React from 'react';
import { AlertCircle, Crosshair, X } from 'lucide-react';
import * as C from '@shared/constants.js';
import { PRESENTATION_STATES } from '../../services/actionPresentation.js';
import { triggerHaptic } from '../../services/haptics.js';

export function isTargetingBannerVisible(gameState, isMyTurn) {
  if (!isMyTurn) return false;
  const isHitAndRunPending = Boolean(gameState?.pendingHitAndRun);
  const isTargeting =
    gameState?.currentState === 'ABILITY_TARGETING' ||
    gameState?.currentState === 'WALL_PLACEMENT_FIRST' ||
    gameState?.currentState === 'WALL_PLACEMENT_SECOND' ||
    gameState?.currentState === 'WALL_PLACEMENT_THIRD';
  return isTargeting || isHitAndRunPending;
}

function GameTargetingBanner({
  gameState,
  isMyTurn,
  selectedPiece,
  actionPresentation,
  flashMessage,
  onDismissFlash,
  sendAction
}) {
  const bannerVisible = isTargetingBannerVisible(gameState, isMyTurn);
  const isHitAndRunPending = Boolean(gameState?.pendingHitAndRun) && isMyTurn;
  const currentAbilityKey = gameState?.abilityContext?.abilityKey || selectedPiece?.ability?.key;
  const abilityDef = C.ABILITIES[currentAbilityKey] || {};
  const abilityDisplayName = isHitAndRunPending
    ? 'Hit and Run'
    : (abilityDef.name || selectedPiece?.ability?.name || 'Target Ability');
  const promptText =
    actionPresentation.state === PRESENTATION_STATES.TARGETING ||
    actionPresentation.state === PRESENTATION_STATES.FOLLOW_UP
      ? actionPresentation.prompt
      : 'Select a target.';
  const bannerTeam = selectedPiece?.team || gameState?.currentTurn || 'neutral';

  return (
    <>
      {flashMessage && (
        <div
          id="flashMessage"
          className={`floating-flash-toast-container${flashMessage.exiting ? ' exiting' : ''}${bannerVisible ? ' has-targeting-banner' : ''}`}
          role="status"
          aria-live="polite"
        >
          <span className="toast-chain toast-chain-left" aria-hidden="true" />
          <span className="toast-chain toast-chain-right" aria-hidden="true" />
          <div
            className={`floating-flash-toast ${
              flashMessage.type === 'snow' ? 'snow' :
              flashMessage.type === 'ash' ? 'ash' :
              flashMessage.type === 'error' ? 'error' : 'neutral'
            }`}
          >
            <AlertCircle className="flash-toast-icon" aria-hidden="true" />
            <span className="flash-toast-text">{flashMessage.msg}</span>
            <button
              type="button"
              className="flash-toast-close"
              aria-label="Dismiss alert"
              onClick={onDismissFlash}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {bannerVisible && (
        <div className="targeting-banner-wrapper" role="region" aria-label={isHitAndRunPending ? 'Hit and Run reposition active' : 'Ability targeting active'}>
          <span className="toast-chain toast-chain-left" aria-hidden="true" />
          <span className="toast-chain toast-chain-right" aria-hidden="true" />
          <div className={`targeting-banner ${bannerTeam}`}>
            <div className="targeting-banner-left">
              <div className="targeting-pulse-ring">
                <Crosshair className="targeting-icon" aria-hidden="true" />
              </div>
              <div className="targeting-info">
                <span className="targeting-ability-title">{abilityDisplayName}</span>
                <span className="targeting-prompt-subtitle">{promptText}</span>
              </div>
            </div>
            <button
              type="button"
              className="targeting-cancel-btn"
              onClick={() => {
                triggerHaptic('light');
                if (isHitAndRunPending) {
                  sendAction('CANCEL_HIT_AND_RUN', {});
                } else {
                  sendAction('CANCEL_TARGETING', {});
                }
              }}
              title={isHitAndRunPending ? 'End turn without repositioning' : 'Cancel ability targeting'}
            >
              <X className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
              <span>{isHitAndRunPending ? 'Stay Here' : 'Cancel'}</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default React.memo(GameTargetingBanner);
