// SECTION: IMPORTS
import { applyGameAction } from '@shared/actions.js';
import { getLessonById } from './lessons.js';
import { saveCheckpoint, markLessonCompleted, markLessonSkipped } from './storage.js';

// SECTION: HELPERS
function clone(state) {
  return structuredClone(state);
}

function findPiece(state, pieceId) {
  return (state?.pieces || []).find((p) => p && p.id === pieceId) || null;
}

function normalizeCoord(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.floor(n) : NaN;
}

function sameDestination(allowed, r, c) {
  if (!Array.isArray(allowed) || allowed.length === 0) return true;
  const nr = normalizeCoord(r);
  const nc = normalizeCoord(c);
  return allowed.some((cell) => Math.floor(cell.r) === nr && Math.floor(cell.c) === nc);
}

// SECTION: SESSION FACTORY
export function createLessonSession(lessonId, options = {}) {
  const lesson = typeof lessonId === 'string' ? getLessonById(lessonId) : lessonId;
  if (!lesson) {
    return null;
  }
  const initialIndex = Math.min(
    Math.max(0, options.stepIndex || 0),
    Math.max(0, lesson.steps.length - 1)
  );
  const step = lesson.steps[initialIndex];
  return {
    lessonId: lesson.id,
    lesson,
    stepIndex: initialIndex,
    step,
    gameState: clone(step.createState()),
    selectedPieceId: null,
    hintLevel: 0,
    attempts: 0,
    feedback: '',
    status: 'active', // 'active' | 'lesson_complete' | 'skipped'
    completedSteps: []
  };
}

// SECTION: STEP TRANSITIONS
function advanceSession(session, persist = true, options = {}) {
  const nextCompleted = session.completedSteps.includes(session.step.id)
    ? session.completedSteps
    : [...session.completedSteps, session.step.id];

  const nextIndex = session.stepIndex + 1;
  if (nextIndex >= session.lesson.steps.length) {
    if (persist) markLessonCompleted(session.lessonId);
    return {
      ...session,
      completedSteps: nextCompleted,
      status: 'lesson_complete',
      selectedPieceId: options.keepSelectedPieceId ?? null,
      hintLevel: 0,
      attempts: 0,
      feedback: 'Lesson complete!'
    };
  }

  const nextStep = session.lesson.steps[nextIndex];
  if (persist) saveCheckpoint(session.lessonId, nextStep.id);
  return {
    ...session,
    stepIndex: nextIndex,
    step: nextStep,
    gameState: clone(nextStep.createState()),
    selectedPieceId: null,
    hintLevel: 0,
    attempts: 0,
    completedSteps: nextCompleted,
    feedback: ''
  };
}

// SECTION: ACTIONS
export function inspectUnit(session, unitId, options = {}) {
  if (!session || session.status !== 'active') return session;
  const persist = options.persist !== false;
  const piece = findPiece(session.gameState, unitId);
  if (!piece) return session;

  if (session.step.kind === 'inspect') {
    if (unitId === session.step.targetUnitId) {
      return advanceSession(session, persist);
    }
    const nextAttempts = session.attempts + 1;
    const nextHint = nextAttempts >= 2 ? Math.max(session.hintLevel, 1) : session.hintLevel;
    return {
      ...session,
      attempts: nextAttempts,
      hintLevel: nextHint,
      feedback: `That's the ${piece.name}. Look for the target in the prompt.`
    };
  }

  // In non-inspect steps, inspecting a friendly piece selects it harmlessly.
  if (piece.team === session.lesson.learnerSide) {
    return {
      ...session,
      selectedPieceId: piece.id,
      feedback: `${piece.name} selected.`
    };
  }
  return {
    ...session,
    feedback: `${piece.name} · ${piece.currentHp}/${piece.maxHp} HP`
  };
}

