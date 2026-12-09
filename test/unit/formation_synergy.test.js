import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

const rootDir = process.cwd();

describe('Unit: Formation Synergy & Asymmetric Stat/Territory Boosts', () => {
  test('getSynergyTier categorizes Top 3 (Apex), Middle 4 (Vanguard), Bottom 3 (Light), and Summons', async () => {
    const { getSynergyTier, isStrongPiece, isWeakerPiece } = await import(path.resolve(rootDir, 'shared/utils.js'));

    // Top 3 (Apex)
    for (const key of ['snowFrostLord', 'snowSoulLinker', 'snowGlacialMage', 'ashAshTyrant', 'ashAshReaper', 'ashMagmaSpitter']) {
      assert.strictEqual(getSynergyTier({ key }), 'apex', `${key} should be apex`);
      assert.strictEqual(isStrongPiece({ key }), true);
      assert.strictEqual(isWeakerPiece({ key }), false);
    }

    // Middle 4 (Vanguard)
    for (const key of ['snowSoulFreeze', 'snowRampagingYeti', 'snowGlacialBrute', 'snowIceWeaver', 'ashScorchPriest', 'ashBlazeboundBeast', 'ashMagmaProwler', 'ashMagmaShaper']) {
      assert.strictEqual(getSynergyTier({ key }), 'vanguard', `${key} should be vanguard`);
      assert.strictEqual(isWeakerPiece({ key }), true);
    }

    // Bottom 3 (Light)
    for (const key of ['snowHoarfrostMystic', 'snowArcticTrapper', 'snowFrostbiteStalker', 'ashRiftForger', 'ashAshStrider', 'ashCinderScout']) {
      assert.strictEqual(getSynergyTier({ key }), 'light', `${key} should be light`);
      assert.strictEqual(isWeakerPiece({ key }), true);
    }

    // Summon
    assert.strictEqual(getSynergyTier({ key: 'snowIceWisp' }), 'summon');
    assert.strictEqual(isWeakerPiece({ key: 'snowIceWisp' }), false);
  });

  test('Top 3 (Apex) units receive NO buffs from any allies', async () => {
    const { getFormationSynergy, getEffectiveStrength, getEffectiveDefense, getEffectiveControl } = await import(path.resolve(rootDir, 'shared/utils.js'));

    const tyrant = { id: 'at', key: 'ashAshTyrant', team: 'ash', col: 5, row: 5, strength: 5, def: 3, control: 1.3, isLeader: true };
    const reaper = { id: 'ar', key: 'ashAshReaper', team: 'ash', col: 5, row: 6, strength: 3, def: 2, control: 0.8 };
    const shaper = { id: 'ms', key: 'ashMagmaShaper', team: 'ash', col: 7, row: 5, strength: 2, def: 1, control: 0.6 };
    const strider = { id: 'as', key: 'ashAshStrider', team: 'ash', col: 4, row: 5, strength: 2, def: 1, control: 0.1 };

    const gs = { pieces: [tyrant, reaper, shaper, strider] };
    for (const apex of [tyrant, reaper]) {
      const syn = getFormationSynergy(apex, gs);
      assert.strictEqual(syn.strBonus, 0);
      assert.strictEqual(syn.defBonus, 0);
      assert.strictEqual(syn.ctrlBonus, 0);
      assert.strictEqual(syn.weightMult, 1.0);
    }

    assert.strictEqual(getEffectiveStrength(tyrant, gs), 5);
    assert.strictEqual(getEffectiveDefense(tyrant, gs), 3);
    assert.strictEqual(getEffectiveControl(tyrant, gs), 1.3);
  });

  test('Middle 4 (Vanguard) gets +1 STR, +1 DEF, +0.1 Control only with >=1 Apex OR >=2 other Vanguards', async () => {
    const { getFormationSynergy } = await import(path.resolve(rootDir, 'shared/utils.js'));

    const v1 = { id: 'v1', key: 'snowIceWeaver', team: 'snow', col: 5, row: 5 };
    const v2 = { id: 'v2', key: 'snowRampagingYeti', team: 'snow', col: 5, row: 6 };
    const v3 = { id: 'v3', key: 'snowGlacialBrute', team: 'snow', col: 6, row: 5 };
    const apex = { id: 'fl', key: 'snowFrostLord', team: 'snow', col: 6, row: 6 };

    // Only 2 Vanguards -> no buff
    let syn = getFormationSynergy(v1, { pieces: [v1, v2] });
    assert.strictEqual(syn.strBonus, 0);
    assert.strictEqual(syn.defBonus, 0);
    assert.strictEqual(syn.ctrlBonus, 0);

    // 3 Vanguards (self + 2 other Vanguards) -> +1 STR, +1 DEF, +0.1 Control
    syn = getFormationSynergy(v1, { pieces: [v1, v2, v3] });
    assert.strictEqual(syn.strBonus, 1);
    assert.strictEqual(syn.defBonus, 1);
    assert.strictEqual(syn.ctrlBonus, 0.1);

    // 1 Vanguard + 1 Apex -> +1 STR, +1 DEF, +0.1 Control
    syn = getFormationSynergy(v1, { pieces: [v1, apex] });
    assert.strictEqual(syn.strBonus, 1);
    assert.strictEqual(syn.defBonus, 1);
    assert.strictEqual(syn.ctrlBonus, 0.1);
  });

  test('Bottom 3 (Light) tiered rules: All 3 Lights (+0.2 Ctrl), Light+Light+Vanguard (+1 DEF, +0.2 Ctrl), Combined Arms (+1 STR, +1 DEF, +0.3 Ctrl)', async () => {
    const { getFormationSynergy } = await import(path.resolve(rootDir, 'shared/utils.js'));

    const l1 = { id: 'l1', key: 'ashAshStrider', team: 'ash', col: 5, row: 5 };
    const l2 = { id: 'l2', key: 'ashCinderScout', team: 'ash', col: 5, row: 6 };
    const l3 = { id: 'l3', key: 'ashRiftForger', team: 'ash', col: 6, row: 5 };
    const van = { id: 'v1', key: 'ashMagmaShaper', team: 'ash', col: 4, row: 5 };
    const apex = { id: 'a1', key: 'ashAshTyrant', team: 'ash', col: 5, row: 4 };

    // 2 Lights alone -> no buff
    let syn = getFormationSynergy(l1, { pieces: [l1, l2] });
    assert.strictEqual(syn.strBonus, 0);
    assert.strictEqual(syn.defBonus, 0);
    assert.strictEqual(syn.ctrlBonus, 0);

    // 1 Light + 1 Vanguard (self does NOT count as min 1 light ally) -> no buff
    syn = getFormationSynergy(l1, { pieces: [l1, van] });
    assert.strictEqual(syn.defBonus, 0);
    assert.strictEqual(syn.ctrlBonus, 0);

    // All 3 Lights together -> +0.2 Control
    syn = getFormationSynergy(l1, { pieces: [l1, l2, l3] });
    assert.strictEqual(syn.strBonus, 0);
    assert.strictEqual(syn.defBonus, 0);
    assert.strictEqual(syn.ctrlBonus, 0.2);

    // Min 1 other Light + 1 Vanguard -> +1 DEF, +0.2 Control
    syn = getFormationSynergy(l1, { pieces: [l1, l2, van] });
    assert.strictEqual(syn.strBonus, 0);
    assert.strictEqual(syn.defBonus, 1);
    assert.strictEqual(syn.ctrlBonus, 0.2);

    // Min 1 Apex + 1 Vanguard + 1 other Light -> +1 STR, +1 DEF, +0.3 Control
    syn = getFormationSynergy(l1, { pieces: [l1, l2, van, apex] });
    assert.strictEqual(syn.strBonus, 1);
    assert.strictEqual(syn.defBonus, 1);
    assert.strictEqual(syn.ctrlBonus, 0.3);
  });

  test('Summons (Ice Wisp) are excluded from allyship for all units while Glacial Mage keeps Frost Duo', async () => {
    const { getFormationSynergy, getEffectiveControl } = await import(path.resolve(rootDir, 'shared/utils.js'));

    const iw = { id: 'iw', key: 'snowIceWeaver', team: 'snow', col: 5, row: 5 };
    const yeti = { id: 'ry', key: 'snowRampagingYeti', team: 'snow', col: 5, row: 6 };
    const wisp = { id: 'w1', key: 'snowIceWisp', team: 'snow', col: 6, row: 5, currentHp: 2 };
    const mage = { id: 'gm', key: 'snowGlacialMage', team: 'snow', col: 6, row: 6, control: 1.2 };

    const gs = { pieces: [iw, yeti, wisp] };
    // Wisp does not count as a 2nd Vanguard or ally for Ice Weaver
    const synIw = getFormationSynergy(iw, gs);
    assert.strictEqual(synIw.allyCount, 1);
    assert.strictEqual(synIw.strBonus, 0);

    // Wisp itself gets 0 synergy buffs
    const synWisp = getFormationSynergy(wisp, gs);
    assert.strictEqual(synWisp.strBonus, 0);
    assert.strictEqual(synWisp.defBonus, 0);

    // Glacial Mage keeps Frost Duo (+0.2 Control per Wisp)
    const mageCtrl = getEffectiveControl(mage, { pieces: [mage, wisp] });
    assert.strictEqual(mageCtrl, 1.4);
  });
});
