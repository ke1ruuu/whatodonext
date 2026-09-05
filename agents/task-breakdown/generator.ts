import { executeStructuredTask } from '../config';
import { AITaskBreakdownOutputSchema, AITaskBreakdownOutput } from './schema';
import { TASK_BREAKDOWN_SYSTEM_PROMPT, buildTaskBreakdownUserPrompt } from './prompts';
import { AITaskBreakdownRequest } from '../types';

export async function generateAITaskBreakdown(request: AITaskBreakdownRequest): Promise<AITaskBreakdownOutput> {
  const { taskTitle, taskDescription, goalTitle, milestoneTitle } = request;

  try {
    return await executeStructuredTask({
      system: TASK_BREAKDOWN_SYSTEM_PROMPT,
      prompt: buildTaskBreakdownUserPrompt(taskTitle, goalTitle, milestoneTitle, taskDescription),
      schema: AITaskBreakdownOutputSchema,
      temperature: 0.3,
      taskType: 'breakdown',
      cachePayload: { taskTitle: taskTitle.trim().toLowerCase(), goalTitle, milestoneTitle },
      semanticCategory: 'task',
      semanticPrompt: taskTitle.trim(),
    });
  } catch (err) {
    console.warn('[AI Task Breakdown] AI models failed, using deterministic breakdown fallback:', err);
  }

  // Fallback
  const shortTitle = taskTitle.length > 30 ? taskTitle.slice(0, 30) + '…' : taskTitle;
  return {
    subtasks: [
      {
        title: `Prep & warm-up for "${shortTitle}"`,
        description: 'Remove distractions, prepare gear or workspace, and outline initial moves.',
        estimatedMinutes: 5,
        energyLevel: 'low',
        context: 'quick_win',
        stepNumber: 1,
      },
      {
        title: `Execute core effort on "${shortTitle}"`,
        description: 'Channel high-leverage focus into the central deliverable or training sprint.',
        estimatedMinutes: 15,
        energyLevel: 'medium',
        context: 'deep_work',
        stepNumber: 2,
      },
      {
        title: `Review, log & wrap up "${shortTitle}"`,
        description: 'Verify outcome, document key insights, and prepare next session.',
        estimatedMinutes: 10,
        energyLevel: 'low',
        context: 'quick_win',
        stepNumber: 3,
      },
    ],
  };
}
