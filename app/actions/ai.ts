'use server';

import { buildGoalWithAIAgent, buildSubtasksWithAIAgent, analyzeNextActionWithAI } from '@/agents';
import { Goal, GoalCategory, TaskItem, FilterOptions } from '@/types';
import { createGoalAction } from '@/app/actions/goals';

export async function generateAIRoadmapAction(
  prompt: string,
  category?: GoalCategory,
  targetDays?: number
): Promise<Goal> {
  const goal = await buildGoalWithAIAgent({
    prompt,
    category,
    targetDays,
  });

  // Automatically persist to Neon database
  await createGoalAction(goal);

  return goal;
}

export async function breakDownTaskWithAIAction(
  task: TaskItem,
  goalTitle: string,
  milestoneTitle: string
): Promise<TaskItem[]> {
  return await buildSubtasksWithAIAgent(task, goalTitle, milestoneTitle);
}

export async function analyzeNextActionAction(
  goal: Goal,
  filters?: FilterOptions
) {
  return await analyzeNextActionWithAI(goal, filters);
}
