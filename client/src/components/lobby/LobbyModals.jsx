import React from 'react';
import { soundEngine } from '@sounds';
import ModeSelectModal from './ModeSelectModal.jsx';
import MultiplayerModal from './MultiplayerModal.jsx';
import FactionSelectionOverlay from './FactionSelectionOverlay.jsx';
import AiSetupOverlay from './AiSetupOverlay.jsx';

export default function LobbyModals(props) {
  const { showModes, showMultiplayer, showFactionSelection, showAiSetup, onOpenAiSetup, onCloseAiSetup, onStartAiGame, modesOverlayRef, modeCardsRef, modesBackRef, isTransitioningRef, handleCloseModes, handleModesToMultiplayer, loadMultiplayer, handleCardMouseMove, handleCardMouseLeave, navigateTo, mpOverlayRef, handleCloseMp, handleMpToModes, handleQuickMatch, isMatching, mpCardsRef, mpBackRef, mpPanel, setMpPanel, hostIsPublic, setHostIsPublic, hostAutoCode, handleRerollCode, handleHostRealm, isHosting, roomCode, handleRoomCodeChange, handlePasteCode, handleJoinSpecificRoom, openRooms, factionOverlayRef, currentRoomId, copiedLink, handleCopyInviteLink, disbandCountdown, playersList, snowCardRef, ashCardRef, hoveredFaction, setHoveredFaction, handleSelectFaction, factionBackRef, handleCancelFaction, currentMode, snowBtnState, ashBtnState } = props;
  return (
    <>
      {/* ── MODALS ── */}
      {(showModes || showMultiplayer) && (
        <ModeSelectModal
          showModes={showModes}
          showMultiplayer={showMultiplayer}
          modesOverlayRef={modesOverlayRef}
          modeCardsRef={modeCardsRef}
          modesBackRef={modesBackRef}
          isTransitioningRef={isTransitioningRef}
          handleCloseModes={handleCloseModes}
          handleModesToMultiplayer={handleModesToMultiplayer}
          loadMultiplayer={loadMultiplayer}
          handleCardMouseMove={handleCardMouseMove}
          handleCardMouseLeave={handleCardMouseLeave}
          navigateTo={navigateTo}
          onOpenAiSetup={onOpenAiSetup}
        />
      )}

      {(showMultiplayer || showModes) && (
        <MultiplayerModal
          showMultiplayer={showMultiplayer}
          showModes={showModes}
          mpOverlayRef={mpOverlayRef}
          isTransitioningRef={isTransitioningRef}
          handleCloseMp={handleCloseMp}
          handleMpToModes={handleMpToModes}
          handleQuickMatch={(...args) => {
            soundEngine.playSfx('matchmaking');
            return handleQuickMatch(...args);
          }}
          isMatching={isMatching}
          handleCardMouseMove={handleCardMouseMove}
          handleCardMouseLeave={handleCardMouseLeave}
          mpCardsRef={mpCardsRef}
          mpBackRef={mpBackRef}
          mpPanel={mpPanel}
          setMpPanel={setMpPanel}
          hostIsPublic={hostIsPublic}
          setHostIsPublic={setHostIsPublic}
          hostAutoCode={hostAutoCode}
          handleRerollCode={handleRerollCode}
          handleHostRealm={handleHostRealm}
          isHosting={isHosting}
          roomCode={roomCode}
          handleRoomCodeChange={handleRoomCodeChange}
          handlePasteCode={handlePasteCode}
          handleJoinSpecificRoom={handleJoinSpecificRoom}
          openRooms={openRooms}
        />
      )}

      {showFactionSelection && (
        <FactionSelectionOverlay
          showFactionSelection={showFactionSelection}
          factionOverlayRef={factionOverlayRef}
          currentRoomId={currentRoomId}
          battleFormat={props.battleFormat}
          copiedLink={copiedLink}
          handleCopyInviteLink={handleCopyInviteLink}
          disbandCountdown={disbandCountdown}
          playersList={playersList}
          snowCardRef={snowCardRef}
          ashCardRef={ashCardRef}
          hoveredFaction={hoveredFaction}
          setHoveredFaction={setHoveredFaction}
          handleSelectFaction={handleSelectFaction}
          factionBackRef={factionBackRef}
          handleCancelFaction={handleCancelFaction}
          currentMode={currentMode}
          snowBtnState={snowBtnState}
          ashBtnState={ashBtnState}
        />
      )}

      {showAiSetup && (
        <AiSetupOverlay
          visible
          kind={showAiSetup}
          backLabel={showAiSetup === 'welcome' ? 'Explore all modes' : 'Back to Modes'}
          onBack={onCloseAiSetup}
          onStart={onStartAiGame}
        />
      )}

    </>
  );
}
