import { z } from 'zod';

export const AISubtaskSchema = z.object({
  title: z.string().describe('Clear, imperative sub-step title (e.g. "Draft outline of core 3 points")'),
  description: z.string().describe('Tactical instruction for this bite-sized step (5-15 mins)'),
  estimatedMinutes: z.number().int().min(3).max(30).describe('Estimated focus time in minutes (5 to 15)'),
  energyLevel: z.enum(['low', 'medium', 'high']).describe('Required energy level'),
  context: z.enum(['quick_win', 'deep_work', 'creative', 'admin', 'research']).describe('Context category'),
  stepNumber: z.number().int().describe('Sequential step number (1, 2, or 3)'),
});

export const AITaskBreakdownOutputSchema = z.object({
  subtasks: z.array(AISubtaskSchema).length(3).describe('Exactly 3 progressive sub-steps (Warm-up / Core execution / Polish)'),
});

export type AITaskBreakdownOutput = z.infer<typeof AITaskBreakdownOutputSchema>;
