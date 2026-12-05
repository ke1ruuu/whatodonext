'use client';
/** Temporary harness: the intake split, without an agent service or a sign-in. */
import React, { useMemo, useState } from 'react';
import { buildWorkflowGraph } from '@/lib/workflowGraph';
import { IntakePlan } from '@/components/intake/IntakePlan';
import {
  EMPTY_BRIEF,
  GoalBrief,
  OutlinePhase,
  outlineToGoal,
} from '@/lib/goalInterview';
import { ArrowUp, ChevronLeft } from 'lucide-react';

const BRIEF: GoalBrief = {
  goal: 'Ship a paid waitlist for my side project',
  why: 'I want one month of runway that is not contracting.',
  targetDays: 14,
  category: 'business',
  startingPoint: 'Next.js app deployed on Vercel, Stripe account open but unused',
  experience: 'Shipped two side projects, never charged for one',
  weeklyHours: 8,
  stack: ['Next.js', 'Neon', 'Stripe', 'Resend'],
  definitionOfDone: 'A stranger can pay me without me touching anything',
  blockers: ['Never written a Stripe webhook handler'],
  constraints: ['Solo', 'No budget for paid tools'],
  unknowns: [],
};

const OUTLINE: OutlinePhase[] = [
  {
    title: 'Capture page',
    intent: 'A page that takes an email and proves it landed',
    actions: ['Build the capture form', 'Wire Resend and confirm delivery'],
  },
  {
    title: 'Payments end to end',
    intent: 'A real card charge that reaches your account',
    actions: [
      'Create the Stripe product and price',
      'Handle the webhook',
      'Test with a live card',
    ],
  },
  {
    title: 'Launch',
    intent: 'The page is public and someone who is not you has seen it',
    actions: ['Write the launch post', 'Ship it to one channel'],
  },
];

/** The turns that produced the plan on the right. */
const THREAD: { role: 'agent' | 'user'; text: string }[] = [
  { role: 'agent', text: 'What do you want to get done?' },
  {
    role: 'user',
    text: 'Ship a paid waitlist for my side project in two weeks. Next.js is already on Vercel.',
  },
  {
    role: 'agent',
    text: 'Two weeks is tight for money changing hands. How many hours a week does this actually get?',
  },
  { role: 'user', text: 'Maybe 8. Stripe account is open but I have never used it.' },
  {
    role: 'agent',
    text: 'Sixteen hours total, then, so the plan has to be three phases and no more. I dropped the auth phase — a waitlist does not need accounts.',
  },
  {
    role: 'agent',
    text: 'What has to be true for you to call this done?',
  },
];

export default function XDIntake() {
  const [phaseCount, setPhaseCount] = useState(OUTLINE.length);
  const [open, setOpen] = useState(true);

  const brief = phaseCount === 0 ? EMPTY_BRIEF : BRIEF;
  const outline = OUTLINE.slice(0, phaseCount);
  const graph = useMemo(
    () => buildWorkflowGraph(outlineToGoal(brief, outline), {}),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [phaseCount]
  );

  return (
    <div className="intake">
      <header className="intake-bar">
        <button type="button" className="btn btn-ghost btn-sm">
          <ChevronLeft className="h-4 w-4" aria-hidden />
          Goals
        </button>
        <h1 className="type-label t-secondary">New goal</h1>
        {brief.goal && <p className="intake-bar-goal">{brief.goal}</p>}
      </header>

      <div className="intake-split">
        <section className="intake-talk">
          <div className="intake-scroll">
            <div className="intake-thread">
              {THREAD.slice(0, phaseCount === 0 ? 1 : THREAD.length).map((t, i) =>
                t.role === 'agent' ? (
                  <p key={i} className="type-read turn-agent">
                    {t.text}
                  </p>
                ) : (
                  <p key={i} className="type-body turn-user">
                    {t.text}
                  </p>
                )
              )}
            </div>
          </div>

          <div className="intake-composer">
            <div className="intake-thread">
              <div className="stagger intake-chips">
                {['A stranger can pay me', 'First 50 signups', 'Revenue, any amount'].map(
                  (chip) => (
                    <button key={chip} type="button" className="chip">
                      {chip}
                    </button>
                  )
                )}
              </div>
              <form className="composer-box" onSubmit={(e) => e.preventDefault()}>
                <textarea
                  rows={1}
                  className="composer-input type-body"
                  placeholder="Answer, or say what you would rather change…"
                  aria-label="Answer"
                />
                <button type="submit" className="send">
                  <ArrowUp className="h-4 w-4" aria-hidden />
                  <span className="sr-only">Send</span>
                </button>
              </form>
              <div className="intake-foot">
                <p className="type-label t-tertiary hidden items-center gap-1.5 sm:flex">
                  <span className="kbd">⏎</span> to send
                  <span aria-hidden>·</span>
                  <span className="kbd">⇧⏎</span> for a new line
                </p>
                <button type="button" className="btn btn-primary btn-sm">
                  Build this plan
                </button>
              </div>
            </div>
          </div>
        </section>

        <IntakePlan
          graph={graph}
          brief={brief}
          phaseCount={outline.length}
          open={open}
          onToggle={() => setOpen((o) => !o)}
        />
      </div>

      {/* Harness control: step the outline so the empty, partial and full
          states can all be looked at. Not part of the surface. */}
      <div className="fixed bottom-3 left-3 z-50 flex gap-1.5">
        {[0, 1, 2, 3].map((n) => (
          <button
            key={n}
            type="button"
            className="chip"
            aria-pressed={phaseCount === n}
            onClick={() => setPhaseCount(n)}
          >
            {n === 0 ? 'empty' : `${n} phase${n === 1 ? '' : 's'}`}
          </button>
        ))}
      </div>
    </div>
  );
}
