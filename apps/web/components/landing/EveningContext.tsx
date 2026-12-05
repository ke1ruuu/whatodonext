'use client';

/**
 * The evening every scene on the landing page shares.
 *
 * Two things live here. Whose evening it is, with the time and energy that
 * evening has — set by the hero's switch and the funnel's controls, read by
 * every scene after them, so the plan you watch being written is the plan
 * that gets ranked, focused on and shipped. And the clock: one motion value in
 * minutes since midnight that each scene writes while it is on screen, so the
 * scroll *is* the time and scrolling back rewinds it.
 */

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  motionValue,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  type MotionValue,
} from 'framer-motion';
import type { EnergyLevel } from '@/types';
import {
  EVENING_START,
  EVENINGS,
  clockLabel,
  formatClock,
  judge,
  type AudienceId,
  type Evening,
  type Judgement,
} from './evening';

interface EveningState {
  audience: AudienceId;
  setAudience: (id: AudienceId) => void;
  /** True once a person has chosen, which stops the hero rotating. */
  chosen: boolean;
  choose: (id: AudienceId) => void;
  maxMinutes: number | undefined;
  setMaxMinutes: (value: number | undefined) => void;
  energy: EnergyLevel | 'any';
  setEnergy: (value: EnergyLevel | 'any') => void;
  evening: Evening;
  judgement: Judgement;
  clock: MotionValue<number>;
}

const EveningCtx = createContext<EveningState | null>(null);

export function EveningProvider({ children }: { children: ReactNode }) {
  const [audience, setAudience] = useState<AudienceId>('project');
  const [chosen, setChosen] = useState(false);
  const [maxMinutes, setMaxMinutes] = useState<number | undefined>(60);
  const [energy, setEnergy] = useState<EnergyLevel | 'any'>('medium');
  const clock = useMotionValue(EVENING_START);

  const evening = EVENINGS[audience];
  const judgement = useMemo(
    () => judge(evening, maxMinutes, energy),
    [evening, maxMinutes, energy]
  );

  const value = useMemo<EveningState>(
    () => ({
      audience,
      setAudience,
      chosen,
      choose: (id) => {
        setChosen(true);
        setAudience(id);
      },
      maxMinutes,
      setMaxMinutes,
      energy,
      setEnergy,
      evening,
      judgement,
      clock,
    }),
    [audience, chosen, maxMinutes, energy, evening, judgement, clock]
  );

  return <EveningCtx.Provider value={value}>{children}</EveningCtx.Provider>;
}

export function useEvening(): EveningState {
  const ctx = useContext(EveningCtx);
  if (!ctx) throw new Error('useEvening must be used inside <EveningProvider>');
  return ctx;
}

/* --------------------------------------------------------------------------
   Scenes
   -------------------------------------------------------------------------- */

const SETTLED = motionValue(1);

/**
 * A pinned scene's scroll progress, 0 → 1 across its whole height.
 *
 * Under reduced motion the scene does not pin and does not scrub: progress is
 * a constant 1, so every scene renders its finished state as ordinary content.
 */
export function useSceneProgress(): {
  ref: React.RefObject<HTMLElement | null>;
  progress: MotionValue<number>;
  still: boolean;
} {
  const ref = useRef<HTMLElement | null>(null);
  const still = Boolean(useReducedMotion());
  const progress = useScrollProgress(ref, ['start start', 'end end']);
  return { ref, progress: still ? SETTLED : progress, still };
}

type ScrollOffset = NonNullable<Parameters<typeof useScroll>[0]>['offset'];

/**
 * Scroll progress through `target`, as a plain motion value.
 *
 * Framer Motion 13 hands opacity and transforms derived straight from
 * `useScroll` to a native ViewTimeline, and it writes those keyframes only
 * across the transform's input range: past the range's end the browser falls
 * back to the element's underlying style, so a fade-in quietly fades back out
 * as the scroll goes on, and differently again in each engine. Copying the
 * value into an ordinary motion value keeps every scene on the main-thread
 * path, where a clamped transform stays clamped.
 */
export function useScrollProgress(
  target: React.RefObject<HTMLElement | null>,
  offset: ScrollOffset
): MotionValue<number> {
  const { scrollYProgress } = useScroll({ target, offset });
  const plain = useMotionValue(0);
  useMotionValueEvent(scrollYProgress, 'change', (v) => plain.set(v));
  useEffect(() => {
    plain.set(scrollYProgress.get());
  }, [plain, scrollYProgress]);
  return plain;
}

/**
 * Let a scene own the clock while it is on screen.
 *
 * Writes `from → to` across the scene's progress. A boundary crossing writes
 * the endpoint too, so a fast flick past a scene still lands the clock on the
 * scene's exact time rather than wherever the last frame happened to be.
 */
export function useClockSegment(progress: MotionValue<number>, from: number, to: number) {
  const { clock } = useEvening();
  const last = useRef(progress.get());

  useMotionValueEvent(progress, 'change', (p) => {
    const prev = last.current;
    last.current = p;
    const inside = (x: number) => x > 0 && x < 1;
    if (inside(p) || inside(prev)) {
      const k = Math.min(1, Math.max(0, p));
      clock.set(from + (to - from) * k);
    }
  });
}

/** Text that follows the clock without re-rendering the tree around it. */
export function ClockText({
  format = clockLabel,
  className,
}: {
  format?: (minutes: number) => string;
  className?: string;
}) {
  const { clock } = useEvening();
  const [text, setText] = useState(() => format(clock.get()));
  useMotionValueEvent(clock, 'change', (m) => {
    const next = format(m);
    setText((prev) => (prev === next ? prev : next));
  });
  return <span className={className}>{text}</span>;
}

/**
 * A scene's time, in its heading. Follows the evening clock, so the big figure
 * and the bar never disagree; under reduced motion, where nothing scrubs the
 * clock, it prints the scene's own time instead.
 */
export function SceneTime({
  at,
  period = false,
  className = 'lp-time',
  style,
}: {
  at: number;
  period?: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  const still = useReducedMotion();
  const format = period ? clockLabel : (m: number) => formatClock(m).time;
  if (still) {
    return (
      <span className={className} style={style}>
        {format(at)}
      </span>
    );
  }
  return (
    <span className={className} style={style}>
      <ClockText format={format} />
    </span>
  );
}

/**
 * 1 below the large breakpoint, 0 above, as a motion value.
 *
 * Starts at 0 on the server and on the first client render, and is set after
 * mount, so a layout chosen from it never makes the hydrated page disagree
 * with the server's — the change arrives as a motion update, not a re-render.
 */
export function useNarrow(query = '(max-width: 1023px)'): MotionValue<number> {
  const narrow = useMotionValue(0);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const sync = () => narrow.set(mq.matches ? 1 : 0);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, [narrow, query]);
  return narrow;
}
