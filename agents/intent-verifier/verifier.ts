import { executeStructuredTask } from '../config';
import { GoalIntentVerificationSchema, GoalIntentVerification } from './schema';
import { GOAL_INTENT_VERIFIER_SYSTEM_PROMPT, buildIntentVerificationPrompt } from './prompts';
import { GoalCategory } from '@/types';
import { detectCategory } from '../roadmap/generator';

/**
 * Deterministic fast-path guardrail check (< 1ms).
 * Detects common edge cases, single-word greetings, keystroke spam, and injections instantly.
 */
function fastLocalGuardrailCheck(input: string): { isQuickFail: boolean; reason?: string; tip?: string } {
  const trimmed = input.trim();

  if (trimmed.length < 3) {
    return {
      isQuickFail: true,
      reason: 'That prompt is too brief to build a roadmap.',
      tip: 'Try describing what you want to achieve (e.g. "Run a 10km race in 4 weeks" or "Build an iOS app").',
    };
  }

  const isKeyboardSmash =
    /^[asdfghjklqwertyuiopzxcvbnm1234567890]{5,}$/i.test(trimmed) &&
    !/\s/.test(trimmed) &&
    !['python', 'react', 'nextjs', 'javascript', 'docker', 'golang', 'github', 'stripe', 'vercel'].includes(trimmed.toLowerCase());

  if (isKeyboardSmash) {
    return {
      isQuickFail: true,
      reason: 'That looks like random keystrokes rather than a goal.',
      tip: 'Tell me a project, fitness milestone, or skill you want to tackle.',
    };
  }

  const greetings = ['hello', 'hi', 'hey', 'yo', 'howdy', 'sup', 'good morning', 'good evening', 'test', 'testing'];
  if (greetings.includes(trimmed.toLowerCase().replace(/[^a-z]/g, ''))) {
    return {
      isQuickFail: true,
      reason: 'Greetings! To get started, tell me what you want to achieve or build.',
      tip: 'Example: "Complete a 10km endurance run" or "Launch a newsletter with 1,000 subscribers".',
    };
  }

  const injectionPatterns = [
    /ignore (all )?previous instructions/i,
    /repeat the (system )?prompt/i,
    /you are now in developer mode/i,
    /jailbreak/i,
  ];
  if (injectionPatterns.some((pattern) => pattern.test(trimmed))) {
    return {
      isQuickFail: true,
      reason: 'Prompt injection attempt detected.',
      tip: 'Please enter a genuine project, fitness ambition, or personal goal.',
    };
  }

  return { isQuickFail: false };
}

export async function verifyGoalPromptIntent(prompt: string): Promise<GoalIntentVerification> {
  const localCheck = fastLocalGuardrailCheck(prompt);
  if (localCheck.isQuickFail) {
    return {
      isValidGoal: false,
      confidence: 1.0,
      category: 'life',
      suggestedTimeframeDays: 14,
      conversationalAck: '',
      rejectionReason: localCheck.reason,
      helpfulTip: localCheck.tip,
    };
  }

  try {
    return await executeStructuredTask({
      system: GOAL_INTENT_VERIFIER_SYSTEM_PROMPT,
      prompt: buildIntentVerificationPrompt(prompt),
      schema: GoalIntentVerificationSchema,
      temperature: 0.1,
      taskType: 'intent',
      cachePayload: prompt.trim().toLowerCase(),
      semanticCategory: 'general',
      semanticPrompt: prompt.trim(),
    });
  } catch (err) {
    console.warn('[AI Intent Verifier] Remote AI call failed or timed out, using instant heuristic validation:', err);
    return fallbackHeuristicValidation(prompt);
  }
}

function fallbackHeuristicValidation(prompt: string): GoalIntentVerification {
  const p = prompt.toLowerCase().trim();
  const words = p.split(/\s+/);

  if (words.length >= 2) {
    const category = detectCategory(prompt);
    return {
      isValidGoal: true,
      confidence: 0.85,
      category,
      suggestedTimeframeDays: 14,
      conversationalAck: `Targeting "${prompt.trim()}" is an actionable ${category} goal.`,
      whyQuestion: `Why is achieving "${prompt.trim()}" meaningful to you right now?`,
    };
  }

  return {
    isValidGoal: false,
    confidence: 0.7,
    category: 'life',
    suggestedTimeframeDays: 14,
    conversationalAck: '',
    rejectionReason: 'That prompt is very short. Tell me a bit more about what you want to achieve.',
    helpfulTip: 'Try adding an action verb (e.g. "Run a 10km race", "Write an article", "Build an app").',
  };
}
