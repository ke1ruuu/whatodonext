'use client';

import React, { useState, useEffect, useMemo, useCallback, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useClerk } from '@clerk/nextjs';
import { Goal, TaskItem, Milestone, FilterOptions, UserStats, EnergyLevel, ContextType } from '@/types';
import {
  loadActiveGoalId,
  saveActiveGoalId,
  loadIsMuted,
  saveIsMuted,
  loadIsRailOpen,
  saveIsRailOpen,
  clearLocalSession,
} from '@/lib/storage';
import { type Origin, runThemeTransition } from '@/lib/themeTransition';
import {
  getGoalsAction,
  createGoalAction,
  updateGoalAction,
  deleteGoalAction,
  addMilestoneAction,
  updateMilestoneAction,
  deleteMilestoneAction,
  addTaskAction,
  updateTaskAction,
  deleteTaskAction,
  toggleTaskAction,
  getUserStatsAction,
  updateUserStatsAction,
} from '@/app/actions/goals';
import { computeNextAction, calculateGoalProgress } from '@/lib/nextActionEngine';
import { breakDownTask, generateId } from '@/lib/goalDecomposer';
import { breakDownTaskWithAIAction } from '@/app/actions/ai';
import { soundFX } from '@/lib/soundFX';
import { Dock } from '@/components/Dock';
import { GoalSidebar } from '@/components/GoalSidebar';
import { DynamicNextCard } from '@/components/DynamicNextCard';
import { QuickFilterBar } from '@/components/QuickFilterBar';
import { RoadmapTimeline } from '@/components/RoadmapTimeline';
import { EditGoalModal } from '@/components/EditGoalModal';
import { EditTaskModal } from '@/components/EditTaskModal';
import { FocusModeModal } from '@/components/FocusModeModal';
import { StatsModal } from '@/components/StatsModal';
import { CommandPalette } from '@/components/CommandPalette';
import { Pencil } from 'lucide-react';

const emptySubscribe = () => () => {};

