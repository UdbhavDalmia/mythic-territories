// SECTION: IMPORTS
import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
  ArrowLeft,
  Lightbulb,
  RotateCcw,
  SkipForward,
  CheckCircle2,
  Zap,
  Clock3,
  Play
} from 'lucide-react';
import '@/styles/game.css';
import AscensionModal from '../components/AscensionModal.jsx';
import { getSaveId, loadLocalSave } from '../services/localSaves.js';
import Board from '../components/Board.jsx';
import { formatHp } from '../components/game/PieceTooltip.jsx';
import { getAbilitySummary } from '../services/actionPresentation.js';
import { previewAttack } from '@shared/preview.js';
import { TUTORIAL_LESSONS } from './lessons.js';
import {
  createLessonSession,
  inspectUnit,
  dispatchLessonAction,
  applyPendingReply,
  requestHint,
  restartLessonStep,
  skipLesson
} from './controller.js';
import {
  loadTutorialProgress,
  saveCheckpoint
} from './storage.js';

// SECTION: HELPERS
function getCompletionSummary(lessonId, status) {
  if (status === 'skipped') return 'You skipped this lesson. You can replay it any time from the hub.';
  switch (lessonId) {
    case 'basics-objective':
      return 'You inspected both leaders. Defeat the Ash Tyrant while protecting your Frost Lord.';
    case 'basics-move':
      return 'You moved the Yeti onto a legal tile, and Ash answered with a legal reply turn.';
    case 'basics-read-attack':
      return 'You inspected an enemy to read its health before committing an attack.';
    case 'basics-attack':
      return 'Your Frost Archer struck the Ashblade and lowered its HP.';
    case 'basics-ability':
      return 'Glacier Monk entered Counter-Stance: extra defense and reflect, no movement.';
    case 'basics-win':
      return 'You defeated the Ash Tyrant and won the battle!';
    case 'basics-practice':
      return 'You made an opening move on your own. Ready for a full Quick battle!';
    case 'ash-perspective':
      return 'You identified the Frost Lord and moved an Ash unit from the rotated board.';
    case 'practice-target':
      return 'You cancelled your aim and landed Frost Shower on the Ashblade.';
    case 'practice-follow':
      return 'You resolved the Duelist’s follow-up and passed the turn.';
    case 'classic-formation':
      return 'Your Yeti gained strength by moving into formation.';
    case 'classic-territory':
      return 'You moved toward the center to extend your faction territory.';
    case 'classic-shrine':
      return 'You captured the Ashblade and triggered shrine overload.';
    case 'classic-trap':
      return 'You tried Release and Sacrifice, then chose an ascension path.';
    default:
      return 'Great job! Check the board above to see the result of your action.';
  }
}

// SECTION: BACKGROUND
function TutorialBackdrop() {
  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden select-none z-0">
      <picture className="w-full h-full block pointer-events-none select-none">
        <source media="(max-width: 767px) and (orientation: portrait)" srcSet="/images/menu-bg-mobile.webp" />
        <img
          src="/images/menu-bg.webp"
          alt=""
          aria-hidden="true"
          className="w-full h-full object-cover object-center opacity-35"
          decoding="async"
        />
      </picture>
      <div className="absolute inset-0 bg-gradient-to-b from-void-black/85 via-void-black/70 to-void-black/95" />
      <div className="absolute inset-y-0 left-0 w-1/2 bg-[radial-gradient(circle_at_0%_45%,rgba(56,189,248,0.16),transparent_70%)]" />
      <div className="absolute inset-y-0 right-0 w-1/2 bg-[radial-gradient(circle_at_100%_45%,rgba(239,68,68,0.16),transparent_70%)]" />
    </div>
  );
}

