import { executeTextTask } from '../config';
import { verifyGoalPromptIntent } from '../intent-verifier/verifier';
import { DYNAMIC_INTERVIEW_SYSTEM_PROMPT, buildDynamicWhyPrompt, buildDynamicHorizonPrompt } from './prompts';
import { StepId, Draft, Advance, CATEGORY_LABEL } from '@/lib/goalInterview';
import { GoalCategory } from '@/types';

function parseDays(input: string, fallback: number): number {
  const text = input.toLowerCase();
  const named: [RegExp, number][] = [
    [/\bday\b/, 1],
    [/\b(a|one)\s+week\b/, 7],
    [/\btwo\s+weeks?\b/, 14],
    [/\bthree\s+weeks?\b/, 21],
    [/\b(a|one)\s+month\b/, 30],
    [/\btwo\s+months?\b/, 60],
    [/\b(a\s+)?quarter\b|\bthree\s+months?\b/, 90],
  ];
  const digits = text.match(/\d+/);
  if (digits) {
    const n = parseInt(digits[0], 10);
    const unit = /week/.test(text) ? 7 : /month/.test(text) ? 30 : 1;
    const days = n * unit;
    if (days >= 1 && days <= 730) return days;
  }
  for (const [re, days] of named) {
    if (re.test(text)) return days;
  }
  return fallback;
}

function horizonPhrase(days: number): string {
  if (days % 7 === 0 && days <= 28) {
    const weeks = days / 7;
    return weeks === 1 ? 'a week' : `${weeks} weeks`;
  }
  return `${days} days`;
}

async function generateDynamicText(system: string, prompt: string): Promise<string> {
  return await executeTextTask({
    system,
    prompt,
    temperature: 0.4,
  });
}

export async function advanceDynamicInterview(
  step: StepId,
  input: string,
  draft: Draft
): Promise<Advance> {
  const answer = input.trim();

  switch (step) {
    case 'goal': {
      // 1. Single-Pass Schema Fusion: Verification + Dynamic Framing in 1 roundtrip
      const verification = await verifyGoalPromptIntent(answer);

      if (!verification.isValidGoal) {
        return {
          draft,
          reply: [
            verification.rejectionReason || 'That input does not look like an actionable goal.',
            verification.helpfulTip || 'Try stating a concrete project, fitness milestone, or skill to tackle (e.g. "Run a 10km race in 4 weeks").',
          ],
          next: 'goal',
        };
      }

      const ackLine = verification.conversationalAck || 'Outstanding ambition.';
      const whyLine = verification.whyQuestion || 'Why does this one matter to you most right now?';

      return {
        draft: {
          ...draft,
          prompt: answer,
          category: verification.category || draft.category,
          targetDays: verification.suggestedTimeframeDays || draft.targetDays,
        },
        reply: [
          `${ackLine} ${whyLine}`,
          'This is your North Star anchor on tough days. You can also skip if you prefer.',
        ],
        next: 'why',
      };
    }

    case 'why': {
      const skipped = /^(skip|no|none|nah|later)\b/i.test(answer) || answer === '';
      const userWhy = skipped ? '' : answer;

      let dynamicReply: string[] = [];
      if (!skipped) {
        try {
          const text = await generateDynamicText(
            DYNAMIC_INTERVIEW_SYSTEM_PROMPT,
            buildDynamicHorizonPrompt(draft.prompt, userWhy)
          );
          const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
          dynamicReply = lines.length > 0 ? lines : [
            'Deep motivation noted. How many days or weeks do you want to dedicate to this goal?',
          ];
        } catch {
          dynamicReply = [
            'Strong reason to push through resistance. How many days do you want to give this?',
          ];
        }
      } else {
        dynamicReply = [
          'Understood — we can add the motivation later. How many days or weeks do you want to allocate to this roadmap?',
        ];
      }

      return {
        draft: { ...draft, why: userWhy },
        reply: dynamicReply,
        next: 'horizon',
      };
    }

    case 'horizon': {
      const targetDays = parseDays(answer, draft.targetDays);
      const phrase = horizonPhrase(targetDays);

      return {
        draft: { ...draft, targetDays },
        reply: [
          `Locked in: **${phrase}** of focused execution.`,
          `I classified this under **${CATEGORY_LABEL[draft.category]}**. Change the category below if you would like to adjust it.`,
        ],
        next: 'category',
      };
    }

    case 'category': {
      const picked = (Object.keys(CATEGORY_LABEL) as GoalCategory[]).find(
        (id) => id === answer.toLowerCase() || CATEGORY_LABEL[id].toLowerCase() === answer.toLowerCase()
      );
      const category = picked ?? draft.category;
      const nextDraft: Draft = { ...draft, category };

      return {
        draft: nextDraft,
        reply: [
          `All set! I am ready to construct your custom roadmap for **${nextDraft.prompt}** over **${horizonPhrase(nextDraft.targetDays)}**.`,
          'Click Create Goal to synthesize your milestones and rank your immediate next action.',
        ],
        next: 'review',
      };
    }

    default:
      return { draft, reply: [], next: 'review' };
  }
}
