import { z } from 'zod';

export const AINextActionOutputSchema = z.object({
  selectedTaskId: z.string().describe('The ID of the optimal task to execute next'),
  reason: z.string().describe('Compelling 1-sentence explanation of why this task is the highest leverage move right now'),
  momentumTip: z.string().optional().describe('Actionable tip to get started effortlessly'),
});

export type AINextActionOutput = z.infer<typeof AINextActionOutputSchema>;
