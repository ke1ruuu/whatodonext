'use client';

/**
 * Forty things you could do — laid out on the desk.
 *
 * The forty cards lie in an even grid on a plane seen in soft perspective,
 * under a faint pool of light: sixteen are the evening's real plan, twenty-
 * four are the things that feel like progress and aren't. Small, uniform and
 * orderly, it reads as a texture first and a list second.
 *
 * While the hero holds, the visitor's scroll clears it the way the product
 * does. Each distraction is struck through and lifts off the desk; the
 * sixteen that matter slide into their three milestones; and the desk turns
 * to face the reader, so the last frame of the hero is the plan, head-on.
 * In its resting state the desk leans a few degrees toward the pointer.
 */

import { useEffect, useMemo } from 'react';
import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import { useEvening } from './EveningContext';
import { seeded, type Evening } from './evening';

const NOISE = [
  'Watch one more tutorial first',
  'Reorganise the Notion workspace',
  'Try the framework everyone is talking about',
  'Redesign the logo, again',
  'Catch up on the group chat',
  'Rename the repo to something better',
  'Read a thread about productivity',
  'Set up the perfect CI pipeline',
  'Compare five note-taking apps',
  'Tidy the downloads folder',
  'Refactor the folder structure',
  'Pick a colour palette',
  'Research pricing pages for an hour',
  'Save articles to read later',
  'Plan how to plan this',
  'Update every dependency',
  'Write a list of lists',
  'Learn Rust before starting',
  'Polish the GitHub profile',
  'Tweak the terminal theme',
  'Watch a rival’s launch video',
  'Inbox zero, first',
  'Rewrite the README intro',
  'Check the analytics once more',
];

/* The desk, in its own pixels. Cards are sized for the finished plan and
   shrunk to sit in the pile grid. */
const PW = 660;
const PH = 760;
const CW = 196;
const CH = 60;
const GRID = { cols: 5, x0: 66, dx: 132, y0: 56, dy: 92, scale: 0.6 };
const PLAN = { x: [112, 330, 548], y0: 212, dy: 70, head: 156 };
const TILT = { x: 56, z: -32 };

const CLEAR = { d: [0.05, 0.34], m: [0.36, 0.22] } as const; // [start, spread]
const FILE = { d: [0.4, 0.76], m: [0.58, 0.9] } as const;
const EDGES = { d: [0.72, 0.94], m: [0.86, 0.995] } as const;
/** Cards float just above the grid, so the desk's lean shows real depth. */
const HOVER = 14;
/** The workflow rail above the columns, and each column's spine. */
const RAIL_Y = PLAN.head - 22;
const spineX = (col: number) => PLAN.x[col] - CW / 2 - 12;

