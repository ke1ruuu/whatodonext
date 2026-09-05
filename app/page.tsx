import type { Metadata } from 'next';
import Link from 'next/link';
import { Mic, Sparkles } from 'lucide-react';
import { LandingNav } from '@/components/LandingNav';
import { LandingDecision } from '@/components/LandingDecision';
import { LandingCta } from '@/components/LandingCta';
import { CtaField } from '@/components/CtaField';
import {
  MaskLine,
  MeterFill,
  MotionRoot,
  Reveal,
  SpecimenIn,
  Stagger,
  StaggerItem,
} from '@/components/motion/primitives';

/**
 * The public page.
 *
 * A marketing page for this product has one hard problem: the product's whole
 * value is that it refuses to show you a list, and a landing page is a list.
 * So the argument is not made in prose — the hero *is* the decision engine,
 * running, with its arithmetic printed underneath. Everything after that is
 * evidence: the three surfaces you actually touch, quoted at real size, then a
 * spec sheet, then one line and a door.
 *
 * Structure is a Notion-style marketing sequence — slim nav, one enormous
 * statement, live product surface, numbered movements, spec sheet, closing
 * line — rendered entirely in MONOLITH: two grounds, three greys, hairlines
 * edge to edge, no cards holding up the page.
 *
 * Motion is Framer Motion throughout, on one curve (the system's exponential
 * ease-out) with one gesture (arriving out of a soft blur). Headlines rise out
 * of a crop, quoted product fragments settle flat off a slight perspective,
 * and reduced motion is handled once by <MotionRoot>.
 */

export const metadata: Metadata = {
  title: 'What To Do Next — one goal, one next action',
  description:
    'Give it a goal in one sentence. It breaks the goal into milestones, ranks every action against the time and energy you actually have, and hands back exactly one thing to do now — and shows you the arithmetic.',
  openGraph: {
    title: 'What To Do Next — one goal, one next action',
    description:
      'One goal in, one action out. It shows you the arithmetic behind the pick.',
    type: 'website',
  },
};

/* ------------------------------------------------------------------------- *
 * The three movements. Each one quotes a real surface at real size.
 * ------------------------------------------------------------------------- */

