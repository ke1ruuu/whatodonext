import { generateAIRoadmap } from './roadmap/generator';
import { generateAITaskBreakdown } from './task-breakdown/generator';
import { analyzeNextActionWithAI } from './next-action/analyzer';
import { verifyGoalPromptIntent } from './intent-verifier/verifier';
import { advanceDynamicInterview } from './interview/generator';
import { AIRoadmapRequest, AITaskBreakdownRequest } from './types';
import { Goal, Milestone, TaskItem } from '@/types';
import { generateId } from '@/lib/goalDecomposer';
import { getCategoryColor, isObviouslyOffScope, offScopeCopy } from '@/lib/categories';

export {
  generateAIRoadmap,
  generateAITaskBreakdown,
  analyzeNextActionWithAI,
  verifyGoalPromptIntent,
  advanceDynamicInterview,
};
export * from './types';
export * from './config';

/**
 * High-level orchestration: Runs the Roadmap Architect Agent and converts the
 * structured AI output directly into a fully formatted, database-ready Goal entity.
 *
 * Both roadmap entry points — the streaming route and the server action — funnel
 * through here, so the scope guardrail sits at this one choke point. The check is
 * deterministic on purpose: the model's full scope judgment already ran at the
 * interview's `goal` step, so re-verifying would add a call to every build for
 * nothing. This catches direct API callers that skipped the interview.
 */
export async function buildGoalWithAIAgent(request: AIRoadmapRequest): Promise<Goal> {
  const off = isObviouslyOffScope(request.prompt);
  if (off.offScope) {
    throw new Error(offScopeCopy(off.domain).reason);
  }

  const aiOutput = await generateAIRoadmap(request);

  const goalId = generateId('goal');
  const now = new Date();
  const targetDays = request.targetDays || 14;
  const targetDate = new Date(now.getTime() + targetDays * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  let prevTaskId: string | undefined = undefined;

  const milestones: Milestone[] = aiOutput.milestones.map((mSpec, mIdx) => {
    const milestoneId = generateId(`m${mIdx + 1}`);

    const tasks: TaskItem[] = mSpec.tasks.map((tSpec, tIdx) => {
      const taskId = generateId(`t${mIdx + 1}-${tIdx + 1}`);
      const prerequisites: string[] = [];

      if (prevTaskId) {
        prerequisites.push(prevTaskId);
      }
      prevTaskId = taskId;

      return {
        id: taskId,
        milestoneId,
        goalId,
        title: tSpec.title,
        description: tSpec.description,
        estimatedMinutes: tSpec.estimatedMinutes,
        energyLevel: tSpec.energyLevel,
        context: tSpec.context,
        isCompleted: false,
        order: tIdx + 1,
        prerequisites,
      };
    });

    return {
      id: milestoneId,
      goalId,
      title: mSpec.title,
      description: mSpec.description,
      order: mIdx + 1,
      isCompleted: false,
      tasks,
    };
  });

  return {
    id: goalId,
    title: aiOutput.title,
    originalPrompt: request.prompt,
    description: aiOutput.description,
    category: aiOutput.category,
    targetDate,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    icon: aiOutput.category,
    color: getCategoryColor(aiOutput.category),
    whyStatement: aiOutput.whyStatement,
    milestones,
  };
}

/**
 * High-level orchestration: Runs the Task Breakdown Agent and converts the
 * sub-step outputs into TaskItem children for the parent task.
 */
export async function buildSubtasksWithAIAgent(
  parentTask: TaskItem,
  goalTitle: string,
  milestoneTitle: string
): Promise<TaskItem[]> {
  const aiOutput = await generateAITaskBreakdown({
    taskTitle: parentTask.title,
    taskDescription: parentTask.description,
    goalTitle,
    milestoneTitle,
  });

  return aiOutput.subtasks.map((sub, idx) => ({
    id: generateId(`sub-${idx + 1}`),
    milestoneId: parentTask.milestoneId,
    goalId: parentTask.goalId,
    title: sub.title,
    description: sub.description,
    estimatedMinutes: sub.estimatedMinutes,
    energyLevel: sub.energyLevel,
    context: sub.context,
    isCompleted: false,
    order: (parentTask.order * 10) + idx + 1,
    parentTaskId: parentTask.id,
  }));
}
