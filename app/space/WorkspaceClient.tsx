'use client';

import React, {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  useSyncExternalStore,
} from 'react';
import { flushSync } from 'react-dom';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { useClerk } from '@clerk/nextjs';
import { Goal, Milestone, TaskItem, FilterOptions, UserStats } from '@/types';
import {
  loadActiveGoalId,
  saveActiveGoalId,
  loadIsMuted,
  saveIsMuted,
  clearLocalSession,
} from '@/lib/storage';
import { type Origin, runThemeTransition } from '@/lib/themeTransition';
import { discardFocusForGoal, endFocus, reconcileFocusGoals } from '@/lib/focusSession';
import {
  getGoalsAction,
  getGoalAction,
  createGoalAction,
  updateGoalAction,
  deleteGoalAction,
  updateTaskAction,
  toggleTaskAction,
  updateUserStatsAction,
  addMilestoneAction,
  replaceSubtasksAction,
  updateMilestoneAction,
  updateMilestonePositionAction,
  addPhaseDependencyAction,
  removePhaseDependencyAction,
  deletePhaseAction,
} from '@/app/actions/goals';
import { calculateGoalProgress } from '@/lib/goalProgress';
import { buildWorkflowGraph } from '@/lib/workflowGraph';
import { effectiveDependencies, isProtected, wouldCycle } from '@/lib/phaseGraph';
import { soundFX } from '@/lib/soundFX';
import { Booting } from '@/components/Booting';
import { Dock } from '@/components/Dock';
import { GoalSidebar } from '@/components/GoalSidebar';
import { QuickFilterBar } from '@/components/QuickFilterBar';
import { RoadmapCanvas } from '@/components/workflow/RoadmapCanvas';
import type { Turn } from '@/components/workflow/TaskConversation';
import { counted } from '@/lib/intl';
import { breakDownTaskWithAIAction } from '@/app/actions/ai';
import { FocusPill } from '@/components/FocusPill';
import { Pencil } from 'lucide-react';

const PhaseInspector = dynamic(() => import('@/components/workflow/PhaseInspector').then((m) => m.PhaseInspector));
const EditGoalModal = dynamic(() => import('@/components/EditGoalModal').then((m) => m.EditGoalModal));
const EditTaskModal = dynamic(() => import('@/components/EditTaskModal').then((m) => m.EditTaskModal));
const FocusModeModal = dynamic(() => import('@/components/FocusModeModal').then((m) => m.FocusModeModal));
const StatsModal = dynamic(() => import('@/components/StatsModal').then((m) => m.StatsModal));
const CommandPalette = dynamic(() => import('@/components/CommandPalette').then((m) => m.CommandPalette));

const emptySubscribe = () => () => {};
/** The sheet's own width, matching `clamp(420px, 58vw, 1040px)` in the CSS. */
function sheetWidth(): number {
  if (typeof window === 'undefined') return 720;
  return Math.round(Math.min(Math.max(window.innerWidth * 0.58, 420), 1040));
}

/** The band the dock occupies, matching its CSS at both breakpoints. */
function dockBand(): number {
  if (typeof window === 'undefined') return 80;
  return window.innerWidth < 640 ? 68 : 80;
}


const STEP = { one: 'step', other: 'steps' };

