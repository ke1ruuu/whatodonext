import { Goal, GoalCategory, Milestone, TaskItem } from '@/types';
import { generateId } from './goalDecomposer';
import { CATEGORY_LABEL } from './categories';

/**
 * The goal intake conversation.
 *
 * This used to be a local, deterministic funnel: four fixed questions — what,
 * why, how long, which category — asked of everyone in the same order, with a
 * hand-written reply for each. It could not hear an answer that contained
 * three of them at once, and the four fields it collected were everything the
 * roadmap agent was ever told.
 *
 * The questions come from the model now, one per turn, chosen from what it
 * still does not know. What stays here is the shape of a turn, the brief it is
 * filling in, and the translation from the outline it draws into something the
 * workspace canvas can render — because the point of the whole surface is that
 * the sketch on the right is the same drawing you end up with.
 */

export interface Turn {
  id: string;
  role: 'agent' | 'user';
  text: string;
}

/**
 * Everything the roadmap agent gets to know.
 *
 * Mirrors `GoalBrief` in `services/agents/app/models.py`. Every field starts
 * empty and fills as the conversation goes; none of them is required to draw a
 * first outline.
 */
export interface GoalBrief {
  goal: string;
  why: string;
  targetDays: number;
  category: GoalCategory;
  /** What already exists — the single biggest source of wasted phases. */
  startingPoint: string;
  experience: string;
  weeklyHours: number | null;
  stack: string[];
  definitionOfDone: string;
  blockers: string[];
  constraints: string[];
  /** What the agent still needs. The next question comes off the top of it. */
  unknowns: string[];
}

/** One phase of the roadmap as it is being sketched. */
export interface OutlinePhase {
  title: string;
  intent: string;
  actions: string[];
}

/** One exchange: what it now knows, what it drew, and what it asks next. */
export interface InterviewTurn {
  brief: GoalBrief;
  learned: string[];
  outline: OutlinePhase[];
  reply: string[];
  chips: string[];
  /** Enough to build a plan worth following. Not "complete". */
  ready: boolean;
  /** They asked you to stop asking and build it. */
  buildNow: boolean;
}

export const EMPTY_BRIEF: GoalBrief = {
  goal: '',
  why: '',
  targetDays: 14,
  category: 'tech',
  startingPoint: '',
  experience: '',
  weeklyHours: null,
  stack: [],
  definitionOfDone: '',
  blockers: [],
  constraints: [],
  unknowns: [],
};

export function turn(role: Turn['role'], text: string): Turn {
  return { id: generateId('turn'), role, text };
}

export function openingTurns(): Turn[] {
  return [
    turn('agent', 'What do you want to get done?'),
    turn(
      'agent',
      'One sentence is enough. Tell me what it is and anything you already have in place, and I will start sketching the plan beside you.'
    ),
  ];
}

/**
 * "That's enough — build it."
 *
 * Checked on the client before the answer is sent anywhere, because the one
 * thing someone saying *stop asking me questions* must not get is another
 * twenty-second wait while a model decides whether they meant it. The agent
 * also reports this on its own turn (`buildNow`) for the phrasings no list
 * catches — the same two-tier arrangement `intent_verifier` uses, fast rule
 * first and judgment behind it.
 *
 * Deliberately narrow. A false positive throws away a question they wanted to
 * answer, which is worse than the round trip this avoids, so anything with a
 * question mark or more than a handful of words goes to the agent.
 */
const FILLER = /^(?:ok|okay|yes|yep|yeah|sure|alright|right|fine|cool|great|perfect|thanks)[\s,]+/;

/**
 * Whole-string patterns, not prefixes.
 *
 * Anchoring both ends is the whole trick. A prefix match reads "Done Stripe
 * before" — a real answer to a real question — as "done", throws it away and
 * builds the plan. Requiring the entire utterance to be the go-ahead makes a
 * false positive nearly impossible, and the cost of a miss is one ordinary
 * round trip through the agent, which catches it anyway.
 */
const BUILD_PHRASES: RegExp[] = [
  /^(?:thats|that is|this is|it is|its)? ?(?:all )?(?:good|fine|enough|plenty|perfect|great|right)(?: enough)?$/,
  /^(?:good|near) enough$/,
  /^(?:that |this |it )?(?:looks|sounds|seems) (?:good|right|great|fine)$/,
  /^(?:just )?(?:go|build|make|create|ship|do)(?: it| this| that| ahead| the plan| my plan)?$/,
  /^(?:lets|let us) (?:go|build(?: it)?|start|do it)$/,
  /^(?:stop|quit) asking(?: questions)?$/,
  /^no more questions$/,
  /^(?:i ?m|i am) (?:good|done|ready|set)$/,
  /^(?:im|i am)? ?done (?:answering|with questions)$/,
  /^(?:thats|that is) (?:it|all)$/,
];

