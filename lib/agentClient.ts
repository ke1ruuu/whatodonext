import { Goal, GoalCategory, TaskItem, FilterOptions } from '@/types';
import { GoalBrief, InterviewTurn, OutlinePhase } from '@/lib/goalInterview';

/**
 * Client for the Python agent service (`services/agents`).
 *
 * Plain REST against a running FastAPI service, authenticated with the shared
 * `X-Agents-Token`. There used to be a second transport here — Bedrock
 * AgentCore, reached with `InvokeAgentRuntime` and SigV4, which needed the REST
 * paths flattened into `op` names inside an opaque payload and the roadmap
 * stream re-framed on the way back. It is gone along with the rest of the AWS
 * surface, and one transport is the whole reason this file is now short.
 *
 * Only server-side code may import this module: the service token must not
 * reach a browser bundle.
 */

const BASE_URL = (process.env.AGENTS_SERVICE_URL || 'http://127.0.0.1:8787').replace(/\/$/, '');
const SERVICE_TOKEN = process.env.AGENTS_SERVICE_TOKEN || '';

/** Mirrors the intent verifier's response. Formerly agents/intent-verifier/schema.ts. */
export interface GoalIntentVerification {
  isValidGoal: boolean;
  isInScope: boolean;
  offScopeDomain?: string;
  confidence: number;
  category: GoalCategory;
  suggestedTimeframeDays: number;
  conversationalAck: string;
  whyQuestion?: string;
  rejectionReason?: string;
  helpfulTip?: string;
}

/** One page the research agent opened. Mirrors `models.Resource`. */
export interface AgentResource {
  title: string;
  url: string;
  kind: 'doc' | 'article' | 'video' | 'repo' | 'course' | 'tool';
  source: string;
  why: string;
  minutes?: number | null;
}

export interface AgentResearch {
  reply: string;
  resources: AgentResource[];
}

export interface AINextActionOutput {
  selectedTaskId: string;
  reason: string;
  momentumTip?: string;
}

export class AgentServiceError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'AgentServiceError';
  }
}

function headers(): HeadersInit {
  const base: HeadersInit = { 'Content-Type': 'application/json' };
  if (SERVICE_TOKEN) {
    base['X-Agents-Token'] = SERVICE_TOKEN;
  }
  return base;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(body ?? {}),
      cache: 'no-store',
    });
  } catch {
    throw new AgentServiceError(
      `Agent service unreachable at ${BASE_URL}. Is services/agents running?`,
      503,
    );
  }

  if (!response.ok) {
    // FastAPI puts the message in `detail`; fall back to the raw body so a
    // proxy error page does not turn into "[object Object]".
    const raw = await response.text();
    let detail = raw;
    try {
      detail = JSON.parse(raw)?.detail ?? raw;
    } catch {}
    throw new AgentServiceError(detail || response.statusText, response.status);
  }

  return (await response.json()) as T;
}

/**
 * Opens the roadmap SSE stream. The caller owns the response body.
 */
export async function openRoadmapStream(body: {
  prompt: string;
  category?: GoalCategory;
  targetDays?: number;
  /** What the intake conversation learned. Shapes the whole plan. */
  brief?: GoalBrief;
  /** The outline the person watched being drawn and accepted. */
  outline?: OutlinePhase[];
}): Promise<Response> {
  return fetch(`${BASE_URL}/agents/roadmap/stream`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(body),
    cache: 'no-store',
  });
}

export const agents = {
  buildGoal: (body: { prompt: string; category?: GoalCategory; targetDays?: number }) =>
    post<Goal>('/agents/roadmap', body),

  breakDownTask: (body: {
    taskTitle: string;
    taskDescription?: string;
    goalTitle: string;
    milestoneTitle: string;
    parentTask: TaskItem;
    /** What the person asked for, in their words. Absent = default breakdown. */
    instruction?: string;
    /** Steps already produced, so a follow-up refines instead of restarting. */
    previousSubtasks?: string[];
  }) => post<TaskItem[]>('/agents/task-breakdown', body),

  /**
   * The slow call. Server-side web search runs several round trips inside one
   * request, so it takes tens of seconds where every other agent here answers
   * in a few. Callers must show progress, not a spinner that looks stuck.
   */
  researchTask: (body: {
    taskTitle: string;
    taskDescription?: string;
    goalTitle: string;
    milestoneTitle: string;
    instruction?: string;
    /** Links already attached, so a follow-up finds different pages. */
    existingUrls?: string[];
  }) => post<AgentResearch>('/agents/task-research', body),

  verifyIntent: (prompt: string) =>
    post<GoalIntentVerification>('/agents/intent/verify', { prompt }),

  interviewStarter: () => post<string[]>('/agents/interview/starter', {}),

  advanceInterview: (body: {
    answer: string;
    brief: GoalBrief;
    transcript: { role: 'agent' | 'user'; text: string }[];
    sessionId?: string;
  }) => post<InterviewTurn>('/agents/interview/advance', body),

  nextAction: (goal: Goal, filters?: FilterOptions) =>
    post<AINextActionOutput | null>('/agents/next-action', { goal, filters }),
};