function Movement({
  n,
  eyebrow,
  title,
  body,
  children,
  flip,
}: {
  n: string;
  eyebrow: string;
  title: string;
  body: string;
  children: React.ReactNode;
  flip?: boolean;
}) {
  return (
    <div className="lp-section-tight">
      <div className="lp-col">
        <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-16">
          <div className={`lg:col-span-5 ${flip ? 'lg:order-2 lg:col-start-8' : ''}`}>
            <Reveal y={26} blur={9}>
              <p className="lp-numeral mb-5">{n}</p>
            </Reveal>
            <Reveal delay={0.08}>
              <p className="type-eyebrow mb-3">{eyebrow}</p>
            </Reveal>
            <h3 className="type-headline mb-4">
              <MaskLine delay={0.14}>{title}</MaskLine>
            </h3>
            <Reveal delay={0.22}>
              <p className="type-read t-secondary">{body}</p>
            </Reveal>
          </div>

          <SpecimenIn
            from={flip ? 'left' : 'right'}
            className={`lg:col-span-6 ${
              flip ? 'lg:order-1 lg:col-start-1' : 'lg:col-start-7'
            }`}
          >
            {children}
          </SpecimenIn>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------- */

const INVENTORY: { heading: string; items: string[] }[] = [
  {
    heading: 'The plan',
    items: [
      'A goal written in one sentence',
      'Milestones generated for that goal, not from a template',
      'Actions inside each milestone, in the order they have to happen',
      'Sub-steps you can split an action into when it will not start',
      'Prerequisites, so nothing blocked is ever offered',
      'A reason attached to why this one, in plain language',
    ],
  },
  {
    heading: 'The constraints',
    items: [
      'Time available: any, 15 minutes, 30 minutes, an hour',
      'Energy available: low, medium, high',
      'Context: quick win, deep work, creative, admin, research',
      'Estimates per action, and minutes finished per goal',
      'Progress as a share of the plan, not a streak',
    ],
  },
  {
    heading: 'The desk',
    items: [
      'Focus mode with a timer that runs down, not up',
      'Ambient sound: white noise, rain, ocean, or a café',
      'A scratchpad that stays with the session',
      'Light and dark, on true black, on a switch',
      'Talk your goal in instead of typing it',
      '⌘K to move without the pointer',
    ],
  },
];

const ROADMAP_SPECIMEN = [
  {
    title: 'List the three objections a buyer will have.',
    done: true,
    tags: ['15 min', 'Quick win'],
  },
  {
    title: 'Write the one-line promise, then cut it in half.',
    done: true,
    tags: ['20 min', 'Creative'],
  },
  {
    title: 'Interview two people who would actually pay for this.',
    done: false,
    tags: ['45 min', 'Research'],
  },
];

export default function LandingPage() {
  return (
    <MotionRoot>
      <LandingNav />

      <main>
        {/* The statement, the pixel field, the ledger, the receipt. */}
        <LandingDecision />

        <div className="lp-rule" />

        {/* ----------------------------------------------------------------
            THE LOOP
            ---------------------------------------------------------------- */}
        <section id="movements" style={{ scrollMarginTop: '5.5rem' }}>
          <div className="lp-col lp-section-tight pb-0">
            <div className="max-w-2xl">
              <Reveal>
                <p className="type-eyebrow mb-4">The loop</p>
              </Reveal>
              <h2 className="type-headline mb-5">
                <MaskLine delay={0.06}>Three surfaces. You will use</MaskLine>
                <MaskLine delay={0.14}>all of them on day one.</MaskLine>
              </h2>
              <Reveal delay={0.2}>
                <p className="type-read t-secondary">
                  There is no dashboard to configure and no methodology to adopt. You say
                  the goal, you watch it come apart into work, and then you start the
                  clock on the first piece.
                </p>
              </Reveal>
            </div>
          </div>

          <Movement
            n="01"
            eyebrow="Say it once"
            title="A conversation, not a form."
            body="It asks what you want to get done, why it matters, and how long you have. Four questions at most, each one answerable in a line — or tap a suggestion and skip the typing. Then a real model reads your answer and writes the plan."
          >
            {/* The interview, quoted. Agent turns have no bubble; only you do. */}
            <div className="lp-specimen">
              <Stagger className="space-y-4" step={0.13}>
                <StaggerItem as="p" className="type-read turn-agent">
                  What do you want to get done?
                </StaggerItem>
                <StaggerItem as="p" className="type-body turn-user">
                  Ship a paid waitlist for my app in two weeks
                </StaggerItem>
                <StaggerItem as="p" className="type-read turn-agent">
                  One sentence is enough — the more concrete it is, the better the plan. I
                  will break it into milestones and rank the first action for you.
                </StaggerItem>
                <StaggerItem className="lp-inert flex flex-wrap gap-1.5 pt-1">
                  {['1 week', '2 weeks', '30 days', '90 days'].map((chip, i) => (
                    <span key={chip} className="chip" data-suggested={i === 1}>
                      {chip}
                    </span>
                  ))}
                </StaggerItem>
              </Stagger>

              <Reveal delay={0.5} y={12}>
                <div className="composer-box lp-inert mt-5" aria-hidden="true">
                  <span className="composer-input type-body t-tertiary">
                    Why this matters — or skip it
                  </span>
                  <span className="btn-icon" aria-hidden="true">
                    <Mic className="h-4 w-4" />
                  </span>
                  <span className="send" aria-hidden="true">
                    <Sparkles className="h-4 w-4" />
                  </span>
                </div>

                <p className="type-label t-tertiary mt-2.5 flex items-center gap-1.5">
                  <span className="kbd">⏎</span> to send
                  <span aria-hidden="true">·</span>
                  <span className="kbd">⇧⏎</span> for a new line
                </p>
              </Reveal>
            </div>
          </Movement>

          <Movement
            n="02"
            eyebrow="Watch it come apart"
            title="Milestones, then actions, then steps."
            body="The plan arrives phase by phase as the model writes it. Every action carries an estimate, an energy cost, and a kind of work — which is exactly what the ranking needs to do its job. If an action still will not start, split it into steps small enough to be embarrassing."
            flip
          >
            <div className="lp-specimen">
              <Reveal y={10}>
                <div className="mb-4 flex items-baseline justify-between gap-4">
                  <p className="type-title">Validate the offer</p>
                  <span className="type-num t-tertiary text-[0.75rem]">2 / 3</span>
                </div>
              </Reveal>

              {/* The bar fills as the panel arrives, the way it does in the rail. */}
              <div className="meter mb-5" role="img" aria-label="67 percent complete">
                <MeterFill to={0.67} delay={0.22} />
              </div>

              <Stagger className="divide-y" step={0.09} as="div">
                {ROADMAP_SPECIMEN.map((task) => (
                  <StaggerItem key={task.title} className="row">
                    <span
                      className="check lp-inert"
                      data-checked={task.done}
                      aria-hidden="true"
                    />
                    <span
                      className={`type-body min-w-0 flex-1 ${task.done ? 'done-text' : ''}`}
                    >
                      {task.title}
                    </span>
                    <span className="hidden flex-none items-center gap-1.5 sm:flex">
                      {task.tags.map((t) => (
                        <span key={t} className="tag">
                          {t}
                        </span>
                      ))}
                    </span>
                  </StaggerItem>
                ))}
              </Stagger>

              <Reveal delay={0.42}>
                <p className="type-label t-tertiary mt-4">
                  Finish one and the ranking runs again. The next sentence is already
                  waiting.
                </p>
              </Reveal>
            </div>
          </Movement>

          <Movement
            n="03"
            eyebrow="Start the clock"
            title="One action, one timer, nothing else."
            body="Focus mode takes the estimate and counts it down. Pick a sound if silence is the problem, keep a scratchpad open for the thoughts that would otherwise become tabs, and when the timer ends the action is done and the plan moves."
          >
            <div className="lp-specimen">
              <Stagger step={0.1}>
                <StaggerItem as="p" className="type-eyebrow mb-3">
                  In focus
                </StaggerItem>
                <StaggerItem as="p" className="type-body mb-6 font-medium">
                  Interview two people who would actually pay for this.
                </StaggerItem>
                <StaggerItem as="p" className="lp-timer mb-6">
                  24:12
                </StaggerItem>

                <StaggerItem
                  className="mb-5 flex items-center gap-3"
                >
                  <span className="type-eyebrow flex-none" aria-hidden="true">
                    Sound
                  </span>
                  <div className="segmented lp-inert" aria-hidden="true">
                    {['None', 'Rain', 'Ocean', 'Café'].map((s, i) => (
                      <button key={s} type="button" tabIndex={-1} data-selected={i === 1}>
                        {s}
                      </button>
                    ))}
                  </div>
                </StaggerItem>

                <StaggerItem className="sunken rounded-[var(--r-md)] p-3">
                  <p className="type-label t-tertiary mb-1">Scratchpad</p>
                  <p className="type-body t-secondary">
                    Both of them asked about the refund policy first. Add it to the page.
                  </p>
                </StaggerItem>
              </Stagger>
            </div>
          </Movement>
        </section>

        <div className="lp-rule" />

        {/* ----------------------------------------------------------------
            THE SPEC SHEET
            Everything real, set at 15px and under. No feature is dressed up
            as a benefit and nothing here is a card.
            ---------------------------------------------------------------- */}
        <section
          id="inventory"
          className="lp-section"
          style={{ scrollMarginTop: '5.5rem' }}
        >
          <div className="lp-col">
            <div className="mb-12 max-w-2xl">
              <Reveal>
                <p className="type-eyebrow mb-4">What&rsquo;s in it</p>
              </Reveal>
              <h2 className="type-headline mb-5">
                <MaskLine delay={0.06}>Small enough to read in a</MaskLine>
                <MaskLine delay={0.14}>minute. All of it is built.</MaskLine>
              </h2>
              <Reveal delay={0.2}>
                <p className="type-read t-secondary">
                  No team seats, no integrations, no calendar sync, no mobile app. One
                  person, one goal at a time, and the discipline to only ever show you one
                  thing.
                </p>
              </Reveal>
            </div>

            <div className="grid gap-10 md:grid-cols-3 md:gap-12">
              {INVENTORY.map((group, i) => (
                <div key={group.heading}>
                  <Reveal delay={i * 0.1}>
                    <p className="type-eyebrow hairline pb-2.5">{group.heading}</p>
                  </Reveal>
                  <Stagger as="ul" step={0.05}>
                    {group.items.map((item) => (
                      <StaggerItem
                        key={item}
                        as="li"
                        className="type-body t-secondary border-b py-2.5"
                      >
                        {item}
                      </StaggerItem>
                    ))}
                  </Stagger>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------------------
            THE CLOSE
            Recessed ground — the second of the system's two grounds, used
            once, here. Mostly air, one sentence, and a field behind it that
            spends the last screen doing the argument silently: loose ticks
            pulled onto a single line by a front of light, over and over.
            ---------------------------------------------------------------- */}
        <section className="sunken hairline-t relative isolate overflow-hidden">
          <CtaField />
          {/* Lifted over the canvas the same way the hero lifts over its own
              field — an absolute child would otherwise paint above this text. */}
          <div className="lp-col lp-section relative z-10">
            <div className="max-w-4xl">
              <Reveal>
                <p className="type-eyebrow mb-6">Now</p>
              </Reveal>
              <h2 className="type-display mb-8">
                <MaskLine delay={0.08}>You already know the goal.</MaskLine>
                <MaskLine delay={0.2}>Let something else decide</MaskLine>
                <MaskLine delay={0.32}>the order.</MaskLine>
              </h2>
              <Reveal delay={0.4}>
                <p className="type-read t-secondary mb-10">
                  One sentence is all it needs to start. Free, no card, and you can see
                  the first ranked action before you have decided whether you trust it.
                </p>
              </Reveal>
              <Reveal delay={0.5}>
                <div className="flex flex-wrap items-center gap-3">
                  <LandingCta variant="close" />
                </div>
              </Reveal>
            </div>
          </div>
        </section>
      </main>

      {/* ------------------------------------------------------------------
          FOOTER
          ------------------------------------------------------------------ */}
      <footer className="hairline-t">
        <Reveal y={10} blur={0}>
          <div className="lp-col flex flex-col gap-6 py-9 sm:flex-row sm:items-baseline sm:justify-between">
            <p className="type-label">What To Do Next — one goal, one next action.</p>
            <nav
              className="flex flex-wrap items-center gap-x-5 gap-y-2"
              aria-label="Footer"
            >
              <a href="#ledger" className="type-label hover:opacity-70">
                How it decides
              </a>
              <a href="#inventory" className="type-label hover:opacity-70">
                What&rsquo;s in it
              </a>
              <Link href="/sign-in" className="type-label hover:opacity-70">
                Sign in
              </Link>
            </nav>
          </div>
        </Reveal>
      </footer>
    </MotionRoot>
  );
}
