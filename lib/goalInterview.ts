import { Goal, GoalCategory } from '@/types';
import { decomposeGoalPrompt, detectCategory, generateId } from './goalDecomposer';

/**
 * The goal interview.
 *
 * Creating a goal used to be a form in a modal: eight fields, all at once,
 * all of them asking you to have already decided. This is the same work as a
 * conversation — one question at a time, each one answerable in a few words,
 * with the decomposer doing the thinking at the end.
 *
 * There is no model behind this. It is a local, deterministic interview over
 * the same heuristics `goalDecomposer` already uses, and it should never be
 * described to the user as anything more than that.
 */

export type StepId = 'goal' | 'why' | 'horizon' | 'category' | 'review';

export interface Chip {
  label: string;
  /** What gets sent as the user's answer when the chip is tapped. */
  value: string;
}

export interface Turn {
  id: string;
  role: 'agent' | 'user';
  text: string;
}

export interface Draft {
  prompt: string;
  why: string;
  targetDays: number;
  category: GoalCategory;
}

export const EMPTY_DRAFT: Draft = {
  prompt: '',
  why: '',
  targetDays: 14,
  category: 'tech',
};

const CATEGORY_LABEL: Record<GoalCategory, string> = {
  tech: 'Tech',
  business: 'Business',
  health: 'Health',
  writing: 'Writing',
  learning: 'Learning',
  life: 'Life',
};

export function turn(role: Turn['role'], text: string): Turn {
  return { id: generateId('turn'), role, text };
}

export function openingTurns(): Turn[] {
  return [
    turn('agent', 'What do you want to get done?'),
    turn(
      'agent',
      'One sentence is enough — the more concrete it is, the better the plan. I will break it into milestones and rank the first action for you.'
    ),
  ];
}

export function placeholderFor(step: StepId): string {
  switch (step) {
    case 'goal':
      return 'Ship a paid waitlist for my app in two weeks…';
    case 'why':
      return 'Why this matters — or skip it';
    case 'horizon':
      return 'How many days?';
    case 'category':
      return 'Which of these fits?';
    default:
      return '';
  }
}

export function chipsFor(step: StepId, draft: Draft): Chip[] {
  switch (step) {
    case 'why':
      return [{ label: 'Skip', value: 'skip' }];
    case 'horizon':
      return [
        { label: '1 week', value: '7' },
        { label: '2 weeks', value: '14' },
        { label: '30 days', value: '30' },
        { label: '90 days', value: '90' },
      ];
    case 'category':
      return (Object.keys(CATEGORY_LABEL) as GoalCategory[]).map((id) => ({
        label: id === draft.category ? `${CATEGORY_LABEL[id]} · suggested` : CATEGORY_LABEL[id],
        value: id,
      }));
    default:
      return [];
  }
}

/** Parse a day count out of anything from "30" to "about a month". */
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

export interface Advance {
  draft: Draft;
  /** What the agent says next. Each string is its own message. */
  reply: string[];
  next: StepId;
}

/**
 * Take the user's answer at `step` and return the updated draft, what the
 * agent says back, and where the interview goes next.
 */
export function advance(step: StepId, input: string, draft: Draft): Advance {
  const answer = input.trim();

  switch (step) {
    case 'goal': {
      const category = detectCategory(answer);
      return {
        draft: { ...draft, prompt: answer, category },
        reply: [
          'Good. Why does this one matter to you?',
          'This is the line you will read on the days you do not feel like starting, so it is worth a sentence. Skip it if you would rather not.',
        ],
        next: 'why',
      };
    }

    case 'why': {
      const skipped = /^(skip|no|none|nah|later)\b/i.test(answer) || answer === '';
      return {
        draft: { ...draft, why: skipped ? '' : answer },
        reply: [
          skipped
            ? 'Fine — you can add it later. How many days do you want to give this?'
            : 'Noted. How many days do you want to give this?',
        ],
        next: 'horizon',
      };
    }

    case 'horizon': {
      const targetDays = parseDays(answer, draft.targetDays);
      return {
        draft: { ...draft, targetDays },
        reply: [
          `${horizonPhrase(targetDays).replace(/^./, (c) => c.toUpperCase())} it is.`,
          `Last thing: I read this as ${CATEGORY_LABEL[draft.category]}. Change it if that is wrong.`,
        ],
        next: 'category',
      };
    }

    case 'category': {
      const picked = (Object.keys(CATEGORY_LABEL) as GoalCategory[]).find(
        (id) => id === answer.toLowerCase() || CATEGORY_LABEL[id].toLowerCase() === answer.toLowerCase()
      );
      const category = picked ?? draft.category;
      const next: Draft = { ...draft, category };
      return {
        draft: next,
        reply: [reviewLine(next)],
        next: 'review',
      };
    }

    default:
      return { draft, reply: [], next: 'review' };
  }
}

function reviewLine(draft: Draft): string {
  return `Here is what I will create: **${draft.prompt}** — ${CATEGORY_LABEL[
    draft.category
  ].toLowerCase()}, over ${horizonPhrase(draft.targetDays)}. I will decompose it into milestones and pick your first action.`;
}

/** The finished goal, built from the same decomposer the rest of the app uses. */
export function buildGoal(draft: Draft): Goal {
  const goal = decomposeGoalPrompt(draft.prompt, draft.category, draft.targetDays);
  return draft.why ? { ...goal, whyStatement: draft.why } : goal;
}

export function planSummary(goal: Goal): string {
  const milestones = goal.milestones.length;
  const tasks = goal.milestones.reduce((sum, m) => sum + m.tasks.length, 0);
  return `${milestones} milestone${milestones === 1 ? '' : 's'} · ${tasks} action${
    tasks === 1 ? '' : 's'
  }`;
}

export { CATEGORY_LABEL };
