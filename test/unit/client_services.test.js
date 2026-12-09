import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

const root = process.cwd();
const roomCode = await import(path.resolve(root, 'client/src/services/roomCode.js'));
const territory = await import(path.resolve(root, 'client/src/services/gameTerritory.js'));
const animator = await import(path.resolve(root, 'client/src/services/spriteAnimator.js'));
const haptics = await import(path.resolve(root, 'client/src/services/haptics.js'));
const { soundEngine } = await import(path.resolve(root, 'client/src/sounds/soundEngine.js'));

describe('Client services: realm identity and session persistence', () => {
  test('generated room codes are valid, readable, and highly varied', () => {
    const codes = new Set(Array.from({ length: 100 }, () => roomCode.generateRoomCode()));
    assert.ok(codes.size >= 98);
    for (const code of codes) {
      assert.ok(roomCode.isValidRoomCode(code));
      assert.match(code, /^(FROST|EMBER)-[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4}$/);
      const suffix = code.split('-').slice(1).join('');
      assert.doesNotMatch(suffix, /[ILO01]/);
    }
  });

  test('validation accepts migration codes but rejects malformed and ambiguous codes', () => {
    for (const valid of ['FROST-123', ' ember-999 ', 'FROST-ABCD-2345']) {
      assert.equal(roomCode.isValidRoomCode(valid), true);
    }
    for (const invalid of [null, '', 'ICE-123', 'FROST-ABCI-2345', 'FROST-ABCD-1234', 'FROST-12']) {
      assert.equal(roomCode.isValidRoomCode(invalid), false);
    }
  });

  test('input formatting normalizes case, separators, paste noise, and maximum length', () => {
    assert.equal(roomCode.formatRoomCodeInput('frostabcd2345'), 'FROST-ABCD-2345');
    assert.equal(roomCode.formatRoomCodeInput(' ember abcd 2345 '), 'EMBER-ABCD-2345');
    assert.equal(roomCode.formatRoomCodeInput('FROST-ABCD-2345-EXTRA'), 'FROST-ABCD-2345');
    assert.equal(roomCode.formatRoomCodeInput('123'), '123');
  });

  test('input formatting extracts room codes from invite URLs', () => {
    assert.equal(
      roomCode.formatRoomCodeInput('https://example.test/play?room=ember-ABCD-2345'),
      'EMBER-ABCD-2345'
    );
  });

  test('active sessions round-trip and clear', () => {
    localStorage.clear();
    roomCode.saveActiveSession({ roomId: 'FROST-123', team: 'snow' });
    const session = roomCode.getActiveSession();
    assert.equal(session.roomId, 'FROST-123');
    assert.equal(session.team, 'snow');
    assert.ok(Number.isFinite(session.savedAt));
    roomCode.clearActiveSession();
    assert.equal(roomCode.getActiveSession(), null);
  });

  test('expired and malformed sessions are discarded safely', () => {
    localStorage.setItem('mythic_active_room_session', JSON.stringify({
      roomId: 'FROST-123',
      savedAt: Date.now() - (2 * 60 * 60 * 1000 + 1)
    }));
    assert.equal(roomCode.getActiveSession(), null);
    localStorage.setItem('mythic_active_room_session', '{bad');
    assert.equal(roomCode.getActiveSession(), null);
  });

  test('player id remains stable within the same tab', () => {
    localStorage.clear();
    sessionStorage.clear();
    window.name = '';
    const first = roomCode.getOrCreatePlayerId();
    const second = roomCode.getOrCreatePlayerId();
    assert.equal(first, second);
    assert.match(first, /^p_[a-z0-9]+$/);
    assert.match(window.name, /^mt_tab_/);
  });
});

