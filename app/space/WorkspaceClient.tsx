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
import { useRouter, useSearchParams } from 'next/navigation';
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
  updateMilestoneAction,
  addPhaseDependencyAction,
  removePhaseDependencyAction,
  deletePhaseAction,
} from '@/app/actions/goals';
import { calculateGoalProgress } from '@/lib/goalProgress';
import { buildWorkflowGraph } from '@/lib/workflowGraph';
import type { Level as CanvasLevel } from '@/lib/canvasTree';
import { useShortcuts } from '@/lib/useKeymap';
import {
  effectiveDependencies,
  isProtected,
  wouldCycle,
} from '@/lib/phaseGraph';
import { soundFX } from '@/lib/soundFX';
import { Booting } from '@/components/Booting';
import { Dock } from '@/components/Dock';
import { GoalSidebar } from '@/components/GoalSidebar';
import { RoadmapCanvas } from '@/components/workflow/RoadmapCanvas';
import { FocusPill } from '@/components/FocusPill';
import { Pencil } from 'lucide-react';

const MilestoneView = dynamic(() => import('@/components/workflow/MilestoneView').then((m) => m.MilestoneView));
const EditGoalModal = dynamic(() => import('@/components/EditGoalModal').then((m) => m.EditGoalModal));
const EditTaskModal = dynamic(() => import('@/components/EditTaskModal').then((m) => m.EditTaskModal));
const FocusModeModal = dynamic(() => import('@/components/FocusModeModal').then((m) => m.FocusModeModal));
const CommandPalette = dynamic(() => import('@/components/CommandPalette').then((m) => m.CommandPalette));

const emptySubscribe = () => () => {};
/** The band the dock occupies, matching its CSS at both breakpoints. */
function dockBand(): number {
  if (typeof window === 'undefined') return 80;
  return window.innerWidth < 640 ? 68 : 80;
}

