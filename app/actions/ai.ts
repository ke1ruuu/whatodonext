'use server';

import { requireUserId } from '@/lib/session';
import { agents, AgentServiceError, type AgentResearch } from '@/lib/agentClient';
import { Goal, GoalCategory, TaskItem, TaskResource, FilterOptions } from '@/types';
import { addTaskResourcesAction } from '@/app/actions/goals';

/**
 * Server actions over the Python agent service.
 *
 * The signatures are unchanged from when the agents ran in-process, so no
 * component needed editing. The agent service is stateless and never touches
 * the database; reviewed goals are saved by the create action.
 */

export async function generateAIRoadmapAction(
  prompt: string,
  category?: GoalCategory,
  targetDays?: number
): Promise<Goal> {
  await requireUserId();
  const goal = await agents.buildGoal({ prompt, category, targetDays });

  return goal;
}

export async function breakDownTaskWithAIAction(
  task: TaskItem,
  goalTitle: string,
  milestoneTitle: string,
  /** What the person typed in the sheet. Omitted for the one-click breakdown. */
  instruction?: string,
  /** Titles already produced, so a follow-up refines rather than restarting. */
  previousSubtasks?: string[]
): Promise<TaskItem[]> {
  await requireUserId();
  return await agents.breakDownTask({
    taskTitle: task.title,
    taskDescription: task.description,
    goalTitle,
    milestoneTitle,
    parentTask: task,
    instruction: instruction?.trim() || undefined,
    previousSubtasks: previousSubtasks?.slice(0, 8),
  });
}

/**
 * Research one action on the open web, then keep what came back.
 *
 * The agent runs server-side web search, so this is the slowest call in the
 * product — tens of seconds, and longer when the web is unhelpful. Callers
 * should show real progress rather than a spinner.
 *
 * Persistence happens here rather than in the component: the rows are what the
 * page renders, and returning the saved shape means the ids on screen are the
 * ids the delete button will send.
 */
/**
 * What research came back with, or why it did not.
 *
 * A result rather than a thrown error, because Next.js redacts server-action
 * exception messages in production — the client would receive "An error
 * occurred in the Server Components render" and show a generic apology, while
 * the actual cause ("the agent service is not authorized to open a browser")
 * stayed in the server log. The service already writes a message fit to read;
 * returning it is the only way it survives the boundary.
 */
export type ResearchResult =
  | { ok: true; reply: string; resources: TaskResource[] }
  | { ok: false; error: string };

export async function researchTaskAction(
  task: TaskItem,
  goalTitle: string,
  milestoneTitle: string,
  instruction?: string
): Promise<ResearchResult> {
  await requireUserId();
  let found: AgentResearch;
  try {
    found = await agents.researchTask({
      taskTitle: task.title,
      taskDescription: task.description,
      goalTitle,
      milestoneTitle,
      instruction: instruction?.trim() || undefined,
      existingUrls: (task.resources ?? []).map((r) => r.url).slice(0, 20),
    });
  } catch (err) {
    console.error('Research failed:', err);
    if (err instanceof AgentServiceError) {
      // 503 means research itself is unreachable — a deployment fact the
      // person can neither cause nor fix, so say what still works instead of
      // inviting them to retry into the same wall.
      return {
        ok: false,
        error:
          err.status === 503
            ? `${err.message} Breaking the action into steps still works.`
            : err.message,
      };
    }
    return { ok: false, error: 'Could not reach the research agent.' };
  }

  const saved = await addTaskResourcesAction(
    task.id,
    found.resources.map((r) => ({
      title: r.title,
      url: r.url,
      kind: r.kind,
      source: r.source,
      why: r.why,
      minutes: r.minutes ?? undefined,
    }))
  );

  return { ok: true, reply: found.reply, resources: saved };
}

export async function analyzeNextActionAction(
  goal: Goal,
  filters?: FilterOptions
) {
  await requireUserId();
  return await agents.nextAction(goal, filters);
}