/**
 * "That's enough — build it."
 *
 * Checked on the client before the answer is sent anywhere, because the one
 * thing someone saying *stop asking me questions* must not get is another
 * twenty-second wait while a model decides whether they meant it. The agent
 * also reports this on its own turn (`buildNow`) for the phrasings no list
 * catches — the same two-tier arrangement `intent_verifier` uses, fast rule
 * first and judgment behind it.
 */
/** A clause that is only agreement, carrying no instruction either way. */
const FILLER_ONLY =
  /^(?:ok|okay|yes|yep|yeah|sure|alright|cool|thanks|thank you|nice)$/;

/**
 * What one clause of an answer is.
 *
 * Build is tested before filler because the two lists overlap — "perfect" and
 * "fine" are agreement *and* a go-ahead, and the go-ahead reading is the one
 * someone means when it is the whole message.
 */
function clauseKind(clause: string): 'build' | 'filler' | 'other' {
  const answer = clause.replace(FILLER, '').trim() || clause;
  if (BUILD_PHRASES.some((pattern) => pattern.test(answer))) return 'build';
  if (FILLER_ONLY.test(clause)) return 'filler';
  return 'other';
}

export function looksLikeBuildRequest(text: string): boolean {
  // A question is never a go-ahead.
  if (text.includes('?')) return false;

  const normalised = text
    .toLowerCase()
    .replace(/['\u2019]/g, '')
    .replace(/[.!,;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalised) return false;

  /* Clause by clause. People say "that's enough, just build it" — two
     go-aheads joined by a comma, which as one string matches nothing at all.

     The rule is: at least one clause is a go-ahead, and none of them is
     something else. Bare agreement in its own clause ("ok, build it") is
     neither, so it is skipped rather than counted — while "that's enough about
     Stripe, but I still need auth" has a clause that is a real answer, and
     goes to the agent where it belongs. */
  const kinds = normalised
    .split(/\s*(?:,|\.|;| and | then )\s*/)
    .filter(Boolean)
    .map(clauseKind);

  return kinds.includes('build') && !kinds.includes('other');
}

export function placeholder(brief: GoalBrief): string {
  return brief.goal
    ? 'Answer, or say what you would rather change…'
    : 'Ship a paid waitlist for my app in two weeks…';
}

/* ------------------------------------------------------------------
   The sketch, as something the workspace canvas can draw
   ------------------------------------------------------------------ */

/**
 * A stable id for something the outline names.
 *
 * Derived from the title, not from the position. Position looks like identity
 * until a phase is dropped: everything below it shifts up, every node's
 * content changes under an id that stayed the same, and the canvas animates a
 * plan being rewritten when one phase actually left. Keying on the title means
 * a surviving phase keeps its node — it sits still while the dropped one
 * disappears, which is the whole point of drawing this beside the
 * conversation.
 */
function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'untitled'
  );
}

/** Slugs, with a suffix on collision so two identical titles stay two nodes. */
function uniqueSlug(text: string, seen: Set<string>): string {
  const base = slug(text);
  let id = base;
  let n = 2;
  while (seen.has(id)) id = `${base}-${n++}`;
  seen.add(id);
  return id;
}

/**
 * Turn the outline into a `Goal`.
 *
 * `buildWorkflowGraph` is the only thing that knows how to lay a roadmap out,
 * and it reads goals. Rather than teach the canvas a second, thinner shape for
 * previews — which is how a preview stops resembling the result — the sketch
 * is promoted to the real shape and drawn by the real code.
 */
export function outlineToGoal(
  brief: GoalBrief,
  outline: OutlinePhase[]
): Goal | null {
  if (outline.length === 0) return null;

  const phaseIds = new Set<string>();

  const milestones: Milestone[] = outline.map((phase, index) => {
    const milestoneId = `sketch-${uniqueSlug(phase.title, phaseIds)}`;
    const actionIds = new Set<string>();
    const tasks: TaskItem[] = phase.actions.map((title, actionIndex) => ({
      id: `${milestoneId}-${uniqueSlug(title, actionIds)}`,
      milestoneId,
      goalId: 'sketch',
      title,
      // A sketch carries no estimates, and inventing them here would put
      // numbers on screen that nothing stands behind. The real ones arrive
      // with the build.
      estimatedMinutes: 30,
      energyLevel: 'medium' as const,
      context: 'deep_work' as const,
      isCompleted: false,
      order: actionIndex + 1,
    }));

    return {
      id: milestoneId,
      goalId: 'sketch',
      title: phase.title,
      description: phase.intent,
      order: index + 1,
      isCompleted: false,
      tasks,
    };
  });

  return {
    id: 'sketch',
    title: brief.goal || 'New goal',
    originalPrompt: brief.goal,
    category: brief.category,
    createdAt: '',
    updatedAt: '',
    whyStatement: brief.why || undefined,
    milestones,
  };
}

/* ------------------------------------------------------------------
   Saying what changed
   ------------------------------------------------------------------ */

export interface OutlineChange {
  added: string[];
  removed: string[];
  phases: number;
  actions: number;
}

/**
 * What one answer did to the drawing.
 *
 * Computed here by comparing titles rather than asked of the model, because
 * the model narrating its own diff is a second thing that can be wrong, and
 * this one cannot be.
 */
export function outlineChange(
  before: OutlinePhase[],
  after: OutlinePhase[]
): OutlineChange {
  const was = new Set(before.map((p) => p.title));
  const now = new Set(after.map((p) => p.title));
  return {
    added: after.filter((p) => !was.has(p.title)).map((p) => p.title),
    removed: before.filter((p) => !now.has(p.title)).map((p) => p.title),
    phases: after.length,
    actions: after.reduce((sum, p) => sum + p.actions.length, 0),
  };
}

/**
 * The same thing, in a sentence, for the live region.
 *
 * The drawing is the whole right-hand column and a screen reader cannot see
 * any of it. Without this the canvas is not quiet for those users — it is
 * absent, and so is every revision their answers caused.
 */
export function describeChange(change: OutlineChange): string {
  if (change.phases === 0) return '';

  const parts: string[] = [
    `Plan: ${count(change.phases, 'phase')}, ${count(change.actions, 'action')}.`,
  ];
  if (change.added.length) parts.push(`Added ${list(change.added)}.`);
  if (change.removed.length) parts.push(`Removed ${list(change.removed)}.`);
  return parts.join(' ');
}

function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

function list(items: string[]): string {
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

/* ------------------------------------------------------------------
   Reading the brief back
   ------------------------------------------------------------------ */

export interface BriefFact {
  label: string;
  value: string;
}

/**
 * What the conversation has established, as rows.
 *
 * Only what is actually known: an empty row would advertise a question that
 * has not been asked yet as an answer of "nothing".
 */
export function briefFacts(brief: GoalBrief): BriefFact[] {
  /* Nothing until there is a goal. `targetDays` and `category` carry defaults
     so the first call to the agent has something valid to send, and rendering
     those defaults would put "2 weeks · Tech" on screen as though the person
     had said it. A panel that answers questions nobody has been asked is worse
     than an empty one. */
  if (!brief.goal) return [];

  const rows: BriefFact[] = [];
  const push = (label: string, value: string) => {
    if (value) rows.push({ label, value });
  };

  push('Horizon', horizonPhrase(brief.targetDays));
  if (brief.weeklyHours) push('Each week', `${brief.weeklyHours} hours`);
  push('Kind', CATEGORY_LABEL[brief.category]);
  push('Already in place', brief.startingPoint);
  push('Experience', brief.experience);
  push('Stack', brief.stack.join(', '));
  push('Done when', brief.definitionOfDone);
  push('Blockers', brief.blockers.join(' · '));
  push('Constraints', brief.constraints.join(' · '));
  push('Why', brief.why);
  return rows;
}

export function horizonPhrase(days: number): string {
  if (days % 7 === 0 && days <= 28) {
    const weeks = days / 7;
    return weeks === 1 ? 'one week' : `${weeks} weeks`;
  }
  return `${days} days`;
}

export function planSummary(goal: Goal): string {
  const milestones = goal.milestones.length;
  const tasks = goal.milestones.reduce((sum, m) => sum + m.tasks.length, 0);
  return `${count(milestones, 'phase')} · ${count(tasks, 'action')}`;
}

export { CATEGORY_LABEL };
