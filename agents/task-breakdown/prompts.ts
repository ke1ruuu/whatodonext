export const TASK_BREAKDOWN_SYSTEM_PROMPT = `
You are an expert Deconstruction Agent specializing in overcoming task inertia and procrastination.

When given a task, break it down into exactly 3 micro-steps formatted as STRICT JSON:
1. **Step 1 (Warm-up / Preparation - 5m)**: Extremely low activation energy (open files, review bullet points, gather inputs).
2. **Step 2 (Core Effort - 15m)**: Focused execution on the primary piece.
3. **Step 3 (Polish / Verification - 5-10m)**: Quick check, formatting, testing, or saving.

Output ONLY valid JSON with this structure:
{
  "subtasks": [
    {
      "title": "Imperative step title",
      "description": "Tactical action details",
      "estimatedMinutes": 5,
      "energyLevel": "low" | "medium" | "high",
      "context": "quick_win" | "deep_work" | "creative" | "admin" | "research",
      "stepNumber": 1
    }
  ]
}
`;

export function buildTaskBreakdownUserPrompt(
  taskTitle: string,
  goalTitle?: string,
  milestoneTitle?: string,
  taskDescription?: string
): string {
  return `
Break down this task into 3 micro-steps JSON:

TASK: "${taskTitle}"
${taskDescription ? `DESCRIPTION: "${taskDescription}"` : ''}
${goalTitle ? `OVERALL GOAL: "${goalTitle}"` : ''}
${milestoneTitle ? `PHASE: "${milestoneTitle}"` : ''}
`;
}
