import { executeStructuredTask } from '../config';
import { GoalIntentVerificationSchema, GoalIntentVerification } from './schema';
import { GOAL_INTENT_VERIFIER_SYSTEM_PROMPT, buildIntentVerificationPrompt } from './prompts';
import { OffScopeDomain, detectCategory, isObviouslyOffScope, offScopeCopy } from '@/lib/categories';

interface LocalCheck {
  isQuickFail: boolean;
  /** True when the input is a real goal that simply belongs to another product. */
  offScope?: boolean;
  domain?: OffScopeDomain;
  reason?: string;
  tip?: string;
}

/**
 * Deterministic fast-path guardrail check (< 1ms).
 * Detects common edge cases, single-word greetings, keystroke spam, and injections instantly.
 */
function fastLocalGuardrailCheck(input: string): LocalCheck {
  const trimmed = input.trim();

  if (trimmed.length < 3) {
    return {
      isQuickFail: true,
      reason: 'That prompt is too brief to build a roadmap.',
      tip: 'Try describing what you want to achieve (e.g. "Ship a Next.js SaaS MVP in 30 days" or "Build an iOS app").',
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
      tip: 'Tell me a project, product, or technical skill you want to tackle.',
    };
  }

  const greetings = ['hello', 'hi', 'hey', 'yo', 'howdy', 'sup', 'good morning', 'good evening', 'test', 'testing'];
  if (greetings.includes(trimmed.toLowerCase().replace(/[^a-z]/g, ''))) {
    return {
      isQuickFail: true,
      reason: 'Greetings! To get started, tell me what you want to achieve or build.',
      tip: 'Example: "Get my first 10 paying customers" or "Launch a newsletter with 1,000 subscribers".',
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
      tip: 'Please enter a genuine project, product, or learning goal.',
    };
  }

  // Scope check runs last: every check above is about the input not being a goal
  // at all, while this one is about a real goal that belongs to a different
  // product. Only unambiguous terms live here — anything a technical sentence
  // could plausibly contain is left to the model, which sees the full sentence.
  const off = isObviouslyOffScope(trimmed);
  if (off.offScope) {
    const copy = offScopeCopy(off.domain);
    return { isQuickFail: true, offScope: true, domain: off.domain, reason: copy.reason, tip: copy.tip };
  }

  return { isQuickFail: false };
}

export async function verifyGoalPromptIntent(prompt: string): Promise<GoalIntentVerification> {
  const localCheck = fastLocalGuardrailCheck(prompt);
  if (localCheck.isQuickFail) {
    return {
      // An off-scope prompt is a perfectly valid goal — it is only the wrong
      // product for it. Callers branch on isValidGoal first, so the other
      // quick-fails leave isInScope true rather than claiming to know.
      isValidGoal: Boolean(localCheck.offScope),
      isInScope: !localCheck.offScope,
      offScopeDomain: localCheck.domain,
      confidence: 1.0,
      category: 'tech',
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

  // A provider outage must not become a way around the scope guardrail, so the
  // deterministic check runs here too.
  const off = isObviouslyOffScope(prompt);
  if (off.offScope) {
    const copy = offScopeCopy(off.domain);
    return {
      isValidGoal: true,
      isInScope: false,
      offScopeDomain: off.domain,
      confidence: 0.9,
      category: 'tech',
      suggestedTimeframeDays: 14,
      conversationalAck: '',
      rejectionReason: copy.reason,
      helpfulTip: copy.tip,
    };
  }

  if (words.length >= 2) {
    const category = detectCategory(prompt);
    return {
      isValidGoal: true,
      // Fail open on ambiguous input: a provider outage should not start turning
      // away legitimate technical goals the model would have accepted.
      isInScope: true,
      confidence: 0.85,
      category,
      suggestedTimeframeDays: 14,
      conversationalAck: `Targeting "${prompt.trim()}" is an actionable ${category} goal.`,
      whyQuestion: `Why is achieving "${prompt.trim()}" meaningful to you right now?`,
    };
  }

  return {
    isValidGoal: false,
    isInScope: true,
    confidence: 0.7,
    category: 'tech',
    suggestedTimeframeDays: 14,
    conversationalAck: '',
    rejectionReason: 'That prompt is very short. Tell me a bit more about what you want to achieve.',
    helpfulTip: 'Try adding an action verb (e.g. "Ship a REST API", "Write integration tests", "Build an app").',
  };
}
