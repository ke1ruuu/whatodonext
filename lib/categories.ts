import { GoalCategory } from '@/types';

/**
 * The goal taxonomy, in one place.
 *
 * What To Do Next serves three audiences and nothing else: software engineers
 * and technical creators (`tech`), solo founders and indie hackers
 * (`business`), and students of computer science and technology (`learning`).
 *
 * This used to be three duplicated pieces — `CATEGORY_LABEL` in
 * `goalInterview`, `getCategoryColor` in both `agents/index` and
 * `goalDecomposer`, and two divergent `detectCategory` implementations. They
 * are consolidated here so the guardrail and the generators can never disagree
 * about what a category is.
 */

export const GOAL_CATEGORIES: readonly GoalCategory[] = ['tech', 'business', 'learning'];

export const CATEGORY_LABEL: Record<GoalCategory, string> = {
  tech: 'Tech',
  business: 'Business',
  learning: 'Learning',
};

/**
 * Categories dropped when the product narrowed to three audiences. Rows written
 * before that still carry these strings in `goals.category` and `goals.icon`,
 * so every read coerces rather than trusting the column.
 */
const LEGACY_CATEGORY: Record<string, GoalCategory> = {
  health: 'tech',
  writing: 'tech',
  life: 'tech',
};

/**
 * Coerce anything out of the database into a live category. `tech` is the
 * landing spot because it is already the column default and the empty-draft
 * default, so a legacy row ends up where an unspecified goal would.
 */
export function normalizeCategory(value: unknown): GoalCategory {
  if (typeof value !== 'string') return 'tech';
  const key = value.trim().toLowerCase();
  if ((GOAL_CATEGORIES as readonly string[]).includes(key)) return key as GoalCategory;
  return LEGACY_CATEGORY[key] ?? 'tech';
}

export function getCategoryColor(category: GoalCategory): string {
  switch (category) {
    case 'business':
      return 'from-amber-500 to-orange-600';
    case 'learning':
      return 'from-sky-500 to-cyan-600';
    case 'tech':
    default:
      // A legacy value reaching here must not yield undefined — that would emit
      // a broken Tailwind gradient class rather than merely a wrong colour.
      return 'from-blue-500 to-indigo-600';
  }
}

/** Determine the likely category from prompt text. */
export function detectCategory(prompt: string): GoalCategory {
  const p = prompt.toLowerCase();
  if (
    p.includes('code') ||
    p.includes('app') ||
    p.includes('software') ||
    p.includes('dev') ||
    p.includes('api') ||
    p.includes('tech') ||
    p.includes('website') ||
    p.includes('ios') ||
    p.includes('swift') ||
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
    p.includes('market') ||
    p.includes('sales') ||
    p.includes('pricing') ||
    p.includes('stripe') ||
    p.includes('client') ||
    p.includes('customer')
  ) {
    return 'business';
  }
  if (
    p.includes('learn') ||
    p.includes('course') ||
    p.includes('study') ||
    p.includes('read') ||
    p.includes('master') ||
    p.includes('exam') ||
    p.includes('certification')
  ) {
    return 'learning';
  }
  return 'tech';
}

export type OffScopeDomain = 'fitness' | 'creative writing';

/**
 * Deterministic off-scope pre-filter (< 1ms), run before spending a model call.
 *
 * Deliberately narrow: every term here has no plausible technical reading.
 * Ambiguous words are left to the model, which sees the whole sentence. Absent
 * on purpose: `run` ("run the test suite"), `write` ("write integration
 * tests"), `publish` ("publish the SDK to npm"), `story` ("user story"),
 * `sprint`, `health` ("health check endpoint"), `book` ("booking system"),
 * `chapter`, `macros` (Rust macros), and bare `novel` ("a novel approach to
 * caching").
 */
const OFF_SCOPE_PATTERNS: { domain: OffScopeDomain; pattern: RegExp }[] = [
  {
    domain: 'fitness',
    pattern:
      /\b(marathon|triathlon|deadlift|powerlifting|physique|bodyweight|calories?|squat pr|bench press|couch to 5k|(?:5|10)\s?km? race)\b/i,
  },
  {
    domain: 'creative writing',
    pattern: /\b(screenplay|memoir|poetry|poems?|novel manuscript|short story collection)\b/i,
  },
];

export function isObviouslyOffScope(prompt: string): { offScope: boolean; domain?: OffScopeDomain } {
  for (const { domain, pattern } of OFF_SCOPE_PATTERNS) {
    if (pattern.test(prompt)) return { offScope: true, domain };
  }
  return { offScope: false };
}

/** The message pair shown when a goal is valid but outside the three audiences. */
export function offScopeCopy(domain?: OffScopeDomain): { reason: string; tip: string } {
  return {
    reason: domain
      ? `That reads as a ${domain} goal. What To Do Next builds roadmaps for shipping software, launching products, and mastering technical subjects.`
      : 'What To Do Next builds roadmaps for shipping software, launching products, and mastering technical subjects — this one sits outside that.',
    tip: 'Try something like "Ship a Next.js SaaS MVP in 30 days" or "Master Rust ownership in 3 weeks".',
  };
}