export default function Home() {
  const router = useRouter();
  const { signOut } = useClerk();

  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [goals, setGoals] = useState<Goal[]>([]);
  const [activeGoalId, setActiveGoalId] = useState<string | null>(() => loadActiveGoalId());
  const [filters, setFilters] = useState<FilterOptions>({});
  const [userStats, setUserStats] = useState<UserStats>({
    completedTasksCount: 0,
    totalFocusMinutes: 0,
    streakDays: 0,
    lastActiveDate: '',
    goalsCompletedCount: 0,
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isMuted, setIsMuted] = useState<boolean>(() => loadIsMuted());
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  });

  // UI modal states
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isRailOpen, setIsRailOpen] = useState(loadIsRailOpen);
  const [isDesktop, setIsDesktop] = useState(false);
  const [isEditGoalModalOpen, setIsEditGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [isEditTaskModalOpen, setIsEditTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [isFocusModalOpen, setIsFocusModalOpen] = useState(false);
  const [focusTask, setFocusTask] = useState<TaskItem | null>(null);
  const [isStatsModalOpen, setIsStatsModalOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);

  // Load Initial Data from Neon PostgreSQL
  useEffect(() => {
    let isMounted = true;

    async function loadData() {
      try {
        const [fetchedGoals, fetchedStats] = await Promise.all([
          getGoalsAction(),
          getUserStatsAction(),
        ]);
        if (isMounted) {
          setGoals(fetchedGoals);
          setUserStats(fetchedStats);
          if (fetchedGoals.length > 0) {
            const savedId = loadActiveGoalId();
            if (savedId && fetchedGoals.some((g) => g.id === savedId)) {
              setActiveGoalId(savedId);
            } else {
              setActiveGoalId(fetchedGoals[0].id);
              saveActiveGoalId(fetchedGoals[0].id);
            }
          } else {
            setActiveGoalId(null);
          }
        }
      } catch (err) {
        console.error('Failed to load initial data from database:', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    loadData();

    return () => {
      isMounted = false;
    };
  }, []);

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
    router.push('/app/new');
  }, [router]);

  /* A real session end now that Clerk owns identity. The local preference
     clear rides along so the next person to open this browser does not inherit
     the last one's appearance, sound, and selected goal. Goals themselves are
     server-side and per-account, so they are not touched here. */
  const handleLogout = useCallback(async () => {
    clearLocalSession();
    await signOut({ redirectUrl: '/sign-in' });
  }, [signOut]);

  const handleToggleSidebar = useCallback(() => {
    if (window.matchMedia('(min-width: 1024px)').matches) {
      setIsRailOpen((prev) => {
        const next = !prev;
        saveIsRailOpen(next);
        return next;
      });
    } else {
      setIsSidebarOpen((prev) => !prev);
    }
    soundFX.playClick();
  }, []);

  const handleCloseSidebar = useCallback(() => {
    setIsSidebarOpen(false);
    setIsRailOpen(false);
    saveIsRailOpen(false);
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

  // Compute "What To Do Next"
  const nextActionAnalysis = useMemo(() => {
    return computeNextAction(activeGoal, filters);
  }, [activeGoal, filters]);

  // Progress metrics for active goal
  const goalProgress = useMemo(() => {
    return activeGoal ? calculateGoalProgress(activeGoal) : null;
  }, [activeGoal]);

  // Select a Goal
  const handleSelectGoal = useCallback((goalId: string) => {
    setActiveGoalId(goalId);
    saveActiveGoalId(goalId);
    setFilters({});
  }, []);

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
    setGoals((prev) => {
      const updated = prev.filter((g) => g.id !== goalId);
      if (activeGoalId === goalId) {
        const nextId = updated[0]?.id || null;
        setActiveGoalId(nextId);
        if (nextId) saveActiveGoalId(nextId);
      }
      return updated;
    });

    try {
      await deleteGoalAction(goalId);
    } catch (err) {
      console.error('Failed to delete goal from database:', err);
    }
  }, [activeGoalId]);

  // Add Milestone
  const handleAddMilestone = useCallback(async (title: string, description?: string) => {
    if (!activeGoal) return;
    const newMilestoneId = generateId('m');
    const newMilestone: Milestone = {
      id: newMilestoneId,
      goalId: activeGoal.id,
      title,
      description,
      order: (activeGoal.milestones?.length || 0) + 1,
      isCompleted: false,
      tasks: [],
    };

    const updatedMilestones = [...(activeGoal.milestones || []), newMilestone];
    const updatedGoal: Goal = {
      ...activeGoal,
      milestones: updatedMilestones,
      updatedAt: new Date().toISOString(),
    };

    setGoals((prev) => prev.map((g) => (g.id === updatedGoal.id ? updatedGoal : g)));

    try {
      await addMilestoneAction(newMilestone);
    } catch (err) {
      console.error('Failed to add milestone in database:', err);
    }
  }, [activeGoal]);

  // Update Milestone
  const handleUpdateMilestone = useCallback(async (milestoneId: string, updates: Partial<Milestone>) => {
    if (!activeGoal) return;
    const updatedMilestones = activeGoal.milestones.map((m) => {
      if (m.id === milestoneId) {
        return { ...m, ...updates };
      }
      return m;
    });

    const updatedGoal: Goal = {
      ...activeGoal,
      milestones: updatedMilestones,
      updatedAt: new Date().toISOString(),
    };

    setGoals((prev) => prev.map((g) => (g.id === updatedGoal.id ? updatedGoal : g)));

    try {
      await updateMilestoneAction(milestoneId, updates);
    } catch (err) {
      console.error('Failed to update milestone in database:', err);
    }
  }, [activeGoal]);

  // Delete Milestone
  const handleDeleteMilestone = useCallback(async (milestoneId: string) => {
    if (!activeGoal) return;
    const updatedMilestones = activeGoal.milestones.filter((m) => m.id !== milestoneId);
    const updatedGoal: Goal = {
      ...activeGoal,
      milestones: updatedMilestones,
      updatedAt: new Date().toISOString(),
    };

    setGoals((prev) => prev.map((g) => (g.id === updatedGoal.id ? updatedGoal : g)));

    try {
      await deleteMilestoneAction(milestoneId);
    } catch (err) {
      console.error('Failed to delete milestone in database:', err);
    }
  }, [activeGoal]);

  // Add Task to Milestone
  const handleAddTask = useCallback(
    async (
      milestoneId: string,
      title: string,
      estimatedMinutes: number,
      energyLevel: EnergyLevel,
      context: ContextType = 'quick_win',
      description?: string
    ) => {
      if (!activeGoal) return;
      const newTaskId = generateId('t');
      const newTask: TaskItem = {
        id: newTaskId,
        milestoneId,
        goalId: activeGoal.id,
        title,
        description,
        estimatedMinutes,
        energyLevel,
        context,
        isCompleted: false,
        order: 99,
      };

      const updatedMilestones = activeGoal.milestones.map((m) => {
        if (m.id === milestoneId) {
          return { ...m, tasks: [...m.tasks, newTask] };
        }
        return m;
      });

      const updatedGoal: Goal = {
        ...activeGoal,
        milestones: updatedMilestones,
        updatedAt: new Date().toISOString(),
      };

      setGoals((prev) => prev.map((g) => (g.id === updatedGoal.id ? updatedGoal : g)));

      try {
        await addTaskAction(newTask);
      } catch (err) {
        console.error('Failed to add task to database:', err);
      }
    },
    [activeGoal]
  );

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
  const handleOpenEditTask = useCallback((task: TaskItem) => {
    setEditingTask(task);
    setIsEditTaskModalOpen(true);
  }, []);

  // Delete Task
  const handleDeleteTask = useCallback(async (taskId: string) => {
    if (!activeGoal) return;

    const updatedMilestones = activeGoal.milestones.map((m) => {
      const updatedTasks = m.tasks
        .filter((t) => t.id !== taskId)
        .map((t) => {
          if (t.subtasks) {
            return { ...t, subtasks: t.subtasks.filter((sub) => sub.id !== taskId) };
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
      await deleteTaskAction(taskId);
    } catch (err) {
      console.error('Failed to delete task from database:', err);
    }
  }, [activeGoal]);

  // Add Subtask
  const handleAddSubtask = useCallback(
    async (parentTaskId: string, title: string, estimatedMinutes: number = 5) => {
      if (!activeGoal) return;
      const subtaskId = generateId('sub');

      let targetMilestoneId = '';
      const updatedMilestones = activeGoal.milestones.map((m) => {
        const updatedTasks = m.tasks.map((t) => {
          if (t.id === parentTaskId) {
            targetMilestoneId = t.milestoneId;
            const newSub: TaskItem = {
              id: subtaskId,
              milestoneId: t.milestoneId,
              goalId: t.goalId,
              title,
              estimatedMinutes,
              energyLevel: 'low',
              context: 'quick_win',
              isCompleted: false,
              order: (t.subtasks?.length || 0) + 1,
              parentTaskId,
            };
            return {
              ...t,
              subtasks: [...(t.subtasks || []), newSub],
            };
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
        await addTaskAction({
          id: subtaskId,
          milestoneId: targetMilestoneId,
          goalId: activeGoal.id,
          title,
          estimatedMinutes,
          energyLevel: 'low',
          context: 'quick_win',
          isCompleted: false,
          order: 1,
          parentTaskId,
        });
      } catch (err) {
        console.error('Failed to add subtask to database:', err);
      }
    },
    [activeGoal]
  );

  // Delete Subtask
  const handleDeleteSubtask = useCallback(
    async (parentTaskId: string, subtaskId: string) => {
      if (!activeGoal) return;

      const updatedMilestones = activeGoal.milestones.map((m) => {
        const updatedTasks = m.tasks.map((t) => {
          if (t.id === parentTaskId && t.subtasks) {
            return {
              ...t,
              subtasks: t.subtasks.filter((s) => s.id !== subtaskId),
            };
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
        await deleteTaskAction(subtaskId);
      } catch (err) {
        console.error('Failed to delete subtask from database:', err);
      }
    },
    [activeGoal]
  );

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
        const updated: UserStats = {
          ...prev,
          completedTasksCount: prev.completedTasksCount + 1,
          streakDays: newStreak,
          lastActiveDate: today,
        };
        updateUserStatsAction(updated).catch((err) =>
          console.error('Failed to update stats in database:', err)
        );
        return updated;
      });
    }
  }, [activeGoal]);

  // Complete task with focus minutes from Focus Mode
  const handleCompleteTaskFromFocus = useCallback(async (taskId: string, focusMinutesSpent: number) => {
    handleToggleTask(taskId);
    setUserStats((prev) => {
      const updated: UserStats = {
        ...prev,
        totalFocusMinutes: prev.totalFocusMinutes + focusMinutesSpent,
      };
      updateUserStatsAction(updated).catch((err) =>
        console.error('Failed to update focus stats in database:', err)
      );
      return updated;
    });
  }, [handleToggleTask]);

  // Breakdown Task into 3 atomic micro-steps using AI Agent
  const handleBreakDownTask = useCallback(async (task: TaskItem) => {
    if (!activeGoal) return;
    soundFX.playPop();

    const milestone = activeGoal.milestones.find((m) => m.id === task.milestoneId);
    const milestoneTitle = milestone?.title || 'Current Phase';

    let subtasks: TaskItem[];
    try {
      subtasks = await breakDownTaskWithAIAction(task, activeGoal.title, milestoneTitle);
    } catch {
      subtasks = breakDownTask(task);
    }

    const updatedMilestones = activeGoal.milestones.map((m) => {
      if (m.id !== task.milestoneId) return m;
      const updatedTasks = m.tasks.map((t) => {
        if (t.id === task.id) {
          return {
            ...t,
            subtasks: [...(t.subtasks || []), ...subtasks],
          };
        }
        return t;
      });
      return { ...m, tasks: updatedTasks };
    });

    const updatedGoal = { ...activeGoal, milestones: updatedMilestones, updatedAt: new Date().toISOString() };

    setGoals((prev) => prev.map((g) => (g.id === updatedGoal.id ? updatedGoal : g)));

    for (const sub of subtasks) {
      addTaskAction(sub).catch((err) => console.error('Failed to add subtask in database:', err));
    }
  }, [activeGoal]);

  // Toggle Mute Audio
  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      soundFX.setMuted(next);
      saveIsMuted(next);
      return next;
    });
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
  const handleExportData = () => {
    const exportPayload = {
      version: '2.0',
      database: 'neon',
      exportedAt: new Date().toISOString(),
      goals,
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
          setUserStats(data.stats);
          await updateUserStatsAction(data.stats);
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
    const target = taskToFocus || nextActionAnalysis.task;
    if (target) {
      setFocusTask(target);
      setIsFocusModalOpen(true);
    }
  };

  if (!isHydrated || isLoading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <p className="type-label animate-fade-in">Connecting to database…</p>
      </div>
    );
  }

  return (
    <div className="app-shell" data-rail={isRailOpen ? 'open' : 'closed'}>
      <GoalSidebar
        isOpen={isSidebarOpen}
        isRailOpen={isRailOpen}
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
          isSidebarVisible={isDesktop ? isRailOpen : isSidebarOpen}
          isMuted={isMuted}
          onToggleMute={handleToggleMute}
          isDarkMode={isDarkMode}
          onToggleDarkMode={handleToggleDarkMode}
          streakDays={userStats.streakDays}
        />

        <main className="dock-inset flex-1 px-[var(--gutter)] pb-24 pt-12">
          {activeGoal ? (
            <>
              {/* The goal itself is chrome: title and edit action */}
              <div className="hairline flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-4">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="type-body font-medium truncate">{activeGoal.title}</h2>
                  <button
                    type="button"
                    onClick={() => handleOpenEditGoal(activeGoal)}
                    className="btn-icon h-6 w-6 opacity-60 hover:opacity-100"
                    title="Edit goal title & settings"
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    <span className="sr-only">Edit goal</span>
                  </button>
                </div>
                {goalProgress && (
                  <p className="type-label type-num whitespace-nowrap">
                    {goalProgress.completedTasks} of {goalProgress.totalTasks} done
                    <span className="t-tertiary"> · {goalProgress.percentage}%</span>
                  </p>
                )}
              </div>

              {/* THE STATEMENT — the one thing to do next. */}
              <DynamicNextCard
                task={nextActionAnalysis.task}
                milestone={nextActionAnalysis.milestone}
                reason={nextActionAnalysis.reason}
                onCompleteTask={handleToggleTask}
                onBreakDownTask={handleBreakDownTask}
                onEditTask={handleOpenEditTask}
                onOpenFocusModal={handleOpenFocus}
                onOpenPromptModal={openNewGoal}
              />

              {/* Everything below here is deliberately below the statement. */}
              <div className="divider" />

              <section aria-label="Filters" className="py-6">
                <QuickFilterBar
                  filters={filters}
                  onChangeFilters={setFilters}
                  milestones={activeGoal.milestones || []}
                />
              </section>

              <div className="divider" />

              <section aria-label="Roadmap" className="pt-8">
                <div className="mb-5 flex flex-wrap items-baseline justify-between gap-3">
                  <h2 className="type-headline">Roadmap</h2>
                  {activeGoal.whyStatement && (
                    <p className="type-label max-w-[46ch]">
                      {activeGoal.whyStatement}
                    </p>
                  )}
                </div>
                <RoadmapTimeline
                  milestones={activeGoal.milestones || []}
                  activeTaskId={nextActionAnalysis.task?.id || null}
                  onToggleTask={handleToggleTask}
                  onAddTask={handleAddTask}
                  onEditTask={handleOpenEditTask}
                  onDeleteTask={handleDeleteTask}
                  onBreakDownTask={handleBreakDownTask}
                  onAddMilestone={handleAddMilestone}
                  onEditMilestone={handleUpdateMilestone}
                  onDeleteMilestone={handleDeleteMilestone}
                  onAddSubtask={handleAddSubtask}
                  onDeleteSubtask={handleDeleteSubtask}
                />
              </section>
            </>
          ) : (
            /* First run: Clean Empty State */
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
          )}
        </main>
      </div>

      {/* Modals & Overlays */}
      <EditGoalModal
        isOpen={isEditGoalModalOpen}
        onClose={() => {
          setIsEditGoalModalOpen(false);
          setEditingGoal(null);
        }}
        goal={editingGoal}
        onUpdateGoal={handleUpdateGoal}
      />

      <EditTaskModal
        isOpen={isEditTaskModalOpen}
        onClose={() => {
          setIsEditTaskModalOpen(false);
          setEditingTask(null);
        }}
        task={editingTask}
        onUpdateTask={handleUpdateTask}
      />

      <FocusModeModal
        key={focusTask?.id || nextActionAnalysis.task?.id || 'focus'}
        isOpen={isFocusModalOpen}
        onClose={() => setIsFocusModalOpen(false)}
        task={focusTask || nextActionAnalysis.task}
        goal={activeGoal}
        onCompleteTask={handleCompleteTaskFromFocus}
      />

      <StatsModal
        isOpen={isStatsModalOpen}
        onClose={() => setIsStatsModalOpen(false)}
        stats={userStats}
        goals={goals}
      />

      <CommandPalette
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
      />
    </div>
  );
}
