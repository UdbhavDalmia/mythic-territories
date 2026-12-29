import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

const root = process.cwd();
const roomCode = await import(path.resolve(root, 'client/src/services/roomCode.js'));
const territory = await import(path.resolve(root, 'client/src/services/gameTerritory.js'));
const animator = await import(path.resolve(root, 'client/src/services/spriteAnimator.js'));
const spriteSheets = await import(path.resolve(root, 'client/src/services/spriteSheets.js'));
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

  test('input formatting lets backspace cross the auto-inserted word separator', () => {
    assert.equal(roomCode.formatRoomCodeInput('FROST', 'FROST-'), 'FROS');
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
    const quick = territory.getFallenUnits(pieces, 'quick');
    assert.equal(quick.fallenSnow.length, 5);
    assert.equal(quick.fallenAsh.length, 5);
    assert.deepEqual(territory.getFallenUnits(pieces), first);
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
    assert.equal(haptics.getHapticsEnabled(), true);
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

describe('Client services: multi-frame sprite sheets', () => {
  test('looks up Glacier Monk movement sprite sheet config', () => {
    const cfg = spriteSheets.getSpriteSheetConfig('snowGlacierMonk', 'move');
    assert.ok(cfg);
    assert.equal(cfg.cols, 3);
    assert.equal(cfg.rows, 3);
    assert.equal(cfg.frameCount, 9);
    assert.equal(spriteSheets.getSpriteSheetConfig('unknownUnit', 'move'), null);
    assert.equal(spriteSheets.getSpriteSheetConfig('snowGlacierMonk', 'unknownAction'), null);
  });

  test('computes grid frame CSS background styles and horizontal flip', () => {
    const cfg = { src: '/units/sprites/glacierMonk/move.webp', cols: 2, rows: 2, frameCount: 4 };
    const f0 = spriteSheets.getSpriteFrameStyle(cfg, 0, false);
    assert.equal(f0.backgroundSize, '200% 200%');
    assert.equal(f0.backgroundPosition, '0% 0%');
    assert.equal(f0.transform, undefined);

    const f2 = spriteSheets.getSpriteFrameStyle(cfg, 2, true);
    assert.equal(f2.backgroundPosition, '0% 100%');
    assert.equal(f2.transform, 'scaleX(-1)');

    const f3 = spriteSheets.getSpriteFrameStyle(cfg, 3, false);
    assert.equal(f3.backgroundPosition, '100% 100%');

    // Wraps out-of-range frame index cleanly
    const f4 = spriteSheets.getSpriteFrameStyle(cfg, 4, false);
    assert.equal(f4.backgroundPosition, '0% 0%');
    assert.equal(f4.willChange, 'background-position');
    assert.equal(spriteSheets.getSpriteFramePosition(cfg, 3), '100% 100%');
  });

  test('playSpriteSheet emits initial frame and supports cancellation', () => {
    const cfg = spriteSheets.getSpriteSheetConfig('snowGlacierMonk', 'move');
    const seen = [];
    const cancel = spriteSheets.playSpriteSheet({
      config: cfg,
      durationMs: 360,
      stepCount: 1,
      onFrame: (idx) => seen.push(idx),
    });
    assert.deepEqual(seen, [0]);
    cancel();
  });

  test('detects nearby living enemies for alert idle pose', () => {
    const alertCfg = spriteSheets.getSpriteSheetConfig('snowGlacierMonk', 'alert');
    assert.ok(alertCfg);
    assert.equal(alertCfg.src, '/units/sprites/glacierMonk/alert.webp');

    const monk = { id: 'm1', team: 'snow', row: 5, col: 5 };
    assert.equal(spriteSheets.hasNearbyEnemy(monk, { pieces: [monk] }, alertCfg.radius), false);
    assert.equal(
      spriteSheets.hasNearbyEnemy(monk, { pieces: [monk, { id: 'e1', team: 'ash', row: 5, col: 7, currentHp: 5 }] }, alertCfg.radius),
      true
    );
    assert.equal(
      spriteSheets.hasNearbyEnemy(monk, { pieces: [monk, { id: 'e2', team: 'ash', row: 5, col: 6, currentHp: 0 }] }, alertCfg.radius),
      false
    );
    assert.equal(
      spriteSheets.hasNearbyEnemy(monk, { pieces: [monk, { id: 'e3', team: 'ash', row: 1, col: 1, currentHp: 5 }] }, alertCfg.radius),
      false
    );
  });

  test('toAlert transition config exists and supports reverse playback', () => {
    const toAlertCfg = spriteSheets.getSpriteSheetConfig('snowGlacierMonk', 'toAlert');
    assert.ok(toAlertCfg);
    assert.equal(toAlertCfg.src, '/units/sprites/glacierMonk/toAlert.webp');
    assert.equal(toAlertCfg.frameCount, 9);

    const seen = [];
    const cancel = spriteSheets.playSpriteSheet({
      config: toAlertCfg,
      durationMs: 420,
      reverse: true,
      onFrame: (idx) => seen.push(idx),
    });
    assert.deepEqual(seen, [8]);
    cancel();
  });

  test('counterStance, counterStanceAlert, and toCounterStance configs exist for Glacier Monk', () => {
    const idleCfg = spriteSheets.getSpriteSheetConfig('snowGlacierMonk', 'counterStance');
    const alertCfg = spriteSheets.getSpriteSheetConfig('snowGlacierMonk', 'counterStanceAlert');
    const transCfg = spriteSheets.getSpriteSheetConfig('snowGlacierMonk', 'toCounterStance');
    assert.ok(idleCfg);
    assert.equal(idleCfg.src, '/units/sprites/glacierMonk/counterIdle.webp');
    assert.ok(alertCfg);
    assert.equal(alertCfg.src, '/units/sprites/glacierMonk/counterAlert.webp');
    assert.ok(transCfg);
    assert.equal(transCfg.src, '/units/sprites/glacierMonk/toCounterStance.webp');
    assert.equal(transCfg.cols, 4);
    assert.equal(transCfg.rows, 4);
    assert.equal(transCfg.frameCount, 16);
  });

  test('shared subscribeAmbientIdle ticker emits and cleans up', () => {
    const loopCfg = { src: '/mock/loop.webp', cols: 2, rows: 2, frameCount: 4, fps: 3, loop: true };

    const seen = [];
    const unsub = spriteSheets.subscribeAmbientIdle({
      config: loopCfg,
      unitId: 'monk_1',
      onFrame: (idx) => seen.push(idx),
    });
    assert.equal(seen.length, 1);
    assert.ok(seen[0] >= 0 && seen[0] < 4);
    unsub();
  });

  test('rangedAttack, meleeAttack, and projectile configs exist for Glacier Monk', () => {
    const atkCfg = spriteSheets.getSpriteSheetConfig('snowGlacierMonk', 'rangedAttack');
    const meleeCfg = spriteSheets.getSpriteSheetConfig('snowGlacierMonk', 'meleeAttack');
    const projCfg = spriteSheets.getSpriteSheetConfig('snowGlacierMonk', 'projectile');
    assert.ok(atkCfg);
    assert.equal(atkCfg.src, '/units/sprites/glacierMonk/rangedAttack.webp');
    assert.equal(atkCfg.cols, 4);
    assert.equal(atkCfg.rows, 4);
    assert.equal(atkCfg.frameCount, 16);
    assert.ok(meleeCfg);
    assert.equal(meleeCfg.src, '/units/sprites/glacierMonk/meleeAttack.webp');
    assert.equal(meleeCfg.cols, 4);
    assert.equal(meleeCfg.rows, 4);
    assert.equal(meleeCfg.frameCount, 16);
    assert.ok(projCfg);
    assert.equal(projCfg.src, '/units/sprites/glacierMonk/projectile.webp');
    assert.equal(projCfg.cols, 2);
    assert.equal(projCfg.rows, 2);
    assert.equal(projCfg.frameCount, 4);
  });

  test('death config exists for Glacier Monk', () => {
    const deathCfg = spriteSheets.getSpriteSheetConfig('snowGlacierMonk', 'death');
    assert.ok(deathCfg);
    assert.equal(deathCfg.src, '/units/sprites/glacierMonk/death.webp');
    assert.equal(deathCfg.cols, 4);
    assert.equal(deathCfg.rows, 4);
    assert.equal(deathCfg.frameCount, 16);
    assert.equal(spriteSheets.getSpriteSheetDurationMs(deathCfg), 1000);
    assert.equal(deathCfg.loop, false);
  });
});
