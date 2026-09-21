import { Goal, GoalCategory, Milestone, TaskItem } from '@/types';
import { getCategoryColor } from './categories';

// Helper to generate unique IDs
export function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 7)}`;
}

// Generate smart title from prompt
export function extractTitle(prompt: string): string {
  const cleaned = prompt.trim();
  if (cleaned.length < 50) {
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  }
  const words = cleaned.split(' ');
  return words.slice(0, 6).join(' ') + '...';
}

/**
 * Creates a blank custom goal when the user explicitly chooses manual entry.
 * Milestones and tasks are populated directly from what the user typed in the custom form.
 */
export function createManualGoal(
  title: string,
  category: GoalCategory,
  targetDays: number = 14,
  description?: string,
  whyStatement?: string,
  initialMilestoneTitle?: string,
  initialTaskTitle?: string
): Goal {
  const goalId = generateId('goal');
  const now = new Date();
  const targetDate = new Date(now.getTime() + targetDays * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  const milestoneId = generateId('m1');
  const taskId = generateId('t1-1');

  const mTitle = initialMilestoneTitle?.trim() || 'Phase 1: Planning & Setup';
  const tTitle = initialTaskTitle?.trim() || `Define first action for "${title.trim()}"`;

  return {
    id: goalId,
    title: title.trim(),
    originalPrompt: title.trim(),
    description: description?.trim() || `Goal: ${title.trim()}`,
    category,
    targetDate,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    icon: category,
    color: getCategoryColor(category),
    whyStatement: whyStatement?.trim() || `Execute with clarity and momentum to achieve "${title.trim()}".`,
    milestones: [
      {
        id: milestoneId,
        goalId,
        title: mTitle,
        description: 'First milestone phase',
        order: 1,
        isCompleted: false,
        tasks: [
          {
            id: taskId,
            milestoneId,
            goalId,
            title: tTitle,
            estimatedMinutes: 20,
            energyLevel: 'medium',
            context: 'quick_win',
            isCompleted: false,
            order: 1,
          },
        ],
      },
    ],
  };
}
