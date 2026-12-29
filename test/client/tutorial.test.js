import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { LOCAL_SAVES_STORAGE_KEY } from '../../client/src/services/localSaves.js';
import {
  TUTORIAL_STORAGE_KEY,
  loadTutorialProgress,
  markLessonCompleted,
  markLessonSkipped,
  resetAllTutorialProgress
} from '../../client/src/tutorial/storage.js';
import { TUTORIAL_LESSONS } from '../../client/src/tutorial/lessons.js';
import {
  createLessonSession,
  inspectUnit,
  dispatchLessonAction,
  applyPendingReply,
  requestHint,
  restartLessonStep,
  skipLesson
} from '../../client/src/tutorial/controller.js';

function withMockStorage(fn) {
  const store = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k)
  };
  try {
    fn(store);
  } finally {
    if (prev === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prev;
  }
}

describe('tutorial vertical slice', () => {
  test('storage keeps skipped and completed distinct and never touches local saves', () => {
    withMockStorage((store) => {
      store.set(LOCAL_SAVES_STORAGE_KEY, JSON.stringify([{ id: 'keep-me' }]));
      resetAllTutorialProgress();

      markLessonSkipped('basics-objective');
      let p = loadTutorialProgress();
      assert.deepEqual(p.skippedLessonIds, ['basics-objective']);
      assert.deepEqual(p.completedLessonIds, []);

      markLessonCompleted('basics-objective');
      p = loadTutorialProgress();
      assert.deepEqual(p.completedLessonIds, ['basics-objective']);
      assert.deepEqual(p.skippedLessonIds, []);

      resetAllTutorialProgress();
      assert.equal(store.get(LOCAL_SAVES_STORAGE_KEY), JSON.stringify([{ id: 'keep-me' }]));
      assert.equal(store.has(TUTORIAL_STORAGE_KEY), false);

      store.set(TUTORIAL_STORAGE_KEY, '{corrupt');
      const recovered = loadTutorialProgress();
      assert.deepEqual(recovered.completedLessonIds, []);
    });
  });

  test('basics-objective completes through inspection without consuming turns', () => {
    withMockStorage(() => {
      resetAllTutorialProgress();
      let s = createLessonSession('basics-objective');
      assert.equal(s.status, 'active');
      assert.equal(s.step.id, 'inspect-enemy-leader');

      // Wrong unit escalates attempts and hints after 2 misses
      s = inspectUnit(s, 'snow-yeti');
      assert.equal(s.attempts, 1);
      s = inspectUnit(s, 'snow-yeti');
      assert.equal(s.hintLevel, 1);

      // Inspect opposing leader advances to friendly leader
      s = inspectUnit(s, 'ash-leader');
      assert.equal(s.step.id, 'inspect-friendly-leader');
      assert.equal(s.gameState.currentTurn, 'snow');

      // Inspect friendly leader completes lesson
      s = inspectUnit(s, 'snow-leader');
      assert.equal(s.status, 'lesson_complete');
      assert.deepEqual(loadTutorialProgress().completedLessonIds, ['basics-objective']);
    });
  });

  test('basics-move executes real move via applyGameAction and runs scripted Ash reply', () => {
    withMockStorage(() => {
      resetAllTutorialProgress();
      let s = createLessonSession('basics-move');

      // Wrong unit rejected softly
      s = dispatchLessonAction(s, 'MOVE', { pieceId: 'snow-leader', r: 5, c: 4 });
      assert.equal(s.status, 'active');

      // Any legal move by the Yeti succeeds (no hidden destination trap)
      s = dispatchLessonAction(s, 'MOVE', { pieceId: 'snow-yeti', r: 5.5, c: 4.5 });
      assert.equal(s.status, 'lesson_complete');
      const yeti = s.gameState.pieces.find((p) => p.id === 'snow-yeti');
      assert.equal(yeti.row, 5);
      assert.equal(yeti.col, 4);
      const raider = s.gameState.pieces.find((p) => p.id === 'ash-raider');
      assert.equal(raider.row, 3);
      assert.equal(raider.col, 5);
    });
  });

  test('hints, restart, and skip work without altering other lessons', () => {
    withMockStorage(() => {
      resetAllTutorialProgress();
      let s = createLessonSession(TUTORIAL_LESSONS[0].id);
      s = requestHint(s);
      assert.equal(s.hintLevel, 1);
      s = restartLessonStep(s);
      assert.equal(s.attempts, 0);
      assert.equal(s.status, 'active');
      s = skipLesson(s);
      assert.equal(s.status, 'skipped');
      assert.deepEqual(loadTutorialProgress().skippedLessonIds, [TUTORIAL_LESSONS[0].id]);
    });
  });

  test('all remaining core Quick lessons replay cleanly through applyGameAction', () => {
    withMockStorage(() => {
      resetAllTutorialProgress();

      // Step 3: Read an attack
      let s3 = createLessonSession('basics-read-attack');
      s3 = inspectUnit(s3, 'ash-target');
      assert.equal(s3.status, 'lesson_complete');

      // Step 4: Make an attack
      let s4 = createLessonSession('basics-attack');
      s4 = dispatchLessonAction(s4, 'MOVE', { pieceId: 'snow-archer', r: 3, c: 4 });
      assert.equal(s4.status, 'lesson_complete');

      // Step 5: Use an ability (Counter-Stance) — keeps Glacier Monk selected on completion
      let s5 = createLessonSession('basics-ability');
      s5 = dispatchLessonAction(s5, 'ABILITY', { pieceId: 'snow-monk', abilityKey: 'CounterStance' });
      assert.equal(s5.status, 'lesson_complete');
      assert.equal(s5.selectedPieceId, 'snow-monk');

      // Step 6: Win by defeating Ash Tyrant
      let s6 = createLessonSession('basics-win');
      s6 = dispatchLessonAction(s6, 'MOVE', { pieceId: 'snow-yeti', r: 3, c: 4 });
      assert.equal(s6.status, 'lesson_complete');
      assert.equal(s6.gameState.gameOver, true);
      assert.equal(s6.gameState.winner, 'snow');

      // Step 7: Optional 6v6 Quick practice opening
      let s7 = createLessonSession('basics-practice');
      assert.equal(s7.gameState.pieces.length, 12);
      s7 = dispatchLessonAction(s7, 'MOVE', { pieceId: 'p-snow-3', r: 6, c: 4 });
      assert.equal(s7.status, 'lesson_complete');
    });
  });

  test('optional Ash and Classic 9x9 lessons replay cleanly', () => {
    withMockStorage(() => {
      resetAllTutorialProgress();

      // Ash perspective
      let ash = createLessonSession('ash-perspective');
      assert.equal(ash.lesson.learnerSide, 'ash');
      ash = inspectUnit(ash, 'snow-leader');
      assert.equal(ash.step.id, 'ash-advance-reply');
      ash = dispatchLessonAction(ash, 'MOVE', { pieceId: 'ash-raider', r: 3, c: 4 });
      assert.equal(ash.status, 'lesson_complete');

      // Classic territory
      let terr = createLessonSession('classic-territory');
      assert.equal(terr.gameState.battleFormat, 'classic9');
      terr = dispatchLessonAction(terr, 'MOVE', { pieceId: 'snow-yeti', r: 5, c: 4 });
      assert.equal(terr.status, 'lesson_complete');

      // Classic shrine capture
      let shrine = createLessonSession('classic-shrine');
      shrine = dispatchLessonAction(shrine, 'MOVE', { pieceId: 'snow-yeti', r: 4, c: 4 });
      assert.equal(shrine.status, 'lesson_complete');

      // Classic trapped unit inspection
      let trap = createLessonSession('classic-trap');
      trap = inspectUnit(trap, 'snow-trapped');
      assert.equal(trap.status, 'lesson_complete');
    });
  });

  test('deferred scripted reply stages turn handoff cleanly before completing', () => {
    withMockStorage(() => {
      resetAllTutorialProgress();
      let s = createLessonSession('basics-move');
      s = dispatchLessonAction(s, 'MOVE', { pieceId: 'snow-yeti', r: 5.5, c: 4.5 }, { deferReply: true });
      assert.equal(s.status, 'replying');
      assert.ok(s.pendingReply);
      const yetiAfter = s.gameState.pieces.find((p) => p.id === 'snow-yeti');
      assert.equal(yetiAfter.row, 5);

      s = applyPendingReply(s);
      assert.equal(s.status, 'lesson_complete');
      assert.equal(s.pendingReply, null);
      const raiderAfter = s.gameState.pieces.find((p) => p.id === 'ash-raider');
      assert.equal(raiderAfter.row, 3);
    });
  });

  test('regression: wrong attack/win moves never soft-lock turn and targeted abilities cancel cleanly', () => {
    withMockStorage(() => {
      resetAllTutorialProgress();

      // basics-win: attacking distractor keeps Snow turn & active status
      let sw = createLessonSession('basics-win');
      sw = dispatchLessonAction(sw, 'MOVE', { pieceId: 'snow-yeti', r: 4, c: 5 });
      assert.equal(sw.status, 'active');
      assert.equal(sw.gameState.currentTurn, 'snow');
      assert.equal(sw.attempts, 1);

      // basics-attack: non-attack move keeps Snow turn & active status
      let sa = createLessonSession('basics-attack');
      sa = dispatchLessonAction(sa, 'MOVE', { pieceId: 'snow-archer', r: 5, c: 5 });
      assert.equal(sa.status, 'active');
      assert.equal(sa.gameState.currentTurn, 'snow');

      // basics-attack hint coordinates match 8x8 Quick display
      assert.match(sa.step.hints[1], /row 3, column 4/);

      // basics-practice: targeted ability enters targeting and cancels cleanly
      let sp = createLessonSession('basics-practice');
      sp = dispatchLessonAction(sp, 'ABILITY', { pieceId: 'p-snow-0', abilityKey: 'FrostfallBlessing' });
      assert.ok(sp.gameState.abilityContext);
      sp = dispatchLessonAction(sp, 'CANCEL_TARGETING', {});
      assert.equal(sp.gameState.abilityContext, null);
      assert.equal(sp.gameState.currentTurn, 'snow');
    });
  });
});
