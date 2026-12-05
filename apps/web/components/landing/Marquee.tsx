'use client';

/**
 * Everything else that is in it, on two lines that drift in opposite
 * directions and speed up with the scroll — and turn round when it does.
 * Every item is a shipped feature.
 */

import { useRef } from 'react';
import {
  motion,
  useAnimationFrame,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  useVelocity,
} from 'framer-motion';

const ROW_A = [
  'Breaks any action into steps small enough to start',
  'Finds the docs and videos for the action in front of you',
  'Locks what is blocked, so you never get a task you cannot do yet',
];
const ROW_B = [
  'Rain, ocean, café or silence',
  'A scratchpad that stays with the session',
  '⌘K for everything',
  'Talk your goal in',
  'True-black dark mode',
];

function wrap(min: number, max: number, v: number) {
  const range = max - min;
  return ((((v - min) % range) + range) % range) + min;
}

function Row({ items, base, quiet }: { items: string[]; base: number; quiet?: boolean }) {
  const x = useMotionValue(0);
  const { scrollY } = useScroll();
  const velocity = useSpring(useVelocity(scrollY), { damping: 50, stiffness: 400 });
  const factor = useTransform(velocity, [-1000, 0, 1000], [-4, 0, 4], { clamp: false });
  const direction = useRef(1);
  const still = useReducedMotion();

  useAnimationFrame((_, delta) => {
    if (still) return;
    let move = direction.current * base * (delta / 1000);
    const f = factor.get();
    if (f < 0) direction.current = -1;
    else if (f > 0) direction.current = 1;
    move += direction.current * move * Math.abs(f);
    x.set(wrap(-50, 0, x.get() + move));
  });

  const translate = useTransform(x, (v) => `${v}%`);
  // Two identical halves, so wrapping at -50% is seamless. One under reduced
  // motion, where the line does not move and a repeat would read as a stutter.
  const copies = still ? [0] : [0, 1];

  return (
    <motion.div className="lp-marquee" style={still ? undefined : { x: translate }}>
      {copies.map((copy) => (
        <div
          key={copy}
          className={`flex ${still ? 'flex-wrap px-[var(--gutter)]' : 'flex-none'}`}
          aria-hidden={copy === 1}
        >
          {items.map((item, i) => (
            <span key={`${copy}-${i}`} className="lp-marquee-item" data-quiet={quiet}>
              {item}
              <span className="lp-marquee-sep" aria-hidden="true" />
            </span>
          ))}
        </div>
      ))}
    </motion.div>
  );
}

export function Marquee() {
  return (
    <section className="lp-night overflow-hidden pb-36 sm:pb-48" aria-labelledby="lp-also">
      <div className="lp-wrap">
        <h2 id="lp-also" className="lp-h2 mb-10 max-w-[18ch] sm:mb-14">
          The rest of it is already built.
        </h2>
      </div>
      <div className="flex flex-col gap-3 sm:gap-5">
        <Row items={ROW_A} base={-2.2} />
        <Row items={ROW_B} base={2.2} quiet />
      </div>
    </section>
  );
}
