import { executeStructuredTask } from '../config';
import { AIRoadmapOutputSchema, AIRoadmapOutput } from './schema';
import { ROADMAP_ARCHITECT_SYSTEM_PROMPT, buildRoadmapUserPrompt } from './prompts';
import { AIRoadmapRequest } from '../types';
import { GoalCategory } from '@/types';
import { detectCategory } from '@/lib/categories';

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

function generateHeuristicRoadmap(prompt: string, targetDays: number, categoryOverride?: GoalCategory): AIRoadmapOutput {
  const cleaned = prompt.trim();
  const title = cleaned.length < 50 
    ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
    : cleaned.split(' ').slice(0, 6).join(' ') + '...';

  const cat = categoryOverride || detectCategory(prompt);
  const detailLevel = targetDays > 30 ? 'in-depth' : targetDays > 7 ? 'standard' : 'concise';

  // Persona-neutral sequence: reads correctly for tech, business, and learning
  // alike. Only reached when every model provider has failed.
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
