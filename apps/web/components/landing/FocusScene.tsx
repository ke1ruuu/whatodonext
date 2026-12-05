'use client';

/**
 * 7:06 PM. Start the clock.
 *
 * The page's signature: the action the funnel picked, in the app's zen view,
 * and the visitor's own scroll runs its timer down to zero while the evening
 * clock in the bar races the same minutes forward. Halfway, a thought lands in
 * the scratchpad; at the end the action is done and the next one slides in.
 */

import { useState } from 'react';
import { motion, useMotionValueEvent, useTransform, type MotionValue } from 'framer-motion';
import { Check } from 'lucide-react';
import { SceneTime, useEvening } from './EveningContext';
import { Scene, span } from './Scene';
import { FOCUS_START, formatTimer, shortMeta } from './evening';

const RUN: [number, number] = [0.1, 0.82];
const NOTE: [number, number] = [0.42, 0.6];
const DONE: [number, number] = [0.84, 0.94];

function Timer({ progress, minutes }: { progress: MotionValue<number>; minutes: number }) {
  const compute = (p: number) => formatTimer(minutes * 60 * (1 - span(p, RUN[0], RUN[1])));
  const [text, setText] = useState(() => compute(progress.get()));
  useMotionValueEvent(progress, 'change', (p) => {
    const next = compute(p);
    setText((prev) => (prev === next ? prev : next));
  });
  const scaleX = useTransform(progress, (p) => span(p, RUN[0], RUN[1]));
  return (
    <div className="mb-7">
      <p className="lp-timer mb-4" aria-hidden="true">
        {text}
      </p>
      <div className="lp-line max-w-[26rem]" aria-hidden="true">
        <motion.span style={{ scaleX }} />
      </div>
    </div>
  );
}

function Note({ progress, text }: { progress: MotionValue<number>; text: string }) {
  const count = (p: number) => Math.round(span(p, NOTE[0], NOTE[1]) * text.length);
  const [n, setN] = useState(() => count(progress.get()));
  useMotionValueEvent(progress, 'change', (p) => {
    const next = count(p);
    setN((prev) => (prev === next ? prev : next));
  });
  return (
    <div className="rounded-[var(--r-md)] bg-[var(--fill)] p-3.5" aria-hidden="true">
      <p className="lp-small mb-1">Scratchpad</p>
      <p className="min-h-[1.5em] text-[0.9375rem]">
        {text.slice(0, n)}
        {n > 0 && n < text.length && <span className="lp-caret" />}
      </p>
    </div>
  );
}

function FocusStage({ progress }: { progress: MotionValue<number> }) {
  const { judgement, evening } = useEvening();
  const task = judgement.winner.task;
  const next = judgement.ranked[1]?.task ?? evening.tasks.find((t) => t.milestone === 2);

  const done = useTransform(progress, (p) => span(p, DONE[0], DONE[1]));
  // A real line-through, so it crosses every line of a wrapped title.
  const strikeColor = useTransform(done, (v) => `rgba(245, 245, 247, ${v})`);
  const titleColor = useTransform(done, [0, 1], ['#f5f5f7', '#8e8e93']);
  const checkScale = useTransform(done, [0, 0.4, 1], [0.6, 1.12, 1]);
  const checkOpacity = useTransform(done, [0, 0.2], [0, 1]);
  const nextX = useTransform(done, [0.3, 1], [80, 0]);
  const nextOpacity = useTransform(done, [0.3, 0.8], [0, 1]);
  const enter = useTransform(progress, [0, 0.1], [0, 1]);
  const enterY = useTransform(progress, [0, 0.1], [40, 0]);
  const enterTilt = useTransform(progress, [0, 0.12], [14, 0]);

  return (
    <div className="lp-wrap grid w-full items-center gap-8 lg:grid-cols-12 lg:gap-14">
      <motion.div className="lg:col-span-4" style={{ opacity: enter }}>
        <h2 className="lp-h2 mb-5">
          {/* The evening clock, at size: it races the action's minutes forward
              while the timer beside it runs them down. */}
          <SceneTime at={FOCUS_START + task.minutes} className="lp-time lp-time-race" />
          Start the clock.
        </h2>
        <p className="lp-lede hidden sm:block">
          Focus mode takes the estimate and counts it down. Rain, ocean, café or silence, and a
          scratchpad for the thoughts that would otherwise become tabs. When it ends, the plan
          moves.
        </p>
        <p className="sr-only">
          Example: {task.title}, {task.minutes} minutes, counted down. Then the next action is{' '}
          {next?.title}.
        </p>
      </motion.div>

      <motion.div
        className="lp-window p-6 sm:p-10 lg:col-span-8"
        style={{
          opacity: enter,
          y: enterY,
          rotateX: enterTilt,
          transformPerspective: 1400,
          transformOrigin: '50% 100%',
        }}
        aria-hidden="true"
      >
        <div className="mb-6 flex items-center gap-3">
          <span className="relative grid h-7 w-7 flex-none place-items-center rounded-full border-[1.5px] border-[var(--separator-strong)]">
            <motion.span
              className="absolute -inset-[1.5px] grid place-items-center rounded-full bg-[var(--fg)] text-[var(--bg)]"
              style={{ scale: checkScale, opacity: checkOpacity }}
            >
              <Check className="h-4 w-4" strokeWidth={2.5} />
            </motion.span>
          </span>
          <p className="lp-small">{shortMeta(task)}</p>
        </div>

        <p className="lp-h2 relative mb-8 max-w-[22ch]" style={{ fontSize: 'clamp(1.75rem, 3.2vw, 3rem)' }}>
          <motion.span
            className="line-through decoration-[3px]"
            style={{ textDecorationColor: strikeColor, color: titleColor }}
          >
            {task.title}
          </motion.span>
        </p>

        <Timer progress={progress} minutes={task.minutes} />

        <div className="mb-6 flex flex-wrap items-center gap-3">
          <span className="lp-small">Sound</span>
          <div className="segmented">
            {['None', 'Rain', 'Ocean', 'Café'].map((s) => (
              <button key={s} type="button" tabIndex={-1} data-selected={s === 'Rain'}>
                {s}
              </button>
            ))}
          </div>
        </div>

        <Note progress={progress} text={evening.note} />

        {next && (
          <motion.div
            className="mt-6 flex items-baseline gap-3 border-t border-[var(--separator)] pt-5"
            style={{ x: nextX, opacity: nextOpacity }}
          >
            <span className="lp-small flex-none">Up next</span>
            <span className="truncate text-[0.9375rem] font-medium">{next.title}</span>
          </motion.div>
        )}
      </motion.div>
    </div>
  );
}

export function FocusScene() {
  const { judgement } = useEvening();
  const from = FOCUS_START;
  return (
    <Scene
      id="focus"
      length={3.2}
      clock={[from, from + judgement.winner.task.minutes]}
      clockAt={RUN}
      label="Start the clock"
    >
      {(progress) => <FocusStage progress={progress} />}
    </Scene>
  );
}
