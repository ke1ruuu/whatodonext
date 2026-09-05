'use client';

/**
 * Motion primitives for the landing page.
 *
 * The system's own easing curve is exponential ease-out — `--ease` in
 * globals.css — and its one authored gesture is content arriving out of a soft
 * blur. Everything here is built from those two facts so the page moves the way
 * the app moves, only with more room to do it.
 *
 * Reduced motion is handled once, globally, by <MotionConfig reducedMotion="user">
 * at the page root: Framer Motion then drops transforms and keeps opacity, so
 * nothing below needs its own guard.
 */

import React from 'react';
import {
  animate,
  motion,
  MotionConfig,
  useInView,
  useMotionValue,
  useMotionValueEvent,
  type Transition,
  type Variants,
} from 'framer-motion';

/** cubic-bezier(0.16, 1, 0.3, 1) — the same curve every surface in the app uses. */
export const EASE = [0.16, 1, 0.3, 1] as const;

/** A soft overshoot, reserved for things the pointer is touching. */
export const EASE_OVER = [0.22, 1, 0.36, 1] as const;

export const T_SLOW: Transition = { duration: 0.68, ease: EASE };

/** Fire once, when a little of the element has cleared the fold. */
const VIEWPORT = { once: true, amount: 0.15 } as const;

/* ------------------------------------------------------------------------- *
 * Reveal — the house gesture. Rises 18px out of a 7px blur.
 * ------------------------------------------------------------------------- */

export function Reveal({
  children,
  delay = 0,
  y = 18,
  blur = 7,
  className,
  as = 'div',
}: {
  children: React.ReactNode;
  delay?: number;
  y?: number;
  blur?: number;
  className?: string;
  as?: 'div' | 'li' | 'section' | 'span';
}) {
  const Component = motion[as];
  return (
    <Component
      className={className}
      initial={{ opacity: 0, y, filter: `blur(${blur}px)` }}
      whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      viewport={VIEWPORT}
      transition={{ ...T_SLOW, delay }}
    >
      {children}
    </Component>
  );
}

/* ------------------------------------------------------------------------- *
 * MaskLine — a line of type that rises from behind its own edge.
 *
 * Used only on the two headlines and the closing statement. It is the most
 * emphatic move on the page, so it stays rare: type sliding up out of a clean
 * horizontal crop, no fade, so the crop reads as a physical edge.
 *
 * The viewport trigger has to live on the OUTER span, not the inner one that
 * actually moves. An IntersectionObserver clips its target against every
 * `overflow: hidden` ancestor, and the inner span starts fully below the crop —
 * so it reports zero intersection, never satisfies the threshold, and the line
 * would stay hidden forever. The outer span is unclipped, so it fires; the
 * inner one takes its cue through variants.
 * ------------------------------------------------------------------------- */

export function MaskLine({
  children,
  delay = 0,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <motion.span
      className="block overflow-hidden pb-[0.12em]"
      initial="hidden"
      whileInView="shown"
      viewport={VIEWPORT}
    >
      <motion.span
        className={`block ${className ?? ''}`}
        variants={{
          hidden: { y: '112%' },
          shown: { y: '0%', transition: { duration: 0.95, ease: EASE, delay } },
        }}
      >
        {children}
      </motion.span>
    </motion.span>
  );
}

/* ------------------------------------------------------------------------- *
 * Stagger — a parent that walks its children in.
 * ------------------------------------------------------------------------- */

export const staggerParent: Variants = {
  hidden: {},
  shown: (stepSeconds: number = 0.055) => ({
    transition: { staggerChildren: stepSeconds, delayChildren: 0.05 },
  }),
};

export const staggerChild: Variants = {
  hidden: { opacity: 0, y: 14, filter: 'blur(5px)' },
  shown: { opacity: 1, y: 0, filter: 'blur(0px)', transition: T_SLOW },
};

