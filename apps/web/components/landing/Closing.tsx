'use client';

/**
 * The close. Night comes back up over the white, and the clock reads 7:02
 * again — tomorrow, with the first action already decided.
 */

import Link from 'next/link';
import {
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion';
import { Play } from 'lucide-react';
import { useRef } from 'react';
import { LandingCta } from '@/components/LandingCta';
import { EASE } from '@/components/motion/primitives';
import { useEvening, useScrollProgress } from './EveningContext';
import { EVENING_START, clockLabel, formatClock, shortMeta, tonight, type Task } from './evening';

/**
 * Tomorrow's first action, as the one lit card on the desk. It leans toward
 * the pointer like something you could pick up.
 */
function TomorrowCard({ task }: { task: Task }) {
  const still = useReducedMotion();
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const rotateX = useSpring(rx, { stiffness: 180, damping: 18 });
  const rotateY = useSpring(ry, { stiffness: 180, damping: 18 });
  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    if (still || e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    ry.set(((e.clientX - r.left) / r.width - 0.5) * 14);
    rx.set(-((e.clientY - r.top) / r.height - 0.5) * 14);
  }
  function onLeave() {
    rx.set(0);
    ry.set(0);
  }
  return (
    <div className="lp-tomorrow-wrap" onPointerMove={onMove} onPointerLeave={onLeave}>
      <motion.div
        className="lp-tomorrow lp-day"
        style={still ? undefined : { rotateX, rotateY }}
        initial={{ opacity: 0, y: 60, rotate: -6 }}
        whileInView={{ opacity: 1, y: 0, rotate: -2 }}
        viewport={{ once: true, amount: 0.5 }}
        transition={{ type: 'spring', stiffness: 90, damping: 16 }}
      >
        <p className="sr-only">Tomorrow&rsquo;s first action, already picked: {task.title}</p>
        <div aria-hidden="true">
          <div className="mb-8 flex items-center justify-between">
            <span className="lp-small">Tomorrow · {clockLabel(EVENING_START)}</span>
            <span className="lp-tomorrow-chip">Next</span>
          </div>
          <p className="mb-3 text-[1.5rem] font-semibold leading-tight tracking-[-0.025em]">
            {task.title}
          </p>
          <p className="lp-small mb-8">{shortMeta(task)}</p>
          <span className="lp-tomorrow-start">
            <Play className="h-3.5 w-3.5" fill="currentColor" />
            Start the clock
          </span>
        </div>
      </motion.div>
    </div>
  );
}

export function Closing() {
  const ref = useRef<HTMLElement>(null);
  const still = useReducedMotion();
  const scrollYProgress = useScrollProgress(ref, ['start end', 'start start']);
  // The figure rises out of its own line rather than sliding over the heading.
  const clockY = useTransform(scrollYProgress, [0.35, 0.95], ['100%', '0%']);
  const start = formatClock(EVENING_START);

  // Past the middle of the way in, the night turns over: the bar's clock goes
  // back to 7:02 — tomorrow. Back up past it, it returns to tonight's
  // finishing time.
  const { clock, judgement } = useEvening();
  const { tomorrow } = tonight(judgement);
  useMotionValueEvent(scrollYProgress, 'change', (p) => {
    const prev = scrollYProgress.getPrevious() ?? 0;
    if (p >= 0.6 && prev < 0.6) clock.set(EVENING_START);
    else if (p < 0.6 && prev >= 0.6) clock.set(tonight(judgement).end);
  });

  return (
    <>
      <section ref={ref} className="lp-close lp-night pb-28 pt-28 sm:pb-36 sm:pt-36" aria-labelledby="lp-close">
        <div className="lp-wrap grid items-center gap-16 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="mb-8 overflow-hidden pb-[0.06em]" aria-hidden="true">
              <motion.p className="lp-clock" style={still ? undefined : { y: clockY }}>
                {start.time}
                <span className="lp-clock-period">{start.period}</span>
              </motion.p>
            </div>
            <motion.h2
              id="lp-close"
              className="lp-hook mb-7 max-w-[17ch]"
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.6 }}
              transition={{ duration: 0.9, ease: EASE }}
            >
              Tomorrow at 7:02, the next one is already picked.
            </motion.h2>
            <p className="lp-lede mb-10">
              One sentence is all it needs to start. Free, no card, and you see your first next
              action before you decide whether to trust it.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <LandingCta variant="close" />
            </div>
          </div>
          {tomorrow && (
            <div className="lg:col-span-5">
              <TomorrowCard task={tomorrow} />
            </div>
          )}
        </div>
      </section>

      <footer className="lp-night border-t border-[var(--separator)]">
        <div className="lp-wrap flex flex-col gap-5 py-9 sm:flex-row sm:items-baseline sm:justify-between">
          <p className="lp-small">What To Do Next. One goal, one next action.</p>
          <nav className="flex flex-wrap items-center gap-x-6 gap-y-2" aria-label="Footer">
            <a href="#pick" className="lp-small hover:text-[var(--fg)]">How it picks</a>
            <a href="#who" className="lp-small hover:text-[var(--fg)]">Who it&rsquo;s for</a>
            <Link href="/sign-in" className="lp-small hover:text-[var(--fg)]">Sign in</Link>
          </nav>
        </div>
      </footer>
    </>
  );
}
