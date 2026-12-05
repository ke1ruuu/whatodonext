'use client';

/**
 * Shipped.
 *
 * The page's only white. A small lit window opens in the dark with the
 * evening clock inside it, racing through the actions that came after the
 * first; the scroll widens the window until it is the whole page and the list
 * of what got done arrives. Then the lamp goes off and the night comes back.
 *
 * The time it ships is not a round number: it is the first action's start
 * plus every estimate on the list, taken in ranked order while they still fit
 * before 9:30 — the same arithmetic the funnel showed.
 */

import { useEffect } from 'react';
import { motion, useMotionValue, useTransform, type MotionValue } from 'framer-motion';
import { Check } from 'lucide-react';
import { SceneTime, useEvening } from './EveningContext';
import { Scene } from './Scene';
import { FOCUS_START, shortMeta, tonight } from './evening';

const OPEN: [number, number] = [0.04, 0.42];
const CLOSE: [number, number] = [0.86, 1];

function ShippedStage({ progress, still }: { progress: MotionValue<number>; still: boolean }) {
  const { judgement } = useEvening();
  const { done, end, tomorrow } = tonight(judgement);

  // Open from a lit window, hold, then close back to nothing: the lamp off.
  // The window's opening width: a phone gets a taller, wider slot. Set after
  // mount, so the server and the first client render draw the same frame.
  const narrow = useMotionValue(0);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => narrow.set(mq.matches ? 1 : 0);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, [narrow]);
  const clipPath = useTransform([progress, narrow], ([p, n]: number[]) => {
    if (p >= CLOSE[0]) {
      const c = Math.min(1, (p - CLOSE[0]) / (CLOSE[1] - CLOSE[0]));
      return `inset(${50 * c}% ${50 * c}% ${50 * c}% ${50 * c}% round ${28 * c}px)`;
    }
    const o = 1 - Math.min(1, Math.max(0, (p - OPEN[0]) / (OPEN[1] - OPEN[0])));
    const vert = 36 * o;
    const side = (n ? 12 : 34) * o;
    return `inset(${vert}% ${side}% ${vert}% ${side}% round ${28 * o}px)`;
  });
  const clockOpacity = useTransform(progress, [0.34, 0.44], [1, 0]);
  const clockScale = useTransform(progress, [0.04, 0.44], [1, 1.12]);
  const contentOpacity = useTransform(progress, [0.4, 0.52, 0.8, 0.88], [0, 1, 1, 0]);
  const contentY = useTransform(progress, [0.4, 0.58], [36, 0]);

  return (
    <motion.div className="lp-flood lp-day" style={still ? undefined : { clipPath }}>
      {!still && (
        <motion.p
          className="lp-clock pointer-events-none absolute inset-0 flex items-center justify-center"
          style={{ opacity: clockOpacity, scale: clockScale }}
          aria-hidden="true"
        >
          <SceneTime at={end} className="" />
        </motion.p>
      )}
      <motion.div
        className="lp-wrap grid w-full gap-10 lg:grid-cols-12 lg:gap-14"
        style={still ? undefined : { opacity: contentOpacity, y: contentY }}
      >
        <div className="lg:col-span-6">
          <h2 className="lp-h2 mb-5" style={{ fontSize: 'clamp(2.75rem, 6vw, 5.5rem)' }}>
            <SceneTime at={end} period />
            Shipped.
          </h2>
          <p className="lp-lede hidden sm:block">
            {done.length === 1 ? 'One action' : `${done.length} actions`}, back to back, and not one
            minute of the evening went on choosing. Finish an action and the ranking runs again, so
            the next one is always already there.
          </p>
        </div>
        <div className="lg:col-span-6 lg:pt-4">
          <ol className="mb-6">
            {done.map((r) => (
              <li
                key={r.task.id}
                className="flex items-start gap-3 border-b border-[var(--separator)] py-3"
              >
                <span className="mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full bg-[var(--fg)] text-[var(--bg)]">
                  <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[0.9375rem] font-medium">{r.task.title}</span>
                  <span className="lp-small">{shortMeta(r.task)}</span>
                </span>
              </li>
            ))}
          </ol>
          {tomorrow && (
            <p className="mb-5 text-[0.9375rem]">
              <span className="t-secondary">Tomorrow, already picked: </span>
              <span className="font-medium">{tomorrow.title}</span>
            </p>
          )}
          <p className="lp-small hidden sm:block">
            An example evening, computed from the plan above. Change the time or the energy there
            and this list changes with it.
          </p>
        </div>
      </motion.div>
    </motion.div>
  );
}

export function ShippedScene() {
  const { judgement } = useEvening();
  const { end } = tonight(judgement);
  const from = FOCUS_START + judgement.winner.task.minutes;
  return (
    <Scene
      id="shipped"
      length={3}
      clock={[from, end]}
      clockAt={[0.04, 0.4]}
      recede={false}
      label="Shipped"
      className="lp-shipped"
    >
      {(progress, still) => <ShippedStage progress={progress} still={still} />}
    </Scene>
  );
}
