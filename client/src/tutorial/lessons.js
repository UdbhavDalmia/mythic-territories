// SECTION: IMPORTS
import * as C from '@shared/constants.js';
import { getFormationSynergyBonuses } from '@shared/utils.js';
import { QUICK_LAYOUT, OPENING_COOLDOWN } from '@shared/modes/battleConfig.js';
import { TUTORIAL_CONTENT_VERSION } from './storage.js';

// SECTION: HELPERS
function makeUnit(id, key, team, row, col, overrides = {}) {
  const def = C.PIECE_TYPES[key] || {};
  const stats = def.stats || {};
  const maxHp = overrides.maxHp ?? stats.hp ?? 5;
  const abilityKey = def.abilityKey || (def.ability && def.ability.key) || null;
  const abilityDef = abilityKey ? C.ABILITIES[abilityKey] : null;
  return {
    id,
    key,
    name: def.name || key,
    team,
    row,
    col,
    maxHp,
    currentHp: overrides.currentHp ?? maxHp,
    strength: overrides.strength ?? stats.str ?? stats.strength ?? 2,
    def: overrides.def ?? stats.def ?? 1,
    agility: overrides.agility ?? stats.agi ?? stats.agility ?? 2,
    control: overrides.control ?? stats.ctrl ?? stats.control ?? 0.5,
    isLeader: Boolean(def.isLeader || key === 'snowFrostLord' || key === 'ashAshTyrant'),
    isVeteran: Boolean(overrides.isVeteran),
    ability: abilityKey
      ? { key: abilityKey, name: abilityDef?.name || abilityKey, cooldown: overrides.abilityCooldown ?? 0 }
      : null,
    ...overrides
  };
}

export function createBaseQuickTutorialState(pieces, currentTurn = 'snow') {
  return {
    battleFormat: 'quick',
    boardSize: 8,
    gameStarted: true,
    currentState: 'IDLE',
    currentTurn,
    turnCount: 1,
    gameOver: false,
    winner: null,
    quiet: true,
    pieces,
    shields: [],
    glacialWalls: [],
    obsidianPillars: [],
    unstableGrounds: [],
    voidSquares: [],
    specialTerrains: [],
    fateLinks: [],
    events: [],
    factionPassives: {
      snow: { territory: { IcyHighways: false }, ascension: { isChosen: false } },
      ash: { territory: { ScorchedEarth: false }, ascension: { isChosen: false } }
    }
  };
}

export function createBaseClassic9TutorialState(pieces, currentTurn = 'snow') {
  return {
    ...createBaseQuickTutorialState(pieces, currentTurn),
    battleFormat: 'classic9',
    boardSize: 9
  };
}

function trappedPosition() {
  return {
    ...createBaseClassic9TutorialState([
      makeUnit('snow-leader', 'snowFrostLord', 'snow', 8, 4),
      makeUnit('snow-trapped', 'snowYeti', 'snow', 4, 4, { isTrapped: true }),
      makeUnit('ash-leader', 'ashAshTyrant', 'ash', 0, 4)
    ]),
    trappedPiece: 'snow-trapped', shrineIsOverloaded: true
  };
}

