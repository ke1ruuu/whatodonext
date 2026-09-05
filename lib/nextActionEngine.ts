import { FilterOptions, Goal, Milestone, NextActionAnalysis, TaskItem } from '@/types';

// Computes the single best "What to do next" action based on the goal prompt roadmap and user filters
export function computeNextAction(
  goal: Goal | null,
  filters: FilterOptions = {}
): NextActionAnalysis {
  if (!goal || !goal.milestones || goal.milestones.length === 0) {
    return {
      task: null,
      milestone: null,
      reason: 'No goal or milestones found. Create a goal prompt to begin.',
      matchScore: 0,
      allEligibleTasks: [],
    };
  }

  // Create lookup for completed task IDs
  const completedTaskIds = new Set<string>();
  const allTasks: { task: TaskItem; milestone: Milestone }[] = [];

  goal.milestones.forEach((milestone) => {
    milestone.tasks.forEach((task) => {
      if (task.isCompleted) {
        completedTaskIds.add(task.id);
      }
      allTasks.push({ task, milestone });
      // If task has subtasks
      if (task.subtasks) {
        task.subtasks.forEach((sub) => {
          if (sub.isCompleted) {
            completedTaskIds.add(sub.id);
          }
          allTasks.push({ task: sub, milestone });
        });
      }
    });
  });

  // Filter for uncompleted tasks that are NOT blocked by uncompleted prerequisites
  const eligibleTasks: {
    task: TaskItem;
    milestone: Milestone;
    score: number;
    reason: string;
  }[] = [];

  for (const { task, milestone } of allTasks) {
    if (task.isCompleted) continue;

    // Check if filtered by milestone
    if (filters.milestoneId && filters.milestoneId !== 'all' && milestone.id !== filters.milestoneId) {
      continue;
    }

    // Check prerequisites
    const isBlocked = task.prerequisites && task.prerequisites.length > 0 &&
      task.prerequisites.some((prereqId) => !completedTaskIds.has(prereqId));

    if (isBlocked) continue;

    // Calculate score & reasoning
    let score = 100;
    const reasons: string[] = [];

    // 1. Milestone order penalty (prefer earlier milestones)
    score -= (milestone.order - 1) * 20;

    // 2. Task order penalty (prefer earlier tasks within milestone)
    score -= (task.order - 1) * 5;

    // 3. If it's a subtask from breakdown, give high priority
    if (task.parentTaskId) {
      score += 35;
      reasons.push('⚡️ Atomic micro-step (low friction)');
    }

    // 4. User Filter match: Available time
    if (filters.maxMinutes) {
      if (task.estimatedMinutes <= filters.maxMinutes) {
        score += 30;
        reasons.push(`⏱️ Fits your ${filters.maxMinutes}m window (${task.estimatedMinutes}m)`);
      } else {
        score -= 40; // Penalize if it exceeds time
      }
    }

    // 5. User Filter match: Energy Level
    if (filters.energyLevel && filters.energyLevel !== 'any') {
      if (task.energyLevel === filters.energyLevel) {
        score += 25;
        reasons.push(`⚡️ Matches your ${filters.energyLevel} energy level`);
      } else if (filters.energyLevel === 'low' && task.energyLevel === 'high') {
        score -= 35;
      }
    }

    // 6. Context match
    if (filters.context && filters.context !== 'any') {
      if (task.context === filters.context) {
        score += 20;
        reasons.push(`🎯 Matches ${task.context.replace('_', ' ')} context`);
      }
    }

    // Default sequential reasoning if no filter-specific reason
    if (reasons.length === 0) {
      if (task.context === 'quick_win') {
        reasons.push('⚡️ High-leverage quick win to spark momentum');
      } else if (task.context === 'deep_work') {
        reasons.push('🔥 Core milestone objective ready for execution');
      } else {
        reasons.push(`✨ Next logical action in "${milestone.title}"`);
      }
    }

    eligibleTasks.push({
      task,
      milestone,
      score,
      reason: reasons.join(' • '),
    });
  }

  // Sort by score descending
  eligibleTasks.sort((a, b) => b.score - a.score);

  if (eligibleTasks.length === 0) {
    // Check if all tasks are completed
    const anyIncomplete = allTasks.some((t) => !t.task.isCompleted);
    if (!anyIncomplete) {
      return {
        task: null,
        milestone: null,
        reason: '🎉 Goal 100% completed! You conquered all milestones.',
        matchScore: 100,
        allEligibleTasks: [],
      };
    }

    // If there are uncompleted tasks but all are blocked
    return {
      task: null,
      milestone: null,
      reason: 'All remaining tasks have pending prerequisites or do not match current filters.',
      matchScore: 0,
      allEligibleTasks: [],
    };
  }

  const top = eligibleTasks[0];

  return {
    task: top.task,
    milestone: top.milestone,
    reason: top.reason,
    matchScore: top.score,
    allEligibleTasks: eligibleTasks.map((e) => ({
      task: e.task,
      milestone: e.milestone,
      reason: e.reason,
    })),
  };
}

// Calculate goal overall completion percentage
export function calculateGoalProgress(goal: Goal): {
  totalTasks: number;
  completedTasks: number;
  percentage: number;
  totalEstimatedMinutes: number;
  completedMinutes: number;
} {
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
