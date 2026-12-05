import type { ContextType, EnergyLevel } from '@/types';

/* ==========================================================================
   Three example evenings, one per audience the product serves.

   Each is a real-shaped plan — three milestones, sixteen actions with honest
   estimates — and everything the page shows about it (what is locked, what is
   ruled out, the score of what is left) is computed here with the same terms
   and weights the landing has always printed. Nothing on screen is a canned
   result; change the time or the energy and the evening re-ranks.
   ========================================================================== */

export type AudienceId = 'project' | 'launch' | 'exam';

export interface Task {
  id: string;
  title: string;
  milestone: 1 | 2 | 3;
  /** 1-indexed position inside its milestone. */
  order: number;
  minutes: number;
  energy: EnergyLevel;
  context: ContextType;
}

export interface Evening {
  id: AudienceId;
  /** The switch label in the hero. */
  tab: string;
  /** Who this evening belongs to, in the product's three audiences. */
  who: string;
  goal: string;
  milestones: [string, string, string];
  tasks: Task[];
  /** What lands in the focus scratchpad halfway through the timer. */
  note: string;
}

function t(
  id: string,
  title: string,
  milestone: 1 | 2 | 3,
  order: number,
  minutes: number,
  energy: EnergyLevel,
  context: ContextType
): Task {
  return { id, title, milestone, order, minutes, energy, context };
}

export const EVENINGS: Record<AudienceId, Evening> = {
  project: {
    id: 'project',
    tab: 'Side project',
    who: 'Engineers & technical creators',
    goal: 'Ship sign-in and billing for my side project by Sunday.',
    milestones: ['Sign-in that works', 'Billing that charges', 'Ship it'],
    note: 'Callback URL differs between local and prod. Make it an env var.',
    tasks: [
      t('p1', 'Add the OAuth callback route and test it locally.', 1, 1, 30, 'medium', 'deep_work'),
      t('p2', 'Write the session check for protected pages.', 1, 2, 45, 'high', 'deep_work'),
      t('p3', 'Pick one: email codes or passwords. Write down why.', 1, 3, 15, 'low', 'quick_win'),
      t('p4', 'Style the sign-in page so it looks like the app.', 1, 4, 40, 'medium', 'creative'),
      t('p5', 'Migrate the users table to the new auth schema.', 1, 5, 75, 'high', 'deep_work'),
      t('p6', 'Write three tests for the auth edge cases.', 1, 6, 35, 'medium', 'deep_work'),
      t('p7', 'Create the Stripe product and two prices.', 2, 1, 15, 'low', 'admin'),
      t('p8', 'Wire checkout to the pricing page.', 2, 2, 90, 'high', 'deep_work'),
      t('p9', 'Handle the subscription-updated webhook.', 2, 3, 60, 'high', 'deep_work'),
      t('p10', 'Write the “payment failed” email.', 2, 4, 20, 'medium', 'creative'),
      t('p11', 'Add a billing link to account settings.', 2, 5, 25, 'low', 'quick_win'),
      t('p12', 'Deploy to production behind a flag.', 3, 1, 30, 'medium', 'admin'),
      t('p13', 'Post the changelog entry.', 3, 2, 20, 'low', 'creative'),
      t('p14', 'Send it to the five people who asked for it.', 3, 3, 15, 'low', 'admin'),
      t('p15', 'Record a sixty-second demo.', 3, 4, 45, 'medium', 'creative'),
      t('p16', 'Fix whatever breaks first.', 3, 5, 60, 'high', 'deep_work'),
    ],
  },
  launch: {
    id: 'launch',
    tab: 'Product launch',
    who: 'Solo founders & indie hackers',
    goal: 'Get ten paying customers on the waitlist in two weeks.',
    milestones: ['Validate the offer', 'Build the funnel', 'Open the doors'],
    note: 'Both of them asked about refunds first. Put it on the page.',
    tasks: [
      t('l1', 'List the three objections a buyer will have.', 1, 1, 15, 'low', 'quick_win'),
      t('l2', 'Interview two people who would actually pay for this.', 1, 2, 45, 'medium', 'research'),
      t('l3', 'Write the one-line promise, then cut it in half.', 1, 3, 20, 'medium', 'creative'),
      t('l4', 'Write down the price you are afraid to charge.', 1, 4, 15, 'low', 'quick_win'),
      t('l5', 'Map three competitors’ pricing pages.', 1, 5, 30, 'low', 'research'),
      t('l6', 'Build a clickable mock of the paid flow.', 1, 6, 75, 'high', 'creative'),
      t('l7', 'Wire the Stripe payment link to the signup form.', 2, 1, 90, 'high', 'deep_work'),
      t('l8', 'Write the waitlist page, headline first.', 2, 2, 45, 'medium', 'deep_work'),
      t('l9', 'Set up the confirmation email.', 2, 3, 30, 'low', 'admin'),
      t('l10', 'Add a referral link to the thank-you page.', 2, 4, 25, 'low', 'quick_win'),
      t('l11', 'Write the FAQ from the interview notes.', 2, 5, 30, 'medium', 'creative'),
      t('l12', 'Post the launch thread you already drafted.', 3, 1, 25, 'high', 'creative'),
      t('l13', 'Email the people you interviewed.', 3, 2, 20, 'low', 'admin'),
      t('l14', 'Reply to the first ten people who sign up.', 3, 3, 30, 'low', 'admin'),
      t('l15', 'Submit to two directories.', 3, 4, 15, 'low', 'admin'),
      t('l16', 'Write the day-three follow-up.', 3, 5, 20, 'medium', 'creative'),
    ],
  },
  exam: {
    id: 'exam',
    tab: 'Exam prep',
    who: 'CS & tech students',
    goal: 'Be ready for the algorithms final in twelve days.',
    milestones: ['Find the gaps', 'Close the gaps', 'Exam conditions'],
    note: 'Q1(b): forgot the base case again. That is the gap.',
    tasks: [
      t('e1', 'Mark every syllabus topic you can’t explain out loud.', 1, 1, 20, 'low', 'quick_win'),
      t('e2', 'Do the first question of last year’s final, untimed.', 1, 2, 45, 'medium', 'deep_work'),
      t('e3', 'Rewrite your dynamic programming notes onto one page.', 1, 3, 40, 'medium', 'creative'),
      t('e4', 'List the five proofs most likely to come up.', 1, 4, 15, 'low', 'research'),
      t('e5', 'Watch the graph-search lecture you skipped.', 1, 5, 75, 'low', 'research'),
      t('e6', 'Ask the TA which chapters weigh most.', 1, 6, 10, 'low', 'admin'),
      t('e7', 'Redo problem set 4 without the solutions.', 2, 1, 90, 'high', 'deep_work'),
      t('e8', 'Implement Dijkstra from memory.', 2, 2, 45, 'high', 'deep_work'),
      t('e9', 'Make flashcards for the complexity table.', 2, 3, 30, 'low', 'admin'),
      t('e10', 'Explain greedy versus DP out loud for five minutes.', 2, 4, 15, 'medium', 'creative'),
      t('e11', 'Redo the two midterm problems you got wrong.', 2, 5, 60, 'high', 'deep_work'),
      t('e12', 'Sit a full past paper, timed.', 3, 1, 120, 'high', 'deep_work'),
      t('e13', 'Mark it against the scheme.', 3, 2, 30, 'medium', 'admin'),
      t('e14', 'Write your one-page cheat sheet.', 3, 3, 40, 'medium', 'creative'),
      t('e15', 'Redo the worst question from the mock.', 3, 4, 45, 'high', 'deep_work'),
      t('e16', 'Pack the bag: ID, two pens, calculator.', 3, 5, 10, 'low', 'admin'),
    ],
  },
};

