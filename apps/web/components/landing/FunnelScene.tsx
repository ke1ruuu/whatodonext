'use client';

/**
 * 7:05 PM. Sixteen open, one next.
 *
 * The plan from the scene before, judged in front of you. Scroll strikes out
 * what is locked behind unfinished work, then what will not fit the time or
 * the energy you have, then grows a score bar under everything left — and
 * lifts the winner out with the arithmetic that picked it. The controls are
 * live: change the evening and the same scroll tells a different story.
 */

import { useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import { EASE } from '@/components/motion/primitives';
import { SceneTime, useEvening } from './EveningContext';
import { Scene, span } from './Scene';
import {
  ENERGY_OPTIONS,
  EVENING_START,
  TIME_OPTIONS,
  type Judged,
} from './evening';

const S1: [number, number] = [0.08, 0.24]; // locked
const S2: [number, number] = [0.3, 0.44]; // ruled out
const S3: [number, number] = [0.5, 0.66]; // scored
const S4: [number, number] = [0.74, 0.86]; // picked

const INK = '#f5f5f7';
const STRUCK = '#8e8e93';

function Row({
  row,
  stage,
  ceiling,
  isWinner,
  progress,
}: {
  row: Judged;
  stage: [number, number] | null;
  ceiling: number;
  isWinner: boolean;
  progress: MotionValue<number>;
}) {
  const range = stage ?? S3;
  const k = useTransform(progress, (p) => span(p, range[0], range[1]));
  const color = useTransform(k, [0, 1], [INK, stage ? STRUCK : INK]);
  const reasonOpacity = useTransform(k, [0.4, 1], [0, 1]);
  const barScale = useTransform(k, (v) => (stage ? 0 : (v * row.score) / ceiling));
  const scoreText = useTransform(k, (v) => String(Math.round(v * row.score)));
  const win = useTransform(progress, (p) => (isWinner ? span(p, S3[1], S4[0]) : 0));
  const background = useTransform(win, (v) => `rgba(255,255,255,${0.07 * v})`);

  return (
    <motion.li
      className="lp-row"
      data-locked={row.verdict.kind === 'locked' || undefined}
      data-out={row.verdict.kind !== 'open' || undefined}
      style={{ color, background, paddingInline: isWinner ? '0.5rem' : undefined, marginInline: isWinner ? '-0.5rem' : undefined, borderRadius: isWinner ? 8 : undefined }}
    >
      <span className="lp-row-title">
        {row.task.title}
        {stage && <motion.span className="lp-strike" style={{ scaleX: k }} aria-hidden="true" />}
      </span>
      <span className="lp-row-side">
        {row.verdict.kind === 'open' ? (
          <>
            <span className="lp-bar" aria-hidden="true">
              <motion.span style={{ scaleX: barScale }} />
            </span>
            <motion.span className="lp-figure w-8 text-right font-medium text-[var(--fg)]">
              {scoreText}
            </motion.span>
          </>
        ) : (
          <motion.span style={{ opacity: reasonOpacity }}>{row.verdict.reason}</motion.span>
        )}
      </span>
    </motion.li>
  );
}

/** One summary row for the locked actions on a phone, where ten rows do not fit. */
function LockedSummary({ count, reason, progress }: { count: number; reason: string; progress: MotionValue<number> }) {
  const k = useTransform(progress, (p) => span(p, S1[0], S1[1]));
  const color = useTransform(k, [0, 1], [INK, STRUCK]);
  return (
    <motion.li className="lp-row" data-summary data-out style={{ color }}>
      <span className="lp-row-title">
        {count} actions in later milestones
        <motion.span className="lp-strike" style={{ scaleX: k }} aria-hidden="true" />
      </span>
      <span className="lp-row-side" style={{ minWidth: 0 }}>
        <motion.span style={{ opacity: k }}>{reason}</motion.span>
      </span>
    </motion.li>
  );
}

function Counter({ progress }: { progress: MotionValue<number> }) {
  const { judgement } = useEvening();
  const total = judgement.rows.length;
  const compute = (p: number) =>
    total -
    Math.round(judgement.locked.length * span(p, S1[0], S1[1])) -
    Math.round(judgement.ruledOut.length * span(p, S2[0], S2[1])) -
    Math.round((judgement.ranked.length - 1) * span(p, S4[0], S4[1]));
  const [n, setN] = useState(() => compute(progress.get()));
  useMotionValueEvent(progress, 'change', (p) => {
    const next = compute(p);
    setN((prev) => (prev === next ? prev : next));
  });
  return (
    <div className="flex items-end gap-6 sm:gap-8" aria-hidden="true">
      <p className="flex flex-col">
        <span className="lp-clock lp-figure" style={{ fontSize: 'clamp(3.5rem, 7vw, 6rem)' }}>
          {n}
        </span>
        <span className="lp-small">{n === 1 ? 'action left' : 'still in the running'}</span>
      </p>
      <Deck remaining={n} />
    </div>
  );
}

/**
 * The plan as a deck beside the count: one card per action, and every time
 * the count drops a card is flicked off the top. Locked actions sit on top, so
 * they go first, then the ones that will not fit tonight, then the also-rans,
 * until the one card left turns over, lit.
 */
function Deck({ remaining }: { remaining: number }) {
  const { judgement } = useEvening();
  const winnerId = judgement.winner.task.id;
  const rest = judgement.ranked.filter((r) => r.task.id !== winnerId).reverse();
  const stack = [judgement.winner, ...rest, ...judgement.ruledOut, ...judgement.locked];

  return (
    <div className="lp-deck">
      {stack.map((row, i) => {
        const here = i < remaining;
        const lit = here && remaining === 1;
        // A shallow fan, so the stack never climbs into the controls above it.
        const lift = Math.min(i, 5);
        const side = i % 2 ? 1 : -1;
        return (
          <motion.div
            key={row.task.id}
            className="lp-deck-card"
            data-lit={lit || undefined}
            style={{ zIndex: i }}
            initial={false}
            animate={
              here
                ? { x: lift * 2, y: -lift * 2.5, rotate: side * lift * 0.6, opacity: 1, scale: lit ? 1.06 : 1 }
                : { x: 150 + (i % 4) * 22, y: 70 + (i % 3) * 30, rotate: 18 + (i % 5) * 9, opacity: 0, scale: 0.9 }
            }
            transition={
              here
                ? { type: 'spring', stiffness: 260, damping: 26 }
                : { duration: 0.55, ease: [0.4, 0, 0.9, 0.6] }
            }
          >
            <span className="lp-deck-title">{row.task.title}</span>
            <span className="lp-deck-meta">{row.task.minutes} min</span>
          </motion.div>
        );
      })}
    </div>
  );
}

function Controls() {
  const { maxMinutes, setMaxMinutes, energy, setEnergy } = useEvening();
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
      <div className="flex items-center gap-2.5">
        <span className="lp-small" id="lp-time-label">Time</span>
        <div className="segmented" role="group" aria-labelledby="lp-time-label">
          {TIME_OPTIONS.map((o) => (
            <button
              key={o.label}
              type="button"
              aria-pressed={maxMinutes === o.value}
              onClick={() => setMaxMinutes(o.value)}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-2.5">
        <span className="lp-small" id="lp-energy-label">Energy</span>
        <div className="segmented" role="group" aria-labelledby="lp-energy-label">
          {ENERGY_OPTIONS.map((o) => (
            <button
              key={o.label}
              type="button"
              aria-pressed={energy === o.value}
              onClick={() => setEnergy(o.value)}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Pick({ progress }: { progress: MotionValue<number> }) {
  const { judgement } = useEvening();
  const { winner, ranked } = judgement;
  const runnerUp = ranked[1];
  const opacity = useTransform(progress, [S4[0], S4[0] + 0.06], [0, 1]);
  const scale = useTransform(progress, [S4[0], S4[1]], [0.94, 1]);
  const y = useTransform(progress, [S4[0], S4[1]], [24, 0]);
  const pointerEvents = useTransform(opacity, (v) => (v > 0.5 ? 'auto' : 'none'));

  return (
    <motion.div className="lp-pick" style={{ opacity, scale, y, pointerEvents }}>
      <AnimatePresence mode="wait">
        <motion.div
          key={winner.task.id}
          initial={{ opacity: 0, filter: 'blur(8px)' }}
          animate={{ opacity: 1, filter: 'blur(0px)' }}
          exit={{ opacity: 0, filter: 'blur(8px)' }}
          transition={{ duration: 0.45, ease: EASE }}
        >
          <p className="lp-h2 mb-4" style={{ fontSize: 'clamp(1.75rem, 3vw, 2.75rem)' }}>
            {winner.task.title}
          </p>
          <ul className="mb-3">
            {winner.terms.map((term) => (
              <li key={term.label} className="lp-term">
                <span className="t-secondary">{term.label}</span>
                <span className="lp-figure">{term.delta > 0 && term !== winner.terms[0] ? `+${term.delta}` : term.delta}</span>
              </li>
            ))}
            <li className="lp-term font-semibold" style={{ borderBottom: 0 }}>
              <span>Score</span>
              <span className="lp-figure">{winner.score}</span>
            </li>
          </ul>
          {runnerUp && (
            <p className="lp-small">
              Runner-up at {runnerUp.score}: {runnerUp.task.title}
            </p>
          )}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}

function FunnelStage({ progress, still }: { progress: MotionValue<number>; still: boolean }) {
  const { judgement, evening } = useEvening();
  const ceiling = Math.max(...judgement.ranked.map((r) => r.score), 1);
  const listBlur = useTransform(progress, [S4[0], S4[1]], ['blur(0px)', 'blur(6px)']);
  const listOpacity = useTransform(progress, [S4[0], S4[1]], [1, 0.07]);
  const copyOpacity = useTransform(progress, [0, 0.06], [0, 1]);
  const lockedReason = `Waits on “${evening.milestones[0]}”`;

  return (
    <div className="lp-wrap grid w-full items-center gap-8 lg:grid-cols-12 lg:gap-14">
      <motion.div className="lg:col-span-5" style={{ opacity: copyOpacity }}>
        <h2 className="lp-h2 mb-5">
          <SceneTime at={EVENING_START + 3} />
          Sixteen open. One next.
        </h2>
        <p className="lp-lede mb-7 hidden sm:block">
          Anything waiting on unfinished work is locked. Anything longer than your time, or
          heavier than your energy, is out. The rest is scored, and you see the top one, with
          the arithmetic.
        </p>
        <div className="mb-7">
          <Controls />
        </div>
        {!still && <Counter progress={progress} />}
      </motion.div>

      <div className="relative min-h-[23rem] lg:col-span-7">
        <motion.ol
          aria-label="Every action on tonight's plan, and what happened to it"
          style={still ? undefined : { filter: listBlur, opacity: listOpacity }}
        >
          {judgement.rows.map((row) => (
            <Row
              key={row.task.id}
              row={row}
              stage={row.verdict.kind === 'locked' ? S1 : row.verdict.kind === 'open' ? null : S2}
              ceiling={ceiling}
              isWinner={row === judgement.winner}
              progress={progress}
            />
          ))}
          <LockedSummary count={judgement.locked.length} reason={lockedReason} progress={progress} />
        </motion.ol>
        {!still && <Pick progress={progress} />}
      </div>
      {still && (
        <div className="relative lg:col-span-7 lg:col-start-6">
          <div className="relative min-h-[22rem]">
            <Pick progress={progress} />
          </div>
        </div>
      )}
    </div>
  );
}

export function FunnelScene() {
  return (
    <Scene id="pick" length={3.4} clock={[EVENING_START + 3, EVENING_START + 4]} label="How it picks">
      {(progress, still) => <FunnelStage progress={progress} still={still} />}
    </Scene>
  );
}
