'use client';

/**
 * The canvas under the whole page, and the grain over it.
 *
 * The app's workflow canvas is a 20px dot grid; the landing stands on the
 * same sheet, with a faint major line every 80px. It moves at a third of the
 * scroll, so the story glides over it, and the pointer carries a soft light
 * that brings the grid up wherever it passes — no stretch of the page is
 * plain black. Grain sits over everything, so the black reads as film.
 *
 * All of it is decorative and ignores the pointer; under reduced motion the
 * sheet holds still and the light stays put.
 */

import { useEffect } from 'react';
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'framer-motion';

const PERIOD = 80; // the major line spacing: the sheet repeats every 80px

export function Atmosphere() {
  const still = useReducedMotion();

  // Parallax: copied into a plain value so nothing is handed to a native
  // scroll timeline, and wrapped at the pattern's period so the layer never
  // has to be taller than the window plus one repeat.
  const { scrollY } = useScroll();
  const shift = useMotionValue(0);
  useMotionValueEvent(scrollY, 'change', (v) => {
    if (!still) shift.set(-((v * 0.35) % PERIOD));
  });

  const rawX = useMotionValue(-600);
  const rawY = useMotionValue(-600);
  const lx = useSpring(rawX, { stiffness: 120, damping: 24 });
  const ly = useSpring(rawY, { stiffness: 120, damping: 24 });
  useEffect(() => {
    if (still) return;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      rawX.set(e.clientX);
      rawY.set(e.clientY);
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, [still, rawX, rawY]);
  // The mask lives on the moving sheet, so the light is placed in the sheet's
  // own coordinates: the pointer, less however far the sheet has slid.
  const lyOnSheet = useTransform([ly, shift], ([y, s]: number[]) => y - s);
  const light = useMotionTemplate`radial-gradient(280px circle at ${lx}px ${lyOnSheet}px, #000 0%, rgba(0,0,0,0.35) 45%, transparent 100%)`;

  return (
    <>
      <div className="lp-backdrop" aria-hidden="true">
        <motion.div className="lp-sheet" style={{ y: shift }} />
        {!still && (
          <motion.div
            className="lp-sheet lp-sheet-lit"
            style={{ y: shift, maskImage: light, WebkitMaskImage: light }}
          />
        )}
      </div>
      <div className="lp-grain" aria-hidden="true" />
    </>
  );
}
