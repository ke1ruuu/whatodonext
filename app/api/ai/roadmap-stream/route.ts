import { NextRequest } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { openRoadmapStream } from '@/lib/agentClient';
import { GoalCategory } from '@/types';
import type { GoalBrief, OutlinePhase } from '@/lib/goalInterview';

export const dynamic = 'force-dynamic';

/**
 * Proxies the agent service's roadmap stream to the browser.
 *
 * The service is stateless. This route forwards each event immediately;
 * the browser saves the reviewed roadmap once the person chooses Create.
 *
 * The upstream stream is real now. The previous implementation awaited the
 * entire roadmap and then faked progress with a 60ms sleep between milestones;
 * the service streams the model and emits each phase as soon as the structured
 * result validates. Token and heartbeat events keep the progress text live
 * while structured output is still being generated.
 */
export async function POST(req: NextRequest) {
  // Every stream is a model run on this deployment's key: signed-in only.
  const { userId } = await auth();
  if (!userId) {
    return new Response(JSON.stringify({ error: 'Sign in to build a roadmap.' }), { status: 401 });
  }
  const encoder = new TextEncoder();

  try {
    const body = await req.json();
    /* The brief and the outline are what the intake conversation learned and
       what the person watched being drawn. Dropping them here would throw away
       the entire interview at the last hop and hand the planner three fields —
       which is exactly what the conversation exists to stop. */
    const { prompt, category, targetDays, brief, outline } = body as {
      prompt: string;
      category?: GoalCategory;
      targetDays?: number;
      brief?: GoalBrief;
      outline?: OutlinePhase[];
    };

    if (!prompt || typeof prompt !== 'string') {
      return new Response(JSON.stringify({ error: 'Prompt is required' }), { status: 400 });
    }

    const upstream = await openRoadmapStream({
      prompt,
      category,
      targetDays,
      brief,
      outline,
    });

    if (!upstream.ok || !upstream.body) {
      const detail = await upstream.text().catch(() => '');
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              `event: error\ndata: ${JSON.stringify({
                message: detail || 'Agent service unavailable',
              })}\n\n`
            )
          );
          controller.close();
        },
      });
      return new Response(stream, { headers: sseHeaders() });
    }

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();

    const stream = new ReadableStream({
      async start(controller) {
        let buffer = '';

        const flush = (block: string) => {
          controller.enqueue(encoder.encode(`${block}\n\n`));
        };

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const blocks = buffer.split('\n\n');
            buffer = blocks.pop() || '';

            for (const block of blocks) {
              if (block.trim()) flush(block);
            }
          }

          if (buffer.trim()) flush(buffer.trim());
        } catch (err) {
          controller.enqueue(
            encoder.encode(
              `event: error\ndata: ${JSON.stringify({
                message: err instanceof Error ? err.message : 'Roadmap stream failed',
              })}\n\n`
            )
          );
        } finally {
          controller.close();
        }
      },

      cancel() {
        // The user navigated away; stop pulling from the service.
        reader.cancel().catch(() => {});
      },
    });

    return new Response(stream, { headers: sseHeaders() });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Server error';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

function sseHeaders(): HeadersInit {
  return {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
    Connection: 'keep-alive',
  };
}