export function dispatchLessonAction(session, type, data = {}, options = {}) {
  if (!session || session.status !== 'active') return session;
  const persist = options.persist !== false;
  const step = session.step;

  if (type === 'SELECT_PIECE') {
    if (data.pieceId && step.requiredPieceId && data.pieceId !== step.requiredPieceId) {
      return { ...session, feedback: 'Select the unit named in the lesson.' };
    }
    return {
      ...session,
      selectedPieceId: data.pieceId || null,
      feedback: ''
    };
  }

  if (['release', 'ascend', 'follow', 'target'].includes(step.kind)) {
    const state = clone(session.gameState);
    const id = step.requiredPieceId;
    const finish = () => advanceSession({ ...session, gameState: state }, persist);
    if (step.kind === 'ascend' && state.pendingAscension) {
      if (type === 'CANCEL_ASCENSION') {
        applyGameAction(state, type, {});
        return { ...session, gameState: state };
      }
      if (type !== 'ASCENSION_CHOICE' || !['PathA', 'PathB'].includes(data.choice)) return session;
      applyGameAction(state, type, data);
      return state.factionPassives.snow.ascension.isChosen ? finish() : session;
    }
    if (step.kind === 'target') {
      if (type === 'ABILITY' && data.pieceId === id && !state.abilityContext) {
        applyGameAction(state, type, { pieceId: id, abilityKey: 'FrostShower' });
        return { ...session, gameState: state, feedback: session.cancelledAim ? 'Target the Ashblade.' : 'Choose Cancel to reset your aim.' };
      }
      if (!state.abilityContext) return session;
      if (type === 'CANCEL_TARGETING') {
        applyGameAction(state, type, {});
        return { ...session, gameState: state, cancelledAim: true, feedback: 'Aim Frost Shower again and hit the Ashblade.' };
      }
      if (type !== 'HANDLE_CLICK' || !session.cancelledAim) return session;
      const before = findPiece(state, 'ash-target').currentHp;
      applyGameAction(state, type, data);
      return (findPiece(state, 'ash-target')?.currentHp ?? 0) < before
        ? finish() : { ...session, feedback: 'Aim closer to the Ashblade.' };
    }
    if (step.kind === 'follow') {
      if (type !== 'CANCEL_HIT_AND_RUN' && !(type === 'MOVE' && data.pieceId === id)) return session;
      applyGameAction(state, type, data);
      return !state.pendingHitAndRun && state.currentTurn === 'ash' ? finish() : session;
    }
    if (data.pieceId !== id) return session;
    if (step.kind === 'release' && type === 'RELEASE') {
      applyGameAction(state, type, data);
      return !findPiece(state, id).isTrapped ? finish() : session;
    }
    if (step.kind === 'ascend' && type === 'SACRIFICE') {
      applyGameAction(state, type, data);
      return { ...session, gameState: state };
    }
    return session;
  }

  if (type === 'CANCEL_TARGETING') {
    const nextState = clone(session.gameState);
    applyGameAction(nextState, 'CANCEL_TARGETING', {});
    return {
      ...session,
      gameState: nextState,
      feedback: 'Targeting cancelled.'
    };
  }

  if (type === 'HANDLE_CLICK') {
    const targetR = normalizeCoord(data.r);
    const targetC = normalizeCoord(data.c);
    const nextState = clone(session.gameState);
    const result = applyGameAction(nextState, 'HANDLE_CLICK', { r: targetR, c: targetC });
    if (step.kind === 'free' && result.turnEnded) {
      const advanced = advanceSession({ ...session, gameState: nextState }, persist);
      return { ...advanced, gameState: nextState, lastActionResult: result };
    }
    return {
      ...session,
      gameState: nextState,
      feedback: nextState.abilityContext ? 'Select a valid target tile or Cancel.' : ''
    };
  }

  if (step.kind === 'move' && type === 'MOVE') {
    const targetR = normalizeCoord(data.r);
    const targetC = normalizeCoord(data.c);
    if (step.requiredPieceId && data.pieceId !== step.requiredPieceId) {
      const attempts = session.attempts + 1;
      return {
        ...session,
        attempts,
        hintLevel: attempts >= 2 ? Math.max(session.hintLevel, 1) : session.hintLevel,
        feedback: 'Select the highlighted unit for this step.'
      };
    }
    if (!sameDestination(step.allowedDestinations, targetR, targetC)) {
      const attempts = session.attempts + 1;
      return {
        ...session,
        attempts,
        hintLevel: attempts >= 2 ? Math.max(session.hintLevel, 1) : session.hintLevel,
        feedback: 'Choose one of the marked destination tiles.'
      };
    }

    const beforePiece = findPiece(session.gameState, data.pieceId);
    const prevRow = beforePiece?.row;
    const prevCol = beforePiece?.col;
    const nextState = clone(session.gameState);
    const result = applyGameAction(nextState, 'MOVE', { ...data, r: targetR, c: targetC });
    const afterPiece = findPiece(nextState, data.pieceId);
    const actuallyMoved = afterPiece && (afterPiece.row !== prevRow || afterPiece.col !== prevCol);

    if (!actuallyMoved) {
      const attempts = session.attempts + 1;
      return {
        ...session,
        attempts,
        hintLevel: attempts >= 2 ? Math.max(session.hintLevel, 1) : session.hintLevel,
        feedback: 'That move is not legal from this position.'
      };
    }

    if (step.verify && !step.verify(nextState, session.gameState)) {
      return { ...session, feedback: 'Move closer to your Frost Lord.' };
    }
    if (step.scriptedReply && !nextState.gameOver) {
      if (options.deferReply) {
        return {
          ...session,
          gameState: nextState,
          selectedPieceId: null,
          pendingReply: step.scriptedReply,
          status: 'replying',
          feedback: 'Nice move! Watch Ash respond…',
          lastActionResult: result
        };
      }
      applyGameAction(nextState, step.scriptedReply.actionType, step.scriptedReply.data);
    }

    const advanced = advanceSession(
      { ...session, gameState: nextState },
      persist
    );
    return {
      ...advanced,
      gameState: nextState,
      pendingReply: null,
      lastActionResult: result
    };
  }

  if (step.kind === 'ability' && type === 'ABILITY') {
    const nextState = clone(session.gameState);
    const result = applyGameAction(nextState, 'ABILITY', data);
    if (step.verify(nextState, data)) {
      const advanced = advanceSession(
        { ...session, gameState: nextState },
        persist,
        { keepSelectedPieceId: data.pieceId || session.selectedPieceId }
      );
      return { ...advanced, gameState: nextState, lastActionResult: result };
    }
    const attempts = session.attempts + 1;
    return {
      ...session,
      gameState: nextState,
      attempts,
      hintLevel: attempts >= 2 ? Math.max(session.hintLevel, 1) : session.hintLevel,
      feedback: 'Try using the prompted ability.'
    };
  }

  if (step.kind === 'win' || step.kind === 'attack' || step.kind === 'free') {
    if (step.kind === 'attack' && type === 'MOVE' && step.requiredPieceId && data.pieceId !== step.requiredPieceId) {
      const attempts = session.attempts + 1;
      return {
        ...session,
        attempts,
        hintLevel: attempts >= 2 ? Math.max(session.hintLevel, 1) : session.hintLevel,
        feedback: 'Select the highlighted unit for this step.'
      };
    }
    const normalizedData =
      type === 'MOVE'
        ? { ...data, r: normalizeCoord(data.r), c: normalizeCoord(data.c) }
        : data;
    const nextState = clone(session.gameState);
    const result = applyGameAction(nextState, type, normalizedData);

    // Entering targeting mode on a free/guided step is harmless — keep state so user can target or Cancel.
    if (type === 'ABILITY' && nextState.abilityContext) {
      return {
        ...session,
        gameState: nextState,
        feedback: 'Select a target tile or press Cancel.'
      };
    }

    const satisfied =
      step.kind === 'win'
        ? nextState.gameOver && nextState.winner === session.lesson.learnerSide
        : typeof step.verify === 'function'
          ? step.verify(nextState, session.gameState, type, data)
          : result.turnEnded;
    if (satisfied) {
      const advanced = advanceSession(
        { ...session, gameState: nextState },
        persist,
        { keepSelectedPieceId: data.pieceId || session.selectedPieceId }
      );
      return { ...advanced, gameState: nextState, lastActionResult: result };
    }

    // Bug fix: never leave guided attack/win lessons stuck on the opponent's turn after an off-objective move.
    if (step.kind === 'win' || step.kind === 'attack') {
      const attempts = session.attempts + 1;
      return {
        ...session,
        attempts,
        hintLevel: attempts >= 2 ? Math.max(session.hintLevel, 1) : session.hintLevel,
        feedback:
          step.kind === 'win'
            ? 'That did not defeat the Ash Tyrant — try attacking the leader.'
            : 'That did not hit the marked target — try attacking it directly.'
      };
    }

    return {
      ...session,
      gameState: nextState,
      feedback: 'Keep going to complete the objective.'
    };
  }

  return session;
}

