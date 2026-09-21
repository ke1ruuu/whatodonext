import { Goal, GoalCategory, TaskItem, FilterOptions } from '@/types';
import { GoalBrief, InterviewTurn, OutlinePhase } from '@/lib/goalInterview';

/**
 * Client for the Python agent service (`services/agents`).
 *
 * Two transports, chosen by environment:
 *
 * - **HTTP** (default) — plain REST against a running FastAPI service. Used for
 *   local development and any self-hosted deployment.
 * - **AgentCore** — set `AGENTS_RUNTIME_ARN` and calls go through
 *   `InvokeAgentRuntime` instead. AgentCore exposes one endpoint carrying an
 *   opaque payload, so the REST paths become `op` names in that payload; the
 *   service dispatches them back to the same handlers.
 *
 * Auth differs accordingly: HTTP uses the shared `X-Agents-Token`, AgentCore
 * uses AWS SigV4 — reaching the runtime at all requires
 * `bedrock-agentcore:InvokeAgentRuntime`.
 *
 * Only server-side code may import this module. Neither the service token nor
 * AWS credentials may reach a browser bundle.
 */

const BASE_URL = (process.env.AGENTS_SERVICE_URL || 'http://127.0.0.1:8787').replace(/\/$/, '');
const SERVICE_TOKEN = process.env.AGENTS_SERVICE_TOKEN || '';
const RUNTIME_ARN = process.env.AGENTS_RUNTIME_ARN || '';
const AWS_REGION = process.env.AWS_REGION || 'us-east-1';

/** True when calls should go through Bedrock AgentCore rather than plain HTTP. */
export function usingAgentCore(): boolean {
  return Boolean(RUNTIME_ARN);
}

/** REST path -> AgentCore op name. */
const OP_FOR_PATH: Record<string, string> = {
  '/agents/intent/verify': 'intent.verify',
  '/agents/interview/starter': 'interview.starter',
  '/agents/interview/advance': 'interview.advance',
  '/agents/roadmap': 'roadmap',
  '/agents/task-breakdown': 'task-breakdown',
  '/agents/task-research': 'task-research',
  '/agents/next-action': 'next-action',
};

/**
 * AgentCore requires a runtime session id of at least 33 characters; a shorter
 * one is rejected by the API rather than truncated.
 */
function sessionId(seed?: string): string {
  const base = seed && seed.length >= 33 ? seed : `wtdn-${crypto.randomUUID()}-${crypto.randomUUID()}`;
  return base.slice(0, 128);
}

async function invokeAgentCore<T>(op: string, body: unknown): Promise<T> {
  const { BedrockAgentCoreClient, InvokeAgentRuntimeCommand } = await import(
    '@aws-sdk/client-bedrock-agentcore'
  );
  const client = new BedrockAgentCoreClient({ region: AWS_REGION });

  const response = await client.send(
    new InvokeAgentRuntimeCommand({
      agentRuntimeArn: RUNTIME_ARN,
      runtimeSessionId: sessionId(),
      contentType: 'application/json',
      payload: new TextEncoder().encode(JSON.stringify({ op, ...(body as object) })),
    }),
  );

  const raw = await response.response?.transformToString();
  const parsed = raw ? JSON.parse(raw) : {};

  if (parsed.error) {
    // Map the service's error codes onto the same statuses the HTTP transport
    // produces, so callers branch identically whichever transport is active.
    const status =
      parsed.code === 'off_scope' || parsed.code === 'bad_request'
        ? 422
        : parsed.code === 'agent_unavailable'
          ? 503
          : 500;
    throw new AgentServiceError(parsed.error, status);
  }
  return parsed.result as T;
}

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
  if (usingAgentCore()) {
    const op = OP_FOR_PATH[path];
    if (!op) throw new AgentServiceError(`No AgentCore op for ${path}`, 500);
    return invokeAgentCore<T>(op, body);
  }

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
 *
 * Both transports emit byte-identical events — the service builds them in one
 * place — so the route handler parses the same stream either way.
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
  if (usingAgentCore()) {
    const { BedrockAgentCoreClient, InvokeAgentRuntimeCommand } = await import(
      '@aws-sdk/client-bedrock-agentcore'
    );
    const client = new BedrockAgentCoreClient({ region: AWS_REGION });

    const result = await client.send(
      new InvokeAgentRuntimeCommand({
        agentRuntimeArn: RUNTIME_ARN,
        runtimeSessionId: sessionId(),
        contentType: 'application/json',
        accept: 'text/event-stream',
        payload: new TextEncoder().encode(
          JSON.stringify({ op: 'roadmap.stream', ...body }),
        ),
      }),
    );

    // AgentCore frames each event as `data: {"event":..,"data":..}`. Re-frame it
    // into the `event: X\ndata: {...}` form the route handler and browser already
    // parse, so the transport swap stays invisible above this line.
    const upstream = result.response?.transformToWebStream?.() ?? null;
    if (!upstream) {
      return new Response(null, { status: 502 });
    }

    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    let buffer = '';

    const reframed = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        buffer += decoder.decode(chunk, { stream: true });
        const blocks = buffer.split('\n\n');
        buffer = blocks.pop() ?? '';

        for (const block of blocks) {
          const line = block.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;
          try {
            const { event, data } = JSON.parse(line.slice(6));
            controller.enqueue(
              encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
            );
          } catch {
            // A frame we cannot parse is dropped rather than forwarded as
            // malformed SSE, which would desync the browser's parser.
          }
        }
      },
    });

    return new Response(upstream.pipeThrough(reframed), {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    });
  }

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
