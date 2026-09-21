'use server';

import { agents } from '@/lib/agentClient';
import { GoalBrief, InterviewTurn, Turn } from '@/lib/goalInterview';

/**
 * One turn of the intake conversation.
 *
 * The transcript goes with every call because the agent chooses its question
 * from what it has not asked yet, and a correction — "actually, six weeks" —
 * only makes sense against the question it answers.
 */
export async function advanceInterviewAction(
  answer: string,
  brief: GoalBrief,
  transcript: Turn[]
): Promise<InterviewTurn> {
  return await agents.advanceInterview({
    answer,
    brief,
    transcript: transcript.map(({ role, text }) => ({ role, text })),
  });
}

export async function verifyGoalPromptAction(prompt: string) {
  return await agents.verifyIntent(prompt);
}

export async function getDynamicOpeningTurnsAction(): Promise<string[]> {
  return await agents.interviewStarter();
}
