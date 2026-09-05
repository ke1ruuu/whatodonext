'use client';

/**
 * The landing page's hero decision engine and ledger section with
 * sticky parallax curtain transition, "kinda black" background (#09090b),
 * and tactile fine-grain sand texture.
 */

import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useInView, useScroll, useTransform } from 'framer-motion';
import { Timer } from 'lucide-react';
import { ContextType, EnergyLevel } from '@/types';
import { balanceLines, CONTEXT_LABEL, ENERGY_LABEL, formatDuration } from '@/lib/ui';
import { LandingCta } from '@/components/LandingCta';
import { PixelField } from '@/components/PixelField';
import {
  AnimatedNumber,
  EASE,
  MaskLine,
  Reveal,
  Stagger,
  staggerChild,
} from '@/components/motion/primitives';

/* ------------------------------------------------------------------------- *
 * A real plan. Three milestones, eight actions, honest estimates.
 * ------------------------------------------------------------------------- */

const GOAL = 'Ship a paid waitlist for my app in two weeks';

const MILESTONES = ['Validate the offer', 'Build the funnel', 'Open the doors'];

interface Candidate {
  id: string;
  title: string;
  milestone: number; // 1-indexed, matches Milestone.order
  order: number; // 1-indexed within the milestone
  minutes: number;
  energy: EnergyLevel;
  context: ContextType;
}

const PLAN: Candidate[] = [
  {
    id: 'a1',
    title: 'List the three objections a buyer will have.',
    milestone: 1,
    order: 1,
    minutes: 15,
    energy: 'low',
    context: 'quick_win',
  },
  {
    id: 'a2',
    title: 'Interview two people who would actually pay for this.',
    milestone: 1,
    order: 2,
    minutes: 45,
    energy: 'medium',
    context: 'research',
  },
  {
    id: 'a3',
    title: 'Write the one-line promise, then cut it in half.',
    milestone: 1,
    order: 3,
    minutes: 20,
    energy: 'medium',
    context: 'creative',
  },
  {
    id: 'b1',
    title: 'Wire the Stripe payment link to the signup form.',
    milestone: 2,
    order: 1,
    minutes: 90,
    energy: 'high',
    context: 'deep_work',
  },
  {
    id: 'b2',
    title: 'Write the waitlist page, headline first.',
    milestone: 2,
    order: 2,
    minutes: 45,
    energy: 'medium',
    context: 'deep_work',
  },
  {
    id: 'b3',
    title: 'Set up the confirmation email.',
    milestone: 2,
    order: 3,
    minutes: 30,
    energy: 'low',
    context: 'admin',
  },
  {
    id: 'c1',
    title: 'Post the launch thread you already drafted.',
    milestone: 3,
    order: 1,
    minutes: 25,
    energy: 'high',
    context: 'creative',
  },
  {
    id: 'c2',
    title: 'Reply to the first ten people who sign up.',
    milestone: 3,
    order: 2,
    minutes: 30,
    energy: 'low',
    context: 'admin',
  },
];

/* ------------------------------------------------------------------------- *
 * The scoring. Same terms, same weights as the engine the app ships.
 * ------------------------------------------------------------------------- */

interface Term {
  label: string;
  delta: number;
}

interface Scored {
  candidate: Candidate;
  score: number;
  terms: Term[];
  eligible: boolean;
}

const TIME_OPTIONS: { label: string; value?: number }[] = [
  { label: 'Any', value: undefined },
  { label: '15 min', value: 15 },
  { label: '30 min', value: 30 },
  { label: '1 hr', value: 60 },
];

const ENERGY_OPTIONS: { label: string; value: EnergyLevel | 'any' }[] = [
  { label: 'Any', value: 'any' },
  { label: 'Low', value: 'low' },
  { label: 'Medium', value: 'medium' },
  { label: 'High', value: 'high' },
];

const BASE_TERM = 'Every action starts here';