export function applyPendingReply(session, options = {}) {
  if (!session || !session.pendingReply) return session;
  const persist = options.persist !== false;
  const nextState = clone(session.gameState);
  if (!nextState.gameOver) {
    applyGameAction(nextState, session.pendingReply.actionType, session.pendingReply.data);
  }
  const advanced = advanceSession(
    { ...session, status: 'active', gameState: nextState, pendingReply: null },
    persist
  );
  return {
    ...advanced,
    gameState: nextState,
    pendingReply: null
  };
}

export function requestHint(session) {
  if (!session || session.status !== 'active') return session;
  const maxHints = (session.step.hints || []).length;
  if (maxHints === 0) return session;
  return {
    ...session,
    feedback: '',
    hintLevel: Math.min(maxHints, session.hintLevel + 1)
  };
}

export function restartLessonStep(session) {
  if (!session) return session;
  return {
    ...session,
    gameState: clone(session.step.createState()),
    pendingReply: null,
    cancelledAim: false,
    hintLevel: 0,
    selectedPieceId: null,
    attempts: 0,
    status: 'active',
    feedback: 'Step restarted.'
  };
}

export function skipLesson(session, options = {}) {
  if (!session) return session;
  if (options.persist !== false) markLessonSkipped(session.lessonId);
  return {
    ...session,
    status: 'skipped',
    pendingReply: null,
    selectedPieceId: null,
    feedback: 'Lesson skipped.'
  };
}
