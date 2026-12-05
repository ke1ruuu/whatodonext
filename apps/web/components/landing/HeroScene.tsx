'use client';

/**
 * 7:02 PM. Two free hours and forty things you could do.
 *
 * The clock is the headline's subject, the hook names the problem, and the
 * switch says whose evening this is — it turns on its own until someone
 * touches it, typing that person's goal into the composer, and everything
 * further down the page follows the choice.
 *
 * Beside it, the forty things are a pile of cards. The hero holds while the
 * first stretch of scroll clears it: the distractions are struck and fall,
 * and the sixteen that are the plan file into their milestones.
 */

import { useEffect, useRef, useState } from 'react';
import { motion, motionValue, useInView, useReducedMotion, useTransform } from 'framer-motion';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { LandingCta } from '@/components/LandingCta';
import { EASE } from '@/components/motion/primitives';
import { BacklogPile } from './BacklogPile';
import {
  ClockText,
  useClockSegment,
  useEvening,
  useNarrow,
  useScrollProgress,
} from './EveningContext';
import { AUDIENCE_ORDER, EVENING_START, EVENINGS, formatClock } from './evening';

const RESTING = motionValue(0);

/** Types the goal out whenever it changes. Instant under reduced motion. */
function useTyped(text: string, still: boolean): string {
  // The first goal is already written when the page arrives; later ones type.
  const [typed, setTyped] = useState({ text, count: text.length });
  if (typed.text !== text) setTyped({ text, count: 0 });

  useEffect(() => {
    if (still) return;
    const id = window.setInterval(() => {
      setTyped((prev) => {
        if (prev.count >= prev.text.length) {
          window.clearInterval(id);
          return prev;
        }
        return { ...prev, count: prev.count + 1 };
      });
    }, 26);
    return () => window.clearInterval(id);
  }, [text, still]);

  return still ? text : text.slice(0, typed.count);
}

export function HeroScene() {
  const { audience, setAudience, chosen, choose, evening } = useEvening();
  const still = Boolean(useReducedMotion());
  const ref = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const narrow = useNarrow();

  // The hero pins for a stretch while the pile clears; the clock steps a minute.
  const scrolled = useScrollProgress(ref, ['start start', 'end end']);
  const progress = still ? RESTING : scrolled;
  useClockSegment(progress, EVENING_START, EVENING_START + 1);

  // Wide screens keep the copy while the pile clears beside it; phones let
  // the copy go first so the pile can have the screen.
  const copyOpacity = useTransform([progress, narrow], ([p, n]: number[]) =>
    n ? 1 - Math.min(1, Math.max(0, (p - 0.2) / 0.18)) : 1
  );
  const copyY = useTransform([progress, narrow], ([p, n]: number[]) =>
    n ? -40 * Math.min(1, Math.max(0, (p - 0.2) / 0.18)) : 0
  );

  // The switch turns itself until someone chooses, and only while it is seen.
  const inView = useInView(stageRef, { amount: 0.6 });
  useEffect(() => {
    if (chosen || still || !inView) return;
    const id = window.setInterval(() => {
      setAudience(AUDIENCE_ORDER[(AUDIENCE_ORDER.indexOf(audience) + 1) % AUDIENCE_ORDER.length]);
    }, 4200);
    return () => window.clearInterval(id);
  }, [audience, chosen, still, inView, setAudience]);

  const typed = useTyped(evening.goal, still);
  const start = formatClock(EVENING_START);

  return (
    <section
      ref={ref}
      id="top"
      className="lp-hero"
      data-still={still || undefined}
      aria-labelledby="lp-hook"
    >
      <div ref={stageRef} className="lp-hero-stage">
        <BacklogPile progress={progress} narrow={narrow} still={still} />

        <motion.div className="lp-wrap relative z-10" style={{ opacity: copyOpacity, y: copyY }}>
          <motion.p
            className="lp-clock mb-6 sm:mb-8"
            initial={{ opacity: 0, y: 24, filter: 'blur(14px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 1.2, ease: EASE }}
          >
            {still ? start.time : <ClockText format={(m) => formatClock(m).time} />}
            <span className="lp-clock-period">{start.period}</span>
          </motion.p>

          <motion.h1
            id="lp-hook"
            className="lp-hook mb-6 max-w-[15ch]"
            initial={{ opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1, ease: EASE, delay: 0.15 }}
          >
            Two free hours. Forty things you could do.
          </motion.h1>

          <motion.p
            className="lp-lede mb-9"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1, ease: EASE, delay: 0.3 }}
          >
            What To Do Next turns one goal into a plan, then hands you the single action that
            fits the time and energy you actually have. You spend tonight shipping, not deciding.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1, ease: EASE, delay: 0.45 }}
          >
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <span className="lp-small" id="lp-whose">
                Whose evening?
              </span>
              <div className="lp-switch" role="group" aria-labelledby="lp-whose">
                {AUDIENCE_ORDER.map((id) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={audience === id}
                    onClick={() => choose(id)}
                  >
                    {audience === id && (
                      <motion.span
                        layoutId="lp-switch-thumb"
                        className="lp-switch-thumb"
                        transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                      />
                    )}
                    <span>{EVENINGS[id].tab}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="lp-goal mb-9" aria-live="polite">
              <span className="sr-only">Goal: {evening.goal}</span>
              <span className="lp-goal-text" aria-hidden="true">
                {typed}
                <span className="lp-caret" />
              </span>
              <span className="lp-send" aria-hidden="true">
                <ArrowUp className="h-4 w-4" />
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <LandingCta variant="hero" />
              <a href="#intake" className="btn btn-ghost">
                Watch tonight
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
            <p className="lp-small mt-4">Free to start. No card.</p>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
