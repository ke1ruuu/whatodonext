'use server';

import { advanceDynamicInterview, verifyGoalPromptIntent } from '@/agents';
import { StepId, Draft, Advance } from '@/lib/goalInterview';

export async function advanceDynamicInterviewAction(
  step: StepId,
  input: string,
  draft: Draft
): Promise<Advance> {
  return await advanceDynamicInterview(step, input, draft);
}

export async function verifyGoalPromptAction(prompt: string) {
  return await verifyGoalPromptIntent(prompt);
}
