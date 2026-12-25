import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as C from '../../shared/constants.js';
import * as Logic from '../../shared/logic.js';
import * as Utils from '../../shared/utils.js';
import { nextRandom } from '../../shared/combatHelpers.js';
import { UNIT_REGISTRY } from '../../shared/units/registry.js';
import { serializeGameStatePayload, rehydrateGameStateObject } from '../../shared/gameStateCodec.js';
import { FROST_ARCHER_SOUNDS } from '../../client/src/units/frostArcher/sounds.js';
import { GLACIAL_BRUTE_SOUNDS } from '../../client/src/units/glacialBrute/sounds.js';
import * as Effects from '../../client/src/effects/index.js';
import * as UnitEffects from '../../client/src/effects/unitEffects.js';

function makeCleanState(turn = 'snow') {
  const gs = Logic.initGame(turn);
  gs.gameStarted = true;
  gs.currentTurn = turn;
  return gs;
}

function isolatePieces(gs, keepPieces) {
  gs.pieces = keepPieces;
  delete gs._piecesKey;
  delete gs._voronoiKey;
}

describe('Snow Team Deep Polish & Balance Regression Suite', () => {
  test('Frost Lord: FrostfallBlessing adds FrostShield even alongside other shields, HelpFromAbove emits GuardianSave', () => {
    const gs = makeCleanState('snow');
    const lord = gs.pieces.find((p) => p.key === 'snowFrostLord');
    const ally = gs.pieces.find((p) => p.key === 'snowYeti');
    lord.row = 4; lord.col = 4;
    ally.row = 4; ally.col = 5;
    isolatePieces(gs, [lord, ally]);

    gs.shields.push({ pieceId: ally.id, name: 'CrystallineArmorShield', hp: 2, duration: 999, permanent: true });
    UNIT_REGISTRY.snowFrostLord.abilities.FrostfallBlessing.effect(lord, { r: 4, c: 5 }, gs);
    assert.ok(gs.shields.some((s) => s.pieceId === ally.id && s.name === 'FrostShield'), 'Ally should receive FrostShield alongside CrystallineArmorShield');

    // HelpFromAbove lethal trigger emits canonical GuardianSave animation event
    gs.events = [];
    lord.currentHp = 0;
    const saved = UNIT_REGISTRY.snowFrostLord.handlers.handleLethal(lord, gs);
    assert.equal(saved, true);
    const ev = gs.events.find((e) => e.type === 'ANIMATION' && e.name === 'GuardianSave');
    assert.ok(ev && ev.pieceId === lord.id);
    assert.ok(C.PASSIVE_DESCRIPTIONS.snowFrostLord.includes('personal STR becomes 3'));
  });

  test('Soul Linker: Cold Snap heals Soul Linker (casterId) instead of bound ally and prunes dangling ally links', () => {
    const gs = makeCleanState('snow');
    const sl = gs.pieces.find((p) => p.key === 'snowSoulLinker');
    const ally = gs.pieces.find((p) => p.key === 'snowYeti');
    const enemy = gs.pieces.find((p) => p.key === 'ashAshblade');
    sl.row = 4; sl.col = 4; sl.currentHp = 5;
    ally.row = 4; ally.col = 3; ally.currentHp = 6;
    enemy.row = 4; enemy.col = 6; enemy.currentHp = 1;
    isolatePieces(gs, [sl, ally, enemy]);

    Logic.executeAbility(sl, { r: enemy.row, c: enemy.col, target1: ally, target2: enemy }, 'FateLink', gs);
    assert.equal(gs.fateLinks[0].casterId, sl.id);
    // Should not emit duplicate FateLink animation alongside FateLinkCast
    const fateAnims = gs.events.filter((e) => e.type === 'ANIMATION' && (e.name === 'FateLink' || e.name === 'FateLinkCast'));
    assert.equal(fateAnims.length, 1);

    enemy.currentHp = 0;
    Logic.resolveDeaths(gs, sl);
    assert.equal(sl.currentHp, 7, 'Soul Linker caster heals 2 HP from Cold Snap');
    assert.equal(ally.currentHp, 6, 'Bound ally should not receive Soul Linker Cold Snap heal');
    assert.equal(gs.fateLinks.length, 0);

    // Dying ally cleans up orphaned link cleanly
    enemy.currentHp = 5;
    gs.pieces.push(enemy);
    Logic.executeAbility(sl, { r: enemy.row, c: enemy.col, target1: ally, target2: enemy }, 'FateLink', gs);
    assert.equal(gs.fateLinks.length, 1);
    ally.currentHp = 0;
    Logic.resolveDeaths(gs, enemy);
    assert.equal(gs.fateLinks.length, 0, 'Link must clean up when source ally dies');
  });

  test('Glacial Mage: GlacialFracture at 2-wisp cap deals damage, emits pieceId, and consumes cooldown (no exploit)', () => {
    const gs = makeCleanState('snow');
    const mage = gs.pieces.find((p) => p.key === 'snowGlacialMage');
    const enemy = gs.pieces.find((p) => p.key === 'ashAshblade');
    mage.row = 5; mage.col = 5;
    enemy.row = 3; enemy.col = 4; enemy.currentHp = 6;
    const w1 = Logic.createPiece(8, 1, 'snowIceWisp', 'snow', gs);
    const w2 = Logic.createPiece(8, 2, 'snowIceWisp', 'snow', gs);
    isolatePieces(gs, [mage, enemy, w1, w2]);

    const ended = Logic.executeAbility(mage, { r: 3, c: 4 }, 'GlacialFracture', gs);
    assert.equal(ended, true, 'Casting GlacialFracture at wisp cap must end turn & apply cooldown');
    assert.equal(enemy.currentHp, 4);
    assert.equal(gs.pieces.filter((p) => p.key === 'snowIceWisp').length, 2, 'Must not spawn 3rd wisp');
    assert.ok(mage.ability.cooldown > 0);
    const gfAnim = gs.events.find((e) => e.type === 'ANIMATION' && e.name === 'GlacialFracture');
    assert.equal(gfAnim?.pieceId, mage.id);
  });

  test('Ice Weaver: Glacial Resonance grants +0.5 DEF near wall, GlacialWall respects cooldownReduction & Veteran 8t duration', () => {
    const gs = makeCleanState('snow');
    const weaver = gs.pieces.find((p) => p.key === 'snowIceWeaver');
    const ally = gs.pieces.find((p) => p.key === 'snowGlacialBrute');
    weaver.row = 4; weaver.col = 4; weaver.cooldownReduction = 2;
    ally.row = 4; ally.col = 5;
    isolatePieces(gs, [weaver, ally]);
    Logic.promoteToVeteran(weaver, gs);

    const defWithoutWall = Utils.getEffectiveDefense(ally, gs);
    Logic.selectPiece(weaver, gs);
    Logic.activateAbility(weaver, 'GlacialWall', gs);
    Logic.handleAbilityClick(3.5, 5.5, gs);
    Logic.handleAbilityClick(4.5, 6.3, gs);
    const done = Logic.handleAbilityClick(5.5, 6.3, gs);
    assert.equal(done, true);
    assert.equal(weaver.ability.cooldown, 4, 'Base cooldown 6 minus cooldownReduction 2 = 4');
    assert.equal(gs.glacialWalls[0].duration, 8, 'Veteran Glacial Wall extends wall duration to 8');

    const defWithWall = Utils.getEffectiveDefense(ally, gs);
    assert.equal(defWithWall, defWithoutWall + 0.5, 'Glacial Resonance adds +0.5 DEF near friendly wall');
  });

  test('Yeti & Glacial Brute: ThickHide emit on ranged hit & ChainOfDeath records exact targetId', () => {
    const gs = makeCleanState('ash');
    const yeti = gs.pieces.find((p) => p.key === 'snowYeti');
    const brute = gs.pieces.find((p) => p.key === 'snowGlacialBrute');
    const spitter = gs.pieces.find((p) => p.key === 'ashSlagMortar');
    yeti.row = 4; yeti.col = 4;
    brute.row = 8; brute.col = 4;
    spitter.row = 4; spitter.col = 7;
    isolatePieces(gs, [yeti, brute, spitter]);

    Logic.movePiece(spitter, 4, 4, false, gs);
    assert.ok(gs.events.some((e) => e.type === 'ANIMATION' && e.name === 'ThickHide' && e.pieceId === yeti.id));

    gs.currentTurn = 'snow';
    gs.events = [];
    spitter.row = 8; spitter.col = 7;
    Logic.executeAbility(brute, { r: 8, c: 7 }, 'ChainOfDeath', gs);
    const codAnim = gs.events.find((e) => e.type === 'ANIMATION' && e.name === 'ChainOfDeath');
    assert.equal(codAnim?.targetId, spitter.id);
  });

  test('Frost Archer: FrostShower uses getEffectiveDefense, emits Veteran radius 2.0, and sound config has no dead files', () => {
    const gs = makeCleanState('snow');
    const archer = gs.pieces.find((p) => p.key === 'snowFrostArcher');
    const monk = gs.pieces.find((p) => p.key === 'snowGlacierMonk');
    monk.team = 'ash'; // test opposing target with CounterStance DEF boost
    archer.row = 5; archer.col = 2;
    monk.row = 5; monk.col = 5; monk.def = 1.5; monk.currentHp = 7;
    isolatePieces(gs, [archer, monk]);
    Logic.promoteToVeteran(archer, gs);

    UNIT_REGISTRY.snowGlacierMonk.abilities.CounterStance.effect(monk, null, gs); // def becomes 2.5 (defBoost = 1)
    Logic.executeAbility(archer, { r: 5, c: 5 }, 'FrostShower', gs);
    // 4 baseDamage - 2.5 CounterStance DEF = 1.5 damage -> HP 5.5
    assert.equal(monk.currentHp, 5.5);
    const fsAnim = gs.events.find((e) => e.type === 'ANIMATION' && e.name === 'FrostShower');
    assert.equal(fsAnim?.radius, 2.0);

    for (const def of Object.values(FROST_ARCHER_SOUNDS)) {
      assert.ok(fs.existsSync(path.join(process.cwd(), 'client/public', def.src)));
    }
    for (const def of Object.values(GLACIAL_BRUTE_SOUNDS)) {
      assert.ok(fs.existsSync(path.join(process.cwd(), 'client/public', def.src)));
    }
  });

  test('Iceblade Duelist: Hit & Run interactive reposition, Shatterstrike steal expiry, WintersEdge Veteran, DuelistsReflex ignoreDef', () => {
    const gs = makeCleanState('snow');
    const duelist = gs.pieces.find((p) => p.key === 'snowIcebladeDuelist');
    const enemy = gs.pieces.find((p) => p.key === 'ashAshblade');
    duelist.row = 4; duelist.col = 4; duelist.strength = 2.5;
    enemy.row = 4; enemy.col = 5; enemy.currentHp = 6; enemy.maxHp = 6; enemy.strength = 2; enemy.def = 2;
    isolatePieces(gs, [duelist, enemy]);

    // DuelistsReflex ignoreDefAmount applied in computeCombatDamage
    duelist.ignoreDefAmount = 1;
    const dmgWithIgnore = Utils.computeCombatDamage(duelist, enemy, gs);
    duelist.ignoreDefAmount = 0;
    const dmgNormal = Utils.computeCombatDamage(duelist, enemy, gs);
    assert.ok(dmgWithIgnore > dmgNormal, 'ignoreDefAmount should raise combat damage against armoured target');

    // Attack triggers Hit and Run WITHOUT immediately ending turn
    const turnEndedOnAttack = Logic.movePiece(duelist, 4, 5, false, gs);
    assert.equal(turnEndedOnAttack, false);
    assert.equal(gs.pendingHitAndRun?.pieceId, duelist.id);
    assert.equal(Utils.getPieceMoveRadius(duelist, gs), 1.5, 'getPieceMoveRadius tightens to Hit & Run maxDist');
    const repos = Utils.getValidMoves(duelist, gs);
    assert.ok(repos.length > 0 && repos.every((m) => m.isHitAndRunReposition));
    const endFromMove = Logic.movePiece(duelist, repos[0].row, repos[0].col, false, gs);
    assert.equal(endFromMove, true);
    assert.equal(gs.pendingHitAndRun, null);

    // Promote to Veteran (WintersEdge) -> +1 Shatterstrike bonus dmg & diagonal Hit & Run
    Logic.promoteToVeteran(duelist, gs);
    assert.equal(duelist.isVeteranWintersEdge, true);
    duelist.row = 4; duelist.col = 4;
    enemy.row = 4; enemy.col = 5; enemy.currentHp = 6; enemy.strength = 2;
    Logic.executeAbility(duelist, { r: 4, c: 5 }, 'Shatterstrike', gs);
    // Base STR 2.5 + WintersEdge 1.0 = 3.5 ignoring DEF -> enemy HP 2.5
    assert.equal(enemy.currentHp, 2.5);
    assert.equal(duelist.strength, 3);
    assert.equal(enemy.strength, 1.5);
    assert.equal(gs.shatterstrikeSteals.length, 1);

    // 2 Snow turn endings expire Shatterstrike steal cleanly
    Logic.switchTurn(gs); // snow end -> dur 2->1
    Logic.switchTurn(gs); // ash end -> dur 1
    assert.equal(duelist.strength, 3);
    Logic.switchTurn(gs); // snow end -> dur 1->0 & revert
    assert.equal(duelist.strength, 2.5);
    assert.equal(enemy.strength, 2);
    assert.equal(gs.shatterstrikeSteals.length, 0);
  });

  test('Permafrost Ravager: Shatterfang/ArmorShred lower effective DEF, AvalancheCharge smashes glacialArc, BloodlustFrenzy Veteran', () => {
    const gs = makeCleanState('snow');
    const rav = gs.pieces.find((p) => p.key === 'snowPermafrostRavager');
    const yetiEn = gs.pieces.find((p) => p.key === 'snowYeti');
    const enemy = gs.pieces.find((p) => p.key === 'ashAshblade');
    rav.row = 4; rav.col = 2; rav.strength = 3.5;
    enemy.row = 4; enemy.col = 4; enemy.def = 2; enemy.currentHp = 6; enemy.maxHp = 6;
    yetiEn.team = 'ash'; yetiEn.row = 5; yetiEn.col = 4; yetiEn.currentHp = 11; yetiEn.def = 3;
    isolatePieces(gs, [rav, enemy, yetiEn]);
    gs.factionPassives.snow.ascension.ArmorShred = true;

    Logic.movePiece(rav, 4, 4, false, gs);
    // Shatterfang (-1 DEF) + ArmorShred (-0.5 DEF) -> effective DEF 0.5, STR untouched
    assert.equal(Utils.getEffectiveDefense(enemy, gs), 0.5);
    assert.equal(Utils.getEffectiveStrength(enemy, gs), enemy.strength);

    // BloodlustFrenzy Veteran + AvalancheCharge smashes glacialArc + respects Thick Hide immunity
    Logic.promoteToVeteran(rav, gs);
    assert.equal(rav.isVeteranBloodlustFrenzy, true);
    gs.glacialWalls.push({
      type: 'glacialArc',
      team: 'ash',
      points: [{ row: 4, col: 4.3 }, { row: 4.5, col: 4.5 }, { row: 5, col: 4.3 }],
      row: 4.5,
      col: 4.5,
      duration: 6
    });
    rav.row = 4; rav.col = 3;
    enemy.row = 4; enemy.col = 5; enemy.currentHp = 6;
    const baseAgi = Utils.getEffectiveAgility(rav, gs);
    Logic.executeAbility(rav, { r: 4, c: 6 }, 'AvalancheCharge', gs);
    assert.equal(gs.glacialWalls.length, 0, 'glacialArc in charge line must shatter');
    assert.ok(gs.events.some((e) => e.type === 'ANIMATION' && e.name === 'WallShatter'));
    assert.equal(enemy.currentHp, 3.5, 'Veteran Avalanche Charge deals 2.5 dmg');
    assert.ok(Utils.getEffectiveAgility(rav, gs) > baseAgi, 'BloodlustFrenzy grants Agility boost per hit');
  });

  test('Glacier Monk: Inner Chill, Counter-Stance Steadfast/reflect/Root, EnlightenedFocus Veteran, ChiResonance Ascension', () => {
    const gs = makeCleanState('snow');
    const monk = gs.pieces.find((p) => p.key === 'snowGlacierMonk');
    const strider = gs.pieces.find((p) => p.key === 'ashAshblade');
    monk.row = 4; monk.col = 4; monk.currentHp = 5;
    strider.row = 4; strider.col = 5; strider.currentHp = 6;
    isolatePieces(gs, [monk, strider]);

    Logic.promoteToVeteran(monk, gs);
    assert.equal(monk.isVeteranEnlightenedFocus, true);
    Logic.executeAbility(monk, null, 'CounterStance', gs);
    assert.equal(monk.currentHp, 6, 'Enlightened Focus heals 1.0 HP when toggling Counter-Stance ON');
    assert.equal(Utils.getPieceMoveRadius(monk, gs), 0, 'getPieceMoveRadius returns 0 in Counter-Stance');
    assert.equal(Utils.getValidMoves(monk, gs).every((m) => m.row === strider.row && m.col === strider.col), true);

    // Permanent Steadfast survives toggling Counter-Stance OFF
    monk.hasPermanentSteadfast = true;
    Logic.executeAbility(monk, null, 'CounterStance', gs);
    assert.equal(monk.isCounterStance, false);
    assert.equal(monk.isSteadfast, true, 'Permanent Steadfast preserved when exiting Counter-Stance');
    monk.hasPermanentSteadfast = false;
    Logic.executeAbility(monk, null, 'CounterStance', gs);

    Logic.switchTurn(gs); // Snow turn ended without Monk moving -> Inner Chill active, Steadfast preserved!
    assert.equal(monk.innerChillActive, true);
    assert.equal(monk.isSteadfast, true);
    // Broken Focus (bc49c43): strider at (4,5) within 1.5 tiles suppresses stance DEF bonus -> 1.5 base + 0.5 Inner Chill = 2.0
    assert.equal(Utils.getEffectiveDefense(monk, gs), 2);

    Logic.movePiece(strider, 4, 4, false, gs);
    // Broken Focus (bc49c43): adjacent attacker within 1.5 tiles suppresses Counter-Stance reflect & root
    assert.equal(strider.currentHp, 6, 'Broken Focus suppresses Counter-Stance reflect from adjacent attacker');
    assert.equal(Boolean(strider.isRooted), false);
    Logic.switchTurn(gs); // Ash turn ends
    assert.equal(strider.rootedFor || 0, 0);

    // ChiResonance Ascension deterministic trigger (supports both lowercase & PascalCase keys)
    const gsChi = makeCleanState('ash');
    const target = gsChi.pieces.find((p) => p.key === 'snowYeti');
    const attacker = gsChi.pieces.find((p) => p.key === 'ashAshblade');
    target.row = 4; target.col = 4;
    attacker.row = 4; attacker.col = 5; attacker.currentHp = 6;
    isolatePieces(gsChi, [target, attacker]);
    gsChi.factionPassives.snow.ascension.chiResonance = true;
    gsChi.rngCounter = 5; // check sequence until < 0.2
    while (nextRandom({ ...gsChi }) >= 0.2) gsChi.rngCounter++;
    Logic.movePiece(attacker, 4, 4, false, gsChi);
    assert.equal(attacker.currentHp, 5, 'chiResonance reflects 1 dmg on enemy hit when RNG < 0.2');

    // Veteran Glacial Mage + Frost Lord SummonIceWisp inheritance & glacialArc wall avoidance
    const gsW = makeCleanState('snow');
    const lordW = gsW.pieces.find((p) => p.key === 'snowFrostLord');
    const mageW = gsW.pieces.find((p) => p.key === 'snowGlacialMage');
    const existingWisp = Logic.createPiece(5, 5, 'snowIceWisp', 'snow', gsW);
    existingWisp.strength = 0; existingWisp.power = 0;
    lordW.row = 6; lordW.col = 6;
    mageW.row = 7; mageW.col = 6;
    isolatePieces(gsW, [lordW, mageW, existingWisp]);
    Logic.promoteToVeteran(mageW, gsW);
    assert.equal(existingWisp.strength, 1, 'WispEnhancement upgrades existing Wisp STR to 1');
    lordW.secondaryAbilityKey = 'SummonIceWisp';
    lordW.secondaryAbilityCooldown = 0;
    Logic.executeAbility(lordW, { r: 6, c: 7 }, 'SummonIceWisp', gsW);
    const summoned = gsW.pieces.find((p) => p.key === 'snowIceWisp' && p.id !== existingWisp.id);
    assert.ok(summoned && summoned.def >= 2 && summoned.strength === 1, 'Frost Lord SummonIceWisp inherits Veteran WispEnhancement stats');
  });

  test('Codec, VFX, Tooltip, and Guide completeness for all 11 Snow units', () => {
    const gs = makeCleanState('snow');
    gs.shatterstrikeSteals = [{ casterId: 1, targetId: 2, amount: 0.5, duration: 2 }];
    gs.counterStances = [{ pieceId: 1, duration: 999, defBoost: 2, reflectDamage: 1.5 }];
    gs.pendingHitAndRun = { pieceId: 3, team: 'snow', maxDist: 1.05 };
    const rehydrated = rehydrateGameStateObject(JSON.parse(serializeGameStatePayload(gs)));
    assert.equal(rehydrated.shatterstrikeSteals.length, 1);
    assert.equal(rehydrated.counterStances.length, 1);
    assert.equal(rehydrated.pendingHitAndRun.pieceId, 3);

    // VFX exports
    for (const fn of ['spawnShatterstrikeEffect', 'drawShatterstrikeAnimations', 'spawnCounterStanceEffect', 'spawnCounterReflectEffect', 'drawCounterStanceAnimations']) {
      assert.equal(typeof Effects[fn], 'function');
      assert.equal(typeof UnitEffects[fn], 'function');
    }

    // Guide roster completeness
    const guideSrc = fs.readFileSync(path.join(process.cwd(), 'client/src/data/guideData.jsx'), 'utf8');
    for (const expected of ['Frost Lord', 'Soul Linker', 'Yeti', 'Glacial Brute', 'Glacial Mage', 'Frost Archer', 'Ice Weaver', 'Iceblade Duelist', 'Permafrost Ravager', 'Glacier Monk', 'Ice Wisp']) {
      assert.ok(guideSrc.includes(`name: "${expected}"`), `Guide missing Snow unit: ${expected}`);
    }
    for (const expectedAsc of ['Iceblade Duelist', 'Permafrost Ravager', 'Glacier Monk']) {
      assert.ok(guideSrc.includes(`unit: "${expectedAsc}"`), `Guide Ascension list missing: ${expectedAsc}`);
    }

    // Tooltip Veteran & passive status contracts
    const tooltipSrc = fs.readFileSync(path.join(process.cwd(), 'client/src/components/game/PieceTooltip.jsx'), 'utf8');
    assert.ok(tooltipSrc.includes('Inner Chill (+0.5 DEF)'));
    assert.ok(tooltipSrc.includes('Counter-Stance (Steadfast'));
    assert.ok(tooltipSrc.includes('Shatterfang (-DEF)'));
    assert.ok(tooltipSrc.includes('piece.veteranAbility?.key'));
  });
});