export function Stagger({
  children,
  step = 0.055,
  className,
  as = 'div',
}: {
  children: React.ReactNode;
  step?: number;
  className?: string;
  as?: 'div' | 'ol' | 'ul';
}) {
  const Component = motion[as];
  return (
    <Component
      className={className}
      variants={staggerParent}
      custom={step}
      initial="hidden"
      whileInView="shown"
      viewport={VIEWPORT}
    >
      {children}
    </Component>
  );
}

/** A child of <Stagger>. Inherits its turn in the queue from the parent. */
export function StaggerItem({
  children,
  className,
  as = 'div',
}: {
  children: React.ReactNode;
  className?: string;
  as?: 'div' | 'li' | 'p';
}) {
  const Component = motion[as];
  return (
    <Component className={className} variants={staggerChild}>
      {children}
    </Component>
  );
}

/* ------------------------------------------------------------------------- *
 * SpecimenIn — how a quoted fragment of the app arrives.
 *
 * A slight rotation on the horizontal axis, as though the panel is settling
 * flat onto the page. It is the only perspective on the page, which is what
 * keeps it from reading as a gimmick.
 * ------------------------------------------------------------------------- */

export function SpecimenIn({
  children,
  from = 'right',
  className,
}: {
  children: React.ReactNode;
  from?: 'left' | 'right';
  className?: string;
}) {
  return (
    <motion.div
      className={className}
      style={{ transformPerspective: 1400 }}
      initial={{
        opacity: 0,
        y: 34,
        rotateX: 7,
        rotateY: from === 'right' ? -5 : 5,
        scale: 0.975,
      }}
      whileInView={{ opacity: 1, y: 0, rotateX: 0, rotateY: 0, scale: 1 }}
      viewport={VIEWPORT}
      transition={{ duration: 1, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

/* ------------------------------------------------------------------------- *
 * MeterFill — the fill of a `.meter`, growing to its share.
 *
 * The app's meters move on a CSS transition; this one is a still life on a
 * marketing page, so it earns a spring instead. `.lp-meter-grow` switches the
 * inherited transition off so the two do not interpolate against each other.
 * ------------------------------------------------------------------------- */

export function MeterFill({ to, delay = 0 }: { to: number; delay?: number }) {
  return (
    <motion.span
      className="lp-meter-grow"
      style={{ transformOrigin: 'left center' }}
      initial={{ scaleX: 0 }}
      whileInView={{ scaleX: to }}
      viewport={VIEWPORT}
      transition={{ type: 'spring', stiffness: 110, damping: 20, delay }}
    />
  );
}

/* ------------------------------------------------------------------------- *
 * MotionRoot — one place where reduced motion is honoured.
 *
 * `reducedMotion="user"` makes Framer Motion drop every transform and layout
 * animation when the OS asks for less motion, keeping opacity so nothing
 * disappears. Because it is set here, nothing downstream needs a guard.
 * ------------------------------------------------------------------------- */

export function MotionRoot({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/* ------------------------------------------------------------------------- *
 * AnimatedNumber — a tabular figure that travels to its new value.
 *
 * The ledger's scores change every time the constraints change, and a number
 * that jumps hides the fact that it moved. This rolls, so you can see which
 * way each action went.
 * ------------------------------------------------------------------------- */

export function AnimatedNumber({
  value,
  className,
}: {
  value: number;
  className?: string;
}) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  const progress = useMotionValue(value);
  const [shown, setShown] = React.useState(value);
  const started = React.useRef(false);

  useMotionValueEvent(progress, 'change', (latest) => {
    setShown(Math.round(latest));
  });

  React.useEffect(() => {
    if (!inView) return;
    // First time in view, count up from zero; after that, travel from wherever
    // the figure already was.
    if (!started.current) {
      started.current = true;
      progress.jump(0);
    }
    const controls = animate(progress, value, { duration: 0.72, ease: EASE });
    return () => controls.stop();
  }, [inView, value, progress]);

  return (
    <span ref={ref} className={className}>
      {inView ? shown : 0}
    </span>
  );
}