function score(
  candidate: Candidate,
  maxMinutes: number | undefined,
  energy: EnergyLevel | 'any'
): Scored {
  const terms: Term[] = [{ label: BASE_TERM, delta: 100 }];

  if (candidate.milestone > 1) {
    terms.push({
      label: `Milestone ${candidate.milestone} of ${MILESTONES.length} — ${MILESTONES[
        candidate.milestone - 1
      ].toLowerCase()} comes later`,
      delta: -20 * (candidate.milestone - 1),
    });
  }

  if (candidate.order > 1) {
    terms.push({
      label: `${candidate.order === 2 ? 'Second' : 'Third'} action inside that milestone`,
      delta: -5 * (candidate.order - 1),
    });
  }

  let eligible = true;

  if (maxMinutes !== undefined) {
    if (candidate.minutes <= maxMinutes) {
      terms.push({
        label: `Finishes inside your ${maxMinutes}-minute window`,
        delta: 30,
      });
    } else {
      terms.push({
        label: `Runs past your ${maxMinutes}-minute window`,
        delta: -40,
      });
      eligible = false;
    }
  }

  if (energy !== 'any') {
    if (candidate.energy === energy) {
      terms.push({
        label: `Asks for ${energy} energy, which is what you have`,
        delta: 25,
      });
    } else if (energy === 'low' && candidate.energy === 'high') {
      terms.push({ label: 'Demands high energy you do not have', delta: -35 });
      eligible = false;
    }
  }

  return {
    candidate,
    score: terms.reduce((sum, t) => sum + t.delta, 0),
    terms,
    eligible,
  };
}

function metaFor(c: Candidate): string[] {
  return [formatDuration(c.minutes), ENERGY_LABEL[c.energy], CONTEXT_LABEL[c.context]];
}

/* ------------------------------------------------------------------------- */

