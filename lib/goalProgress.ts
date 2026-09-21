import { Goal } from '@/types';

/**
 * How far along a goal is.
 *
 * This file used to also hold `computeNextAction`, a second ranking engine
 * with the same weights as `lib/workflowGraph.ts` and a different candidate
 * set: it ranked a broken-down task's steps, the canvas ranked the tasks. So
 * the "Now" badge on the roadmap and the action focus mode opened were
 * routinely different things from the same plan. The graph is the only engine
 * now, and what is left here is arithmetic that has nothing to do with
 * choosing — hence the file's new name.
 */

/** Totals across a goal: tasks, steps and the minutes behind them. */
export function calculateGoalProgress(goal: Goal): {
  totalTasks: number;
  completedTasks: number;
  percentage: number;
  totalEstimatedMinutes: number;
  completedMinutes: number;
} {
  if (goal.progressSummary && goal.milestones.length === 0) {
    const summary = goal.progressSummary;
    return {
      ...summary,
      percentage: summary.totalTasks > 0
        ? Math.round((summary.completedTasks / summary.totalTasks) * 100)
        : 0,
    };
  }

  let totalTasks = 0;
  let completedTasks = 0;
  let totalEstimatedMinutes = 0;
  let completedMinutes = 0;

  if (!goal.milestones) {
    return { totalTasks: 0, completedTasks: 0, percentage: 0, totalEstimatedMinutes: 0, completedMinutes: 0 };
  }

  goal.milestones.forEach((m) => {
    m.tasks.forEach((t) => {
      totalTasks++;
      totalEstimatedMinutes += t.estimatedMinutes || 15;
      if (t.isCompleted) {
        completedTasks++;
        completedMinutes += t.estimatedMinutes || 15;
      }
      if (t.subtasks) {
        t.subtasks.forEach((sub) => {
          totalTasks++;
          totalEstimatedMinutes += sub.estimatedMinutes || 5;
          if (sub.isCompleted) {
            completedTasks++;
            completedMinutes += sub.estimatedMinutes || 5;
          }
        });
      }
    });
  });

  const percentage = totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);

  return {
    totalTasks,
    completedTasks,
    percentage,
    totalEstimatedMinutes,
    completedMinutes,
  };
}