describe('Client services: territory and fallen-unit derivation', () => {
  test('returns balanced defaults for absent battlefield state', () => {
    territory.resetTerritoryCache();
    assert.deepEqual(territory.calculateDynamicTerritoryAreas(null), {
      snow: 50,
      ash: 50,
      neutral: 0
    });
  });

  test('rounds territory scores and derives neutral area', () => {
    territory.resetTerritoryCache();
    const state = {
      pieces: [{ id: 1, row: 0, col: 0, currentHp: 5, power: 2 }],
      voronoiData: { frostShare: 45.26, ashShare: 40.14 }
    };
    assert.deepEqual(territory.calculateDynamicTerritoryAreas(state), {
      snow: 45.3,
      ash: 40.1,
      neutral: 14.6
    });
  });

  test('guards invalid territory shares and never returns negative neutral area', () => {
    territory.resetTerritoryCache();
    const state = {
      pieces: [{ id: 1, row: 0, col: 0, currentHp: 5, power: 2 }],
      voronoiData: { frostShare: Number.NaN, ashShare: 120 }
    };
    assert.deepEqual(territory.calculateDynamicTerritoryAreas(state), {
      snow: 0,
      ash: 120,
      neutral: 0
    });
  });

  test('memoizes territory scores for unchanged state', () => {
    territory.resetTerritoryCache();
    const state = {
      pieces: [{ id: 1, row: 1, col: 1, currentHp: 4, power: 3 }],
      voronoiData: { frostShare: 55, ashShare: 45 }
    };
    const first = territory.calculateDynamicTerritoryAreas(state);
    const second = territory.calculateDynamicTerritoryAreas(state);
    assert.equal(first, second);
  });

  test('derives fallen rosters and memoizes an unchanged pieces reference', () => {
    territory.resetTerritoryCache();
    const pieces = [
      { team: 'snow', key: territory.INITIAL_SNOW_KEYS[0] },
      { team: 'ash', key: territory.INITIAL_ASH_KEYS[0] }
    ];
    const first = territory.getFallenUnits(pieces);
    const second = territory.getFallenUnits(pieces);
    assert.equal(first, second);
    assert.equal(first.fallenSnow.length, territory.INITIAL_SNOW_KEYS.length - 1);
    assert.equal(first.fallenAsh.length, territory.INITIAL_ASH_KEYS.length - 1);
  });
});

describe('Client services: animation, haptics, and audio settings', () => {
  test('movement animation emits every frame in order', () => {
    const calls = [];
    const timeline = { to: (_element, frame) => { calls.push(frame); return timeline; } };
    const result = animator.playMoveFrames({}, { timeline: () => timeline });
    assert.equal(result, timeline);
    assert.equal(calls.length, 5);
    assert.deepEqual(calls.at(-1), {
      scaleX: 1,
      scaleY: 1,
      y: 0,
      opacity: 1,
      duration: 0.09,
      ease: 'power1.inOut',
      overwrite: 'auto'
    });
  });

  test('movement animation is a safe no-op without required dependencies', () => {
    assert.equal(animator.playMoveFrames(null, {}), undefined);
    assert.equal(animator.playMoveFrames({}, null), undefined);
  });

  test('cast animation selects heavy and team-default sequences', () => {
    const state = {};
    animator.spawnCastAnimation({ id: 1, row: 2, col: 3, team: 'ash' }, 'DeathMeteor', state);
    animator.spawnCastAnimation({ id: 2, row: 4, col: 5, team: 'snow' }, 'Unknown', state);
    assert.equal(state.castAnimations.length, 2);
    assert.equal(state.castAnimations[0].sequence.length, 8);
    assert.equal(state.castAnimations[1].sequence.length, 7);
    assert.equal(state.castAnimations[0].frameIndex, 0);
  });

  test('cast animation safely ignores missing caster or state', () => {
    assert.doesNotThrow(() => animator.spawnCastAnimation(null, 'DeathMeteor', {}));
    assert.doesNotThrow(() => animator.spawnCastAnimation({}, 'DeathMeteor', null));
  });

  test('haptics persist state and map semantic events to vibration patterns', () => {
    const calls = [];
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { vibrate: (pattern) => calls.push(pattern) }
    });
    haptics.setHapticsEnabled(true);
    haptics.triggerHaptic('light');
    haptics.triggerHaptic('capture');
    haptics.triggerHaptic([1, 2, 3]);
    assert.deepEqual(calls, [12, [30, 40, 30], [1, 2, 3]]);
    assert.equal(localStorage.getItem('mt_haptics_enabled'), 'true');
  });

  test('disabled haptics do not call the vibration API', () => {
    let calls = 0;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { vibrate: () => { calls += 1; } }
    });
    haptics.setHapticsEnabled(false);
    haptics.triggerHaptic('victory');
    assert.equal(calls, 0);
  });

  test('sound settings clamp values, persist, notify, and unsubscribe', () => {
    const states = [];
    const unsubscribe = soundEngine.subscribe((state) => states.push(state));
    soundEngine.setBgmVolume(2);
    soundEngine.setSfxVolume(-1);
    soundEngine.setBgmMuted(true);
    soundEngine.setSfxMuted(true);
    assert.equal(soundEngine.getBgmVolume(), 1);
    assert.equal(soundEngine.getSfxVolume(), 0);
    assert.equal(soundEngine.getBgmMuted(), true);
    assert.equal(soundEngine.getSfxMuted(), true);
    assert.ok(states.length >= 4);
    unsubscribe();
    const count = states.length;
    soundEngine.setSfxMuted(false);
    assert.equal(states.length, count);
  });
});
