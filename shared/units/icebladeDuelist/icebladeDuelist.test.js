import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { IcebladeDuelistUnit, SHATTERSTRIKE_VALUES } from './index.js';
import { ASCENSION_CHOICES, PIECE_TYPES, TEAM_PIECES } from '../../constants.js';
import { executeAscensionChoice } from '../../ascension.js';

describe('Iceblade Duelist Unit (snowIcebladeDuelist)', () => {
  it('registers with key snowIcebladeDuelist, name Iceblade Duelist, and updated stats', () => {
    assert.equal(IcebladeDuelistUnit.key, 'snowIcebladeDuelist');
    assert.equal(IcebladeDuelistUnit.name, 'Iceblade Duelist');
    assert.equal(IcebladeDuelistUnit.role, 'Skirmisher');
    assert.deepEqual(PIECE_TYPES.snowIcebladeDuelist.stats, {
      hp: 7,
      def: 1,
      strength: 2.5,
      range: 1.5,
      agility: 2.3,
      control: 0.5
    });
    assert.equal(TEAM_PIECES.snow.Skirmisher, 'snowIcebladeDuelist');
  });

  it('Shatterstrike deals Strength damage ignoring Defence and steals 0.5 Strength for 2 turns', () => {
    const duelist = { id: 'id1', key: 'snowIcebladeDuelist', team: 'snow', row: 4, col: 4, strength: 2.5, currentHp: 7, maxHp: 7 };
    const enemy = { id: 'e1', key: 'ashAshTyrant', team: 'ash', row: 4, col: 5, def: 3, strength: 5, currentHp: 12, maxHp: 12 };
    const gs = { pieces: [duelist, enemy] };

    IcebladeDuelistUnit.abilities.Shatterstrike.effect(duelist, { r: 4, c: 5 }, gs);

    assert.equal(enemy.currentHp, 9.5); // 12 - 2.5 ignoring 3 Def
    assert.equal(enemy.strength, 4.5);
    assert.equal(duelist.strength, 3.0);
    assert.equal(gs.shatterstrikeSteals.length, 1);
    assert.equal(gs.shatterstrikeSteals[0].duration, SHATTERSTRIKE_VALUES.duration);
  });

  it("executes Duelist's Reflex and Crippling Edge ascension paths", () => {
    assert.equal(ASCENSION_CHOICES.snowIcebladeDuelist.A.key, 'DuelistsReflex');
    assert.equal(ASCENSION_CHOICES.snowIcebladeDuelist.B.key, 'CripplingEdge');

    const gsA = {
      pendingAscension: { sacrificedPieceId: 'id1', sacrificedPieceKey: 'snowIcebladeDuelist', role: 'Skirmisher', team: 'snow' },
      pieces: [
        { id: 'id1', key: 'snowIcebladeDuelist', team: 'snow', agility: 2.3, currentHp: 7 },
        { id: 'fa1', key: 'snowFrostArcher', team: 'snow', agility: 2.0, currentHp: 7 },
        { id: 'y1', key: 'snowYeti', team: 'snow', agility: 1.3, currentHp: 11 }
      ],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsA, 'PathA');
    assert.equal(gsA.pieces[1].agility, 2.4);
    assert.equal(gsA.pieces[1].ignoreDefAmount, 1);
    assert.equal(gsA.pieces[2].agility, 1.3);

    const gsB = {
      pendingAscension: { sacrificedPieceId: 'id1', sacrificedPieceKey: 'snowIcebladeDuelist', role: 'Skirmisher', team: 'snow' },
      pieces: [],
      factionPassives: { snow: { ascension: {} }, ash: { ascension: {} } }
    };
    executeAscensionChoice(gsB, 'PathB');
    assert.equal(gsB.factionPassives.snow.ascension.cripplingEdge, true);
  });
});
