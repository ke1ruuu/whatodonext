import { executeStructuredTask } from '../config';
import { AIRoadmapOutputSchema, AIRoadmapOutput } from './schema';
import { ROADMAP_ARCHITECT_SYSTEM_PROMPT, buildRoadmapUserPrompt } from './prompts';
import { AIRoadmapRequest } from '../types';
import { GoalCategory } from '@/types';

export async function generateAIRoadmap(request: AIRoadmapRequest): Promise<AIRoadmapOutput> {
  const { prompt, targetDays = 14, category } = request;
  const detectedCat = category || detectCategory(prompt);

  try {
    return await executeStructuredTask({
      system: ROADMAP_ARCHITECT_SYSTEM_PROMPT,
      prompt: buildRoadmapUserPrompt(prompt, targetDays, detectedCat),
      schema: AIRoadmapOutputSchema,
      temperature: 0.4,
      taskType: 'roadmap',
      cachePayload: { prompt: prompt.trim().toLowerCase(), targetDays, category: detectedCat },
      semanticCategory: detectedCat,
      semanticPrompt: prompt.trim(),
    });
  } catch (err) {
    console.warn('[AI Roadmap Agent] Core and fallback AI models failed, using generative heuristic fallback:', err);
    return generateHeuristicRoadmap(prompt, targetDays, detectedCat);
  }
}

export function detectCategory(prompt: string): GoalCategory {
  const p = prompt.toLowerCase();
  if (
    p.includes('run') ||
    p.includes('km') ||
    p.includes('mile') ||
    p.includes('marathon') ||
    p.includes('jog') ||
    p.includes('gym') ||
    p.includes('workout') ||
    p.includes('diet') ||
    p.includes('health') ||
    p.includes('weight') ||
    p.includes('sleep') ||
    p.includes('fitness') ||
    p.includes('cardio')
  ) {
    return 'health';
  }
  if (
    p.includes('code') ||
    p.includes('app') ||
    p.includes('software') ||
    p.includes('dev') ||
    p.includes('api') ||
    p.includes('tech') ||
    p.includes('website') ||
    p.includes('ios') ||
    p.includes('react') ||
    p.includes('next.js') ||
    p.includes('database') ||
    p.includes('backend')
  ) {
    return 'tech';
  }
  if (
    p.includes('saas') ||
    p.includes('launch') ||
    p.includes('business') ||
    p.includes('revenue') ||
    p.includes('sales') ||
    p.includes('pricing') ||
    p.includes('stripe') ||
    p.includes('client') ||
    p.includes('customer') ||
    p.includes('market')
  ) {
    return 'business';
  }
  if (
    p.includes('write') ||
    p.includes('book') ||
    p.includes('blog') ||
    p.includes('article') ||
    p.includes('essay') ||
    p.includes('newsletter') ||
    p.includes('publish') ||
    p.includes('story') ||
    p.includes('chapter')
  ) {
    return 'writing';
  }
  if (
    p.includes('learn') ||
    p.includes('course') ||
    p.includes('study') ||
    p.includes('read') ||
    p.includes('exam') ||
    p.includes('certification') ||
    p.includes('master')
  ) {
    return 'learning';
  }
  return 'life';
}

