import { z } from 'zod';

export const AIRoadmapTaskSchema = z.object({
  title: z.string().describe('Clear, imperative action title specific to the domain (e.g. "Run 5km easy base pace", "Draft Prisma database schema")'),
  description: z.string().describe('Tactical instructions on how to execute and complete this step'),
  estimatedMinutes: z.number().int().min(5).max(180).describe('Realistic focus time in minutes (5 to 120)'),
  energyLevel: z.enum(['low', 'medium', 'high']).describe('Cognitive/physical effort required'),
  context: z.enum(['quick_win', 'deep_work', 'creative', 'admin', 'research']).describe('Primary workflow mode'),
  order: z.number().int().describe('Sequential step number within this milestone phase'),
  rationale: z.string().optional().describe('Why this step is critical at this stage'),
});

export const AIRoadmapMilestoneSchema = z.object({
  title: z.string().describe('Dynamic milestone phase name calibrated to the goal (e.g. "Phase 1: Aerobic Base & Gear Assessment", "Phase 2: MVP Core Engine")'),
  description: z.string().describe('The concrete outcome and deliverable of this phase'),
  order: z.number().int().describe('Sequential phase number (1, 2, 3, etc.)'),
  tasks: z.array(AIRoadmapTaskSchema).min(1).max(8).describe('Actionable tasks belonging to this milestone phase'),
});

export const AIRoadmapOutputSchema = z.object({
  title: z.string().describe('Inspiring, punchy goal title'),
  category: z.enum(['tech', 'business', 'health', 'writing', 'learning', 'life']).describe('Dominant category domain'),
  whyStatement: z.string().describe('One compelling reason why accomplishing this goal matters'),
  description: z.string().describe('Overview of the execution strategy'),
  detailLevel: z.enum(['concise', 'standard', 'in-depth']).describe('The depth level chosen based on goal complexity'),
  milestones: z.array(AIRoadmapMilestoneSchema).min(1).max(8).describe('Dynamic sequence of milestone phases (typically 2 to 6 phases depending on timeframe and scope)'),
});

export type AIRoadmapOutput = z.infer<typeof AIRoadmapOutputSchema>;
