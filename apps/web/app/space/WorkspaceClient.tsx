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
import { discardFocusForGoal, endFocus, getFocusSnapshot, reconcileFocusGoals } from '@/lib/focusSession';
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
  deletePhaseAction,
} from '@/app/actions/goals';
import { calculateGoalProgress } from '@/lib/goalProgress';
import { buildWorkflowGraph, type GraphNode } from '@/lib/workflowGraph';
import { useShortcuts } from '@/lib/useKeymap';
import { effectiveDependencies } from '@/lib/phaseGraph';
import { soundFX } from '@/lib/soundFX';
import { Booting } from '@/components/Booting';
import { SpaceRail } from '@/components/SpaceRail';
import { GoalOrbit } from '@/components/workflow/GoalOrbit';
import { FocusPill } from '@/components/FocusPill';

const MilestoneView = dynamic(() => import('@/components/workflow/MilestoneView').then((m) => m.MilestoneView));
const EditGoalModal = dynamic(() => import('@/components/EditGoalModal').then((m) => m.EditGoalModal));
const EditTaskModal = dynamic(() => import('@/components/EditTaskModal').then((m) => m.EditTaskModal));
const FocusModeModal = dynamic(() => import('@/components/FocusModeModal').then((m) => m.FocusModeModal));
const CommandPalette = dynamic(() => import('@/components/CommandPalette').then((m) => m.CommandPalette));

const emptySubscribe = () => () => {};
/** The band the dock occupies, matching its CSS at both breakpoints. */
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

  /* A passing line about something that went wrong, read out politely. */
  const [notice, setNotice] = useState<string | null>(null);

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

  /* ---- editing the plan ------------------------------------------------ */

  const activeGoalKey = activeGoal?.id ?? null;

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

  const say = useCallback((message: string) => {
    setNotice(message);
    window.setTimeout(
      () => setNotice((n) => (n === message ? null : n)),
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

  /**
   * A new milestone, at the end of the plan and gated after `fromId`. It opens
   * straight into the milestone view, where its title is the first thing to
   * type over — "New milestone" is a placeholder nobody wants to keep.
   */
  const handleCreatePhase = useCallback(
    async (fromId?: string): Promise<string | null> => {
      if (!activeGoal) return null;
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
      soundFX.playPop();

      const created = await addMilestoneAction(milestone);
      if (!created) {
        patchActiveGoal((goal) => ({
          ...goal,
          milestones: goal.milestones.filter((m) => m.id !== id),
          dependencies: before,
        }));
        say('Could not create that milestone.');
        return null;
      }

      // The wire waits for the phase to exist: the row it points at has to be
      // there before a foreign key can reference it.
      if (fromId) {
        const linked = await addPhaseDependencyAction(goalId, fromId, id, before);
        if (!linked.ok) say(linked.reason ?? 'The milestone was made, but not connected.');
      }
      return id;
    },
    [activeGoal, patchActiveGoal, say]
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

      const ok = await deletePhaseAction(goalId, phaseId, before);
      if (!ok) {
        patchActiveGoal((goal) => ({
          ...goal,
          milestones: snapshot,
          dependencies: before,
        }));
        say('Could not delete that milestone.');
      }
    },
    [activeGoal, patchActiveGoal, say]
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

  /* Done on the orbit's card: the action, and its phase too when that was
     the last of it, so the ring never points at a container with nothing
     left inside. A timer running on it is ended and its minutes banked. */
  const handleDoneNow = useCallback(
    (node: GraphNode) => {
      const leaf = node.promotable;
      const ids = [leaf.id];
      if (
        leaf.id !== node.task.id &&
        !node.task.isCompleted &&
        (node.task.subtasks ?? []).every((sub) => sub.id === leaf.id || sub.isCompleted)
      ) {
        ids.push(node.task.id);
      }
      const session = getFocusSnapshot();
      if (session && ids.includes(session.taskId)) {
        const minutes = endFocus();
        if (minutes > 0) handleBankFocus(minutes);
      }
      soundFX.playComplete();
      handleSetDone(ids, true);
    },
    [handleSetDone, handleBankFocus]
  );

  /* A new milestone joins the end of the plan and opens, ready to be named. */
  const handleAddMilestone = useCallback(async () => {
    const last = workflowGraph.phases[workflowGraph.phases.length - 1]?.milestone.id;
    const id = await handleCreatePhase(last);
    if (id) openMilestone(id);
  }, [workflowGraph.phases, handleCreatePhase, openMilestone]);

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
      {/* The column the canvas lives in. The rail is inside it so the
          milestone view takes the whole window inert, rail included. */}
      <div className="app-column" inert={Boolean(openPhase)}>
        <SpaceRail
          open={isSidebarOpen}
          onToggle={handleToggleSidebar}
          onClose={handleCloseSidebar}
          goals={goals}
          activeGoalId={activeGoal?.id ?? null}
          onSelectGoal={handleSelectGoal}
          onEditGoal={handleOpenEditGoal}
          onDeleteGoal={handleDeleteGoal}
          onNewGoal={() => {
            setIsSidebarOpen(false);
            openNewGoal();
          }}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          onOpenSettings={() => router.push('/space/settings')}
          isMuted={isMuted}
          onToggleMute={handleToggleMute}
          isDarkMode={isDarkMode}
          onToggleDarkMode={handleToggleDarkMode}
          onExportData={handleExportData}
          onImportData={handleImportData}
          onLogout={handleLogout}
        />

        {activeGoal ? (
          /* Everything circles the goal; the one action to do now faces you. */
          <GoalOrbit
            goal={activeGoal}
            graph={workflowGraph}
            progress={goalProgress}
            filters={filters}
            onFilters={setFilters}
            onStart={() => handleOpenFocus()}
            onDone={handleDoneNow}
            onOpenMilestone={openMilestone}
            onEditGoal={() => handleOpenEditGoal(activeGoal)}
            onAddMilestone={handleAddMilestone}
          />
        ) : (
          <main className="sp-empty">
            {/* First run: a blank sheet, and the one thing to do with it. */}
            <div className="sp-empty-in">
              <h1 className="type-headline animate-settle mb-4">
                What do you want to get done?
              </h1>
              <p className="type-body t-secondary animate-fade-in mb-7">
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

      <p className="sp-notice" role="status" aria-live="polite" data-shown={notice ? true : undefined}>
        {notice}
      </p>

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