// SECTION: LESSON CATALOGUE
export const TUTORIAL_LESSONS = Object.freeze([
  {
    id: 'basics-objective',
    contentVersion: TUTORIAL_CONTENT_VERSION,
    track: 'core',
    format: 'quick',
    title: 'Find the Objective',
    shortDesc: 'Identify the enemy leader to defeat and your own leader to protect.',
    learnerSide: 'snow',
    estimatedSeconds: 30,
    steps: [
      {
        id: 'inspect-enemy-leader',
        kind: 'inspect',
        prompt: 'Find the Ash Tyrant.',
        subtext: 'Tap the opposing Ash leader at the top to see its stats. This does not spend a turn.',
        targetUnitId: 'ash-leader',
        hints: [
          'The Ash Tyrant stands near the top of the board.',
          'Tap the Ash leader icon to inspect it.'
        ],
        createState: () =>
          createBaseQuickTutorialState([
            makeUnit('snow-leader', 'snowFrostLord', 'snow', 7, 4),
            makeUnit('snow-yeti', 'snowYeti', 'snow', 6, 4),
            makeUnit('ash-leader', 'ashAshTyrant', 'ash', 1, 5)
          ])
      },
      {
        id: 'inspect-friendly-leader',
        kind: 'inspect',
        prompt: 'Now find your Frost Lord.',
        subtext: 'Protect your leader while pushing toward the Ash Tyrant.',
        targetUnitId: 'snow-leader',
        hints: [
          'Your Frost Lord is near the bottom of the board.',
          'Tap the Frost Lord to finish this step.'
        ],
        createState: () =>
          createBaseQuickTutorialState([
            makeUnit('snow-leader', 'snowFrostLord', 'snow', 7, 4),
            makeUnit('snow-yeti', 'snowYeti', 'snow', 6, 4),
            makeUnit('ash-leader', 'ashAshTyrant', 'ash', 1, 5)
          ])
      }
    ]
  },
  {
    id: 'basics-move',
    contentVersion: TUTORIAL_CONTENT_VERSION,
    track: 'core',
    format: 'quick',
    title: 'Move Your Unit',
    shortDesc: 'Select a Frost unit and advance to a marked tile.',
    learnerSide: 'snow',
    estimatedSeconds: 45,
    steps: [
      {
        id: 'move-yeti-forward',
        kind: 'move',
        prompt: 'Select the Yeti, then move to a legal tile.',
        subtext: 'Tap any highlighted move tile around the Yeti.',
        requiredPieceId: 'snow-yeti',
        scriptedReply: {
          actionType: 'MOVE',
          data: { pieceId: 'ash-raider', r: 3, c: 5 }
        },
        hints: [
          'Select the Frost Yeti first.',
          'Tap any highlighted legal tile around the Yeti.'
        ],
        createState: () =>
          createBaseQuickTutorialState([
            makeUnit('snow-leader', 'snowFrostLord', 'snow', 7, 4),
            makeUnit('snow-yeti', 'snowYeti', 'snow', 6, 4),
            makeUnit('ash-leader', 'ashAshTyrant', 'ash', 1, 5),
            makeUnit('ash-raider', 'ashAshblade', 'ash', 2, 5)
          ])
      }
    ]
  },
  {
    id: 'basics-read-attack',
    contentVersion: TUTORIAL_CONTENT_VERSION,
    track: 'core',
    format: 'quick',
    title: 'Read an Attack',
    shortDesc: 'Preview a ranged attack and check the enemy’s remaining HP.',
    learnerSide: 'snow',
    estimatedSeconds: 30,
    steps: [
      {
        id: 'preview-archer-attack',
        kind: 'inspect',
        prompt: 'Check the marked Ashblade’s health.',
        subtext: 'Tap the Ashblade to see Frost Archer’s projected damage before attacking.',
        targetUnitId: 'ash-target',
        hints: [
          'Select Frost Archer or inspect the Ashblade in front of it.',
          'Tap the Ashblade to preview remaining HP.'
        ],
        createState: () =>
          createBaseQuickTutorialState([
            makeUnit('snow-leader', 'snowFrostLord', 'snow', 7, 4),
            makeUnit('snow-archer', 'snowFrostArcher', 'snow', 5, 4),
            makeUnit('ash-leader', 'ashAshTyrant', 'ash', 1, 5),
            makeUnit('ash-target', 'ashAshblade', 'ash', 3, 4, { currentHp: 6, maxHp: 6 })
          ])
      }
    ]
  },
  {
    id: 'basics-attack',
    contentVersion: TUTORIAL_CONTENT_VERSION,
    track: 'core',
    format: 'quick',
    title: 'Make an Attack',
    shortDesc: 'Attack the marked enemy with Frost Archer.',
    learnerSide: 'snow',
    estimatedSeconds: 35,
    steps: [
      {
        id: 'archer-attack-target',
        kind: 'attack',
        prompt: 'Attack the marked Ashblade.',
        subtext: 'Select Frost Archer, then tap the Ashblade to strike.',
        requiredPieceId: 'snow-archer',
        hints: [
          'Select your Frost Archer first.',
          'Attack the marked Ashblade directly ahead of Frost Archer.'
        ],
        verify: (nextState, prevState) => {
          const before = prevState.pieces.find((p) => p.id === 'ash-target');
          const after = nextState.pieces.find((p) => p.id === 'ash-target');
          return !after || after.currentHp < before.currentHp;
        },
        createState: () =>
          createBaseQuickTutorialState([
            makeUnit('snow-leader', 'snowFrostLord', 'snow', 7, 4),
            makeUnit('snow-archer', 'snowFrostArcher', 'snow', 5, 4),
            makeUnit('ash-leader', 'ashAshTyrant', 'ash', 1, 5),
            makeUnit('ash-target', 'ashAshblade', 'ash', 3, 4, { currentHp: 6, maxHp: 6 })
          ])
      }
    ]
  },
  {
    id: 'basics-ability',
    contentVersion: TUTORIAL_CONTENT_VERSION,
    track: 'core',
    format: 'quick',
    title: 'Use an Ability',
    shortDesc: 'Enter Counter-Stance with Glacier Monk.',
    learnerSide: 'snow',
    estimatedSeconds: 35,
    steps: [
      {
        id: 'monk-counter-stance',
        kind: 'ability',
        prompt: 'Select Glacier Monk and enter Counter-Stance.',
        subtext: 'Counter-Stance activates immediately and trades movement for defense and reflect.',
        requiredPieceId: 'snow-monk',
        hints: [
          'Select your Glacier Monk.',
          'Press Counter-Stance to activate the stance.'
        ],
        verify: (nextState) => {
          const monk = nextState.pieces.find((p) => p.id === 'snow-monk');
          return Boolean(monk && (monk.isCounterStance || monk.counterStanceActive));
        },
        createState: () =>
          createBaseQuickTutorialState([
            makeUnit('snow-leader', 'snowFrostLord', 'snow', 7, 4),
            makeUnit('snow-monk', 'snowGlacierMonk', 'snow', 6, 4),
            makeUnit('ash-leader', 'ashAshTyrant', 'ash', 1, 5)
          ])
      }
    ]
  },
  {
    id: 'basics-win',
    contentVersion: TUTORIAL_CONTENT_VERSION,
    track: 'core',
    format: 'quick',
    title: 'Defeat the Leader',
    shortDesc: 'Finish the Ash Tyrant to win the battle.',
    learnerSide: 'snow',
    estimatedSeconds: 45,
    steps: [
      {
        id: 'defeat-ash-tyrant',
        kind: 'win',
        prompt: 'Defeat the Ash Tyrant.',
        subtext: 'Ignore the distraction and finish the opposing leader.',
        hints: [
          'Check which enemy is the Ash Tyrant.',
          'Use your Frost Yeti to deliver the finishing attack on the Ash Tyrant.'
        ],
        createState: () =>
          createBaseQuickTutorialState([
            makeUnit('snow-leader', 'snowFrostLord', 'snow', 7, 4),
            makeUnit('snow-yeti', 'snowYeti', 'snow', 4, 4, { strength: 5 }),
            makeUnit('ash-leader', 'ashAshTyrant', 'ash', 3, 4, { currentHp: 2, maxHp: 13 }),
            makeUnit('ash-distract', 'ashAshblade', 'ash', 4, 5, { currentHp: 6, maxHp: 6 })
          ])
      }
    ]
  },
  {
    id: 'basics-practice',
    contentVersion: TUTORIAL_CONTENT_VERSION,
    track: 'practice',
    format: 'quick',
    title: 'Optional Practice Opening',
    shortDesc: 'Make any legal opening move in the standard 6v6 Quick formation.',
    learnerSide: 'snow',
    estimatedSeconds: 45,
    steps: [
      {
        id: 'practice-opening-move',
        kind: 'free',
        prompt: 'Choose your own opening move.',
        subtext: 'Abilities charge during your first two turns. Move a unit to start.',
        hints: [
          'Select any Frost unit to view its legal moves.',
          'Move any Frost unit to an open tile to complete practice.'
        ],
        createState: () => {
          const pieces = [
            ...QUICK_LAYOUT.bottomLayout.map(([r, c, key], i) =>
              makeUnit(`p-snow-${i}`, key, 'snow', r, c, { abilityCooldown: OPENING_COOLDOWN })
            ),
            ...QUICK_LAYOUT.topLayout.map(([r, c, key], i) =>
              makeUnit(`p-ash-${i}`, key, 'ash', r, c, { abilityCooldown: OPENING_COOLDOWN })
            )
          ];
          return createBaseQuickTutorialState(pieces, 'snow');
        }
      }
    ]
  },
  {
    id: 'practice-target', track: 'practice', format: 'quick', learnerSide: 'snow',
    contentVersion: TUTORIAL_CONTENT_VERSION, estimatedSeconds: 45,
    title: 'Aim and cancel', shortDesc: 'Preview Frost Shower, cancel it, then hit the Ashblade.',
    steps: [{
      id: 'aim-shower', kind: 'target', requiredPieceId: 'snow-archer',
      prompt: 'Select the Archer, aim Frost Shower and cancel.',
      subtext: 'Cancel lets you change your mind without spending a turn.',
      hints: ['Select the Frost Archer and choose Frost Shower.', 'Cancel once, then cast again on the Ashblade.'],
      createState: () => createBaseQuickTutorialState([
        makeUnit('snow-leader', 'snowFrostLord', 'snow', 7, 4),
        makeUnit('snow-archer', 'snowFrostArcher', 'snow', 5, 4),
        makeUnit('ash-target', 'ashAshblade', 'ash', 3, 4),
        makeUnit('ash-leader', 'ashAshTyrant', 'ash', 1, 5)
      ])
    }]
  },
  {
    id: 'practice-follow', track: 'practice', format: 'quick', learnerSide: 'snow',
    contentVersion: TUTORIAL_CONTENT_VERSION, estimatedSeconds: 30,
    title: 'Hit and Run', shortDesc: 'Decide whether to reposition after a strike.',
    steps: [{
      id: 'reposition', kind: 'follow', requiredPieceId: 'duelist',
      prompt: 'Select the Duelist. Move again or choose Stay.',
      subtext: 'The Duelist has just attacked. Finish the turn with a short move or hold this tile.',
      hints: ['Select the Duelist in the center.', 'Choose an adjacent empty tile or Stay.'],
      createState: () => ({
        ...createBaseQuickTutorialState([
          makeUnit('snow-leader', 'snowFrostLord', 'snow', 8, 4),
          makeUnit('duelist', 'snowIcebladeDuelist', 'snow', 4, 4),
          makeUnit('ash-leader', 'ashAshTyrant', 'ash', 1, 5)
        ]),
        pendingHitAndRun: { pieceId: 'duelist', team: 'snow', maxDist: 1.5 }
      })
    }]
  },
  // SECTION: OPTIONAL ASH & CLASSIC LESSONS
  {
    id: 'ash-perspective',
    contentVersion: TUTORIAL_CONTENT_VERSION,
    track: 'ash',
    format: 'quick',
    title: 'Play as Ash',
    shortDesc: 'Inspect the Frost Lord from the rotated Ash board and make a reply.',
    learnerSide: 'ash',
    estimatedSeconds: 60,
    steps: [
      {
        id: 'ash-find-frost-lord',
        kind: 'inspect',
        prompt: 'Find the Frost Lord.',
        subtext: 'You command Ash. Identify the opposing leader to defeat.',
        targetUnitId: 'snow-leader',
        hints: [
          'The Frost Lord is on the far side of the board.',
          'Tap the Frost Lord to inspect it.'
        ],
        createState: () =>
          createBaseQuickTutorialState([
            makeUnit('ash-leader', 'ashAshTyrant', 'ash', 1, 5),
            makeUnit('ash-raider', 'ashAshblade', 'ash', 2, 4),
            makeUnit('snow-leader', 'snowFrostLord', 'snow', 7, 4)
          ], 'ash')
      },
      {
        id: 'ash-advance-reply',
        kind: 'move',
        prompt: 'Advance your Ashblade.',
        subtext: 'Tap any highlighted legal tile to apply pressure toward the Frost side.',
        requiredPieceId: 'ash-raider',
        hints: [
          'Select the Ashblade.',
          'Tap any highlighted legal tile.'
        ],
        createState: () =>
          createBaseQuickTutorialState([
            makeUnit('ash-leader', 'ashAshTyrant', 'ash', 1, 5),
            makeUnit('ash-raider', 'ashAshblade', 'ash', 2, 4),
            makeUnit('snow-leader', 'snowFrostLord', 'snow', 7, 4)
          ], 'ash')
      }
    ]
  },
  {
    id: 'classic-territory',
    contentVersion: TUTORIAL_CONTENT_VERSION,
    track: 'classic',
    format: 'classic9',
    title: 'Classic Territory',
    shortDesc: 'Extend Frost control toward the center on the 9×9 Classic board.',
    learnerSide: 'snow',
    estimatedSeconds: 60,
    steps: [
      {
        id: 'extend-territory-center',
        kind: 'move',
        prompt: 'Move your Yeti toward the center.',
        subtext: 'Territory alone does not win, but unlocks faction passives in Classic.',
        requiredPieceId: 'snow-yeti',
        hints: [
          'Select the Frost Yeti.',
          'Tap any highlighted legal tile toward the center.'
        ],
        createState: () =>
          createBaseClassic9TutorialState([
            makeUnit('snow-leader', 'snowFrostLord', 'snow', 8, 4),
            makeUnit('snow-yeti', 'snowYeti', 'snow', 6, 4),
            makeUnit('ash-leader', 'ashAshTyrant', 'ash', 0, 4)
          ], 'snow')
      }
    ]
  },
  {
    id: 'classic-formation', track: 'classic', format: 'classic9', learnerSide: 'snow',
    contentVersion: TUTORIAL_CONTENT_VERSION, estimatedSeconds: 40,
    title: 'Formation bonuses', shortDesc: 'Bring a Vanguard within reach of your leader.',
    steps: [{
      id: 'form-up', kind: 'move', requiredPieceId: 'snow-yeti',
      prompt: 'Move the Yeti closer to your Frost Lord.',
      subtext: 'Within 2.5 tiles of the leader, the Yeti gains 1 strength and 1 defense.',
      hints: ['Move the Yeti toward your back row.', 'Move one tile straight down.'],
      verify: state => getFormationSynergyBonuses(state.pieces.find(p => p.id === 'snow-yeti'), state).strBonus > 0,
      createState: () => createBaseClassic9TutorialState([
        makeUnit('snow-leader', 'snowFrostLord', 'snow', 8, 4),
        makeUnit('snow-yeti', 'snowYeti', 'snow', 5, 4),
        makeUnit('ash-leader', 'ashAshTyrant', 'ash', 0, 4)
      ])
    }]
  },
  {
    id: 'classic-shrine',
    contentVersion: TUTORIAL_CONTENT_VERSION,
    track: 'classic',
    format: 'classic9',
    title: 'Shrine Capture',
    shortDesc: 'Capture an enemy standing on a center shrine tile.',
    learnerSide: 'snow',
    estimatedSeconds: 60,
    steps: [
      {
        id: 'capture-on-shrine',
        kind: 'attack',
        prompt: 'Capture the Ashblade to overload the shrine.',
        subtext: 'One charge remains. The capture grants power and triggers overload. Quick skips overload.',
        requiredPieceId: 'snow-yeti',
        hints: ['Select the Yeti.', 'Attack the weakened Ashblade in the center.'],
        verify: state => state.shrineIsOverloaded && !state.pieces.some(p => p.id === 'ash-shrine-foe'),
        createState: () => ({
          ...createBaseClassic9TutorialState([
            makeUnit('snow-leader', 'snowFrostLord', 'snow', 8, 4),
            makeUnit('snow-yeti', 'snowYeti', 'snow', 5, 4, { strength: 5, shrineBoost: 0 }),
            makeUnit('ash-leader', 'ashAshTyrant', 'ash', 0, 4),
            makeUnit('ash-shrine-foe', 'ashAshblade', 'ash', 4, 4, { currentHp: 2, maxHp: 6 })
          ]),
          shrineChargeLevel: C.ABILITY_VALUES.Shrine.overloadCharges - 1
        })
      }
    ]
  },
  {
    id: 'classic-trap', track: 'classic', format: 'classic9', learnerSide: 'snow',
    contentVersion: TUTORIAL_CONTENT_VERSION, estimatedSeconds: 60,
    title: 'Release and Ascension', shortDesc: 'Try both outcomes from the same trapped position.',
    steps: [
      {
        id: 'release', kind: 'release', requiredPieceId: 'snow-trapped',
        prompt: 'Select the trapped Yeti and choose Release.',
        subtext: 'The Yeti survives but loses 2 HP and 1 strength.',
        hints: ['The trapped Yeti is at the center.', 'Select Release to keep the unit.'],
        createState: trappedPosition
      },
      {
        id: 'ascend', kind: 'ascend', requiredPieceId: 'snow-trapped',
        prompt: 'Try the other path. Sacrifice the Yeti and choose an Ascension.',
        subtext: 'The position has reset. Confirming a path permanently trades the unit for a faction bonus.',
        hints: ['Select the Yeti and choose Sacrifice.', 'Choose either path to apply its bonus.'],
        createState: trappedPosition
      }
    ]
  }
]);

export function getLessonById(lessonId) {
  return TUTORIAL_LESSONS.find((lesson) => lesson.id === lessonId) || null;
}
