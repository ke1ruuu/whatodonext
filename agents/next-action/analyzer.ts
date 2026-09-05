import { generateObject } from 'ai';
import { getAIModel, OPENROUTER_PRIMARY_MODEL, OPENROUTER_FALLBACK_MODELS } from '../config';
import { AINextActionOutputSchema, AINextActionOutput } from './schema';
import { NEXT_ACTION_SYSTEM_PROMPT } from './prompts';
import { Goal, FilterOptions } from '@/types';

export async function analyzeNextActionWithAI(goal: Goal, filters?: FilterOptions): Promise<AINextActionOutput | null> {
  const uncompletedTasks: { id: string; title: string; milestone: string; minutes: number; energy: string; context: string }[] = [];
  
  for (const m of goal.milestones || []) {
    for (const t of m.tasks || []) {
      if (!t.isCompleted) {
        uncompletedTasks.push({
          id: t.id,
          title: t.title,
          milestone: m.title,
          minutes: t.estimatedMinutes,
          energy: t.energyLevel,
          context: t.context,
        });
      }
    }
  }

  if (uncompletedTasks.length === 0) return null;

  const promptText = `
GOAL: "${goal.title}" (${goal.category})
AVAILABLE UNCOMPLETED TASKS:
${JSON.stringify(uncompletedTasks, null, 2)}

USER FILTERS / CONSTRAINTS:
${JSON.stringify(filters || {}, null, 2)}

Select the single best task ID to do next and provide a motivating 1-sentence reason.
`;

  const modelsToTry = Array.from(new Set([OPENROUTER_PRIMARY_MODEL, ...OPENROUTER_FALLBACK_MODELS]));

  for (const modelId of modelsToTry) {
    try {
      const model = getAIModel(modelId);
      const { object } = await generateObject({
        model,
        schema: AINextActionOutputSchema,
        system: NEXT_ACTION_SYSTEM_PROMPT,
        prompt: promptText,
        temperature: 0.2,
      });

      return object;
    } catch (err) {
      console.warn(`[AI Next Action] Model ${modelId} failed, trying next:`, err);
    }
  }

  return null;
}
