import { Goal, GoalCategory, Milestone, TaskItem } from '@/types';

// Helper to generate unique IDs
export function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 7)}`;
}

// Determine likely category from prompt text
export function detectCategory(prompt: string): GoalCategory {
  const p = prompt.toLowerCase();
  if (
    p.includes('run') ||
    p.includes('km') ||
    p.includes('mile') ||
    p.includes('marathon') ||
    p.includes('jog') ||
    p.includes('gym') ||
    p.includes('workout') ||
    p.includes('diet') ||
    p.includes('health') ||
    p.includes('weight') ||
    p.includes('sleep') ||
    p.includes('fitness') ||
    p.includes('cardio')
  ) {
    return 'health';
  }
  if (
    p.includes('code') ||
    p.includes('app') ||
    p.includes('software') ||
    p.includes('dev') ||
    p.includes('api') ||
    p.includes('tech') ||
    p.includes('website') ||
    p.includes('ios') ||
    p.includes('swift') ||
    p.includes('react') ||
    p.includes('next.js') ||
    p.includes('database')
  ) {
    return 'tech';
  }
  if (
    p.includes('saas') ||
    p.includes('launch') ||
    p.includes('business') ||
    p.includes('revenue') ||
    p.includes('market') ||
    p.includes('sales') ||
    p.includes('pricing') ||
    p.includes('stripe') ||
    p.includes('client') ||
    p.includes('customer')
  ) {
    return 'business';
  }
  if (
    p.includes('write') ||
    p.includes('book') ||
    p.includes('blog') ||
    p.includes('article') ||
    p.includes('essay') ||
    p.includes('newsletter') ||
    p.includes('publish') ||
    p.includes('novel') ||
    p.includes('chapter')
  ) {
    return 'writing';
  }
  if (
    p.includes('learn') ||
    p.includes('course') ||
    p.includes('study') ||
    p.includes('read') ||
    p.includes('master') ||
    p.includes('exam') ||
    p.includes('certification')
  ) {
    return 'learning';
  }
  return 'life';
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

  const milestonesData = generateDynamicMilestones(title, prompt, goalId, category);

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

function getCategoryColor(category: GoalCategory): string {
  switch (category) {
    case 'tech': return 'from-blue-500 to-indigo-600';
    case 'business': return 'from-amber-500 to-orange-600';
    case 'health': return 'from-emerald-500 to-teal-600';
    case 'writing': return 'from-purple-500 to-pink-600';
    case 'learning': return 'from-sky-500 to-cyan-600';
    case 'life': return 'from-rose-500 to-red-600';
  }
}

function generateDynamicMilestones(title: string, prompt: string, goalId: string, category: GoalCategory): Milestone[] {
  const m1Id = generateId('m1');
  const m2Id = generateId('m2');
  const m3Id = generateId('m3');

  const t1_1 = generateId('t1-1');
  const t1_2 = generateId('t1-2');
  const t2_1 = generateId('t2-1');
  const t2_2 = generateId('t2-2');
  const t3_1 = generateId('t3-1');
  const t3_2 = generateId('t3-2');

  if (category === 'health') {
    return [
      {
        id: m1Id,
        goalId,
        title: 'Phase 1: Baseline Assessment & Gear Preparation',
        description: `Establish baseline fitness and prepare athletic gear for ${title}`,
        order: 1,
        isCompleted: false,
        tasks: [
          {
            id: t1_1,
            milestoneId: m1Id,
            goalId,
            title: `Execute easy aerobic baseline assessment for "${title}"`,
            description: 'Run/exercise at conversational pace to establish baseline heart rate and pacing.',
            estimatedMinutes: 30,
            energyLevel: 'low',
            context: 'quick_win',
            isCompleted: false,
            order: 1,
          },
          {
            id: t1_2,
            milestoneId: m1Id,
            goalId,
            title: `Prepare footwear, hydration strategy, and training route`,
            description: 'Inspect shoes and map out safe distance loops with hydration points.',
            estimatedMinutes: 20,
            energyLevel: 'low',
            context: 'admin',
            isCompleted: false,
            order: 2,
            prerequisites: [t1_1],
          },
        ],
      },
      {
        id: m2Id,
        goalId,
        title: 'Phase 2: Progressive Distance & Interval Conditioning',
        description: `Build stamina, speed endurance, and milestone distances`,
        order: 2,
        isCompleted: false,
        tasks: [
          {
            id: t2_1,
            milestoneId: m2Id,
            goalId,
            title: `Execute interval tempo conditioning session for "${title}"`,
            description: 'High tempo repeat intervals with active recovery to increase lactate threshold.',
            estimatedMinutes: 45,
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
            title: `Execute intermediate long-distance endurance training`,
            description: 'Steady endurance run pushing toward target volume.',
            estimatedMinutes: 60,
            energyLevel: 'high',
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
        title: 'Phase 3: Peak Distance Challenge & Recovery',
        description: `Complete target distance and execute recovery regimen`,
        order: 3,
        isCompleted: false,
        tasks: [
          {
            id: t3_1,
            milestoneId: m3Id,
            goalId,
            title: `Execute peak target distance run for "${title}"`,
            description: 'Pace evenly from start to finish and conquer the target distance.',
            estimatedMinutes: 90,
            energyLevel: 'high',
            context: 'deep_work',
            isCompleted: false,
            order: 1,
            prerequisites: [t2_2],
          },
          {
            id: t3_2,
            milestoneId: m3Id,
            goalId,
            title: `Post-run recovery stretching, electrolyte hydration, and log metrics`,
            description: 'Log completion time and pace metrics to celebrate progress.',
            estimatedMinutes: 20,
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

  if (category === 'writing') {
    return [
      {
        id: m1Id,
        goalId,
        title: 'Phase 1: Thesis, Outline & Research',
        description: `Define narrative structure and key points for ${title}`,
        order: 1,
        isCompleted: false,
        tasks: [
          {
            id: t1_1,
            milestoneId: m1Id,
            goalId,
            title: `Draft structural outline and core thesis for "${title}"`,
            description: 'Outline key sections and main arguments.',
            estimatedMinutes: 30,
            energyLevel: 'medium',
            context: 'creative',
            isCompleted: false,
            order: 1,
          },
          {
            id: t1_2,
            milestoneId: m1Id,
            goalId,
            title: `Gather references, citations, and supporting stories`,
            description: 'Collect key quotes and data points.',
            estimatedMinutes: 20,
            energyLevel: 'low',
            context: 'research',
            isCompleted: false,
            order: 2,
            prerequisites: [t1_1],
          },
        ],
      },
      {
        id: m2Id,
        goalId,
        title: 'Phase 2: Focused Draft Writing Sprint',
        description: `Write the full rough draft from start to finish`,
        order: 2,
        isCompleted: false,
        tasks: [
          {
            id: t2_1,
            milestoneId: m2Id,
            goalId,
            title: `Write the complete rough draft for "${title}"`,
            description: 'Channel focus into uninterrupted drafting.',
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
            title: `Execute developmental edit and tighten paragraph flow`,
            description: 'Cut fluff, clarify points, and sharpen voice.',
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
        title: 'Phase 3: Line Proofreading & Publishing',
        description: `Polish prose and share final piece`,
        order: 3,
        isCompleted: false,
        tasks: [
          {
            id: t3_1,
            milestoneId: m3Id,
            goalId,
            title: `Final proofreading and typography check for "${title}"`,
            description: 'Catch grammar errors and format clean headings.',
            estimatedMinutes: 25,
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
            title: `Publish or submit completed piece and log celebration`,
            description: 'Ship to your audience or submit to platform.',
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

  // Default: Tech / Standard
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
      description: 'Remove distractions, prepare gear or workspace, and outline initial moves.',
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
      description: 'Channel high-leverage focus into the central deliverable or training sprint.',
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