export function LandingDecision() {
  const [maxMinutes, setMaxMinutes] = useState<number | undefined>(60);
  const [energy, setEnergy] = useState<EnergyLevel | 'any'>('medium');

  const scored = useMemo(
    () => PLAN.map((c) => score(c, maxMinutes, energy)),
    [maxMinutes, energy]
  );

  const ranked = useMemo(() => [...scored].sort((a, b) => b.score - a.score), [scored]);
  const winner = ranked[0];
  const runnerUp = ranked[1];
  const ceiling = Math.max(...ranked.map((r) => r.score), 1);
  const chosenIndex = PLAN.findIndex((c) => c.id === winner.candidate.id);

  /* The answer is set at the display step, where the browser's own line breaks
     are a liability: the same slot renders one long line for a short action and
     a four-line ragged block for a long one, and everything under it moves when
     the answer changes. So the breaks are authored — two or three lines of
     near-equal width — and the block holds three lines of height regardless. */
  const headline = useMemo(() => balanceLines(winner.candidate.title), [
    winner.candidate.title,
  ]);

  // The bars only grow once the ledger is actually on screen.
  const ledgerRef = useRef<HTMLDivElement>(null);
  const ledgerInView = useInView(ledgerRef, { once: true, amount: 0.2 });

  // Window scroll-driven sticky parallax curtain transition
  const { scrollY } = useScroll();

  // As user scrolls down the first 650px, hero smoothly scales down and dims
  const heroScale = useTransform(scrollY, [0, 600], [1, 0.93]);
  const heroOpacity = useTransform(scrollY, [0, 500], [1, 0.25]);
  const heroY = useTransform(scrollY, [0, 600], [0, -35]);

  return (
    <div className="relative">
      {/* ------------------------------------------------------------------
          THE STATEMENT (Hero Section - Sticky Underlay)
          ------------------------------------------------------------------ */}
      <div className="sticky top-0 z-0 min-h-screen flex flex-col justify-center overflow-hidden">
        {/* Pixel field spans the entire hero height from the very top behind the nav */}
        <PixelField chosenIndex={chosenIndex} />

        <section className="lp-section relative z-10">
          <motion.div
            className="lp-col relative"
            style={{
              scale: heroScale,
              opacity: heroOpacity,
              y: heroY,
            }}
          >
            <div className="lg:max-w-[70%] lg:-ml-14 xl:-ml-24 2xl:-ml-32">
              <motion.p
                className="type-eyebrow mb-6"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, ease: EASE, delay: 0.1 }}
              >
                One goal · {MILESTONES.length} milestones · {PLAN.length} actions · one next
              </motion.p>

              {/* Remounted on every new answer, so it settles in each time —
                  now line by line, each one rising out of its own crop. */}
              <h1
                key={winner.candidate.id}
                className="type-display type-display-lines lp-headline mb-7"
              >
                {headline.map((line, i) => (
                  <span key={`${i}-${line}`}>
                    <motion.span
                      className="block"
                      initial={{ y: '108%', opacity: 0, filter: 'blur(10px)' }}
                      animate={{ y: '0%', opacity: 1, filter: 'blur(0px)' }}
                      transition={{ duration: 0.82, ease: EASE, delay: i * 0.09 }}
                    >
                      {line}
                    </motion.span>
                  </span>
                ))}
              </h1>

              <motion.div
                key={`meta-${winner.candidate.id}`}
                className="mb-7 flex flex-wrap items-center gap-x-2.5 gap-y-2"
                initial="hidden"
                animate="shown"
                variants={{
                  hidden: {},
                  shown: { transition: { staggerChildren: 0.05, delayChildren: 0.12 } },
                }}
              >
                {[...metaFor(winner.candidate), MILESTONES[winner.candidate.milestone - 1]].map(
                  (item, i) => (
                    <React.Fragment key={item}>
                      {i > 0 && (
                        <span className="t-tertiary select-none" aria-hidden="true">
                          &middot;
                        </span>
                      )}
                      <motion.span
                        className="type-label"
                        variants={{
                          hidden: { opacity: 0, y: 8 },
                          shown: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } },
                        }}
                      >
                        {item}
                      </motion.span>
                    </React.Fragment>
                  )
                )}
              </motion.div>

              <motion.p
                className="type-read t-secondary mb-10"
                initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                transition={{ duration: 0.7, ease: EASE, delay: 0.28 }}
              >
                That is the whole product. You give it a goal in one sentence, it breaks the
                goal into milestones and the milestones into actions, and from then on it
                hands back exactly one of them — the one that moves you furthest given the
                time and the energy you actually have right now.
              </motion.p>

              {/* The constraints. The app's own segmented controls, wired live. */}
              <motion.div
                className="mb-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-9"
                initial="hidden"
                animate="shown"
                variants={{
                  hidden: {},
                  shown: { transition: { staggerChildren: 0.09, delayChildren: 0.38 } },
                }}
              >
                {[
                  {
                    label: 'Time',
                    aria: 'Time available',
                    options: TIME_OPTIONS.map((o) => ({
                      label: o.label,
                      on: maxMinutes === o.value,
                      press: () => setMaxMinutes(o.value),
                    })),
                  },
                  {
                    label: 'Energy',
                    aria: 'Energy available',
                    options: ENERGY_OPTIONS.map((o) => ({
                      label: o.label,
                      on: energy === o.value,
                      press: () => setEnergy(o.value),
                    })),
                  },
                ].map((group) => (
                  <motion.div
                    key={group.label}
                    className="flex items-center gap-3"
                    variants={staggerChild}
                  >
                    <span className="type-eyebrow w-14 flex-none sm:w-auto">
                      {group.label}
                    </span>
                    <div className="segmented" role="group" aria-label={group.aria}>
                      {group.options.map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          aria-pressed={opt.on}
                          onClick={opt.press}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </motion.div>
                ))}
              </motion.div>

              <motion.div
                className="flex flex-wrap items-center gap-3"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.7, ease: EASE, delay: 0.5 }}
              >
                <LandingCta variant="hero" />
                <a href="#ledger" className="btn btn-outline">
                  <Timer className="h-4 w-4" aria-hidden="true" />
                  See how it picked
                </a>
              </motion.div>

              <motion.p
                className="type-label t-tertiary mt-6"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.8, ease: EASE, delay: 0.66 }}
              >
                Free to start. No card. The controls above are the real thing — try them.
              </motion.p>
            </div>
          </motion.div>
        </section>
      </div>

      {/* ------------------------------------------------------------------
          THE LEDGER AND THE RECEIPT (Curtain Overlap Parallax)
          Deep technical ink-black ground with subtle blueprint grid & ambient spotlight
          ------------------------------------------------------------------ */}
      <section
        id="ledger"
        className="lp-section relative overflow-hidden z-10 rounded-t-[36px] sm:rounded-t-[48px] bg-[#09090b] text-[#f5f5f7] border-t border-white/10 shadow-[0_-30px_70px_rgba(0,0,0,0.85)] min-h-screen"
        style={{
          scrollMarginTop: '5.5rem',
        }}
      >
        {/* Layer 1: Ambient Top Radial Spotlight Glow */}
        <div
          className="pointer-events-none absolute inset-0 select-none"
          style={{
            background:
              'radial-gradient(ellipse 80% 50% at 50% -10%, rgba(255, 255, 255, 0.05), transparent 70%)',
          }}
          aria-hidden="true"
        />

        {/* Layer 2: Technical Blueprint Grid with Radial Mask */}
        <div
          className="pointer-events-none absolute inset-0 select-none opacity-30"
          style={{
            backgroundImage: `linear-gradient(to right, rgba(255, 255, 255, 0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.06) 1px, transparent 1px)`,
            backgroundSize: '36px 36px',
            maskImage:
              'radial-gradient(ellipse 70% 60% at 50% 30%, #000 35%, transparent 95%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 70% 60% at 50% 30%, #000 35%, transparent 95%)',
          }}
          aria-hidden="true"
        />

        <div className="lp-col relative z-10 py-6 sm:py-10">
          <div className="mb-12 max-w-2xl">
            <Reveal>
              <p className="type-eyebrow text-white/60 mb-4">The receipt</p>
            </Reveal>
            <h2 className="type-headline text-white mb-5">
              <MaskLine>It shows you the arithmetic,</MaskLine>
              <MaskLine delay={0.08}>not a vibe.</MaskLine>
            </h2>
            <Reveal delay={0.16}>
              <p className="type-read text-white/70">
                Below is the actual plan for <em className="text-white">{GOAL.toLowerCase()}</em>, in the order
                it has to happen, and the score each action earns under the constraints
                you set above. The bar is the score. The highlighted row is the answer. Change a
                control and watch the weights move.
              </p>
            </Reveal>
          </div>

          <div className="grid gap-14 lg:grid-cols-12 lg:gap-16">
            {/* The field */}
            <div className="lg:col-span-7" ref={ledgerRef}>
              <Reveal>
                <div className="hairline border-white/15 mb-1 flex items-baseline justify-between pb-2">
                  <span className="type-eyebrow text-white/60">Considered</span>
                  <span className="type-eyebrow text-white/60">Score</span>
                </div>
              </Reveal>

              <Stagger as="ol" className="lp-ledger" step={0.045}>
                {scored.map((s, i) => {
                  const chosen = s.candidate.id === winner.candidate.id;
                  return (
                    <motion.li
                      key={s.candidate.id}
                      className="lp-ledger-row text-white/90 border-white/10"
                      data-chosen={chosen}
                      data-out={!s.eligible && !chosen}
                      variants={{
                        hidden: { opacity: 0, x: -14, filter: 'blur(4px)' },
                        shown: {
                          opacity: 1,
                          x: 0,
                          filter: 'blur(0px)',
                          transition: { duration: 0.6, ease: EASE },
                        },
                      }}
                    >
                      <span className="type-num text-white/50 text-[0.6875rem]">
                        {String(i + 1).padStart(2, '0')}
                      </span>

                      <motion.span
                        className="type-body truncate text-white"
                        animate={{ fontWeight: chosen ? 600 : 400 }}
                        transition={{ duration: 0.3 }}
                      >
                        {s.candidate.title}
                      </motion.span>

                      <span
                        className="lp-bar hidden sm:block bg-white/10"
                        role="img"
                        aria-label={`Score ${s.score}`}
                      >
                        <motion.span
                          className="bg-white"
                          initial={{ scaleX: 0 }}
                          animate={{
                            scaleX: ledgerInView
                              ? Math.max(0.02, Math.max(s.score, 0) / ceiling)
                              : 0,
                          }}
                          transition={{
                            type: 'spring',
                            stiffness: 120,
                            damping: 20,
                            delay: ledgerInView ? 0.1 + i * 0.045 : 0,
                          }}
                        />
                      </span>

                      <motion.span
                        className="type-num text-right text-white text-[0.8125rem]"
                        animate={{ fontWeight: chosen ? 600 : 400 }}
                        transition={{ duration: 0.3 }}
                      >
                        <AnimatedNumber value={s.score} />
                      </motion.span>
                    </motion.li>
                  );
                })}
              </Stagger>

              <Reveal delay={0.12}>
                <p className="type-label text-white/50 mt-4">
                  Runner-up: {runnerUp.candidate.title} at {runnerUp.score}. Actions whose
                  prerequisites are unmet never enter the list at all.
                </p>
              </Reveal>
            </div>

            {/* The arithmetic */}
            <div className="lg:col-span-5">
              <Reveal delay={0.1}>
                <div className="lp-specimen bg-white/[0.05] border-white/15 text-white shadow-lg">
                  <p className="type-eyebrow text-white/60 mb-3">Why this one</p>

                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={winner.candidate.id}
                      initial={{ opacity: 0, y: 10, filter: 'blur(5px)' }}
                      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                      exit={{ opacity: 0, y: -8, filter: 'blur(5px)' }}
                      transition={{ duration: 0.34, ease: EASE }}
                    >
                      <p className="type-title text-white mb-5">{winner.candidate.title}</p>

                      <table className="lp-receipt type-body text-white">
                        <tbody>
                          {winner.terms.map((t, i) => (
                            <motion.tr
                              key={t.label}
                              className="border-white/10"
                              initial={{ opacity: 0, x: -8 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={{
                                duration: 0.42,
                                ease: EASE,
                                delay: 0.06 + i * 0.055,
                              }}
                            >
                              <td className="text-white/70 pr-4 text-[0.8125rem] leading-snug">
                                {t.label}
                              </td>
                              <td className="text-white font-medium">
                                {t.delta > 0 && t.label !== BASE_TERM ? '+' : ''}
                                {t.delta}
                              </td>
                            </motion.tr>
                          ))}
                          <motion.tr
                            className="border-t border-white/20 pt-2 font-semibold text-white"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{
                              duration: 0.5,
                              ease: EASE,
                              delay: 0.1 + winner.terms.length * 0.055,
                            }}
                          >
                            <td className="text-white pt-2">Score</td>
                            <td className="text-white pt-2">
                              <AnimatedNumber value={winner.score} />
                            </td>
                          </motion.tr>
                        </tbody>
                      </table>
                    </motion.div>
                  </AnimatePresence>

                  <p className="type-label text-white/50 mt-5">
                    Every action on the plan gets scored this way, every time you ask. The
                    highest number is what you see. Nothing else is.
                  </p>
                </div>
              </Reveal>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
