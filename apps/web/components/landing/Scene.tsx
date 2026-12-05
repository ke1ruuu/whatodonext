'use client';

import type { ReactNode } from 'react';
import { motion, useTransform, type MotionValue } from 'framer-motion';
import { useClockSegment, useSceneProgress } from './EveningContext';

/**
 * A scene that pins for its whole height while its contents play out.
 *
 * The section is `length` viewports tall; the stage inside it sticks to the
 * top, so scrolling through the section scrubs the scene rather than moving
 * it. Under reduced motion the section is ordinary height and the scene
 * renders its finished state.
 */
export function Scene({
  id,
  length,
  clock,
  className = '',
  clockAt = [0, 1],
  recede = true,
  label,
  children,
}: {
  id: string;
  /** Height in viewports. */
  length: number;
  /** The evening's time across this scene, in minutes since midnight. */
  clock: [number, number];
  /** The stretch of the scene's progress the clock runs across. */
  clockAt?: [number, number];
  /** Step back into the dark as the scene hands over to the next one. */
  recede?: boolean;
  className?: string;
  label: string;
  children: (progress: MotionValue<number>, still: boolean) => ReactNode;
}) {
  const { ref, progress, still } = useSceneProgress();
  const clockProgress = useTransform(progress, clockAt, [0, 1]);
  useClockSegment(clockProgress, clock[0], clock[1]);

  // The hand-over: in its last stretch a scene steps back — a little smaller,
  // dimmer and softer — so the next one arrives in front of it.
  const back = useTransform(progress, [0.9, 1], [0, 1]);
  const scale = useTransform(back, [0, 1], [1, 0.94]);
  const opacity = useTransform(back, [0, 1], [1, 0.35]);
  const filter = useTransform(back, (v) => (v > 0.01 ? `blur(${v * 5}px)` : 'none'));
  const handOver = recede && !still;

  return (
    <section
      id={id}
      ref={ref as React.RefObject<HTMLElement>}
      aria-label={label}
      className={`lp-scene ${className}`}
      data-still={still}
      style={{ height: still ? undefined : `${length * 100}svh` }}
    >
      <div className="lp-stage">
        {handOver ? (
          <motion.div className="lp-stage-inner" style={{ scale, opacity, filter }}>
            {children(progress, still)}
          </motion.div>
        ) : (
          children(progress, still)
        )}
      </div>
    </section>
  );
}

/** Progress inside one stretch of a scene, clamped to 0–1. */
export function span(p: number, from: number, to: number): number {
  return Math.min(1, Math.max(0, (p - from) / (to - from)));
}
