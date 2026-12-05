'use client';

/**
 * Three kinds of evenings — the product's three audiences, each with its own
 * goal and the first action the engine hands it. The columns travel at
 * different speeds, and each one can be replayed from the top of the story.
 */

import { useRef } from 'react';
import { motion, useReducedMotion, useTransform } from 'framer-motion';
import { ArrowUp } from 'lucide-react';
import { useEvening, useScrollProgress } from './EveningContext';
import { AUDIENCE_ORDER, EVENINGS, judge } from './evening';

const DRIFT = [60, -40, 100];

function Column({ index, onReplay }: { index: number; onReplay: () => void }) {
  const id = AUDIENCE_ORDER[index];
  const evening = EVENINGS[id];
  const { maxMinutes, energy } = useEvening();
  const first = judge(evening, maxMinutes, energy).winner.task;
  const ref = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  const scrollYProgress = useScrollProgress(ref, ['start end', 'end start']);
  const y = useTransform(scrollYProgress, [0, 1], [DRIFT[index], -DRIFT[index]]);

  return (
    <motion.div ref={ref} className="lp-who-col" style={still ? undefined : { y }}>
      <h3 className="mb-6 text-[1.25rem] font-semibold tracking-[-0.02em]">{evening.who}</h3>
      <p className="lp-small mb-1.5">The goal</p>
      <p className="mb-6 text-[1.0625rem] leading-snug tracking-[-0.014em]">{evening.goal}</p>
      <p className="lp-small mb-1.5">What it hands back first</p>
      <p className="mb-7 text-[1.0625rem] font-semibold leading-snug tracking-[-0.014em]">
        {first.title}
      </p>
      <button type="button" className="btn btn-outline btn-sm" onClick={onReplay}>
        Replay this evening
        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </motion.div>
  );
}

export function WhoSection() {
  const { choose } = useEvening();
  function replay(index: number) {
    choose(AUDIENCE_ORDER[index]);
    document.getElementById('intake')?.scrollIntoView({ behavior: 'smooth' });
  }
  return (
    <section id="who" className="lp-night pb-28 pt-24 sm:pb-40 sm:pt-32" aria-labelledby="lp-who">
      <div className="lp-wrap">
        <h2 id="lp-who" className="lp-h2 mb-6 max-w-[16ch]">
          Built for three kinds of evenings.
        </h2>
        <p className="lp-lede mb-16 sm:mb-24">
          People who build things on top of a day that is already full. One goal at a time, one
          action at a time.
        </p>
        <div className="grid gap-14 md:grid-cols-3 md:gap-10">
          {AUDIENCE_ORDER.map((id, i) => (
            <Column key={id} index={i} onReplay={() => replay(i)} />
          ))}
        </div>
        <p className="lp-small mt-20 max-w-[36rem] sm:mt-28">
          Not for workout plans, novels or life habits. It says so at the first question, instead
          of planning them badly.
        </p>
      </div>
    </section>
  );
}
