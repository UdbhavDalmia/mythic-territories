import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Logic from '../../shared/logic.js';
import {
  dealDamage,
  previewDamage,
  getEffectiveAgility,
  getEffectiveControl,
  applyAbilityDamage
} from '../../shared/utils.js';
import { computePowerDiagram, MAP_BOUNDS } from '../../shared/voronoi.js';

function makeBaseState(pieces = []) {
  return {
    gameStarted: true,
    pieces,
    shields: [],
    debuffs: [],
    markedPieces: [],
    temporaryBoosts: [],
    glacialWalls: [],
    unstableGrounds: [],
    specialTerrains: [],
    voidSquares: [],
    snowTerritory: new Set(),
    ashTerritory: new Set(),
    territoryCaptureTurn: {},
    events: [],
    currentTurn: 'snow',
    turnCount: 1,
    factionPassives: {
      snow: { ascension: {}, territory: {} },
      ash: { ascension: {}, territory: {} }
    },
    pendingAscension: null
  };
}

describe('Ascension paths, shields, and territory', () => {
  it('blocks Leaders, Ice Wisps, and Ash Clones from sacrificing for Ascension', () => {
    const lord = { id: 'fl1', key: 'snowFrostLord', team: 'snow', row: 4, col: 4, isTrapped: true };
    const tyrant = { id: 'at1', key: 'ashAshTyrant', team: 'ash', row: 5, col: 5, isTrapped: true };
    const wisp = { id: 'w1', key: 'snowIceWisp', team: 'snow', row: 4, col: 5, isTrapped: true };
    const clone = { id: 'c1', key: 'ashAshClone', team: 'ash', row: 5, col: 4, isTrapped: true };
    const gs = makeBaseState([lord, tyrant, wisp, clone]);

    assert.equal(Logic.executeSacrifice(lord, gs), false);
    assert.equal(Logic.executeSacrifice(tyrant, gs), false);
    assert.equal(Logic.executeSacrifice(wisp, gs), false);
    assert.equal(Logic.executeSacrifice(clone, gs), false);
    assert.equal(gs.pendingAscension, null);
  });

  it('resolves Soul Linker and Ash Reaper independently without Siphoner role collision', () => {
    const sl = { id: 'sl1', key: 'snowSoulLinker', team: 'snow', row: 4, col: 4, isTrapped: true, currentHp: 8, maxHp: 8 };
    const fl = { id: 'fl1', key: 'snowFrostLord', team: 'snow', row: 4, col: 3, currentHp: 12, maxHp: 12 };
    const iw = { id: 'iw1', key: 'snowIceWeaver', team: 'snow', row: 5, col: 3, currentHp: 7, maxHp: 7 };
    const ar = { id: 'ar1', key: 'ashAshReaper', team: 'ash', row: 5, col: 5, isTrapped: true, currentHp: 8, maxHp: 8 };
    const gs = makeBaseState([sl, fl, iw, ar]);

    assert.equal(Logic.executeSacrifice(sl, gs), true);
    assert.equal(gs.pendingAscension.sacrificedPieceKey, 'snowSoulLinker');
    assert.equal(Logic.executeAscensionChoice('PathA', gs), true);
    assert.equal(gs.factionPassives.snow.ascension.SiphonSurge, true);
    assert.ok(gs.shields.some((s) => s.pieceId === 'iw1' && s.name === 'SiphonSurgeShield'));
    // Siphon Surge must NOT shield the Frost Lord
    assert.equal(gs.shields.some((s) => s.pieceId === 'fl1'), false);

    assert.equal(Logic.executeSacrifice(ar, gs), true);
    assert.equal(gs.pendingAscension.sacrificedPieceKey, 'ashAshReaper');
    assert.equal(Logic.executeAscensionChoice('PathA', gs), true);
    assert.equal(gs.factionPassives.ash.ascension.ExecutionersEdge, true);
  });

  it('Cold Harvest grants 1.5-HP shield to a random non-Leader, non-Wisp Snow ally on enemy death', () => {
    const fl = { id: 'fl1', key: 'snowFrostLord', team: 'snow', row: 1, col: 1, currentHp: 12, maxHp: 12 };
    const wisp = { id: 'w1', key: 'snowIceWisp', team: 'snow', row: 2, col: 2, currentHp: 2, maxHp: 2 };
    const iw = { id: 'iw1', key: 'snowIceWeaver', team: 'snow', row: 3, col: 3, currentHp: 7, maxHp: 7, def: 1 };
    const enemy = { id: 'ms1', key: 'ashMagmaShaper', team: 'ash', row: 4, col: 4, currentHp: 1, maxHp: 7 };
    const gs = makeBaseState([fl, wisp, iw, enemy]);
    gs.factionPassives.snow.ascension.ColdHarvest = true;

    Logic.handlePieceCapture(enemy, iw, gs);
    const shield = gs.shields.find((s) => s.name === 'ColdHarvestShield');
    assert.ok(shield);
    assert.equal(shield.pieceId, 'iw1');
    assert.equal(shield.hp, 1.5);

    // Verify 1.5-HP shield absorbs 1.5 damage cleanly in previewDamage and dealDamage
    const attacker = { id: 'at1', key: 'ashAshTyrant', team: 'ash', strength: 5, currentHp: 12 };
    const preview = previewDamage(attacker, iw, gs);
    assert.equal(preview.dmg, 2.8); // 5 * 6 / (1 + 6) = 4.3, minus 1.5 shield = 2.8
    dealDamage(attacker, iw, gs);
    assert.equal(iw.currentHp, 4.2);
    assert.equal(gs.shields.some((s) => s.name === 'ColdHarvestShield'), false);
  });

  it('Glacial Spread increases Agility by +0.1, Control by +0.1, and shifts Voronoi territory', () => {
    const fl = { id: 'fl1', key: 'snowFrostLord', team: 'snow', row: 4, col: 3, currentHp: 12, agility: 1.8, control: 1.3, strength: 5, power: 5 };
    const at = { id: 'at1', key: 'ashAshTyrant', team: 'ash', row: 4, col: 7, currentHp: 12, agility: 1.8, control: 1.3, strength: 5, power: 5 };
    const gs = makeBaseState([fl, at]);

    const beforeVoronoi = computePowerDiagram(gs.pieces, MAP_BOUNDS, gs);
    const baseAgi = getEffectiveAgility(fl, gs);
    const baseCtrl = getEffectiveControl(fl, gs);

    gs.factionPassives.snow.ascension.GlacialSpread = true;
    Logic.updateVoronoiState(gs);

    assert.equal(getEffectiveAgility(fl, gs), Number((baseAgi + 0.1).toFixed(2)));
    assert.equal(getEffectiveControl(fl, gs), Number((baseCtrl + 0.1).toFixed(2)));
    assert.ok(gs.voronoiData.frostArea > beforeVoronoi.frostArea);
  });

  it('Wisp Shepherd grants Frost Lord SummonIceWisp and buffs Ice Wisp HP', () => {
    const fl = { id: 'fl1', key: 'snowFrostLord', team: 'snow', row: 4, col: 4, currentHp: 12 };
    const gm = { id: 'gm1', key: 'snowGlacialMage', team: 'snow', row: 4, col: 5, isTrapped: true, currentHp: 7 };
    const wisp = { id: 'w1', key: 'snowIceWisp', team: 'snow', row: 3, col: 4, currentHp: 2, maxHp: 2 };
    const gs = makeBaseState([fl, gm, wisp]);

    Logic.executeSacrifice(gm, gs);
    Logic.executeAscensionChoice('PathA', gs);

    assert.equal(fl.secondaryAbilityKey, 'SummonIceWisp');
    assert.equal(wisp.maxHp, 3);
    assert.equal(wisp.currentHp, 3);
  });

  it('Crystalline Armor (3 turns) and Obsidian Bulwark (2 turns) regenerate out of combat', () => {
    const fl = { id: 'fl1', key: 'snowFrostLord', team: 'snow', row: 1, col: 1, currentHp: 12, def: 3 };
    const sl = { id: 'sl1', key: 'snowSoulLinker', team: 'snow', row: 1, col: 2, currentHp: 8, maxHp: 8, def: 2 };
    const at = { id: 'at1', key: 'ashAshTyrant', team: 'ash', row: 8, col: 8, currentHp: 12, def: 3 };
    const ar = { id: 'ar1', key: 'ashAshReaper', team: 'ash', row: 8, col: 7, currentHp: 8, maxHp: 8, def: 2 };
    const iw = { id: 'iw1', key: 'snowIceWeaver', team: 'snow', row: 4, col: 4, isTrapped: true, currentHp: 7, def: 1 };
    const ms = { id: 'ms1', key: 'ashMagmaShaper', team: 'ash', row: 5, col: 5, isTrapped: true, currentHp: 7, def: 1 };
    const gs = makeBaseState([fl, sl, iw, at, ar, ms]);

    Logic.executeSacrifice(iw, gs);
    Logic.executeAscensionChoice('PathA', gs);
    Logic.executeSacrifice(ms, gs);
    Logic.executeAscensionChoice('PathA', gs);

    assert.equal(gs.shields.find((s) => s.pieceId === 'sl1' && s.name === 'CrystallineArmorShield')?.hp, 2);
    assert.equal(gs.shields.find((s) => s.pieceId === 'ar1' && s.name === 'ObsidianBulwarkShield')?.hp, 1);

    // Break both shields
    applyAbilityDamage(sl, 2, gs);
    applyAbilityDamage(ar, 1, gs);
    assert.equal(gs.shields.length, 0);
    // Obsidian Bulwark drops Magma Shards on break
    assert.ok(gs.specialTerrains.some((t) => t.type === 'magmaShards'));

    // 1 turn each: neither regenerates yet
    gs.currentTurn = 'snow';
    Logic.switchTurn(gs);
    gs.currentTurn = 'ash';
    Logic.switchTurn(gs);
    assert.equal(gs.shields.length, 0);

    // 2nd turn for Ash -> Obsidian Bulwark regenerates!
    gs.currentTurn = 'snow';
    Logic.switchTurn(gs);
    gs.currentTurn = 'ash';
    Logic.switchTurn(gs);
    assert.equal(gs.shields.find((s) => s.pieceId === 'ar1' && s.name === 'ObsidianBulwarkShield')?.hp, 1);
    assert.equal(gs.shields.some((s) => s.name === 'CrystallineArmorShield'), false);

    // 3rd turn for Snow -> Crystalline Armor regenerates!
    gs.currentTurn = 'snow';
    Logic.switchTurn(gs);
    assert.equal(gs.shields.find((s) => s.pieceId === 'sl1' && s.name === 'CrystallineArmorShield')?.hp, 2);
  });

  it('Executioners Edge preserves Mortar, Blood Wing and Ash Mimic alongside base Strength 1 or 2 at half HP', () => {
    const rf = { id: 'rf1', key: 'ashAshMimic', team: 'ash', strength: 2, row: 4, col: 2 };
    const ar = { id: 'ar1', key: 'ashAshReaper', team: 'ash', strength: 3, row: 0, col: 0 };
    const targetHalf = { id: 'fl1', key: 'snowFrostLord', team: 'snow', currentHp: 6, maxHp: 12, def: 3, row: 3, col: 2 };
    const targetHealthy = { id: 'fl2', key: 'snowFrostLord', team: 'snow', currentHp: 7, maxHp: 12, def: 3, row: 3, col: 3 };
    const gs = makeBaseState([rf, ar, targetHalf, targetHealthy]);
    gs.factionPassives.ash.ascension.ExecutionersEdge = true;

    // Base STR 2 vs <= 50% HP: ignores 3 DEF -> deals full 2 damage
    assert.equal(previewDamage(rf, targetHalf, gs).dmg, 2);
    // Base STR 2 vs > 50% HP: normal DEF applies -> 2 * 6 / (3 + 6) = 1.3
    assert.equal(previewDamage(rf, targetHealthy, gs).dmg, 1.3);
    for (const key of ['ashSlagMortar', 'ashBloodWing']) {
      const unit = { ...rf, key, strength: 2.5, row: key === 'ashSlagMortar' ? 5 : 4 };
      assert.equal(previewDamage(unit, targetHalf, gs).dmg, 2.5);
      assert.equal(previewDamage(unit, targetHealthy, gs).dmg, 1.7);
    }
    assert.equal(previewDamage({ ...rf, key: 'ashScorchPriest', strength: 2.5, row: 5 }, targetHalf, gs).dmg, 1.7);
    // Base STR 3 (not < 3): normal DEF applies even vs <= 50% HP -> 3 * 1.15 (Momentum from 0,0 -> 3,2) * 6 / 9 = 2.3
    assert.equal(previewDamage(ar, targetHalf, gs).dmg, 2.3);
  });

  it('Permafrost Anchor resists Ash debuffs 25% and prevents Soul Tax when resisted', () => {
    const snowUnit = { id: 'iw1', key: 'snowIceWeaver', team: 'snow', currentHp: 7, maxHp: 7, row: 4, col: 4 };
    const gs = makeBaseState([snowUnit]);
    gs.factionPassives.snow.ascension.PermafrostAnchor = true;
    gs.factionPassives.ash.ascension.SoulTax = true;

    // Roll 0.20 (< 0.25): resisted -> no root, no Soul Tax damage
    gs._rngQueue = [0.2];
    const resistedResult = Logic.applyDebuffToPiece(snowUnit, 'ash', { type: 'root', duration: 1 }, gs);
    assert.equal(resistedResult, false);
    assert.equal(snowUnit.isRooted, undefined);
    assert.equal(snowUnit.currentHp, 7);

    // Roll 0.50 (>= 0.25): debuff lands -> rooted AND Soul Tax deals 0.5 unavoidable damage
    gs._rngQueue = [0.5];
    const landedResult = Logic.applyDebuffToPiece(snowUnit, 'ash', { type: 'root', duration: 1 }, gs);
    assert.equal(landedResult, true);
    assert.equal(snowUnit.isRooted, true);
    assert.equal(snowUnit.currentHp, 6.5);
  });

  it('Volcanic Slam has 50% chance to Root on >= 2 tile move-attack with no knockback', () => {
    const ar = { id: 'ar1', key: 'ashAshReaper', team: 'ash', row: 2, col: 2, currentHp: 8, maxHp: 8, strength: 3, def: 2, agility: 3, power: 3 };
    const sl = { id: 'sl1', key: 'snowSoulLinker', team: 'snow', row: 4, col: 2, currentHp: 8, maxHp: 8, strength: 3, def: 2, agility: 1.8, power: 3 };
    const gs = makeBaseState([ar, sl]);
    gs.currentTurn = 'ash';
    gs.factionPassives.ash.ascension.VolcanicSlam = true;
    gs._rngQueue = [0.2]; // < 0.50 -> triggers Root

    const moved = Logic.movePiece(ar, 4, 2, false, gs);
    assert.equal(moved, true);
    assert.equal(sl.isRooted, true);
    assert.equal(sl.row, 4);
    assert.equal(sl.col, 2);
  });
});