function clamp01(v: number) {
  return Math.min(1, Math.max(0, v));
}
function span(p: number, a: number, b: number) {
  return clamp01((p - a) / (b - a));
}
function ease(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
function mix(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

interface Card {
  key: string;
  title: string;
  meta: string;
  plan: boolean;
  /** Centre of its cell in the pile grid, in desk pixels. */
  gx: number;
  gy: number;
  jitter: number;
  /** Plan cards: milestone column and row. Distractions: clearing turn. */
  col: number;
  row: number;
  turn: number;
}

function useCards(evening: Evening): Card[] {
  return useMemo(() => {
    const rand = seeded(9131);
    // Fisher–Yates on a seeded generator: the same order on the server and
    // in every browser.
    const slots = Array.from({ length: 40 }, (_, i) => i);
    for (let i = slots.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [slots[i], slots[j]] = [slots[j], slots[i]];
    }
    const plan = new Set(slots.slice(0, 16));
    const cards: Card[] = [];
    const rows = [0, 0, 0];
    let planIndex = 0;
    let turn = 0;
    for (let i = 0; i < 40; i++) {
      const base = {
        key: `slot-${i}`,
        gx: GRID.x0 + (i % GRID.cols) * GRID.dx,
        gy: GRID.y0 + Math.floor(i / GRID.cols) * GRID.dy,
        jitter: (rand() - 0.5) * 2,
      };
      if (plan.has(i)) {
        const task = evening.tasks[planIndex++];
        const col = task.milestone - 1;
        cards.push({
          ...base,
          title: task.title,
          meta: `${task.minutes} min`,
          plan: true,
          col,
          row: rows[col]++,
          turn: -1,
        });
      } else {
        cards.push({
          ...base,
          title: NOISE[turn],
          meta: 'Someday',
          plan: false,
          col: -1,
          row: -1,
          turn: turn++,
        });
      }
    }
    return cards;
  }, [evening]);
}

function DeskCard({
  card,
  progress,
  narrow,
}: {
  card: Card;
  progress: MotionValue<number>;
  narrow: MotionValue<number>;
}) {
  const frame = useTransform([progress, narrow], ([p, n]: number[]) => {
    const k = n ? 'm' : 'd';
    if (!card.plan) {
      const [start, spread] = CLEAR[k];
      const t0 = start + (card.turn / 24) * spread;
      const strike = span(p, t0, t0 + 0.05);
      const lift = ease(span(p, t0 + 0.04, t0 + 0.17));
      return {
        x: card.gx,
        y: card.gy - lift * 60,
        z: HOVER + lift * 220,
        rotate: card.jitter * 1.5,
        scale: GRID.scale,
        opacity: 1 - lift,
        strike,
        blur: lift * 6,
      };
    }
    const g = ease(span(p, FILE[k][0], FILE[k][1]));
    return {
      x: mix(card.gx, PLAN.x[card.col], g),
      y: mix(card.gy, PLAN.y0 + card.row * PLAN.dy, g),
      z: HOVER + Math.sin(g * Math.PI) * 40,
      rotate: card.jitter * 1.5 * (1 - g),
      scale: mix(GRID.scale, 1, g),
      opacity: 1,
      strike: 0,
      blur: 0,
    };
  });
  const transform = useTransform(
    frame,
    (f) =>
      `translate3d(${f.x - CW / 2}px, ${f.y - CH / 2}px, ${f.z}px) rotate(${f.rotate}deg) scale(${f.scale})`
  );
  const opacity = useTransform(frame, (f) => f.opacity);
  const filter = useTransform(frame, (f) => (f.blur > 0.1 ? `blur(${f.blur}px)` : 'none'));
  const strike = useTransform(frame, (f) => f.strike);

  return (
    <motion.div
      className="lp-desk-card"
      data-plan={card.plan || undefined}
      style={{ width: CW, height: CH, transform, opacity, filter }}
    >
      <span className="lp-desk-title">
        {card.title}
        {!card.plan && <motion.span className="lp-strike" style={{ scaleX: strike }} />}
      </span>
      <span className="lp-desk-meta">{card.meta}</span>
    </motion.div>
  );
}

function ColumnHead({
  title,
  col,
  progress,
  narrow,
}: {
  title: string;
  col: number;
  progress: MotionValue<number>;
  narrow: MotionValue<number>;
}) {
  const opacity = useTransform([progress, narrow], ([p, n]: number[]) => {
    const [a, b] = FILE[n ? 'm' : 'd'];
    return span(p, a + (b - a) * 0.6, b);
  });
  return (
    <motion.p
      className="lp-desk-head"
      style={{
        width: CW,
        opacity,
        transform: `translate(${PLAN.x[col] - CW / 2}px, ${PLAN.head}px)`,
      }}
    >
      {title}
    </motion.p>
  );
}

/**
 * The plan's dependency edges, drawn the way the app's canvas draws them once
 * the columns have filed: a rail across the milestones with a gate at each —
 * the first open, the later two locked and dashed — and a spine down each
 * column with a node at every action.
 */
function Edges({
  rows,
  progress,
  narrow,
}: {
  rows: number[];
  progress: MotionValue<number>;
  narrow: MotionValue<number>;
}) {
  const e = useTransform([progress, narrow], ([p, n]: number[]) => {
    const [a, b] = EDGES[n ? 'm' : 'd'];
    return span(p, a, b);
  });
  const rail = useTransform(e, (v) => ease(span(v, 0, 0.45)));
  const spines = useTransform(e, (v) => ease(span(v, 0.3, 1)));
  const nodes = useTransform(e, (v) => span(v, 0.35, 0.9));
  const opacity = useTransform(e, (v) => (v > 0 ? 1 : 0));

  return (
    <motion.svg
      className="lp-desk-edges"
      width={PW}
      height={PH}
      viewBox={`0 0 ${PW} ${PH}`}
      style={{ opacity }}
    >
      {[0, 1].map((c) => (
        <motion.path
          key={`rail-${c}`}
          d={`M ${spineX(c)} ${RAIL_Y} H ${spineX(c + 1)}`}
          className="lp-edge"
          data-locked
          style={{ pathLength: rail }}
        />
      ))}
      {rows.map((count, c) => {
        const last = PLAN.y0 + Math.max(0, count - 1) * PLAN.dy;
        return (
          <g key={`col-${c}`}>
            <motion.path
              d={`M ${spineX(c)} ${RAIL_Y} V ${last}`}
              className="lp-edge"
              data-locked={c > 0 || undefined}
              style={{ pathLength: spines }}
            />
            {Array.from({ length: count }, (_, r) => (
              <motion.g key={r} style={{ opacity: nodes }}>
                <path
                  d={`M ${spineX(c)} ${PLAN.y0 + r * PLAN.dy} H ${PLAN.x[c] - CW / 2}`}
                  className="lp-edge"
                />
                <circle
                  cx={spineX(c)}
                  cy={PLAN.y0 + r * PLAN.dy}
                  r={3}
                  className="lp-node"
                  data-locked={c > 0 || undefined}
                />
              </motion.g>
            ))}
            <circle
              cx={spineX(c)}
              cy={RAIL_Y}
              r={6}
              className="lp-gate"
              data-locked={c > 0 || undefined}
            />
          </g>
        );
      })}
    </motion.svg>
  );
}

export function BacklogPile({
  progress,
  narrow,
  still,
}: {
  progress: MotionValue<number>;
  narrow: MotionValue<number>;
  still: boolean;
}) {
  const { evening } = useEvening();
  const cards = useCards(evening);
  const rows = [1, 2, 3].map((m) => evening.tasks.filter((t) => t.milestone === m).length);

  // The viewport, for fitting the desk. 0 until mounted, so the server and
  // the first client frame draw the same thing.
  const vw = useMotionValue(0);
  const vh = useMotionValue(0);
  useEffect(() => {
    const sync = () => {
      vw.set(window.innerWidth);
      vh.set(window.innerHeight);
    };
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, [vw, vh]);

  // The desk leans a few degrees toward the pointer while it is a desk.
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const lean = { stiffness: 60, damping: 20 };
  const px = useSpring(rawX, lean);
  const py = useSpring(rawY, lean);
  useEffect(() => {
    if (still) return;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      rawX.set(e.clientX / window.innerWidth - 0.5);
      rawY.set(e.clientY / window.innerHeight - 0.5);
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, [still, rawX, rawY]);

  // Where the desk sits and how it is turned. Wide screens: right of the
  // copy, tilted, turning to face the reader as the plan files. Phones: low
  // and dim under the copy, rising to the middle once the copy has gone.
  const transform = useTransform(
    [progress, narrow, px, py, vw, vh],
    ([p, n, x, y, w, h]: number[]) => {
      const W = w || 1440;
      const H = h || 900;
      const k = n ? 'm' : 'd';
      const tilt = 1 - ease(span(p, FILE[k][0], FILE[k][1]));
      const fit = n
        ? Math.min(1, (W * 0.96) / PW)
        : Math.min(1, (W * 0.43) / PW, (H * 0.9) / PH);
      const cx = n ? W / 2 : W * 0.755;
      const cy = n ? mix(H * 0.98, H * 0.5, ease(span(p, 0.2, 0.42))) : H * 0.53;
      const leanX = n ? 0 : -y * 7 * tilt;
      const leanZ = n ? 0 : x * 5 * tilt;
      return (
        `translate(${cx - PW / 2}px, ${cy - PH / 2}px) scale(${fit}) ` +
        `rotateX(${TILT.x * tilt + leanX}deg) rotateZ(${TILT.z * tilt + leanZ}deg)`
      );
    }
  );
  const opacity = useTransform([progress, narrow], ([p, n]: number[]) =>
    n ? mix(0.28, 1, span(p, 0.2, 0.38)) : 1
  );

  return (
    <motion.div
      className="lp-pile"
      data-still={still || undefined}
      aria-hidden="true"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 1.4, delay: 0.3 }}
    >
      <motion.div className="lp-desk" style={{ width: PW, height: PH, transform, opacity }}>
        {/* The canvas: the app's dot grid with a major line every 80px,
            drawn out from the centre on arrival, panning slowly like an
            endless sheet, with a light passing over its lines now and then. */}
        <div className="lp-desk-grid">
          <div className="lp-desk-sheet" />
          <div className="lp-desk-sheet lp-desk-scan" />
        </div>
        <div className="lp-desk-light" />
        <Edges rows={rows} progress={progress} narrow={narrow} />
        {cards.map((card) => (
          <DeskCard key={card.key} card={card} progress={progress} narrow={narrow} />
        ))}
        {evening.milestones.map((title, col) => (
          <ColumnHead key={col} title={title} col={col} progress={progress} narrow={narrow} />
        ))}
      </motion.div>
    </motion.div>
  );
}