// SECTION: COMPONENT
export default function TutorialScreen({ navigateTo }) {
  const [progress, setProgress] = useState(() => loadTutorialProgress());
  const [session, setSession] = useState(null);
  const [pendingStartEasyFormat, setPendingStartEasyFormat] = useState(null);
  const [isExiting, setIsExiting] = useState(false);
  const sessionRef = useRef(session);
  const exitTimerRef = useRef(null);
  const replyTimerRef = useRef(null);
  const isExitingRef = useRef(false);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const clearPendingTimers = useCallback(() => {
    if (exitTimerRef.current) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (replyTimerRef.current) {
      clearTimeout(replyTimerRef.current);
      replyTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearPendingTimers(), [clearPendingTimers]);

  // Execute scripted opponent reply on a readable beat so learners see turn handoff clearly.
  useEffect(() => {
    if (!session || session.status !== 'replying' || !session.pendingReply) return undefined;
    if (replyTimerRef.current) clearTimeout(replyTimerRef.current);
    replyTimerRef.current = setTimeout(() => {
      replyTimerRef.current = null;
      setSession((prev) => {
        if (!prev || prev.status !== 'replying' || !prev.pendingReply) return prev;
        return applyPendingReply(prev);
      });
      setProgress(loadTutorialProgress());
    }, 650);
    return () => {
      if (replyTimerRef.current) {
        clearTimeout(replyTimerRef.current);
        replyTimerRef.current = null;
      }
    };
  }, [session]);

  const refreshProgress = useCallback(() => {
    setProgress(loadTutorialProgress());
  }, []);

  const transitionOut = useCallback((callback) => {
    if (isExitingRef.current) return;
    if (replyTimerRef.current) {
      clearTimeout(replyTimerRef.current);
      replyTimerRef.current = null;
    }
    isExitingRef.current = true;
    setIsExiting(true);
    if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    exitTimerRef.current = setTimeout(() => {
      exitTimerRef.current = null;
      isExitingRef.current = false;
      setIsExiting(false);
      callback();
    }, 170);
  }, []);

  function startEasy(format) {
    const id = getSaveId({ vsAI: true, aiLevel: 'easy', format });
    if (loadLocalSave(id)) {
      setPendingStartEasyFormat(format);
      return;
    }
    navigateTo('GAME', { mode: 'local', ai: '1', format, team: 'snow', level: 'easy', personality: 'balanced' });
  }

  function confirmStartEasy() {
    const format = pendingStartEasyFormat;
    setPendingStartEasyFormat(null);
    if (!format) return;
    navigateTo('GAME', { mode: 'local', ai: '1', format, team: 'snow', level: 'easy', personality: 'balanced' });
  }

  const startLesson = useCallback((lessonId, stepIndex = 0) => {
    if (isExitingRef.current) return;
    clearPendingTimers();
    const next = createLessonSession(lessonId, { stepIndex });
    if (!next) return;
    const currentProgress = loadTutorialProgress();
    if (next.step?.id && !currentProgress.completedLessonIds.includes(lessonId)) {
      saveCheckpoint(lessonId, next.step.id);
    }
    transitionOut(() => {
      setSession(next);
      refreshProgress();
    });
  }, [clearPendingTimers, transitionOut, refreshProgress]);

  const returnToHub = useCallback(() => {
    transitionOut(() => {
      setSession(null);
      refreshProgress();
    });
  }, [transitionOut, refreshProgress]);

  const selectedPiece = useMemo(() => {
    if (!session || !session.selectedPieceId) return null;
    return (session.gameState.pieces || []).find((p) => p && p.id === session.selectedPieceId) || null;
  }, [session]);

  const boardState = useMemo(() => {
    if (!session) return null;
    return {
      ...session.gameState,
      playerTeam: session.lesson.learnerSide,
      selectedPiece
    };
  }, [session, selectedPiece]);

  const attackPreviewInfo = useMemo(() => {
    if (!session || session.lessonId !== 'basics-read-attack') return null;
    const attackerId = session.step?.previewAttackerId || 'snow-archer';
    const targetId = session.step?.targetUnitId || 'ash-target';
    const attacker = (session.gameState.pieces || []).find((p) => p && p.id === attackerId);
    const target = (session.gameState.pieces || []).find((p) => p && p.id === targetId);
    if (!attacker || !target) return null;
    return previewAttack(attacker, target, session.gameState);
  }, [session]);

  const handlePieceClick = useCallback((piece) => {
    if (!piece || !session || session.status !== 'active' || isExitingRef.current) return;
    if (session.gameState?.abilityContext) {
      const next = dispatchLessonAction(session, 'HANDLE_CLICK', {
        r: Math.floor(piece.row),
        c: Math.floor(piece.col)
      });
      setSession(next);
      refreshProgress();
      return;
    }
    if (session.step.kind === 'inspect') {
      const next = inspectUnit(session, piece.id);
      const advancedToNewStep = next.stepIndex !== session.stepIndex;
      // Keep the tapped unit highlighted when staying on the same step or completing; clear on step change.
      setSession(advancedToNewStep ? next : { ...next, selectedPieceId: piece.id });
      refreshProgress();
      return;
    }
    if (piece.team === session.lesson.learnerSide) {
      setSession((prev) => dispatchLessonAction(prev, 'SELECT_PIECE', { pieceId: piece.id }));
      return;
    }
    if (
      session.selectedPieceId &&
      (session.step.kind === 'attack' || session.step.kind === 'win' || session.step.kind === 'free')
    ) {
      const next = dispatchLessonAction(
        session,
        'MOVE',
        {
          pieceId: session.selectedPieceId,
          r: Math.floor(piece.row),
          c: Math.floor(piece.col)
        },
        { deferReply: true }
      );
      setSession(next);
      refreshProgress();
      return;
    }
    setSession((prev) => inspectUnit(prev, piece.id));
  }, [session, refreshProgress]);

  const handleCellClick = useCallback((r, c) => {
    if (!session || session.status !== 'active' || isExitingRef.current) return;
    if (session.gameState?.abilityContext) {
      const next = dispatchLessonAction(session, 'HANDLE_CLICK', {
        r: Math.floor(r),
        c: Math.floor(c)
      });
      setSession(next);
      refreshProgress();
      return;
    }
    const occupant = session.gameState.pieces.find(p => p.row === Math.floor(r) && p.col === Math.floor(c));
    if (occupant) return handlePieceClick(occupant);
    if (!session.selectedPieceId) return;
    if (['move', 'attack', 'win', 'follow', 'free'].includes(session.step.kind)) {
      const next = dispatchLessonAction(
        session,
        'MOVE',
        {
          pieceId: session.selectedPieceId,
          r: Math.floor(r),
          c: Math.floor(c)
        },
        { deferReply: true }
      );
      setSession(next);
      refreshProgress();
    }
  }, [session, refreshProgress, handlePieceClick]);

  const sendLessonAction = (type, data) => {
    if (!session || isExitingRef.current) return;
    setSession(dispatchLessonAction(session, type, data));
    refreshProgress();
  };

  const handleUseAbility = useCallback(() => {
    if (!session || session.status !== 'active' || isExitingRef.current || !selectedPiece?.ability?.key) return;
    const next = dispatchLessonAction(session, 'ABILITY', {
      pieceId: selectedPiece.id,
      abilityKey: selectedPiece.ability.key
    });
    setSession(next);
    refreshProgress();
  }, [session, selectedPiece, refreshProgress]);

  const handleCancelTargeting = useCallback(() => {
    if (!sessionRef.current || sessionRef.current.status !== 'active' || isExitingRef.current) return;
    setSession((prev) => dispatchLessonAction(prev, 'CANCEL_TARGETING', {}));
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      const current = sessionRef.current;
      if (e.key !== 'Escape' || current?.gameState.pendingAscension) return;
      if (!current || current.status !== 'active' || isExitingRef.current) return;
      if (current.gameState?.abilityContext) {
        e.preventDefault();
        handleCancelTargeting();
      } else if (current.selectedPieceId) {
        e.preventDefault();
        setSession((prev) => dispatchLessonAction(prev, 'SELECT_PIECE', { pieceId: null }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCancelTargeting]);

  const handleBackToLobby = useCallback(() => {
    navigateTo('LOBBY');
  }, [navigateTo]);

  // SECTION: LESSON HUB
  if (!session) {
    const coreLessons = TUTORIAL_LESSONS.filter((l) => l.track === 'core');
    const coreDoneCount = coreLessons.filter((l) => progress.completedLessonIds.includes(l.id)).length;
    const totalDoneCount = TUTORIAL_LESSONS.filter((l) => progress.completedLessonIds.includes(l.id)).length;
    const totalPct = Math.round((totalDoneCount / TUTORIAL_LESSONS.length) * 100);
    const resumeLesson = progress.lastLessonId
      ? TUTORIAL_LESSONS.find(
          (l) => l.id === progress.lastLessonId && !progress.completedLessonIds.includes(l.id)
        )
      : null;
    const resumeStepIndex =
      resumeLesson && progress.checkpointId
        ? Math.max(0, resumeLesson.steps.findIndex((st) => st.id === progress.checkpointId))
        : 0;

    return (
      <div className="relative min-h-screen min-h-[100dvh] w-full bg-void-black text-on-surface flex flex-col items-center px-5 sm:px-8 py-8 sm:py-12 overflow-x-hidden overflow-y-auto">
        <TutorialBackdrop />
        <div className={`relative z-10 w-full max-w-3xl ${isExiting ? 'tutorial-exit' : 'tutorial-enter'}`}>
          <button
            type="button"
            onClick={handleBackToLobby}
            className="mb-8 inline-flex items-center gap-2 text-xs font-label-caps uppercase tracking-[0.22em] text-on-surface-variant hover:text-ember-gold transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to lobby</span>
          </button>

          <header className="pb-6 border-b border-outline/25">
            {pendingStartEasyFormat && (
              <div
                role="alertdialog"
                aria-modal="false"
                aria-label="Replace saved Easy battle"
                className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ember-gold/40 bg-void-black/85 px-4 py-3 text-xs text-pure-snow"
              >
                <span>Replace your saved Easy battle? Cancel to keep your save.</span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPendingStartEasyFormat(null)}
                    className="rounded-full border border-outline/40 px-3 py-1 font-label-caps text-[10px] uppercase tracking-[0.14em] text-on-surface-variant hover:text-pure-snow cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={confirmStartEasy}
                    className="rounded-full bg-ember-gold px-3 py-1 font-label-caps text-[10px] font-bold uppercase tracking-[0.14em] text-void-black hover:bg-amber-300 cursor-pointer"
                  >
                    Replace Save
                  </button>
                </div>
              </div>
            )}
            <p className="font-label-caps text-[10px] sm:text-xs tracking-[0.3em] uppercase text-ember-gold/80 mb-2">
              Interactive Guide · {coreDoneCount}/{coreLessons.length} Core Done
            </p>
            <h1 className="almendra-font text-4xl sm:text-5xl font-bold text-pure-snow tracking-wide">
              Learn to Play
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-300/85 max-w-xl leading-relaxed">
              Practice Quick and Classic at your own pace. Lessons leave your battle saves untouched.
            </p>

            {/* Progress Bar */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex-1 min-w-[200px]">
                <div className="flex items-center justify-between text-[10px] font-label-caps uppercase tracking-[0.2em] text-on-surface-variant mb-1.5">
                  <span>Progress</span>
                  <span>{totalDoneCount}/{TUTORIAL_LESSONS.length} Lessons</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-ice-light via-ember-gold to-emerald-400 transition-all duration-300"
                    style={{ width: `${totalPct}%` }}
                  />
                </div>
              </div>

              <div className="flex items-center gap-3">
                {resumeLesson && (
                  <button
                    type="button"
                    onClick={() => startLesson(resumeLesson.id, resumeStepIndex)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-ember-gold/55 bg-ember-gold/10 hover:bg-ember-gold hover:text-void-black px-4 py-1.5 font-label-caps text-[10px] tracking-[0.2em] text-ember-gold uppercase transition-colors cursor-pointer"
                  >
                    <Play className="h-3 w-3" aria-hidden="true" />
                    Resume
                  </button>
                )}
              </div>
            </div>
          </header>

          <div className="mt-8 space-y-10">
            {[
              { id: 'core', heading: 'Core Basics (Quick)' },
              { id: 'practice', heading: 'Optional Practice' },
              { id: 'ash', heading: 'Play as Ash' },
              { id: 'classic', heading: 'Optional Classic (9×9)' }
            ].map((section) => {
              const items = TUTORIAL_LESSONS.filter((l) => l.track === section.id);
              if (items.length === 0) return null;
              return (
                <section key={section.id}>
                  <div className="flex items-center justify-between pb-3 border-b border-outline/20">
                    <h2 className="text-[11px] font-label-caps uppercase tracking-[0.26em] text-on-surface-variant">
                      {section.heading}
                    </h2>
                    {section.id === 'classic' && (
                      <button
                        type="button"
                        onClick={() => startEasy('classic9')}
                        className="text-[11px] font-label-caps uppercase tracking-[0.16em] text-ember-gold hover:text-amber-200 underline underline-offset-4 cursor-pointer"
                      >
                        Play Classic vs Easy
                      </button>
                    )}
                  </div>
                  <div className="divide-y divide-white/10">
                    {items.map((lesson) => {
                      const completed = progress.completedLessonIds.includes(lesson.id);
                      const skipped = progress.skippedLessonIds.includes(lesson.id);
                      const idx = TUTORIAL_LESSONS.findIndex((l) => l.id === lesson.id);
                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          onClick={() => startLesson(lesson.id)}
                          style={{ animationDelay: `${Math.min(idx, 10) * 28}ms` }}
                          className="tutorial-item-enter group w-full text-left py-4 sm:py-5 px-2 -mx-2 rounded-lg bg-transparent hover:bg-white/[0.035] transition-colors cursor-pointer flex items-center justify-between gap-4"
                        >
                          <div className="min-w-0">
                            <div className="text-[10px] font-label-caps uppercase tracking-[0.22em] text-ember-gold/80">
                              Lesson {idx + 1} · {lesson.format === 'classic9' ? 'Classic 9×9' : 'Quick'}
                            </div>
                            <div className="mt-1 text-base sm:text-lg font-semibold text-pure-snow group-hover:text-ember-gold transition-colors">
                              {lesson.title}
                            </div>
                            <div className="mt-0.5 text-xs sm:text-sm text-slate-300/75">
                              {lesson.shortDesc}
                            </div>
                          </div>
                          <div className="shrink-0 text-xs font-label-caps uppercase tracking-[0.18em] font-semibold">
                            {completed ? (
                              <span className="inline-flex items-center gap-1.5 text-emerald-400">
                                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                                Done
                              </span>
                            ) : skipped ? (
                              <span className="text-on-surface-variant/70">Skipped</span>
                            ) : (
                              <span className="text-ember-gold group-hover:translate-x-0.5 inline-block transition-transform">
                                Start
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // SECTION: ACTIVE LESSON (mirrors live Game UI layout)
  const specialAction = {
    release: ['RELEASE', 'Release'],
    ascend: ['SACRIFICE', 'Sacrifice'],
    follow: ['CANCEL_HIT_AND_RUN', 'Stay']
  }[session.step.kind];
  const totalSteps = session.lesson.steps.length;
  const activeHint =
    session.hintLevel > 0 ? session.step.hints?.[Math.min(session.hintLevel - 1, session.step.hints.length - 1)] : null;
  const lessonIndex = TUTORIAL_LESSONS.findIndex((l) => l.id === session.lessonId);
  const nextLesson = lessonIndex >= 0 ? TUTORIAL_LESSONS[lessonIndex + 1] || null : null;
  const activeTurnTeam = session.gameState?.currentTurn || session.lesson.learnerSide;
  const turnText = `TURN ${session.gameState?.turnCount || 1}: ${activeTurnTeam === 'ash' ? 'ASH' : 'FROST'}`;
  const stepPct =
    session.status === 'lesson_complete'
      ? 100
      : Math.round(((session.stepIndex) / Math.max(1, totalSteps)) * 100);

  return (
    <div className="relative h-screen h-[100dvh] max-h-screen max-h-[100dvh] w-full bg-void-black text-on-surface flex flex-col overflow-hidden">
      <TutorialBackdrop />

      {/* Top Game-Style Bar */}
      <header className="relative z-10 w-full shrink-0 border-b border-outline/25 bg-void-black/65 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={returnToHub}
              className="inline-flex items-center gap-1.5 text-[11px] font-label-caps uppercase tracking-[0.18em] text-on-surface-variant hover:text-ember-gold cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Lessons</span>
            </button>
            <span className="h-3.5 w-px bg-outline/30" aria-hidden="true" />
            <span
              key={turnText}
              className={`tutorial-turn-pulse inline-flex items-center gap-1.5 text-[11px] font-label-caps uppercase tracking-[0.16em] ${activeTurnTeam === 'ash' ? 'text-magma-core' : 'text-ice-light'}`}
            >
              <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
              {turnText}
            </span>
            <span className="hidden sm:inline text-[11px] text-on-surface-variant/75">
              {session.lesson.title} · Step {Math.min(session.stepIndex + 1, totalSteps)}/{totalSteps}
            </span>
          </div>

          {session.status === 'active' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSession((prev) => requestHint(prev))}
                className="inline-flex items-center gap-1 rounded-full border border-ember-gold/35 bg-void-black/50 px-3 py-1 text-[10px] font-label-caps uppercase tracking-[0.14em] text-ember-gold hover:bg-ember-gold/15 cursor-pointer"
              >
                <Lightbulb className="h-3 w-3" aria-hidden="true" />
                Hint
              </button>
              <button
                type="button"
                onClick={() => {
                  clearPendingTimers();
                  setSession((prev) => restartLessonStep(prev));
                }}
                className="inline-flex items-center gap-1 rounded-full border border-outline/30 bg-void-black/50 px-3 py-1 text-[10px] font-label-caps uppercase tracking-[0.14em] text-on-surface-variant hover:text-pure-snow cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Restart
              </button>
              <button
                type="button"
                onClick={() => {
                  clearPendingTimers();
                  setSession((prev) => skipLesson(prev));
                  refreshProgress();
                }}
                className="inline-flex items-center gap-1 rounded-full border border-outline/30 bg-void-black/50 px-3 py-1 text-[10px] font-label-caps uppercase tracking-[0.14em] text-on-surface-variant hover:text-pure-snow cursor-pointer"
              >
                <SkipForward className="h-3 w-3" aria-hidden="true" />
                Skip
              </button>
            </div>
          )}
        </div>
        {/* Animated step progress rail */}
        <div className="h-[2px] w-full bg-white/5 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-ice-light via-ember-gold to-emerald-400 transition-[width] duration-500 ease-out"
            style={{ width: `${stepPct}%` }}
          />
        </div>
      </header>

      {/* Main Centered Playfield (kept visible after completion so player sees the result) */}
      <main
        key={`${session.lessonId}:${session.step.id}`}
        className={`relative z-10 flex-1 min-h-0 w-full flex flex-col items-center justify-center px-3 py-2 sm:py-3 ${
          isExiting ? 'tutorial-exit' : 'tutorial-enter'
        }`}
      >
        <div
          className={`tutorial-board-host relative aspect-square ${session.status === 'replying' ? 'tutorial-reply-pulse' : ''}`}
          style={{
            width: 'min(94vw, calc(100dvh - 205px), 650px)',
            maxWidth: '100%'
          }}
        >
          <Board
            gameState={boardState}
            myTeam={session.lesson.learnerSide}
            onCellClick={handleCellClick}
            onPieceClick={handlePieceClick}
            onBoardClick={handleCellClick}
          />
        </div>
      </main>

      {/* Bottom Game-Style Command Deck Strip (also shows in-place completion summary) */}
      <footer className="relative z-10 w-full shrink-0 border-t border-outline/25 bg-void-black/80 backdrop-blur-md px-3 sm:px-5 py-2.5 sm:py-3">
        {session.status === 'active' || session.status === 'replying' ? (
          <div
            key={`${session.step.id}:${session.status}:${session.feedback}:${session.attempts}`}
            className={`${session.attempts > 0 && session.feedback ? 'tutorial-feedback-nudge' : 'tutorial-deck-swap'} max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2`}
            role="status"
            aria-live="polite"
          >
            <div className="min-w-0">
              <div className="text-sm font-semibold text-pure-snow leading-snug">
                {session.step.kind === 'target' && session.cancelledAim ? 'Cast Frost Shower on the Ashblade.' : session.step.prompt}
              </div>
              <div className="text-xs sm:text-[13px] leading-snug mt-0.5">
                {session.feedback ? (
                  <span className="text-ember-gold font-medium">{session.feedback}</span>
                ) : !activeHint ? (
                  <span className="text-slate-300/85">{session.step.subtext}</span>
                ) : null}
                {activeHint && (
                  <span
                    key={`hint-${session.hintLevel}`}
                    className={`tutorial-hint-reveal inline-block text-sky-300 font-medium ${session.feedback ? 'ml-2' : ''}`}
                  >
                    Hint: {activeHint}
                  </span>
                )}
              </div>
            </div>

            {selectedPiece && (
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <div className="text-[11px] text-on-surface-variant">
                  <span className="font-semibold text-pure-snow mr-1.5">{selectedPiece.name}</span>
                  <span>{formatHp(selectedPiece.currentHp)}/{formatHp(selectedPiece.maxHp)} HP</span>
                  <span className="mx-1.5 opacity-40">·</span>
                  <span>{formatHp(selectedPiece.strength)} STR</span>
                  <span className="mx-1.5 opacity-40">·</span>
                  <span>{formatHp(selectedPiece.def)} DEF</span>
                </div>
                {specialAction && selectedPiece.id === session.step.requiredPieceId && (
                  <button type="button" className="rounded-full bg-ember-gold px-4 py-2 text-xs font-bold text-void-black cursor-pointer"
                    onClick={() => sendLessonAction(specialAction[0], { pieceId: selectedPiece.id })}>
                    {specialAction[1]}
                  </button>
                )}
                {session.gameState?.abilityContext ? (
                  <button
                    type="button"
                    onClick={handleCancelTargeting}
                    className="inline-flex items-center gap-1.5 rounded-full border border-outline/40 px-3.5 py-1.5 font-label-caps text-[10px] font-bold uppercase tracking-[0.14em] text-pure-snow hover:border-ember-gold cursor-pointer"
                  >
                    Cancel
                  </button>
                ) : (
                  selectedPiece.team === session.lesson.learnerSide &&
                  ['ability', 'target', 'free'].includes(session.step.kind) &&
                  selectedPiece.ability?.key
                ) && (
                  <button
                    type="button"
                    onClick={handleUseAbility}
                    disabled={(selectedPiece.ability.cooldown || 0) > 0}
                    className="inline-flex items-center gap-1.5 rounded-full bg-ember-gold px-3.5 py-1.5 font-label-caps text-[10px] font-bold uppercase tracking-[0.14em] text-void-black hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
                  >
                    <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                    {getAbilitySummary(selectedPiece.ability.key, selectedPiece.ability.name).name}
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3 tutorial-enter" role="status" aria-live="polite">
            <div className="min-w-0 flex items-start gap-2.5">
              <CheckCircle2
                className={`h-5 w-5 shrink-0 mt-0.5 ${session.status === 'lesson_complete' ? 'text-emerald-400 tutorial-check-pop' : 'text-on-surface-variant'}`}
                aria-hidden="true"
              />
              <div>
                <div className={`text-sm font-semibold leading-snug ${session.status === 'lesson_complete' ? 'text-emerald-300' : 'text-pure-snow'}`}>
                  {session.status === 'lesson_complete' ? 'Lesson Complete' : 'Lesson Skipped'}
                </div>
                <div className="text-[11px] sm:text-xs text-slate-200/85 leading-snug mt-0.5">
                  {session.lessonId === 'basics-read-attack' && attackPreviewInfo
                    ? `${attackPreviewInfo.compactLine} (${attackPreviewInfo.detailLine}).`
                    : getCompletionSummary(session.lessonId, session.status)}
                </div>
                {selectedPiece && (
                  <div className="text-[10px] text-on-surface-variant mt-1">
                    <span className="font-semibold text-pure-snow mr-1.5">{selectedPiece.name}</span>
                    <span>{formatHp(selectedPiece.currentHp)}/{formatHp(selectedPiece.maxHp)} HP</span>
                    <span className="mx-1.5 opacity-40">·</span>
                    <span>{formatHp(selectedPiece.strength)} STR</span>
                    <span className="mx-1.5 opacity-40">·</span>
                    <span>{formatHp(selectedPiece.def)} DEF</span>
                  </div>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => startLesson(session.lessonId)}
                className="rounded-full border border-outline/35 px-4 py-1.5 font-label-caps text-[10px] uppercase tracking-[0.16em] text-pure-snow hover:border-ember-gold cursor-pointer"
              >
                Try again
              </button>
              {nextLesson && (
                <button
                  type="button"
                  onClick={() => startLesson(nextLesson.id)}
                  className="rounded-full bg-ember-gold px-4 py-1.5 font-label-caps text-[10px] font-bold uppercase tracking-[0.16em] text-void-black hover:bg-amber-300 cursor-pointer"
                >
                  Next lesson
                </button>
              )}
              {(!nextLesson || ['basics-win', 'basics-practice'].includes(session.lesson.id)) && (
                <button
                  type="button"
                  onClick={() => startEasy(session.lesson.format)}
                  className="rounded-full bg-ember-gold px-4 py-1.5 font-label-caps text-[10px] font-bold uppercase tracking-[0.16em] text-void-black hover:bg-amber-300 cursor-pointer"
                >
                  {session.lesson.format === 'classic9' ? 'Play Classic vs Easy' : 'Play Quick vs Easy'}
                </button>
              )}
              <button
                type="button"
                onClick={returnToHub}
                className="rounded-full border border-outline/30 px-4 py-1.5 font-label-caps text-[10px] uppercase tracking-[0.16em] text-on-surface-variant hover:text-pure-snow cursor-pointer"
              >
                Lessons
              </button>
            </div>
          </div>
        )}
      </footer>
      {session.status === 'active' && session.gameState.pendingAscension && (
        <AscensionModal gameState={session.gameState} sendAction={sendLessonAction} />
      )}
    </div>
  );
}