export default function WorkspaceClient({ initialData, openedOnMilestone = false }: {
  initialData: { goals: Goal[]; stats: UserStats; selectedGoalId: string | null };
  /** The page was opened on a milestone, so the server picked the goal that holds it. */
  openedOnMilestone?: boolean;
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
    if (openedOnMilestone && initialData.selectedGoalId) return initialData.selectedGoalId;
    const saved = loadActiveGoalId();
    return saved && initialData.goals.some((goal) => goal.id === saved)
      ? saved : initialData.selectedGoalId ?? initialData.goals[0]?.id ?? null;
  });
  const [filters, setFilters] = useState<FilterOptions>({});
  const [userStats, setUserStats] = useState<UserStats>(initialData.stats);
  const lastSyncedStats = useRef(JSON.stringify(userStats));
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    if (openedOnMilestone && initialData.selectedGoalId) return false;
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
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);

  /* Canvas selection, stamped with the goal it belongs to.
     Carrying the goal id means switching roadmaps drops the selection by
     derivation rather than by an effect that fires a render too late — a phase
     id from the last roadmap names nothing in this one, and for one frame the
     panel would have shown it. */
  const [selection, setSelection] = useState<{ goalId: string; phaseId: string } | null>(null);
  /* A milestone just added, named on the canvas card itself. */
  const [renameRequest, setRenameRequest] = useState<string | null>(null);
  const [canvasNotice, setCanvasNotice] = useState<string | null>(null);

  // The server supplied the first roadmap. Restore a different local
  // selection only when needed, fetching just that goal's details.
  useEffect(() => {
    const savedId = loadActiveGoalId();
    const first = initialData.goals[0];
    if (!first) return;
    const serverSelectedId = initialData.selectedGoalId ?? first.id;
    if (openedOnMilestone || !savedId || !initialData.goals.some((goal) => goal.id === savedId)) {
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
  }, [initialData.goals, initialData.selectedGoalId, openedOnMilestone]);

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

  /** Select a node on the canvas: a milestone, a task or a step. */
  const selectPhase = useCallback(
    (phaseId: string | null) => {
      setSelection(phaseId && activeGoalKey ? { goalId: activeGoalKey, phaseId } : null);
    },
    [activeGoalKey]
  );

  /* The milestone open in the focus view, and how far into it: `phase` is the
     phase open (a task, in the data), `task` the task centred on its track
     (one of its steps), and `zen=1` that task lifted out into zen. All of it lives in the URL rather than in state, so a reload comes
     back to the same place and the old `/space/phase/<id>` links have somewhere
     to land. Opening pushes one history entry; moving between levels inside
     replaces it, so Back always means "back to the roadmap". */
  const searchParams = useSearchParams();
  const openMilestoneId = searchParams.get('milestone');
  const openPartId = searchParams.get('phase');
  const openLeafId = searchParams.get('task');
  const openZen = searchParams.get('zen') === '1';
  const openPhase = useMemo(
    () => workflowGraph.phases.find((p) => p.milestone.id === openMilestoneId) ?? null,
    [workflowGraph, openMilestoneId]
  );
  /* Whether the entry we would go back to is the canvas we pushed from. A view
     reached by reload or by link has nothing behind it to go back to. */
  const pushedView = useRef(false);

  const openMilestone = useCallback(
    (phaseId: string) => {
      const url = `/space?milestone=${encodeURIComponent(phaseId)}`;
      // Moving from one milestone to the next is still one visit to the view.
      if (openMilestoneId) {
        window.history.replaceState(null, '', url);
      } else {
        window.history.pushState(null, '', url);
        pushedView.current = true;
      }
    },
    [openMilestoneId]
  );

  const navigateMilestone = useCallback(
    (to: { part: string | null; leaf: string | null; zen?: boolean }) => {
      if (!openMilestoneId) return;
      const query = new URLSearchParams({ milestone: openMilestoneId });
      if (to.part) query.set('phase', to.part);
      if (to.part && to.leaf) query.set('task', to.leaf);
      if (to.part && to.leaf && to.zen) query.set('zen', '1');
      window.history.replaceState(null, '', `/space?${query.toString()}`);
    },
    [openMilestoneId]
  );

  const closeMilestone = useCallback(() => {
    if (pushedView.current) {
      pushedView.current = false;
      window.history.back();
    } else {
      window.history.replaceState(null, '', '/space');
    }
  }, []);

  /* What the chrome is occupying, so the canvas frames the drawing into what
     is actually visible: the dock, which sits on the drawing at all times —
     without its band a fit parks the first milestone underneath it. */
  const canvasInset = useMemo(() => ({ left: dockBand(), right: 0, bottom: 0 }), []);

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
   * A milestone made on the canvas.
   *
   * No coordinates any more: the tree lays itself out, so a new milestone joins
   * the end of the roadmap rather than landing wherever a pointer was. It opens
   * already selected and already renaming, because "New milestone" is a
   * placeholder nobody wants to keep and the next thing anyone does is type
   * over it.
   */
  const handleCreatePhase = useCallback(
    async (fromId?: string) => {
      if (!activeGoal) return;
      const goalId = activeGoal.id;
      const before = effectiveDependencies(activeGoal);
      const id = `m-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 8)}`;
      const milestone: Milestone = {
        id,
        goalId,
        title: 'New milestone',
        order:
          activeGoal.milestones.reduce((max, m) => Math.max(max, m.order), 0) + 1,
        isCompleted: false,
        tasks: [],
      };

      patchActiveGoal((goal) => ({
        ...goal,
        milestones: [...goal.milestones, milestone],
        dependencies: fromId ? [...before, { fromId, toId: id }] : before,
      }));
      selectPhase(id);
      setRenameRequest(id);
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

  /**
   * Rename anything, from the node itself.
   *
   * One entry point for every level of the tree: the card being edited knows
   * which kind it is and the store does the dispatch. Optimistic, then
   * persisted — a rename that waits for a round trip before the letters
   * appear is a text field that stutters. The root is the goal, renamed from
   * the caption's edit button rather than on the canvas.
   */
  const handleRenameNode = useCallback(
    (kind: CanvasLevel, id: string, title: string) => {
      if (kind === 'roadmap') return;
      if (kind === 'milestone') {
        handleRenamePhase(id, title);
        return;
      }
      // A task and a micro-step are the same row in the same table.
      patchActiveGoal((goal) => ({
        ...goal,
        milestones: goal.milestones.map((m) => ({
          ...m,
          tasks: (m.tasks ?? []).map((t) =>
            t.id === id
              ? { ...t, title }
              : {
                  ...t,
                  subtasks: t.subtasks?.map((sub) =>
                    sub.id === id ? { ...sub, title } : sub
                  ),
                }
          ),
        })),
      }));
      updateTaskAction(id, { title }).catch((err) =>
        console.error('Failed to rename task:', err)
      );
    },
    [handleRenamePhase, patchActiveGoal]
  );

  /**
   * Siblings, reordered.
   *
   * Sent as the whole new order under one parent rather than a moved id and
   * an index: the canvas already knows the final arrangement, and renumbering
   * from it is one pass that cannot disagree with what was on screen.
   */
  const handleReorderNodes = useCallback(
    (kind: CanvasLevel, parentId: string | undefined, ids: string[]) => {
      const rank = new Map(ids.map((id, i) => [id, i] as const));

      if (kind === 'milestone') {
        patchActiveGoal((goal) => ({
          ...goal,
          milestones: goal.milestones
            .map((m) => (rank.has(m.id) ? { ...m, order: rank.get(m.id)! } : m))
            .sort((a, b) => a.order - b.order),
        }));
        ids.forEach((id, i) =>
          updateMilestoneAction(id, { order: i }).catch((err) =>
            console.error('Failed to reorder milestone:', err)
          )
        );
        return;
      }

      const renumber = (list: TaskItem[]): TaskItem[] =>
        list
          .map((t) => (rank.has(t.id) ? { ...t, order: rank.get(t.id)! } : t))
          .sort((a, b) => a.order - b.order);

      patchActiveGoal((goal) => ({
        ...goal,
        milestones: goal.milestones.map((m) =>
          kind === 'task' && m.id === parentId
            ? { ...m, tasks: renumber(m.tasks ?? []) }
            : {
                ...m,
                tasks: (m.tasks ?? []).map((t) =>
                  kind === 'step' && t.id === parentId
                    ? { ...t, subtasks: renumber(t.subtasks ?? []) }
                    : t
                ),
              }
        ),
      }));
      ids.forEach((id, i) =>
        updateTaskAction(id, { order: i }).catch((err) =>
          console.error('Failed to reorder task:', err)
        )
      );
    },
    [patchActiveGoal]
  );

  /** Add a milestone — gated after `afterId` when it came from one. */
  const handleCreateNode = useCallback(
    (kind: CanvasLevel, afterId: string | undefined) => {
      if (kind === 'milestone') {
        void handleCreatePhase(afterId);
        return;
      }
      say(`Adding a ${kind} here is not wired up yet.`);
    },
    [handleCreatePhase, say]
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

  const handleDeleteNode = useCallback(
    (kind: CanvasLevel, id: string) => {
      // The canvas menu has already asked; deleting is confirmed there.
      if (kind === 'milestone') return void handleDeletePhase(id);
      say(`Deleting a ${kind} from the canvas is not wired up yet.`);
    },
    [handleDeletePhase, say]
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

  /* Count finished work and carry the streak. Pure: React runs a state
     updater during render — twice in development — so a server action fired
     in here dispatched a router update in the middle of rendering this
     component. Persisting happens in one effect above, which is also the only
     place that needs to know how. */
  const creditCompletions = useCallback((count: number) => {
    const today = new Date().toISOString().split('T')[0];
    setUserStats((prev) => {
      let newStreak = prev.streakDays;
      if (!prev.lastActiveDate) {
        newStreak = 1;
      } else if (prev.lastActiveDate === today) {
        newStreak = Math.max(1, prev.streakDays);
      } else {
        const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
        newStreak = prev.lastActiveDate === yesterday ? prev.streakDays + 1 : 1;
      }
      return {
        ...prev,
        completedTasksCount: prev.completedTasksCount + count,
        streakDays: newStreak,
        lastActiveDate: today,
      };
    });
  }, []);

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

    if (justCompleted) creditCompletions(1);
  }, [activeGoal, creditCompletions]);

  /**
   * Set several tasks done or not done in one write.
   *
   * The milestone view finishes a task's last step and the task with it. Two calls
   * to the toggle above would each rebuild the goal from the same snapshot and
   * the second would undo the first, so this one is a functional update over
   * an explicit state rather than a flip.
   */
  const handleSetDone = useCallback(
    (ids: string[], done: boolean) => {
      if (!ids.length) return;
      const set = new Set(ids);
      const completedAt = done ? new Date().toISOString() : undefined;
      const mark = (t: TaskItem): TaskItem =>
        set.has(t.id) ? { ...t, isCompleted: done, completedAt } : t;
      patchActiveGoal((goal) => ({
        ...goal,
        updatedAt: new Date().toISOString(),
        milestones: goal.milestones.map((m) => ({
          ...m,
          tasks: m.tasks.map((t) => mark({ ...t, subtasks: t.subtasks?.map(mark) })),
        })),
      }));
      for (const id of ids) {
        toggleTaskAction(id, done, completedAt).catch((err) =>
          console.error('Failed to save completion:', err)
        );
      }
      if (done) creditCompletions(ids.length);
    },
    [patchActiveGoal, creditCompletions]
  );

  const handleBankFocus = useCallback((minutes: number) => {
    setUserStats((prev) => ({
      ...prev,
      totalFocusMinutes: prev.totalFocusMinutes + minutes,
    }));
  }, []);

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

  /* Everything the window answers to, bound by name rather than by key.

     The canvas owns the rest — fit, zoom, fold, branch — because those need a
     viewport and a selection that only exist inside it. Both sets read the
     same map, so the settings page is the single place either of them
     changes.

     A modal takes the whole set out of play: every one of them has its own
     Escape and its own focus trap, and a shortcut that switched goals behind
     an open dialog would leave it editing something that is no longer there. */
  const goalOrder = useMemo(() => goals.map((g) => g.id), [goals]);
  const stepGoal = useCallback(
    (delta: number) => {
      if (goalOrder.length < 2 || !activeGoal) return;
      const at = goalOrder.indexOf(activeGoal.id);
      const next = goalOrder[(at + delta + goalOrder.length) % goalOrder.length];
      if (next && next !== activeGoal.id) handleSelectGoal(next);
    },
    [activeGoal, goalOrder, handleSelectGoal]
  );

  useShortcuts(
    {
      palette: () => {
        soundFX.playClick();
        setIsCommandPaletteOpen((prev) => !prev);
      },
      newGoal: () => openNewGoal(),
      settings: () => router.push('/space/settings'),
      toggleSidebar: () => handleToggleSidebar(),
      nextGoal: () => stepGoal(1),
      prevGoal: () => stepGoal(-1),
      startFocus: () => handleOpenFocus(),
      clearFilters: () => setFilters({}),
      toggleTheme: () => handleToggleDarkMode(null),
      toggleMute: () => handleToggleMute(),
    },
    {
      /* The milestone view owns the keyboard while it is open: Esc steps up
         a level, Space runs the zen timer, arrows move between tasks. */
      enabled:
        !isCommandPaletteOpen &&
        !isFocusModalOpen &&
        !isEditGoalModalOpen &&
        !editingTask &&
        !openPhase,
    }
  );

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
      <div className="app-column" inert={Boolean(openPhase)}>
        <Dock
          onOpenPromptModal={openNewGoal}
          onOpenSettings={() => router.push('/space/settings')}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          onToggleSidebar={handleToggleSidebar}
          isSidebarVisible={isSidebarOpen}
          isMuted={isMuted}
          onToggleMute={handleToggleMute}
          isDarkMode={isDarkMode}
          onToggleDarkMode={handleToggleDarkMode}
        />

        {activeGoal ? (
          /* The canvas is the page. Title, progress and constraints float on
             top of it as islands, the way a drawing tool captions a sheet —
             nothing is stacked below, so the drawing owns the viewport. */
          <div className="space-canvas">
            <RoadmapCanvas
              focusBlur
              suspended={Boolean(openPhase)}
              renameRequest={renameRequest}
              goal={activeGoal}
              graph={workflowGraph}
              selectedPhaseId={selectedPhaseId}
              onSelectPhase={(id: string | null) => {
                selectPhase(id);
                // A milestone opens; a task or a step is only selected.
                if (id && workflowGraph.phases.some((p) => p.milestone.id === id)) {
                  openMilestone(id);
                }
              }}
              onConnectPhases={handleConnectPhases}
              onDisconnectPhases={handleDisconnectPhases}
              onRenameNode={handleRenameNode}
              onReorderNodes={handleReorderNodes}
              onCreateNode={handleCreateNode}
              onDeleteNode={handleDeleteNode}
              onOpenPhase={openMilestone}
              inset={canvasInset}
              notice={canvasNotice}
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
            />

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

      {/* Outside the column, which goes inert behind it. Keyed on the
          milestone so moving to the next one starts it afresh. */}
      {openPhase && activeGoal && (
        <MilestoneView
          key={openPhase.milestone.id}
          goal={activeGoal}
          graph={workflowGraph}
          phase={openPhase}
          partId={openPartId}
          leafId={openLeafId}
          zen={openZen}
          onNavigate={navigateMilestone}
          paused={isEditTaskModalOpen || isFocusModalOpen || isCommandPaletteOpen}
          onClose={closeMilestone}
          onOpenMilestone={openMilestone}
          onSetDone={handleSetDone}
          onBankFocus={handleBankFocus}
          onEditTask={(task) => {
            setEditingTask(task);
            setIsEditTaskModalOpen(true);
          }}
          onRenameMilestone={handleRenamePhase}
          onDeleteMilestone={(id) => void handleDeletePhase(id)}
          patchGoal={patchActiveGoal}
        />
      )}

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
        hidden={isFocusModalOpen || Boolean(openPhase)}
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

      {isCommandPaletteOpen && <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        goals={goals}
        onSelectGoal={handleSelectGoal}
        onOpenPromptModal={openNewGoal}
        onOpenFocusModal={() => handleOpenFocus()}
        onOpenSettings={() => router.push('/space/settings')}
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
