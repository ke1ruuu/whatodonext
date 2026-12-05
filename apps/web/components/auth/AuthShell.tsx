'use client';

/**
 * The frame every auth step stands in.
 *
 * The product's whole argument is that you should only ever be shown the one
 * next thing, so the door makes the same argument: one question, set at
 * display scale, with one field under it. What you have already answered is
 * not asked again and not hidden either — it sits on a short rail to the
 * right, in the stations the milestone view draws its phases with, because
 * signing up is literally the first stretch of road.
 *
 * Moving between steps is the page's one authored moment. The answered
 * question leaves through the top of its crop, the answer settles onto the
 * rail out of a soft blur, and the next question rises from below its crop.
 */

import { useEffect } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, type Variants } from 'framer-motion';
import { MotionRoot, EASE } from '@/components/motion/primitives';

export type StopState = 'done' | 'now' | 'pending';

export interface RailStop {
  id: string;
  label: string;
  value?: string;
  state: StopState;
  onEdit?: () => void;
}

const EXIT = [0.7, 0, 0.84, 0] as const;

const LINE: Variants = {
  enter: { y: '112%' },
  shown: { y: '0%', transition: { duration: 0.9, ease: EASE } },
  leave: { y: '-112%', transition: { duration: 0.34, ease: EXIT } },
};

const settle = (delay: number): Variants => ({
  enter: { opacity: 0, y: 14, filter: 'blur(7px)' },
  shown: {
    opacity: 1,
    y: 0,
    filter: 'blur(0px)',
    transition: { duration: 0.68, ease: EASE, delay },
  },
  leave: {
    opacity: 0,
    y: -6,
    filter: 'blur(4px)',
    transition: { duration: 0.22, ease: EASE },
  },
});

const SUB = settle(0.14);
const BODY = settle(0.22);

function Rail({ title, stops }: { title: string; stops: RailStop[] }) {
  return (
    <aside className="au-rail" aria-label={title}>
      <p className="au-rail-title">{title}</p>
      <ol>
        {stops.map((stop) => (
          <li key={stop.id} className="au-stop" data-state={stop.state}>
            <span className="au-dot" aria-hidden="true" />
            <div className="min-w-0">
              <span className="au-stop-label">
                {stop.label}
                {stop.state === 'now' && <span className="au-now">Now</span>}
              </span>
              {stop.state === 'done' && stop.value && (
                <motion.span
                  key={stop.value}
                  className="au-stop-value"
                  initial={{ opacity: 0, y: 6, filter: 'blur(7px)' }}
                  animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                  transition={{ duration: 0.6, ease: EASE, delay: 0.18 }}
                >
                  {stop.value}
                </motion.span>
              )}
              <span className="sr-only">
                {stop.state === 'done' ? ', answered' : stop.state === 'now' ? ', current' : ', still to come'}
              </span>
            </div>
            {stop.state === 'done' && stop.onEdit ? (
              <button type="button" className="btn btn-ghost btn-sm au-stop-edit" onClick={stop.onEdit}>
                Edit<span className="sr-only"> {stop.label.toLowerCase()}</span>
              </button>
            ) : (
              <span />
            )}
          </li>
        ))}
      </ol>
    </aside>
  );
}

export function AuthShell({
  mode,
  stepKey,
  question,
  sub,
  progress,
  rail,
  onBack,
  switchHref,
  after,
  children,
}: {
  mode: 'sign-in' | 'sign-up';
  /** Changes whenever the question does; drives the exit and entrance. */
  stepKey: string;
  question: string;
  sub?: React.ReactNode;
  progress?: { at: number; of: number };
  rail?: { title: string; stops: RailStop[] };
  /** Escape goes back a question when there is one to go back to. */
  onBack?: () => void;
  switchHref?: string;
  /** Mounted once under the question and never animated — the captcha
   *  host has to hold still while Clerk renders into it. */
  after?: React.ReactNode;
  children?: React.ReactNode;
}) {
  useEffect(() => {
    if (!onBack) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);

  const other =
    mode === 'sign-in'
      ? { lead: 'New here?', label: 'Create an account', href: switchHref ?? '/sign-up' }
      : { lead: 'Have an account?', label: 'Sign in', href: switchHref ?? '/sign-in' };

  return (
    <MotionRoot>
      <div className="au">
        <main className="au-main">
          <div className="au-grid">
            <section className="au-ask">
              <AnimatePresence mode="wait">
                <motion.div key={stepKey} initial="enter" animate="shown" exit="leave">
                  <h1 id="au-q" className="type-display au-q">
                    <span className="au-crop">
                      <motion.span variants={LINE}>{question}</motion.span>
                    </span>
                  </h1>
                  {sub && (
                    <motion.p className="au-sub" variants={SUB}>
                      {sub}
                    </motion.p>
                  )}
                  {children && (
                    <motion.div className="au-body" variants={BODY}>
                      {children}
                    </motion.div>
                  )}
                </motion.div>
              </AnimatePresence>
              {after}

              {/* The way to the other door, and on a phone the count the rail
                  would otherwise carry. Outside the animated block, so it
                  holds still while the questions change above it. */}
              <footer className="au-foot">
                {progress && (
                  <p className="au-steps">
                    <span className="au-ticks" aria-hidden="true">
                      {Array.from({ length: progress.of }, (_, i) => (
                        <span key={i} data-on={i < progress.at} />
                      ))}
                    </span>
                    <span aria-hidden="true">
                      {progress.at} / {progress.of}
                    </span>
                    <span className="sr-only">
                      Step {progress.at} of {progress.of}
                    </span>
                  </p>
                )}
                <p className="au-switch">
                  {other.lead}{' '}
                  <Link href={other.href}>{other.label}</Link>
                </p>
              </footer>
            </section>

            {rail && <Rail title={rail.title} stops={rail.stops} />}
          </div>
        </main>
      </div>
    </MotionRoot>
  );
}
