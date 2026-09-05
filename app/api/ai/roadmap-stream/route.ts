import { NextRequest } from 'next/server';
import { buildGoalWithAIAgent } from '@/agents';
import { createGoalAction } from '@/app/actions/goals';
import { GoalCategory } from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  try {
    const body = await req.json();
    const { prompt, category, targetDays } = body as {
      prompt: string;
      category?: GoalCategory;
      targetDays?: number;
    };

    if (!prompt || typeof prompt !== 'string') {
      return new Response(JSON.stringify({ error: 'Prompt is required' }), { status: 400 });
    }

    const stream = new ReadableStream({
      async start(controller) {
        const sendEvent = (event: string, data: any) => {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        };

        // Step 1: Initializing Architect
        sendEvent('thinking', {
          step: 1,
          message: `Synthesizing dynamic roadmap for ${targetDays || 14}-day execution...`,
        });

        try {
          const goal = await buildGoalWithAIAgent({
            prompt,
            category,
            targetDays,
          });

          // Step 2: Progressive Milestone Emit
          for (let i = 0; i < goal.milestones.length; i++) {
            const m = goal.milestones[i];
            sendEvent('phase', {
              phaseIndex: i + 1,
              totalPhases: goal.milestones.length,
              milestone: m,
              message: `Synthesized ${m.title} (${m.tasks.length} actions)`,
            });
            await new Promise((r) => setTimeout(r, 60));
          }

          // Automatically persist to Neon database
          try {
            await createGoalAction(goal);
          } catch (dbErr) {
            console.warn('[Roadmap Stream] DB auto-save notice:', dbErr);
          }

          // Step 4: Final Complete Goal
          sendEvent('complete', {
            goal,
            message: `Roadmap fully constructed with ${goal.milestones.length} phases!`,
          });
        } catch (err: any) {
          sendEvent('error', {
            message: err?.message || 'Failed to construct roadmap with AI agent',
          });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  } catch (error: any) {
    return new Response(JSON.stringify({ error: error?.message || 'Server error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
