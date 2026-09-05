import { Goal, GoalCategory, Milestone, TaskItem } from '@/types';
import { detectCategory, getCategoryColor } from './categories';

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

// Decompose a user prompt into a structured roadmap
export function decomposeGoalPrompt(prompt: string, categoryOverride?: GoalCategory, daysOverride?: number): Goal {
  const category = categoryOverride || detectCategory(prompt);
  const title = extractTitle(prompt);
  const goalId = generateId('goal');

  const now = new Date();
  const targetDays = daysOverride || 14;
  const targetDate = new Date(now.getTime() + targetDays * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  const milestonesData = generateDynamicMilestones(title, goalId);

  const goal: Goal = {
    id: goalId,
    title,
    originalPrompt: prompt,
    description: `Goal: ${title}`,
    category,
    targetDate,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    icon: category,
    color: getCategoryColor(category),
    whyStatement: `Execute with clarity and momentum to achieve "${title}".`,
    milestones: milestonesData,
  };

  return goal;
}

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

function generateDynamicMilestones(title: string, goalId: string): Milestone[] {
  const m1Id = generateId('m1');
  const m2Id = generateId('m2');
  const m3Id = generateId('m3');

  const t1_1 = generateId('t1-1');
  const t1_2 = generateId('t1-2');
  const t2_1 = generateId('t2-1');
  const t2_2 = generateId('t2-2');
  const t3_1 = generateId('t3-1');
  const t3_2 = generateId('t3-2');

  // Persona-neutral sequence — reads correctly for tech, business, and learning alike.
  return [
    {
      id: m1Id,
      goalId,
      title: 'Phase 1: Architecture & Planning',
      description: `Clarify initial scope and setup for ${title}`,
      order: 1,
      isCompleted: false,
      tasks: [
        {
          id: t1_1,
          milestoneId: m1Id,
          goalId,
          title: `Define specifications and success metrics for "${title}"`,
          description: 'Outline requirements and deliverables.',
          estimatedMinutes: 20,
          energyLevel: 'medium',
          context: 'creative',
          isCompleted: false,
          order: 1,
        },
        {
          id: t1_2,
          milestoneId: m1Id,
          goalId,
          title: `Configure workspace, dependencies & assets for "${title}"`,
          description: 'Prepare working environment and files.',
          estimatedMinutes: 20,
          energyLevel: 'low',
          context: 'quick_win',
          isCompleted: false,
          order: 2,
          prerequisites: [t1_1],
        },
      ],
    },
    {
      id: m2Id,
      goalId,
      title: 'Phase 2: Core Execution & Build',
      description: `Execute primary deliverables for ${title}`,
      order: 2,
      isCompleted: false,
      tasks: [
        {
          id: t2_1,
          milestoneId: m2Id,
          goalId,
          title: `Build primary core deliverable for "${title}"`,
          description: 'Focus on the main value bottleneck.',
          estimatedMinutes: 60,
          energyLevel: 'high',
          context: 'deep_work',
          isCompleted: false,
          order: 1,
          prerequisites: [t1_2],
        },
        {
          id: t2_2,
          milestoneId: m2Id,
          goalId,
          title: `Integrate supporting components and workflows for "${title}"`,
          description: 'Connect dependent modules and features.',
          estimatedMinutes: 45,
          energyLevel: 'medium',
          context: 'deep_work',
          isCompleted: false,
          order: 2,
          prerequisites: [t2_1],
        },
      ],
    },
    {
      id: m3Id,
      goalId,
      title: 'Phase 3: Review, Polish & Completion',
      description: `Polish and verify ${title}`,
      order: 3,
      isCompleted: false,
      tasks: [
        {
          id: t3_1,
          milestoneId: m3Id,
          goalId,
          title: `Perform thorough review, testing, and UI polish for "${title}"`,
          description: 'Fix edge cases and refine quality.',
          estimatedMinutes: 30,
          energyLevel: 'medium',
          context: 'creative',
          isCompleted: false,
          order: 1,
          prerequisites: [t2_2],
        },
        {
          id: t3_2,
          milestoneId: m3Id,
          goalId,
          title: `Final verification and celebrate completion of "${title}"`,
          description: 'Confirm deliverable meets all criteria.',
          estimatedMinutes: 15,
          energyLevel: 'low',
          context: 'quick_win',
          isCompleted: false,
          order: 2,
          prerequisites: [t3_1],
        },
      ],
    },
  ];
}

export function breakDownTask(task: TaskItem): TaskItem[] {
  const shortTitle = task.title.length > 25 ? task.title.slice(0, 25) + '…' : task.title;
  return [
    {
      id: generateId('sub-1'),
      milestoneId: task.milestoneId,
      goalId: task.goalId,
      title: `Step 1: Prep for "${shortTitle}"`,
      description: 'Remove distractions, prepare your workspace, and outline initial moves.',
      estimatedMinutes: 5,
      energyLevel: 'low',
      context: 'quick_win',
      isCompleted: false,
      order: task.order * 10 + 1,
      parentTaskId: task.id,
    },
    {
      id: generateId('sub-2'),
      milestoneId: task.milestoneId,
      goalId: task.goalId,
      title: `Step 2: Core effort on "${shortTitle}"`,
      description: 'Channel high-leverage focus into the central deliverable.',
      estimatedMinutes: 15,
      energyLevel: 'medium',
      context: 'deep_work',
      isCompleted: false,
      order: task.order * 10 + 2,
      parentTaskId: task.id,
    },
    {
      id: generateId('sub-3'),
      milestoneId: task.milestoneId,
      goalId: task.goalId,
      title: `Step 3: Log & finalize "${shortTitle}"`,
      description: 'Verify outcome, document key insights, and prepare next session.',
      estimatedMinutes: 10,
      energyLevel: 'low',
      context: 'quick_win',
      isCompleted: false,
      order: task.order * 10 + 3,
      parentTaskId: task.id,
    },
  ];
}