export const AUDIENCE_ORDER: AudienceId[] = ['project', 'launch', 'exam'];

/* ==========================================================================
   The ranking.
   ========================================================================== */

export interface Term {
  label: string;
  delta: number;
}

export type Verdict =
  | { kind: 'locked'; reason: string }
  | { kind: 'long'; reason: string }
  | { kind: 'tired'; reason: string }
  | { kind: 'open' };

export interface Judged {
  task: Task;
  verdict: Verdict;
  score: number;
  terms: Term[];
}

export interface Judgement {
  rows: Judged[];
  locked: Judged[];
  ruledOut: Judged[];
  /** Eligible actions, best first. Never empty. */
  ranked: Judged[];
  winner: Judged;
}

export const TIME_OPTIONS: { label: string; value?: number }[] = [
  { label: 'Any', value: undefined },
  { label: '15 min', value: 15 },
  { label: '30 min', value: 30 },
  { label: '1 hr', value: 60 },
];

export const ENERGY_OPTIONS: { label: string; value: EnergyLevel | 'any' }[] = [
  { label: 'Any', value: 'any' },
  { label: 'Low', value: 'low' },
  { label: 'Medium', value: 'medium' },
  { label: 'High', value: 'high' },
];

function windowWords(maxMinutes: number): string {
  return maxMinutes === 60 ? 'your hour' : `your ${maxMinutes} minutes`;
}

