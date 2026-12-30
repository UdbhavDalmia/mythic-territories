import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (relative) => fs.readFileSync(path.resolve(root, relative), 'utf8');

describe('UI contract: modal accessibility and responsive recovery', () => {
  const dialogs = [
    'client/src/components/lobby/ModeSelectModal.jsx',
    'client/src/components/lobby/MultiplayerModal.jsx',
    'client/src/components/lobby/FactionSelectionOverlay.jsx',
    'client/src/components/AscensionModal.jsx',
    'client/src/components/VictoryScreen.jsx'
  ];

  for (const file of dialogs) {
    test(`${path.basename(file)} declares a labelled modal dialog`, () => {
      const source = read(file);
      assert.match(source, /role="dialog"/);
      assert.match(source, /aria-modal="true"/);
      assert.match(source, /aria-labelledby=/);
      assert.match(source, /tabIndex=\{-1\}/);
    });
  }

  test('all interactive dialogs use the shared focus-management hook', () => {
    for (const file of dialogs) {
      assert.match(read(file), /useDialogFocus/);
    }
    const hook = read('client/src/hooks/useDialogFocus.js');
    assert.match(hook, /event\.key !== 'Tab'/);
    assert.match(hook, /previouslyFocused/);
    assert.match(hook, /requestAnimationFrame/);
    assert.match(hook, /querySelectorAll\(FOCUSABLE_SELECTOR\)/);
  });

  test('lobby background becomes inert while any modal is active', () => {
    const source = read('client/src/components/Lobby.jsx');
    assert.match(source, /aria-hidden=\{showModes \|\| showMultiplayer \|\| showFactionSelection \|\| Boolean\(showAiSetup\) \|\| showSavedGames\}/);
    assert.match(source, /inert=\{showModes \|\| showMultiplayer \|\| showFactionSelection \|\| Boolean\(showAiSetup\) \|\| showSavedGames/);
  });

  test('mode and multiplayer overlays recover through vertical scrolling', () => {
    assert.match(read('client/src/components/lobby/ModeSelectModal.jsx'), /overflow-y-auto/);
    const multiplayer = read('client/src/components/lobby/MultiplayerModal.jsx');
    assert.ok((multiplayer.match(/overflow-y-auto/g) || []).length >= 2);
    assert.match(multiplayer, /my-auto/);
  });

  test('Ascension and victory overlays recover on short viewports', () => {
    assert.match(read('client/src/components/AscensionModal.jsx'), /overflow-y-auto/);
    assert.match(read('client/src/styles/victory.css'), /overflow-y:\s*auto/);
  });

  test('game disconnect and countdown overlays expose dialog semantics', () => {
    const source = read('client/src/components/Game.jsx');
    assert.match(source, /role="alertdialog"/);
    assert.match(source, /id="disconnectMessage"/);
    assert.match(source, /id="battle-countdown-title"/);
    assert.ok((source.match(/useDialogFocus/g) || []).length >= 3);
  });

  test('lobby itself scrolls instead of clipping short screens', () => {
    const lobby = read('client/src/components/Lobby.jsx');
    assert.match(lobby, /min-h-\[100dvh\]/);
    assert.match(lobby, /overflow-y-auto/);
    assert.doesNotMatch(lobby, /max-h-\[100dvh\].*overflow-hidden/);
  });

  test('compact game layout accounts for both width and height', () => {
    const game = read('client/src/components/Game.jsx');
    assert.match(game, /window\.innerHeight <= 700/);
    assert.match(game, /vw <= 1180 \|\| vh <= 700/);
    assert.match(read('client/src/styles/game.css'), /@media \(max-height: 700px\) and \(orientation: landscape\)/);
  });
});

describe('UI contract: controls, keyboard access, and touch sizing', () => {
  test('settings animation selector is a labelled radio group', () => {
    const source = read('client/src/components/Settings.jsx');
    assert.match(source, /role="radiogroup"/);
    assert.match(source, /aria-labelledby="animations-label"/);
    assert.equal((source.match(/role="radio"/g) || []).length, 2);
    assert.ok((source.match(/aria-checked=/g) || []).length >= 3);
  });

  test('vibration switch has a programmatic name and state', () => {
    const source = read('client/src/components/Settings.jsx');
    assert.match(source, /role="switch"/);
    assert.match(source, /aria-checked=\{hapticsEnabled\}/);
    assert.match(source, /aria-labelledby="vibration-label"/);
  });

  test('realm visibility and guide faction selectors expose selected state', () => {
    const multiplayer = read('client/src/components/lobby/MultiplayerModal.jsx');
    assert.match(multiplayer, /role="group" aria-label="Realm visibility"/);
    assert.match(multiplayer, /aria-pressed=\{hostIsPublic\}/);
    assert.match(multiplayer, /aria-pressed=\{!hostIsPublic\}/);
    const guide = read('client/src/components/Guide.jsx');
    assert.match(guide, /role="radiogroup" aria-label="Unit faction"/);
    assert.equal((guide.match(/role="radio"/g) || []).length, 2);
  });

  test('faction selection is performed by semantic buttons, not clickable cards', () => {
    const source = read('client/src/components/lobby/FactionSelectionOverlay.jsx');
    assert.doesNotMatch(source, /<div[^>]*\s+onClick=/s);
    assert.match(source, /disabled=\{snowBtnState\.disabled\}/);
    assert.match(source, /disabled=\{ashBtnState\.disabled\}/);
  });

  test('board exposes grid navigation and focused unit details', () => {
    const source = read('client/src/components/Board.jsx');
    assert.match(source, /role="grid"/);
    assert.match(source, /role="gridcell"/);
    assert.match(source, /aria-activedescendant/);
    assert.match(source, /aria-describedby="board-focused-cell-details"/);
    assert.match(source, /aria-live="polite"/);
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Enter']) {
      assert.ok(source.includes(`'${key}'`), `Board must handle ${key}`);
    }
  });

  test('critical compact controls retain minimum touch targets', () => {
    const settings = read('client/src/components/Settings.jsx');
    assert.match(settings, /h-11 w-14/);
    assert.ok((settings.match(/min-h-11/g) || []).length >= 2);
    const multiplayer = read('client/src/components/lobby/MultiplayerModal.jsx');
    assert.ok((multiplayer.match(/min-h-11/g) || []).length >= 1);
  });

  test('global disabled styling is scoped to the game screen', () => {
    const css = read('client/src/styles/game.css');
    assert.doesNotMatch(css, /(^|\n)button:disabled\s*\{/);
    assert.match(css, /\.game-screen \.action-btn:disabled/);
  });

  test('Ancient Trials launches local AI mode in the player-facing mode selector', () => {
    const source = read('client/src/components/lobby/ModeSelectModal.jsx');
    const ancient = source.slice(source.indexOf('ANCIENT TRIALS'));
    assert.match(source, /onOpenAiSetup\(\)/);
    assert.match(read('client/src/components/Lobby.jsx'), /format: cfg\.format,\s+ai: '1'/);
    assert.match(ancient, /Solo vs AI/);
    assert.doesNotMatch(ancient.slice(0, 900), /disabled=\{true\}/);
  });

  test('tooltip renders dynamic content as React text without HTML injection', () => {
    const source = read('client/src/components/game/PieceTooltip.jsx');
    assert.doesNotMatch(source, /dangerouslySetInnerHTML|\.innerHTML\s*=/);
    assert.match(source, /\{type\.name \|\| 'Unit'\}/);
    assert.match(source, /\{piece\.ability\.name\}/);
    assert.match(source, /\{item\}/);
  });
});