function generateHeuristicRoadmap(prompt: string, targetDays: number, categoryOverride?: GoalCategory): AIRoadmapOutput {
  const cleaned = prompt.trim();
  const title = cleaned.length < 50 
    ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
    : cleaned.split(' ').slice(0, 6).join(' ') + '...';

  const cat = categoryOverride || detectCategory(prompt);
  const detailLevel = targetDays > 30 ? 'in-depth' : targetDays > 7 ? 'standard' : 'concise';

  if (cat === 'health') {
    const isLongDistance = prompt.toLowerCase().includes('20') || prompt.toLowerCase().includes('marathon') || targetDays >= 28;

    const milestones: AIRoadmapOutput['milestones'] = [
      {
        title: 'Phase 1: Baseline Assessment & Athletic Staging',
        description: `Establish cardiovascular baseline and prepare equipment for ${title}`,
        order: 1,
        tasks: [
          {
            title: `Execute easy aerobic baseline assessment run`,
            description: 'Run at conversational pace to calculate baseline heart rate and pacing.',
            estimatedMinutes: 30,
            energyLevel: 'low' as const,
            context: 'quick_win' as const,
            order: 1,
          },
          {
            title: `Inspect running shoes, hydration gear, and map safe training loops`,
            description: 'Verify gear readiness and plan routes with hydration checkpoints.',
            estimatedMinutes: 20,
            energyLevel: 'low' as const,
            context: 'admin' as const,
            order: 2,
          },
        ],
      },
      {
        title: 'Phase 2: Aerobic Volume & Lactate Threshold Building',
        description: `Increase weekly mileage and introduce tempo pacing`,
        order: 2,
        tasks: [
          {
            title: `Complete 5km to 8km tempo run at targeted race pace`,
            description: 'Hold consistent comfortably-hard pace to expand aerobic capacity.',
            estimatedMinutes: 45,
            energyLevel: 'high' as const,
            context: 'deep_work' as const,
            order: 1,
          },
          {
            title: `Perform interval speed repeats (4 x 800m with 2m recovery)`,
            description: 'Sharpen speed endurance and improve VO2 max output.',
            estimatedMinutes: 35,
            energyLevel: 'high' as const,
            context: 'deep_work' as const,
            order: 2,
          },
        ],
      },
    ];

    if (isLongDistance) {
      milestones.push({
        title: 'Phase 3: Progressive Distance & Overload Mileage',
        description: `Push toward intermediate milestone distance with hydration fueling`,
        order: 3,
        tasks: [
          {
            title: `Execute 12km to 15km endurance long run`,
            description: 'Maintain steady aerobic pace and test energy gel/electrolyte timing.',
            estimatedMinutes: 75,
            energyLevel: 'high' as const,
            context: 'deep_work' as const,
            order: 1,
          },
          {
            title: `Active recovery session and targeted leg mobility stretching`,
            description: 'Foam roll calves, hamstrings, and quads to accelerate muscular repair.',
            estimatedMinutes: 25,
            energyLevel: 'low' as const,
            context: 'quick_win' as const,
            order: 2,
          },
        ],
      });
    }

    milestones.push({
      title: isLongDistance ? 'Phase 4: Peak Distance Attempt & Taper Execution' : 'Phase 3: Final Target Distance & Recovery',
      description: `Complete target distance effort and execute post-run recovery`,
      order: milestones.length + 1,
      tasks: [
        {
          title: `Run 3km light shake-out session to activate muscles`,
          description: 'Keep legs loose with light strides without inducing fatigue.',
          estimatedMinutes: 20,
          energyLevel: 'low' as const,
          context: 'quick_win' as const,
          order: 1,
        },
        {
          title: `Execute target distance run for "${title}"`,
          description: 'Pace evenly from the start, maintain hydration, and finish strong.',
          estimatedMinutes: 90,
          energyLevel: 'high' as const,
          context: 'deep_work' as const,
          order: 2,
        },
        {
          title: `Post-run recovery stretching, electrolyte rehydration & log metrics`,
          description: 'Log completion time and celebration metrics.',
          estimatedMinutes: 20,
          energyLevel: 'low' as const,
          context: 'quick_win' as const,
          order: 3,
        },
      ],
    });

    return {
      title,
      category: 'health',
      whyStatement: `Build physical stamina, discipline, and endurance to accomplish "${title}".`,
      description: `A dynamic ${milestones.length}-phase athletic progression for ${title}.`,
      detailLevel,
      milestones,
    };
  }

  // Default / Other Domains: Dynamic 3 to 4 phases
  return {
    title,
    category: cat,
    whyStatement: `Execute with clarity and momentum to achieve "${title}".`,
    description: `A focused ${targetDays}-day execution roadmap for "${title}".`,
    detailLevel,
    milestones: [
      {
        title: 'Phase 1: Foundations & Scope Definition',
        description: `Clarify initial requirements, constraints, and staging for ${title}`,
        order: 1,
        tasks: [
          {
            title: `Draft core specifications and success criteria for "${title}"`,
            description: 'Define clear deliverables and eliminate ambiguity.',
            estimatedMinutes: 25,
            energyLevel: 'medium' as const,
            context: 'creative' as const,
            order: 1,
          },
          {
            title: `Prepare resources, workspace, and initial assets for "${title}"`,
            description: 'Stage all necessary materials to eliminate startup friction.',
            estimatedMinutes: 20,
            energyLevel: 'low' as const,
            context: 'quick_win' as const,
            order: 2,
          },
        ],
      },
      {
        title: 'Phase 2: Core High-Leverage Execution',
        description: `Channel focus into the centerpiece deliverable of ${title}`,
        order: 2,
        tasks: [
          {
            title: `Execute primary deliverable for "${title}"`,
            description: 'Complete the main high-value bottleneck.',
            estimatedMinutes: 60,
            energyLevel: 'high' as const,
            context: 'deep_work' as const,
            order: 1,
          },
          {
            title: `Complete secondary supporting components and integrations`,
            description: 'Connect dependent elements for a cohesive outcome.',
            estimatedMinutes: 45,
            energyLevel: 'medium' as const,
            context: 'deep_work' as const,
            order: 2,
          },
        ],
      },
      {
        title: 'Phase 3: Polish, Verification & Final Delivery',
        description: `Refine, verify, and complete ${title}`,
        order: 3,
        tasks: [
          {
            title: `Audit, review, and polish deliverables for "${title}"`,
            description: 'Ensure quality standards and elevate the craft.',
            estimatedMinutes: 30,
            energyLevel: 'medium' as const,
            context: 'creative' as const,
            order: 1,
          },
          {
            title: `Final verification and celebrate completion of "${title}"`,
            description: 'Lock in milestone achievement and document lessons learned.',
            estimatedMinutes: 15,
            energyLevel: 'low' as const,
            context: 'quick_win' as const,
            order: 2,
          },
        ],
      },
    ],
  };
}