export function judge(
  evening: Evening,
  maxMinutes: number | undefined,
  energy: EnergyLevel | 'any'
): Judgement {
  const rows: Judged[] = evening.tasks.map((task) => {
    const terms: Term[] = [{ label: 'Every action starts here', delta: 100 }];

    if (task.milestone > 1) {
      // Downstream of an unfinished milestone: locked, exactly as the canvas locks it.
      return {
        task,
        verdict: { kind: 'locked', reason: `Waits on “${evening.milestones[0]}”` },
        score: 0,
        terms,
      };
    }

    if (task.order > 1) {
      terms.push({
        label: `${ordinal(task.order)} action in its milestone`,
        delta: -5 * (task.order - 1),
      });
    }

    if (maxMinutes !== undefined) {
      if (task.minutes > maxMinutes) {
        return {
          task,
          verdict: { kind: 'long', reason: `${task.minutes} min won’t fit ${windowWords(maxMinutes)}` },
          score: 0,
          terms,
        };
      }
      terms.push({ label: `Finishes inside ${windowWords(maxMinutes)}`, delta: 30 });
    }

    if (energy !== 'any') {
      if (energy === 'low' && task.energy === 'high') {
        return {
          task,
          verdict: { kind: 'tired', reason: 'Needs more energy than you have' },
          score: 0,
          terms,
        };
      }
      if (task.energy === energy) {
        terms.push({ label: `Asks for ${energy} energy, which is what you have`, delta: 25 });
      }
    }

    return {
      task,
      verdict: { kind: 'open' },
      score: terms.reduce((sum, term) => sum + term.delta, 0),
      terms,
    };
  });

  const locked = rows.filter((r) => r.verdict.kind === 'locked');
  const ruledOut = rows.filter((r) => r.verdict.kind === 'long' || r.verdict.kind === 'tired');
  let ranked = rows
    .filter((r) => r.verdict.kind === 'open')
    .sort((a, b) => b.score - a.score || a.task.order - b.task.order);

  // Every evening has something small enough; this only guards a future edit.
  if (ranked.length === 0) ranked = rows.filter((r) => r.task.milestone === 1);

  return { rows, locked, ruledOut, ranked, winner: ranked[0] };
}

function ordinal(n: number): string {
  return ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh'][n - 1] ?? `#${n}`;
}

/* ==========================================================================
   The clock. Minutes since midnight, printed the way a Mac menu bar does.
   ========================================================================== */

export const EVENING_START = 19 * 60 + 2; // 7:02 PM
export const EVENING_END = 21 * 60 + 30; // 9:30 PM

export function formatClock(minutes: number): { time: string; period: string } {
  const whole = Math.floor(minutes);
  const h24 = Math.floor(whole / 60) % 24;
  const m = whole % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return { time: `${h12}:${String(m).padStart(2, '0')}`, period: h24 < 12 ? 'AM' : 'PM' };
}

export function clockLabel(minutes: number): string {
  const { time, period } = formatClock(minutes);
  return `${time} ${period}`;
}

export function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function shortMeta(task: Task): string {
  const energy = task.energy === 'low' ? 'Low' : task.energy === 'medium' ? 'Medium' : 'High';
  return `${task.minutes} min · ${energy} energy`;
}

/** A seeded generator, so the backlog wall is laid out identically on the
    server and in the browser. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/* ==========================================================================
   Tonight. What actually fits between the first action and 9:30, taken in
   ranked order, so the time the page says the work ships is the sum of the
   estimates it shows — not a round number picked for the story.
   ========================================================================== */

/** The minute the first action starts: four minutes of setting up the goal. */
export const FOCUS_START = EVENING_START + 4;

export interface Tonight {
  done: Judged[];
  /** Minutes since midnight when the last finished action ends. */
  end: number;
  /** The first action waiting tomorrow. */
  tomorrow?: Task;
}

export function tonight(judgement: Judgement): Tonight {
  const budget = EVENING_END - FOCUS_START;
  const done: Judged[] = [];
  let used = 0;
  for (const row of judgement.ranked) {
    if (used + row.task.minutes > budget) continue;
    done.push(row);
    used += row.task.minutes;
  }
  if (done.length === 0) done.push(judgement.winner);
  const finished = new Set(done.map((r) => r.task.id));
  const tomorrow =
    judgement.ranked.find((r) => !finished.has(r.task.id))?.task ??
    judgement.ruledOut[0]?.task ??
    judgement.locked[0]?.task;
  return {
    done,
    end: FOCUS_START + done.reduce((sum, r) => sum + r.task.minutes, 0),
    tomorrow,
  };
}
