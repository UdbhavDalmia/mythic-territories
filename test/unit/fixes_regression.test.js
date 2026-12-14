import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createBaseGameState } from '../helpers/fixtureState.js';
import { createMockContext2D } from '../helpers/mockCanvas.js';

const rootDir = process.cwd();

describe('Regression suite: Engine, API, Services, Audio, VFX, and Docs fixes', () => {
  test('Snow rework passives & Frostbite/Chilled combat modifiers compute accurately', async () => {
    const {
      computeCombatDamage,
      getEffectiveStrength,
      getEffectiveAgility,
      getValidMoves
    } = await import(path.resolve(rootDir, 'shared/utils.js'));
    const { applyAbilityDamage, applyDebuffToPiece, getPushbackDistance } = await import(
      path.resolve(rootDir, 'shared/combatHelpers.js')
    );

    const yeti = { id: 'y1', key: 'snowYeti', team: 'snow', row: 4, col: 4, currentHp: 11, maxHp: 11, def: 3, strength: 3.5, agility: 1.3, range: 1.5 };
    const brute = { id: 'gb1', key: 'snowGlacialBrute', team: 'snow', row: 3, col: 4, currentHp: 10, maxHp: 10, def: 2, strength: 4, agility: 1.5, range: 1.5 };
    const shaper = { id: 'ms1', key: 'ashMagmaShaper', team: 'ash', row: 4, col: 7, currentHp: 7, maxHp: 7, def: 1, strength: 2.5, agility: 1.9, range: 3 };
    const ashTarget = { id: 'a1', key: 'ashMagmaProwler', team: 'ash', row: 3, col: 5, currentHp: 3, maxHp: 8, def: 2, strength: 3, agility: 3, range: 1, isDazed: true, dazedFor: 1 };

    const gs = createBaseGameState();
    gs.pieces = [yeti, brute, shaper, ashTarget];
    gs.debuffs = [];
    gs.factionPassives = {
      snow: { ascension: { brittleImpact: true, shatteredGuard: true } },
      ash: { ascension: {} }
    };

    // Thick Hide: pushback immunity & -1 ranged damage (min 0.1)
    assert.equal(getPushbackDistance(yeti, 2, gs), 0);
    const rangedHit = computeCombatDamage(shaper, yeti, gs);
    const expectedBase = Math.round((2.5 * 1 * (6 / (3 + 6))) * 10) / 10; // ~1.67
    assert.equal(rangedHit, Math.max(0.1, Math.round(Math.max(0.1, 2.5 * (6 / 9) - 1) * 10) / 10));
    assert.ok(rangedHit < expectedBase);

    // Frostbite reduces Strength & Agility
    applyDebuffToPiece(ashTarget, 'snow', { type: 'frostbite', strDebuff: 0.5, agiDebuff: 0.3, duration: 2 }, gs);
    assert.equal(Math.round(getEffectiveStrength(ashTarget, gs) * 10) / 10, 2.5);
    assert.equal(Math.round(getEffectiveAgility(ashTarget, gs) * 10) / 10, 2.7);

    // Predator's Instinct (+1) + Shattered Guard (+1) + Brittle Impact (def 2 -> 1)
    const bruteDmg = computeCombatDamage(brute, ashTarget, gs);
    // Str 4 * (6 / (1 + 6)) = 3.4285... + 1 (Predator) + 1 (Shattered Guard) = 5.4
    assert.equal(bruteDmg, 5.4);

    // Fate Link mirrors ability damage on bound source piece to target piece
    gs.fateLinks = [{ sourceId: yeti.id, targetId: shaper.id, duration: 3 }];
    applyAbilityDamage(yeti, 2, gs);
    assert.equal(yeti.currentHp, 9);
    assert.equal(shaper.currentHp, 5);

    // Weighted Dijkstra in getValidMoves blocks 2-diagonal jump (2.828 > 2.5 agility)
    const nimble = { id: 'n1', key: 'ashCinderScout', team: 'ash', row: 5, col: 5, agility: 2.5, currentHp: 6 };
    const cleanGs = {
      pieces: [nimble],
      voidSquares: [],
      glacialWalls: [],
      specialTerrains: [],
      debuffs: [],
      unstableGrounds: [],
      factionPassives: {}
    };
    const moves = getValidMoves(nimble, cleanGs);
    assert.equal(moves.some((m) => m.row === 7 && m.col === 7), false);
    assert.equal(moves.some((m) => m.row === 7 && m.col === 6), true); // 1 + sqrt(2) = 2.414 <= 2.5
  });

  test('Frost Archer Freezing Gale, Biting Crosswind, ability ownership, Wisp cap, and veterans work properly', async () => {
    const { initGame, movePiece, activateAbility, promoteToVeteran, switchTurn } = await import(
      path.resolve(rootDir, 'shared/logic.js')
    );

    const gs = initGame();
    gs.gameStarted = true;
    gs.currentTurn = 'snow';
    const sf = gs.pieces.find((p) => p.key === 'snowFrostArcher');
    const target = gs.pieces.find((p) => p.team === 'ash');
    sf.row = 4; sf.col = 2; sf.agility = 2; sf.range = 3.2;
    target.row = 4; target.col = 5; target.currentHp = 20; target.maxHp = 20;
    gs.pieces = [sf, target];
    gs.factionPassives.snow.ascension = { bitingCrosswind: true };

    // Ranged attack applies both FreezingGaleChill (non-stacking) & BitingCrosswindAgi
    const moved = movePiece(sf, target.row, target.col, false, gs);
    assert.equal(moved, true);
    assert.equal(gs.debuffs.filter((d) => d.pieceId === target.id && d.name === 'FreezingGaleChill').length, 1);
    assert.equal(gs.debuffs.filter((d) => d.pieceId === target.id && d.name === 'BitingCrosswindAgi').length, 1);

    // Ending enemy turn adjacent to Soul Freeze applies FreezingGaleAura (-0.3 AGI)
    target.row = 4; target.col = 3;
    gs.currentTurn = 'ash';
    switchTurn(gs);
    assert.equal(gs.debuffs.some((d) => d.pieceId === target.id && d.name === 'FreezingGaleAura'), true);

    // Ownership enforcement & Wisp cap in activateAbility
    const gm = { id: 'gm1', key: 'snowGlacialMage', team: 'snow', row: 0, col: 0, currentHp: 7 };
    const fl = { id: 'fl1', key: 'snowFrostLord', team: 'snow', row: 0, col: 1, currentHp: 13 };
    const w1 = { id: 'w1', key: 'snowIceWisp', team: 'snow', row: 1, col: 1, currentHp: 2 };
    const w2 = { id: 'w2', key: 'snowIceWisp', team: 'snow', row: 1, col: 2, currentHp: 2 };
    gs.pieces = [sf, gm, fl, w1, w2];
    gs.currentTurn = 'snow';

    assert.equal(activateAbility(sf, 'GroundStomp', gs), false);
    assert.equal(activateAbility(fl, 'SummonIceWisp', gs), false); // WispShepherd not unlocked
    gs.factionPassives.snow.ascension = { WispShepherd: true };
    assert.equal(activateAbility(fl, 'SummonIceWisp', gs), false); // Max 2 wisps active

    // Promote new units to Veteran sets exact flags and activates Veteran passives
    const y = { id: 'y_vet', key: 'snowYeti', team: 'snow', def: 3 };
    const gb = { id: 'gb_vet', key: 'snowGlacialBrute', team: 'snow', row: 4, col: 4, strength: 4, currentHp: 10 };
    promoteToVeteran(sf, gs);
    promoteToVeteran(y, gs);
    promoteToVeteran(gb, gs);
    assert.equal(sf.isVeteranEyeOfTheBlizzard, true);
    assert.equal(y.isVeteranPermafrostPlating, true);
    assert.equal(gb.isVeteranExecutionersChill, true);

    const { getEffectiveDefense, computeCombatDamage } = await import(path.resolve(rootDir, 'shared/utils.js'));
    const { GlacialBruteUnit } = await import(path.resolve(rootDir, 'shared/units/glacialBrute/index.js'));
    assert.equal(getEffectiveDefense(y, { pieces: [y], debuffs: [] }), 4); // 3 base + 1 Permafrost Plating

    const dazedEnemy = { id: 'de1', key: 'ashMagmaProwler', team: 'ash', row: 4, col: 5, def: 0, currentHp: 8, maxHp: 8, isDazed: true, dazedFor: 1 };
    assert.equal(computeCombatDamage(gb, dazedEnemy, { pieces: [gb, dazedEnemy], debuffs: [] }), 5.5); // 4 base + 1.5 Executioner's Chill
    GlacialBruteUnit.abilities.ChainOfDeath.effect(gb, { r: 4, c: 5 }, { pieces: [gb, dazedEnemy] });
    assert.equal(dazedEnemy.currentHp, 6.5); // 8 - (1 + 0.5)
  });

  test('api/roomCommand handles new origins, max-age CORS header, and auth guards', async () => {
    const { default: handler } = await import(path.resolve(rootDir, 'api/roomCommand.js'));

    const invoke = async (method, origin = null, auth = '') => {
      const headers = {};
      let statusCode = 200;
      let body = null;
      const req = { method, headers: { ...(origin ? { origin } : {}), ...(auth ? { authorization: auth } : {}) }, body: {} };
      const res = {
        setHeader(k, v) { headers[k] = v; },
        status(code) { statusCode = code; return this; },
        json(payload) { body = payload; return this; },
        end() { return this; }
      };
      await handler(req, res);
      return { statusCode, headers, body };
    };

    const optVercel = await invoke('OPTIONS', 'https://mythic-territories.vercel.app');
    assert.equal(optVercel.statusCode, 204);
    assert.equal(optVercel.headers['Access-Control-Allow-Origin'], 'https://mythic-territories.vercel.app');
    assert.equal(optVercel.headers['Access-Control-Max-Age'], '86400');

    const optWww = await invoke('OPTIONS', 'https://www.mythic-territories.xyz');
    assert.equal(optWww.statusCode, 204);
    assert.equal(optWww.headers['Access-Control-Allow-Origin'], 'https://www.mythic-territories.xyz');

    const evilOrigin = await invoke('POST', 'https://evil.example.com');
    assert.equal(evilOrigin.statusCode, 403);

    const wrongMethod = await invoke('GET', 'https://mythic-territories.vercel.app');
    assert.equal(wrongMethod.statusCode, 405);

    const missingAuth = await invoke('POST', 'https://mythic-territories.vercel.app');
    assert.equal(missingAuth.statusCode, 401);
  });

  test('gameStateCodec serializes abilityContext.piece compactly and preserves piece refs on rehydrate', async () => {
    const { serializeGameStatePayload, parseAndRehydrateState } = await import(
      path.resolve(rootDir, 'shared/gameStateCodec.js')
    );

    const p1 = { id: 'p1', key: 'snowIceWeaver', team: 'snow', row: 1, col: 1, currentHp: 8 };
    const gs = createBaseGameState();
    gs.pieces = [p1];
    gs.selectedPiece = p1;
    gs.abilityContext = { type: 'GlacialWall', points: [{ r: 2, c: 2 }], piece: p1 };

    const rawJson = serializeGameStatePayload(gs);
    const raw = JSON.parse(rawJson);
    assert.deepEqual(raw.abilityContext.piece, { id: 'p1' });
    const rehydrated = parseAndRehydrateState(rawJson);
    assert.strictEqual(rehydrated.abilityContext.piece, rehydrated.pieces[0]);
    assert.strictEqual(rehydrated.selectedPiece, rehydrated.pieces[0]);
  });

  test('roomCode getOrCreatePlayerId stays isolated per tab and ignores shared localStorage', async () => {
    const { getOrCreatePlayerId } = await import(path.resolve(rootDir, 'client/src/services/roomCode.js'));
    sessionStorage.clear();
    localStorage.setItem('mythic_player_id', 'shared_tab_leak');
    const prevName = window.name;
    window.name = '';

    const id1 = getOrCreatePlayerId();
    assert.notEqual(id1, 'shared_tab_leak');
    assert.equal(getOrCreatePlayerId(), id1);

    window.name = prevName;
    localStorage.removeItem('mythic_player_id');
  });

  test('gameTerritory getFallenUnits invalidates when alive roster changes at same array length', async () => {
    const { getFallenUnits } = await import(path.resolve(rootDir, 'client/src/services/gameTerritory.js'));
    const pA = { id: '1', key: 'snowYeti', team: 'snow', currentHp: 5 };
    const pB = { id: '2', key: 'ashAshTyrant', team: 'ash', currentHp: 12 };
    const gs = Object.freeze({ pieces: [pA, pB] });

    const fallen1 = getFallenUnits(gs.pieces);
    assert.equal(fallen1.fallenSnow.length > 0, true);
    assert.equal(fallen1.fallenSnow.includes('snowFrostLord'), true);

    // Replace alive unit with different unit at identical pieces length
    const pC = { id: '3', key: 'snowFrostLord', team: 'snow', currentHp: 13 };
    const gs2 = Object.freeze({ pieces: [pC, pB] });
    const fallen2 = getFallenUnits(gs2.pieces);
    assert.equal(fallen2.fallenSnow.includes('snowFrostLord'), false);
    assert.equal(fallen2.fallenSnow.includes('snowYeti'), true);
  });

  test('soundEngine registers new Snow tracks, respects muted sfxGain, and deduplicates buffer fetches', async () => {
    const { UNIT_SOUND_TRACKS } = await import(path.resolve(rootDir, 'client/src/sounds/unitSounds.js'));
    for (const key of ['groundStomp', 'thickHide', 'chainOfDeath', 'predatorsInstinct', 'frostShower', 'freezingGale']) {
      assert.ok(UNIT_SOUND_TRACKS[key]?.src, `Missing sound track ${key}`);
    }

    const { soundEngine } = await import(path.resolve(rootDir, 'client/src/sounds/soundEngine.js'));
    let fetchCalls = 0;
    const origFetch = globalThis.fetch;
    const origAudioCtx = window.AudioContext;
    const gainHistory = [];

    try {
      window.AudioContext = class MockAudioContext {
        constructor() {
          this.currentTime = 0;
          this.state = 'running';
          this.destination = {};
        }
        createGain() {
          const g = {
            gain: {
              value: 1,
              setValueAtTime: (v) => { g.gain.value = v; gainHistory.push(v); },
              cancelScheduledValues: () => {},
              setTargetAtTime: (v) => { g.gain.value = v; },
              linearRampToValueAtTime: () => {}
            },
            connect: () => {}
          };
          return g;
        }
        decodeAudioData() {
          return Promise.resolve({ duration: 1 });
        }
      };
      globalThis.fetch = async () => {
        fetchCalls++;
        await new Promise((r) => setTimeout(r, 10));
        return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };
      };

      soundEngine.ctx = null;
      soundEngine.sfxMuted = true;
      const ctx = soundEngine._getAudioContext();
      assert.ok(ctx);
      assert.equal(soundEngine.sfxGain.gain.value, 0);

      soundEngine.audioBufferCache.clear();
      soundEngine.missingAudioSrcs.clear();
      const [b1, b2] = await Promise.all([
        soundEngine._loadBuffer('/sounds/units/yeti/groundStomp.ogg'),
        soundEngine._loadBuffer('/sounds/units/yeti/groundStomp.ogg')
      ]);
      assert.equal(fetchCalls, 1);
      assert.strictEqual(b1, b2);
    } finally {
      soundEngine.ctx = null;
      soundEngine.sfxMuted = false;
      window.AudioContext = origAudioCtx;
      globalThis.fetch = origFetch;
    }
  });

  test('Particles territory cache invalidates on in-place Set mutation and ashStrider resets shadowBlur', async () => {
    const { drawParticles, initParticles } = await import(path.resolve(rootDir, 'client/src/effects/particles.js'));
    const { drawScorchedRetreatAnimations } = await import(
      path.resolve(rootDir, 'client/src/effects/units/ashStrider.js')
    );

    const ctx = createMockContext2D();
    const gs = createBaseGameState();
    initParticles(gs);
    gs.snowTerritory = new Set(['1,1']);
    gs.ashTerritory = new Set();

    drawParticles(ctx, gs, 16.67);
    assert.ok(gs.snowParticles.length >= 8);

    // Mutate Set in-place preserving Set identity AND size (1 -> 1 at 8,8)
    gs.snowTerritory.clear();
    drawParticles(ctx, gs, 16.67);
    assert.equal(gs.snowParticles.length, 0);

    gs.snowTerritory.add('8,8');
    drawParticles(ctx, gs, 16.67);
    assert.ok(gs.snowParticles.length >= 8);
    assert.ok(gs.snowParticles.every((p) => p.y >= 8 * 92 - 20 && p.x >= 8 * 92 - 20));

    // ashStrider resets shadowBlur and handles splicing during reverse particle loop
    gs.retreatAnimations = [{
      piece: { key: 'ashAshStrider', isRetreating: true },
      x: 100, y: 100, targetX: 200, targetY: 100,
      progress: 0.96,
      ghosts: [],
      particles: [
        { x: 100, y: 100, vx: 1, vy: 1, alpha: 0.01, size: 2 },
        { x: 110, y: 110, vx: 1, vy: 1, alpha: 0.5, size: 2 },
        { x: 120, y: 120, vx: 1, vy: 1, alpha: 0.01, size: 2 }
      ]
    }];
    drawScorchedRetreatAnimations(ctx, gs, 16.67);
    assert.equal(ctx.shadowBlur, 0);
    assert.equal(gs.retreatAnimations[0].particles.length, 1);
  });

  test('guideData, llms.txt, and well-known manifests reflect live roster and game modes', async () => {
    const guideSrc = fs.readFileSync(path.resolve(rootDir, 'client/src/data/guideData.jsx'), 'utf8');
    const { PIECE_TYPES } = await import(path.resolve(rootDir, 'shared/constants.js'));

    for (const expected of ['Frost Lord', 'Soul Linker', 'Yeti', 'Glacial Brute', 'Glacial Mage', 'Frost Archer', 'Ice Weaver', 'Ice Wisp']) {
      assert.ok(guideSrc.includes(`name: "${expected}"`), `UNIT_PROFILES missing ${expected}`);
    }
    assert.ok(guideSrc.includes(`HP: ${PIECE_TYPES.snowFrostLord.stats.hp}, DEF: ${PIECE_TYPES.snowFrostLord.stats.def}, STR: ${PIECE_TYPES.snowFrostLord.stats.strength}`));
    assert.ok(guideSrc.includes(`HP: ${PIECE_TYPES.snowYeti.stats.hp}, DEF: ${PIECE_TYPES.snowYeti.stats.def}, STR: ${PIECE_TYPES.snowYeti.stats.strength}`));
    assert.ok(guideSrc.includes(`HP: ${PIECE_TYPES.snowGlacialBrute.stats.hp}, DEF: ${PIECE_TYPES.snowGlacialBrute.stats.def}, STR: ${PIECE_TYPES.snowGlacialBrute.stats.strength}`));
    assert.ok(guideSrc.includes(`HP: ${PIECE_TYPES.snowFrostArcher.stats.hp}, DEF: ${PIECE_TYPES.snowFrostArcher.stats.def}, STR: ${PIECE_TYPES.snowFrostArcher.stats.strength}`));

    for (const role of ['Yeti', 'Glacial Brute', 'Frost Archer']) {
      assert.ok(guideSrc.includes(`role: "${role}"`), `ASCENSION_ROLES missing ${role}`);
    }

    assert.equal(guideSrc.includes('Strength minus Defense'), false);
    assert.equal(guideSrc.includes('Strength minus defender Defense'), false);
    assert.ok(guideSrc.includes('6 / (Defense + 6)'));

    const llms = fs.readFileSync(path.resolve(rootDir, 'client/public/llms.txt'), 'utf8');
    assert.match(llms, /Coming Soon/i);

    for (const manifestPath of ['client/public/.well-known/ai-catalog.json', 'client/public/.well-known/ard.json']) {
      const json = JSON.parse(fs.readFileSync(path.resolve(rootDir, manifestPath), 'utf8'));
      const lobby = json.entries.find((e) => e.identifier.endsWith(':lobby'));
      assert.equal(lobby.capabilities.includes('PlayAIMatch'), false, `${manifestPath} should not advertise PlayAIMatch while disabled`);
    }
  });
});