export default function WorkspaceClient({ initialData }: {
  initialData: { goals: Goal[]; stats: UserStats; selectedGoalId: string | null };
}) {
  const router = useRouter();
  const { signOut } = useClerk();

  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [goals, setGoals] = useState<Goal[]>(initialData.goals);
  const [activeGoalId, setActiveGoalId] = useState<string | null>(() => {
    const saved = loadActiveGoalId();
    return saved && initialData.goals.some((goal) => goal.id === saved)
      ? saved : initialData.selectedGoalId ?? initialData.goals[0]?.id ?? null;
  });
  const [filters, setFilters] = useState<FilterOptions>({});
  const [userStats, setUserStats] = useState<UserStats>(initialData.stats);
  const lastSyncedStats = useRef(JSON.stringify(userStats));
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    const saved = loadActiveGoalId();
    return Boolean(saved && saved !== initialData.selectedGoalId &&
      initialData.goals.some((goal) => goal.id === saved));
  });
  const goalSwitchSequence = useRef(0);
  const restoreGoalRequest = useRef<Promise<Goal | null> | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(() => loadIsMuted());
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  });

  // UI modal states
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);
  const [isEditGoalModalOpen, setIsEditGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [isEditTaskModalOpen, setIsEditTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [isFocusModalOpen, setIsFocusModalOpen] = useState(false);
  const [hasOpenedFocus, setHasOpenedFocus] = useState(false);
  const [focusTask, setFocusTask] = useState<TaskItem | null>(null);
  // The complete goal list includes summaries of unloaded roadmaps. Do not
  // treat an unloaded task list as evidence that a focus task was deleted.
  useEffect(() => {
    reconcileFocusGoals(goals.map((goal) => goal.id));
  }, [goals]);
  const [isStatsModalOpen, setIsStatsModalOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);

  /* Canvas selection, stamped with the goal it belongs to.
     Carrying the goal id means switching roadmaps drops the selection by
     derivation rather than by an effect that fires a render too late — a phase
     id from the last roadmap names nothing in this one, and for one frame the
     panel would have shown it. */
  const [selection, setSelection] = useState<{
    goalId: string;
    phaseId: string;
    renaming: boolean;
    confirmingDelete: boolean;
  } | null>(null);
  const [canvasNotice, setCanvasNotice] = useState<string | null>(null);

  /* The agent conversation in the sheet. Session-scoped: what persists is the
     breakdown it produces, on the task and on the canvas. */
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [detailBusy, setDetailBusy] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // The server supplied the first roadmap. Restore a different local
  // selection only when needed, fetching just that goal's details.
  useEffect(() => {
    const savedId = loadActiveGoalId();
    const first = initialData.goals[0];
    if (!first) return;
    const serverSelectedId = initialData.selectedGoalId ?? first.id;
    if (!savedId || !initialData.goals.some((goal) => goal.id === savedId)) {
      saveActiveGoalId(serverSelectedId);
      return;
    }
    if (savedId === serverSelectedId) return;
    let alive = true;
    saveActiveGoalId(savedId);
    restoreGoalRequest.current ??= getGoalAction(savedId);
    restoreGoalRequest.current.then((detailed) => {
      if (alive && detailed) {
        setGoals((previous) => previous.map((goal) =>
          goal.id === savedId ? detailed : goal
        ));
      }
    }).catch((error) => {
      console.error('Failed to restore selected goal:', error);
    }).finally(() => {
      if (alive) setIsLoading(false);
    });
    return () => { alive = false; };
  }, [initialData.goals, initialData.selectedGoalId]);

  /* Persist only values that differ from the last server snapshot or write. */
  useEffect(() => {
    const serialized = JSON.stringify(userStats);
    if (serialized === lastSyncedStats.current) return;
    lastSyncedStats.current = serialized;
    updateUserStatsAction(userStats).then((saved) => {
      if (!saved && lastSyncedStats.current === serialized) {
        lastSyncedStats.current = '';
      }
    }).catch((err) => {
      if (lastSyncedStats.current === serialized) lastSyncedStats.current = '';
      console.error('Failed to update stats in database:', err);
    });
  }, [userStats]);

  // Sync client-side audio and theme listener
  useEffect(() => {
    soundFX.setMuted(isMuted);
    if (typeof window !== 'undefined') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      const handleChange = (e: MediaQueryListEvent) => setIsDarkMode(e.matches);
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }
  }, [isMuted]);

  /* The class on <html> is what the tokens read, so it follows the state — on
     mount as well as on change. Without the mount pass, a machine set to dark
     started on the light ground while the toolbar showed the sun. */
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkMode);
  }, [isDarkMode]);

  // Which sidebar the toggle is talking to
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  /* Creating a goal is a page now, not a modal — one question at a time needs
     room, a URL you can land on, and a back button that means something. */
  const openNewGoal = useCallback(() => {
    soundFX.playPop();
    router.push('/space/new');
  }, [router]);

  /* A real session end now that Clerk owns identity. The local preference
     clear rides along so the next person to open this browser does not inherit
     the last one's appearance, sound, and selected goal. Goals themselves are
     server-side and per-account, so they are not touched here. */
  const handleLogout = useCallback(async () => {
    endFocus();
    clearLocalSession();
    await signOut({ redirectUrl: '/sign-in' });
  }, [signOut]);

  /* One drawer at every width now. The rail used to be a real grid column from
     1024px up, which on this page meant it was laid out underneath a canvas
     pinned to `inset: 0` — pressing ⌘\\ on a desktop opened a sidebar nobody
     could see. A drawing surface wants a drawer over the sheet anyway. */
  const handleToggleSidebar = useCallback(() => {
    setIsSidebarOpen((prev) => !prev);
    soundFX.playClick();
  }, []);

  const handleCloseSidebar = useCallback(() => {
    setIsSidebarOpen(false);
    soundFX.playClick();
  }, []);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Cmd+K or Ctrl+K for Command Palette
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        soundFX.playClick();
        setIsCommandPaletteOpen((prev) => !prev);
      }
      // Cmd+N or Ctrl+N for New Goal
      if ((e.metaKey || e.ctrlKey) && e.key === 'n') {
        e.preventDefault();
        openNewGoal();
      }
      // Cmd+\ toggles the sidebar
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        handleToggleSidebar();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleToggleSidebar, openNewGoal]);

  // Active Goal object
  const activeGoal = useMemo(() => {
    if (!activeGoalId) return goals[0] || null;
    return goals.find((g) => g.id === activeGoalId) || goals[0] || null;
  }, [goals, activeGoalId]);

  /** The dependency graph the workflow page draws. One node is promoted to
      `current`; everything downstream of an unfinished phase is locked. */
  const workflowGraph = useMemo(
    () => buildWorkflowGraph(activeGoal, filters),
    [activeGoal, filters]
  );

  /* What to do next — read off the graph rather than computed a second time.
     This used to call its own engine, which scored the same roadmap against
     the same weights over a different candidate set, so the card the canvas
     badged `Now` and the action this opened were regularly not the same
     action. `promotable` descends to the micro-step when the task has been
     broken down, which is what the badge on the canvas now points at too. */
  const nextAction = workflowGraph.promoted?.promotable ?? null;

  // Progress metrics for active goal
  const goalProgress = useMemo(() => {
    return activeGoal ? calculateGoalProgress(activeGoal) : null;
  }, [activeGoal]);

  /* ---- canvas editing ------------------------------------------------- */

  const activeGoalKey = activeGoal?.id ?? null;
  const live = selection && selection.goalId === activeGoalKey ? selection : null;
  const selectedPhaseId = live?.phaseId ?? null;

  const selectedPhase = useMemo(
    () =>
      workflowGraph.phases.find((p) => p.milestone.id === selectedPhaseId) ??
      null,
    [workflowGraph, selectedPhaseId]
  );

  /** Select a phase, optionally opening straight into rename or delete. */
  const selectPhase = useCallback(
    (
      phaseId: string | null,
      mode?: { renaming?: boolean; confirmingDelete?: boolean }
    ) => {
      if (!phaseId || !activeGoalKey) {
        setSelection(null);
        setDetailTaskId(null);
        setTurns([]);
        setDetailError(null);
        return;
      }
      setSelection((prev) => {
        // A conversation belongs to one action inside one phase.
        if (prev?.phaseId !== phaseId) {
          setDetailTaskId(null);
          setTurns([]);
          setDetailError(null);
        }
        return {
          goalId: activeGoalKey,
          phaseId,
          renaming: Boolean(mode?.renaming),
          confirmingDelete: Boolean(mode?.confirmingDelete),
        };
      });
    },
    [activeGoalKey]
  );

  /* The inspector is a floating panel, so the canvas is told how much of its
     right edge is spoken for and frames the drawing into what is left. Below
     1024px the panel is a bottom sheet and takes no width at all. */
  /* What the floating chrome is occupying, so the canvas frames the drawing
     into what is actually visible.

     The dock is in here unconditionally — it sits on the drawing at all times,
     and without its band a fit parks the first phase underneath it. `window`
     is guarded rather than left to `selectedPhase` being null on the server:
     this hook runs before the loading early-return. */
  const canvasInset = useMemo(() => {
    const left = dockBand();
    if (!selectedPhase || typeof window === 'undefined') {
      return { left, right: 0, bottom: 0 };
    }
    return isDesktop
      ? { left, right: sheetWidth() + 32, bottom: 0 }
      : { left, right: 0, bottom: Math.round(window.innerHeight * 0.86) };
  }, [selectedPhase, isDesktop]);

  const say = useCallback((message: string) => {
    setCanvasNotice(message);
    window.setTimeout(
      () => setCanvasNotice((n) => (n === message ? null : n)),
      4000
    );
  }, []);

  /** Rewrite the active goal in place. Every canvas edit is optimistic. */
  const patchActiveGoal = useCallback(
    (fn: (goal: Goal) => Goal) => {
      if (!activeGoalKey) return;
      setGoals((prev) => prev.map((g) => (g.id === activeGoalKey ? fn(g) : g)));
    },
    [activeGoalKey]
  );

  const handleMovePhase = useCallback(
    (phaseId: string, x: number, y: number) => {
      patchActiveGoal((goal) => ({
        ...goal,
        milestones: goal.milestones.map((m) =>
          m.id === phaseId ? { ...m, canvasX: x, canvasY: y } : m
        ),
      }));
      // One write per gesture: the canvas calls this on drop, not on drag.
      updateMilestonePositionAction(phaseId, x, y).catch((err) =>
        console.error('Failed to save phase position:', err)
      );
    },
    [patchActiveGoal]
  );

  const handleConnectPhases = useCallback(
    async (fromId: string, toId: string) => {
      if (!activeGoal) return;
      const before = effectiveDependencies(activeGoal);
      if (before.some((d) => d.fromId === fromId && d.toId === toId)) return;
      if (wouldCycle(before, fromId, toId)) {
        say('That connection would loop the roadmap back on itself.');
        return;
      }

      patchActiveGoal((goal) => ({
        ...goal,
        dependencies: [...before, { fromId, toId }],
      }));
      soundFX.playClick();

      const result = await addPhaseDependencyAction(
        activeGoal.id,
        fromId,
        toId,
        before
      );
      if (!result.ok) {
        patchActiveGoal((goal) => ({ ...goal, dependencies: before }));
        say(result.reason ?? 'Could not save that connection.');
      }
    },
    [activeGoal, patchActiveGoal, say]
  );

  const handleDisconnectPhases = useCallback(
    async (fromId: string, toId: string) => {
      if (!activeGoal) return;
      const before = effectiveDependencies(activeGoal);

      // The canvas does not offer the cut on a generated link, so reaching
      // here means something else asked. Answer the same way the server would.
      if (isProtected(before, fromId, toId)) {
        say('That link is part of the generated roadmap and cannot be removed.');
        return;
      }

      patchActiveGoal((goal) => ({
        ...goal,
        dependencies: before.filter(
          (d) => !(d.fromId === fromId && d.toId === toId)
        ),
      }));
      soundFX.playClick();

      const result = await removePhaseDependencyAction(
        activeGoal.id,
        fromId,
        toId,
        before
      );
      if (!result.ok) {
        patchActiveGoal((goal) => ({ ...goal, dependencies: before }));
        say(result.reason ?? 'Could not remove that connection.');
      }
    },
    [activeGoal, patchActiveGoal, say]
  );

  /**
   * A phase made on the canvas, at the point the wire was dropped.
   *
   * It opens already selected and already renaming, because "New phase" is a
   * placeholder nobody wants to keep and the next thing anyone does is type
   * over it.
   */
  const handleCreatePhase = useCallback(
    async (at: { x: number; y: number }, fromId?: string) => {
      if (!activeGoal) return;
      const goalId = activeGoal.id;
      const before = effectiveDependencies(activeGoal);
      const id = `m-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 8)}`;
      const milestone: Milestone = {
        id,
        goalId,
        title: 'New phase',
        order:
          activeGoal.milestones.reduce((max, m) => Math.max(max, m.order), 0) + 1,
        isCompleted: false,
        tasks: [],
        canvasX: Math.round(at.x),
        canvasY: Math.round(at.y),
      };

      patchActiveGoal((goal) => ({
        ...goal,
        milestones: [...goal.milestones, milestone],
        dependencies: fromId ? [...before, { fromId, toId: id }] : before,
      }));
      selectPhase(id, { renaming: true });
      soundFX.playPop();

      const created = await addMilestoneAction(milestone);
      if (!created) {
        patchActiveGoal((goal) => ({
          ...goal,
          milestones: goal.milestones.filter((m) => m.id !== id),
          dependencies: before,
        }));
        selectPhase(null);
        say('Could not create that phase.');
        return;
      }

      // The wire waits for the phase to exist: the row it points at has to be
      // there before a foreign key can reference it.
      if (fromId) {
        const linked = await addPhaseDependencyAction(goalId, fromId, id, before);
        if (!linked.ok) say(linked.reason ?? 'The phase was made, but not connected.');
      }
    },
    [activeGoal, patchActiveGoal, say, selectPhase]
  );

  const handleRenamePhase = useCallback(
    (phaseId: string, title: string) => {
      patchActiveGoal((goal) => ({
        ...goal,
        milestones: goal.milestones.map((m) =>
          m.id === phaseId ? { ...m, title } : m
        ),
      }));
      updateMilestoneAction(phaseId, { title }).catch((err) =>
        console.error('Failed to rename phase:', err)
      );
    },
    [patchActiveGoal]
  );

  const handleDeletePhase = useCallback(
    async (phaseId: string) => {
      if (!activeGoal) return;
      const goalId = activeGoal.id;
      const before = effectiveDependencies(activeGoal);
      const snapshot = activeGoal.milestones;

      /* Bridge across the gap before closing it. A → B → C with B removed is
         A → C, not two halves of a plan with the second half wide open. */
      const upstream = before.filter((d) => d.toId === phaseId);
      const downstream = before.filter((d) => d.fromId === phaseId);
      const bridged = [
        ...before.filter((d) => d.fromId !== phaseId && d.toId !== phaseId),
        ...upstream.flatMap((from) =>
          downstream
            .filter((to) => to.toId !== from.fromId)
            .map((to) => ({
              fromId: from.fromId,
              toId: to.toId,
              generated: Boolean(from.generated && to.generated),
            }))
        ),
      ];

      patchActiveGoal((goal) => ({
        ...goal,
        milestones: goal.milestones.filter((m) => m.id !== phaseId),
        dependencies: bridged,
      }));
      selectPhase(null);

      const ok = await deletePhaseAction(goalId, phaseId, before);
      if (!ok) {
        patchActiveGoal((goal) => ({
          ...goal,
          milestones: snapshot,
          dependencies: before,
        }));
        say('Could not delete that phase.');
      }
    },
    [activeGoal, patchActiveGoal, say, selectPhase]
  );

  /* ---- detailing an action with the agent ---------------------------- */

  /** A new action clears the transcript: the conversation is about one task. */
  const handleDetailTaskChange = useCallback((taskId: string | null) => {
    setDetailTaskId(taskId);
    setTurns([]);
    setDetailError(null);
  }, []);

  /**
   * Ask the agent to break a task down, then keep the result.
   *
   * The previous steps go with the request, so a second instruction refines the
   * breakdown rather than producing an unrelated one. Replacing rather than
   * appending is deliberate: the conversation is iterating toward one set of
   * steps, and appending would leave the discarded attempt on the task and on
   * the canvas.
   */
  const handleAskAgent = useCallback(
    async (task: TaskItem, instruction: string) => {
      if (!activeGoal) return;
      const phase = workflowGraph.phases.find((p) =>
        (p.milestone.tasks || []).some((t) => t.id === task.id)
      );
      if (!phase) return;

      const turnId = `${Date.now().toString(36)}`;
      setTurns((prev) => [
        ...prev,
        { id: `${turnId}-you`, role: 'you', text: instruction },
      ]);
      setDetailBusy(true);
      setDetailError(null);

      const previous = (task.subtasks ?? []).map((sub) => sub.title);
      const replaced = task.subtasks ?? [];

      try {
        const steps = await breakDownTaskWithAIAction(
          task,
          activeGoal.title,
          phase.milestone.title,
          instruction,
          previous
        );

        if (!steps.length) {
          setDetailError('The agent came back with no steps. Try rephrasing.');
          return;
        }

        patchActiveGoal((goal) => ({
          ...goal,
          milestones: goal.milestones.map((m) => ({
            ...m,
            tasks: m.tasks.map((t) =>
              t.id === task.id ? { ...t, subtasks: steps } : t
            ),
          })),
        }));
        soundFX.playPop();

        const saved = await replaceSubtasksAction(
          task.id, replaced.map((old) => old.id), steps
        );
        if (!saved) throw new Error('Could not save the new breakdown');

        setTurns((prev) => [
          ...prev,
          {
            id: `${turnId}-agent`,
            role: 'agent',
            text: previous.length
              ? `Reworked into ${counted(steps.length, STEP)}.`
              : `Broke this into ${counted(steps.length, STEP)}.`,
            steps: steps.map((step) => step.title),
          },
        ]);
      } catch (err) {
        console.error('Failed to detail task with the agent:', err);
        setDetailError(
          'Could not reach the roadmap agent. Your steps are unchanged.'
        );
        patchActiveGoal((goal) => ({
          ...goal,
          milestones: goal.milestones.map((m) => ({
            ...m,
            tasks: m.tasks.map((t) =>
              t.id === task.id ? { ...t, subtasks: replaced } : t
            ),
          })),
        }));
      } finally {
        setDetailBusy(false);
      }
    },
    [activeGoal, workflowGraph, patchActiveGoal]
  );

  const handleOpenPhasePage = useCallback(
    (phaseId: string) => router.push(`/space/phase/${phaseId}`),
    [router]
  );


  // Select a Goal
  const handleSelectGoal = useCallback(async (goalId: string) => {
    const sequence = ++goalSwitchSequence.current;
    const chosen = goals.find((goal) => goal.id === goalId);
    if (!chosen) return;
    if (!chosen.progressSummary) {
      setActiveGoalId(goalId);
      saveActiveGoalId(goalId);
      setFilters({});
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const detailed = await getGoalAction(goalId);
      if (goalSwitchSequence.current !== sequence) return;
      if (!detailed) throw new Error('Selected goal could not be loaded');
      setGoals((previous) => previous.map((goal) =>
        goal.id === goalId ? detailed : goal
      ));
      setActiveGoalId(goalId);
      saveActiveGoalId(goalId);
      setFilters({});
    } catch (error) {
      console.error('Failed to load selected goal:', error);
      if (goalSwitchSequence.current === sequence) say('Could not load that goal. Please try again.');
    } finally {
      if (goalSwitchSequence.current === sequence) setIsLoading(false);
    }
  }, [goals, say]);

  // Update Goal
  const handleUpdateGoal = useCallback(async (goalId: string, updates: Partial<Goal>) => {
    setGoals((prev) =>
      prev.map((g) => {
        if (g.id === goalId) {
          return {
            ...g,
            ...updates,
            updatedAt: new Date().toISOString(),
          };
        }
        return g;
      })
    );

    try {
      await updateGoalAction(goalId, updates);
    } catch (err) {
      console.error('Failed to update goal in database:', err);
    }
  }, []);

  // Open Edit Goal Modal
  const handleOpenEditGoal = useCallback((goal: Goal) => {
    setEditingGoal(goal);
    setIsEditGoalModalOpen(true);
  }, []);

  // Delete Goal
  const handleDeleteGoal = useCallback(async (goalId: string) => {
    const selectionAtRequest = goalSwitchSequence.current;
    try {
      if (!await deleteGoalAction(goalId)) {
        say('Could not delete that roadmap. Please try again.');
        return;
      }
    } catch (err) {
      console.error('Failed to delete goal from database:', err);
      say('Could not delete that roadmap. Please try again.');
      return;
    }

    discardFocusForGoal(goalId);
    if (focusTask?.goalId === goalId) {
      setIsFocusModalOpen(false);
      setFocusTask(null);
      setHasOpenedFocus(false);
    }
    /* Worked out before the updater rather than inside it. Selecting the next
       goal and writing it to localStorage are both side effects, and an
       updater is called during render. */
    const remaining = goals.filter((g) => g.id !== goalId);
    setGoals((previous) => previous.filter((goal) => goal.id !== goalId));

    if (activeGoalId === goalId && goalSwitchSequence.current === selectionAtRequest) {
      const sequence = ++goalSwitchSequence.current;
      const nextId = remaining[0]?.id ?? null;
      setActiveGoalId(nextId);
      saveActiveGoalId(nextId);
      if (remaining[0]?.progressSummary && nextId) {
        setIsLoading(true);
        try {
          const detailed = await getGoalAction(nextId);
          if (goalSwitchSequence.current === sequence && detailed) {
            setGoals((previous) => previous.map((goal) =>
              goal.id === nextId ? detailed : goal
            ));
          } else if (goalSwitchSequence.current === sequence) {
            say('Could not load the next goal. Select it again to retry.');
          }
        } catch (error) {
          console.error('Failed to load next goal:', error);
          if (goalSwitchSequence.current === sequence) {
            say('Could not load the next goal. Select it again to retry.');
          }
        } finally {
          if (goalSwitchSequence.current === sequence) setIsLoading(false);
        }
      }
    }

  }, [goals, activeGoalId, focusTask, say]);

  // Add Milestone

  // Update Milestone

  // Delete Milestone

  // Add Task to Milestone

  // Update Task
  const handleUpdateTask = useCallback(async (taskId: string, updates: Partial<TaskItem>) => {
    if (!activeGoal) return;

    const updatedMilestones = activeGoal.milestones.map((m) => {
      const updatedTasks = m.tasks.map((t) => {
        if (t.id === taskId) {
          return { ...t, ...updates };
        }
        if (t.subtasks) {
          const updatedSubtasks = t.subtasks.map((sub) => {
            if (sub.id === taskId) {
              return { ...sub, ...updates };
            }
            return sub;
          });
          return { ...t, subtasks: updatedSubtasks };
        }
        return t;
      });
      return { ...m, tasks: updatedTasks };
    });

    const updatedGoal: Goal = {
      ...activeGoal,
      milestones: updatedMilestones,
      updatedAt: new Date().toISOString(),
    };

    setGoals((prev) => prev.map((g) => (g.id === updatedGoal.id ? updatedGoal : g)));

    try {
      await updateTaskAction(taskId, updates);
    } catch (err) {
      console.error('Failed to update task in database:', err);
    }
  }, [activeGoal]);

  // Open Edit Task Modal

  // Delete Task

  // Add Subtask

  // Delete Subtask

  // Toggle or Complete Task with accurate streak calculation
  const handleToggleTask = useCallback(async (taskId: string) => {
    if (!activeGoal) return;

    let justCompleted = false;
    let nextState = false;
    const completedAt = new Date().toISOString();

    const updatedMilestones = activeGoal.milestones.map((milestone) => {
      const updatedTasks = milestone.tasks.map((task) => {
        if (task.id === taskId) {
          nextState = !task.isCompleted;
          if (nextState) justCompleted = true;
          return {
            ...task,
            isCompleted: nextState,
            completedAt: nextState ? completedAt : undefined,
          };
        }
        // Check subtasks
        if (task.subtasks) {
          const updatedSubtasks = task.subtasks.map((sub) => {
            if (sub.id === taskId) {
              nextState = !sub.isCompleted;
              if (nextState) justCompleted = true;
              return {
                ...sub,
                isCompleted: nextState,
                completedAt: nextState ? completedAt : undefined,
              };
            }
            return sub;
          });
          return { ...task, subtasks: updatedSubtasks };
        }
        return task;
      });

      return { ...milestone, tasks: updatedTasks };
    });

    const updatedGoal = { ...activeGoal, milestones: updatedMilestones, updatedAt: new Date().toISOString() };

    setGoals((prev) => prev.map((g) => (g.id === updatedGoal.id ? updatedGoal : g)));

    // Update in database
    toggleTaskAction(taskId, nextState, completedAt).catch((err) =>
      console.error('Failed to toggle task in database:', err)
    );

    if (justCompleted) {
      const today = new Date().toISOString().split('T')[0];
      /* Pure. React runs a state updater during render — twice in development —
         so a server action fired in here dispatched a router update in the
         middle of rendering this component. Persisting happens in one effect
         below, which is also the only place that needs to know how. */
      setUserStats((prev) => {
        let newStreak = prev.streakDays;
        if (!prev.lastActiveDate) {
          newStreak = 1;
        } else if (prev.lastActiveDate === today) {
          newStreak = Math.max(1, prev.streakDays);
        } else {
          const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
          if (prev.lastActiveDate === yesterday) {
            newStreak = prev.streakDays + 1;
          } else {
            newStreak = 1;
          }
        }
        return {
          ...prev,
          completedTasksCount: prev.completedTasksCount + 1,
          streakDays: newStreak,
          lastActiveDate: today,
        };
      });
    }
  }, [activeGoal]);

  // Complete task with focus minutes from Focus Mode
  const handleCompleteTaskFromFocus = useCallback(async (taskId: string, focusMinutesSpent: number) => {
    handleToggleTask(taskId);
    setUserStats((prev) => ({
      ...prev,
      totalFocusMinutes: prev.totalFocusMinutes + focusMinutesSpent,
    }));
  }, [handleToggleTask]);

  // Breakdown Task into 3 atomic micro-steps using AI Agent

  // Toggle Mute Audio
  /* The next value is computed here rather than inside the updater: muting the
     audio engine and writing localStorage are side effects, and an updater is
     called during render. */
  const handleToggleMute = useCallback(() => {
    const next = !soundFX.getMuted();
    soundFX.setMuted(next);
    saveIsMuted(next);
    setIsMuted(next);
  }, []);

  // Toggle Dark Mode — swept out of whichever control was pressed. The class
  // and the React state are both set inside the transition callback so the
  // browser's picture of the new appearance is complete before it is revealed.
  const handleToggleDarkMode = useCallback((origin?: Origin | null) => {
    const next = !document.documentElement.classList.contains('dark');
    runThemeTransition(origin ?? null, () => {
      document.documentElement.classList.toggle('dark', next);
      flushSync(() => setIsDarkMode(next));
    });
  }, []);

  // Export & Import
  const handleExportData = async () => {
    const exportGoals = await getGoalsAction();
    const exportPayload = {
      version: '2.0',
      database: 'neon',
      exportedAt: new Date().toISOString(),
      goals: exportGoals,
      stats: userStats,
    };
    const jsonStr = JSON.stringify(exportPayload, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `whatodonext-backup-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    soundFX.playPop();
  };

  const handleImportData = async (jsonStr: string) => {
    try {
      const data = JSON.parse(jsonStr);
      if (data && Array.isArray(data.goals)) {
        setGoals(data.goals);
        if (data.goals.length > 0) {
          setActiveGoalId(data.goals[0].id);
          saveActiveGoalId(data.goals[0].id);
        }
        if (data.stats) {
          // The persistence effect writes this; no explicit call needed.
          setUserStats(data.stats);
        }
        for (const g of data.goals) {
          await createGoalAction(g);
        }
        alert('Data imported and synced to database successfully!');
      } else {
        alert('Invalid JSON file format.');
      }
    } catch {
      alert('Failed to parse backup JSON.');
    }
  };

  // Launch Focus mode for specific or next task
  const handleOpenFocus = (taskToFocus?: TaskItem) => {
    const target = taskToFocus || nextAction;
    if (target) {
      setFocusTask(target);
      setHasOpenedFocus(true);
      setIsFocusModalOpen(true);
    }
  };

  if (!isHydrated || isLoading) {
    return <Booting />;
  }

  return (
    <div className="app-shell space-shell">
      <GoalSidebar
        isOpen={isSidebarOpen}
        variant="overlay"
        onClose={handleCloseSidebar}
        goals={goals}
        activeGoalId={activeGoal?.id ?? null}
        onSelectGoal={handleSelectGoal}
        onEditGoal={handleOpenEditGoal}
        onDeleteGoal={handleDeleteGoal}
        onOpenPromptModal={() => {
          setIsSidebarOpen(false);
          openNewGoal();
        }}
        onExportData={handleExportData}
        onImportData={handleImportData}
        onLogout={handleLogout}
      />

      {/* The column beside the sidebar. */}
      <div className="app-column">
        <Dock
          onOpenPromptModal={openNewGoal}
          onOpenStatsModal={() => setIsStatsModalOpen(true)}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          onToggleSidebar={handleToggleSidebar}
          isSidebarVisible={isSidebarOpen}
          isMuted={isMuted}
          onToggleMute={handleToggleMute}
          isDarkMode={isDarkMode}
          onToggleDarkMode={handleToggleDarkMode}
          streakDays={userStats.streakDays}
        />

        {activeGoal ? (
          /* The canvas is the page. Title, progress and constraints float on
             top of it as islands, the way a drawing tool captions a sheet —
             nothing is stacked below, so the drawing owns the viewport. */
          <div
            className="space-canvas"
            data-inspector={selectedPhase ? 'open' : 'closed'}
          >
            <RoadmapCanvas
              graph={workflowGraph}
              selectedPhaseId={selectedPhaseId}
              onSelectPhase={(id) => selectPhase(id)}
              onMovePhase={handleMovePhase}
              onConnectPhases={handleConnectPhases}
              onDisconnectPhases={handleDisconnectPhases}
              onCreatePhase={handleCreatePhase}
              onDeletePhase={(id) => selectPhase(id, { confirmingDelete: true })}
              onRenamePhase={(id) => selectPhase(id, { renaming: true })}
              onOpenPhase={handleOpenPhasePage}
              inset={canvasInset}
              notice={canvasNotice}
              onNotice={say}
              fullBleed
              caption={
                <div className="rc-caption">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="rc-caption-title truncate">{activeGoal.title}</span>
                    <button
                      type="button"
                      onClick={() => handleOpenEditGoal(activeGoal)}
                      className="btn-icon h-6 w-6 shrink-0 opacity-60 hover:opacity-100"
                      title="Edit goal title & settings"
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                      <span className="sr-only">Edit goal</span>
                    </button>
                  </div>
                  {goalProgress && (
                    <p className="rc-caption-sub">
                      {goalProgress.completedTasks} of {goalProgress.totalTasks} done ·{' '}
                      {goalProgress.percentage}%
                    </p>
                  )}
                </div>
              }
              constraints={
                <QuickFilterBar
                  filters={filters}
                  onChangeFilters={setFilters}
                  route={workflowGraph.route}
                />
              }
            />

            {selectedPhase && <PhaseInspector
              phase={selectedPhase}
              graph={workflowGraph}
              onClose={() => selectPhase(null)}
              onToggleTask={handleToggleTask}
              onEditTask={(task) => {
                setEditingTask(task);
                setIsEditTaskModalOpen(true);
              }}
              onOpenPhase={handleOpenPhasePage}
              onDeletePhase={handleDeletePhase}
              onRenamePhase={handleRenamePhase}
              renaming={Boolean(live?.renaming)}
              onRenamingChange={(on) =>
                setSelection((prev) => (prev ? { ...prev, renaming: on } : prev))
              }
              confirmingDelete={Boolean(live?.confirmingDelete)}
              onConfirmingDeleteChange={(on) =>
                setSelection((prev) =>
                  prev ? { ...prev, confirmingDelete: on } : prev
                )
              }
              detailTaskId={detailTaskId}
              onDetailTaskChange={handleDetailTaskChange}
              turns={turns}
              detailBusy={detailBusy}
              detailError={detailError}
              onAskAgent={handleAskAgent}
            />}
          </div>
        ) : (
          <main className="dock-inset flex-1 px-[var(--gutter)] pb-24 pt-12">
            {/* First run: no goal yet, so there is no canvas to draw. */}
            <div className="py-16 sm:py-24">
              <h1 className="type-display animate-settle mb-7">
                What do you want to get done?
              </h1>
              <p className="type-read t-secondary animate-fade-in mb-9">
                Describe a goal in a sentence or build it from scratch. It gets broken into milestones and
                actions, and from then on this page shows you exactly one of them
                at a time.
              </p>
              <div
                className="animate-fade-in flex flex-wrap items-center gap-3"
                style={{ animationDelay: '120ms' }}
              >
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={openNewGoal}
                >
                  Add your first goal
                </button>
                <p className="type-label">
                  or press <span className="kbd">⌘</span>{' '}
                  <span className="kbd">N</span>
                </p>
              </div>
            </div>
          </main>
        )}
      </div>

      {/* Modals & Overlays */}
      {isEditGoalModalOpen && <EditGoalModal
        isOpen={isEditGoalModalOpen}
        onClose={() => {
          setIsEditGoalModalOpen(false);
          setEditingGoal(null);
        }}
        goal={editingGoal}
        onUpdateGoal={handleUpdateGoal}
      />}

      {isEditTaskModalOpen && <EditTaskModal
        isOpen={isEditTaskModalOpen}
        onClose={() => {
          setIsEditTaskModalOpen(false);
          setEditingTask(null);
        }}
        task={editingTask}
        onUpdateTask={handleUpdateTask}
      />}

      <FocusPill
        hidden={isFocusModalOpen}
        onOpen={async (taskId) => {
          const all = goals.flatMap((g) =>
            g.milestones.flatMap((m) => [
              ...m.tasks,
              ...m.tasks.flatMap((t) => t.subtasks ?? []),
            ])
          );
          let found = all.find((t) => t.id === taskId);
          if (!found) {
            const fullGoals = await getGoalsAction();
            found = fullGoals.flatMap((g) => g.milestones.flatMap((m) => [
              ...m.tasks,
              ...m.tasks.flatMap((t) => t.subtasks ?? []),
            ])).find((t) => t.id === taskId);
          }
          if (found) {
            setFocusTask(found);
            setHasOpenedFocus(true);
            setIsFocusModalOpen(true);
          }
        }}
      />

      {/* Not keyed on the promoted task any more. That key changed whenever
          anything was completed, remounting the window mid-session — harmless
          once the clock moved out of it, and misleading to leave in place. */}
      {(isFocusModalOpen || hasOpenedFocus) && <FocusModeModal
        isOpen={isFocusModalOpen}
        onClose={() => setIsFocusModalOpen(false)}
        task={focusTask || nextAction}
        goal={activeGoal}
        onCompleteTask={handleCompleteTaskFromFocus}
      />}

      {isStatsModalOpen && <StatsModal
        isOpen={isStatsModalOpen}
        onClose={() => setIsStatsModalOpen(false)}
        stats={userStats}
        goals={goals}
      />}

      {isCommandPaletteOpen && <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        goals={goals}
        onSelectGoal={handleSelectGoal}
        onOpenPromptModal={openNewGoal}
        onOpenFocusModal={() => handleOpenFocus()}
        onOpenStatsModal={() => setIsStatsModalOpen(true)}
        onToggleDarkMode={handleToggleDarkMode}
        isDarkMode={isDarkMode}
        onToggleMute={handleToggleMute}
        isMuted={isMuted}
        onExportData={handleExportData}
        onFilterTime={(minutes) => setFilters((prev) => ({ ...prev, maxMinutes: minutes }))}
        onFilterEnergy={(energy) => setFilters((prev) => ({ ...prev, energyLevel: energy }))}
      />}
    </div>
  );
}
