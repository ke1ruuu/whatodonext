'use client';

/**
 * The workspace: everything circles the goal.
 *
 * The goal stands at the centre, where the light comes from. Each milestone is
 * a ring around it on a tilted plane — the first one outermost, the last one
 * nearest the goal — so working through the plan is travelling inward. The
 * ring you are on keeps a fixed size; finishing it moves every ring one step
 * out and the goal one step nearer. The rings you have passed widen away
 * and fade; the rings ahead are dashed, the way a locked gate is drawn.
 *
 * Every phase of a milestone rides its ring as a dot, filled once it is done.
 * The ring you are on turns so the phase holding the next action faces you,
 * and that action hangs below it as the one raised card on the page: Start,
 * Done, or open its milestone. Finishing it turns the ring to the next one.
 *
 * The rings are real CSS 3D on one perspective, so their back halves pass
 * behind the goal and their front halves in front of it without any of it
 * being faked; the browser sorts the planes.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useAnimationFrame,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import { Check, Pencil, Play, Plus, ArrowUpRight } from 'lucide-react';
import type { EnergyLevel, FilterOptions, Goal } from '@/types';
import type { GraphNode, GraphPhase, WorkflowGraph } from '@/lib/workflowGraph';
import { formatDuration } from '@/lib/intl';
import { EASE } from '@/components/motion/primitives';

const PERSPECTIVE = 1600;
const TILT = 64; // degrees the plane lies back
const TIME_STEPS: { label: string; value?: number }[] = [
  { label: 'Any time' },
  { label: '15m', value: 15 },
  { label: '30m', value: 30 },
  { label: '1h', value: 60 },
  { label: '2h', value: 120 },
];
const ENERGY_STEPS: { label: string; value?: EnergyLevel }[] = [
  { label: 'Any energy' },
  { label: 'Low', value: 'low' },
  { label: 'Medium', value: 'medium' },
  { label: 'High', value: 'high' },
];

interface GoalOrbitProps {
  goal: Goal;
  graph: WorkflowGraph;
  progress: { completedTasks: number; totalTasks: number; percentage: number } | null;
  filters: FilterOptions;
  onFilters: (next: FilterOptions) => void;
  onStart: () => void;
  onDone: (node: GraphNode) => void;
  onOpenMilestone: (milestoneId: string) => void;
  onEditGoal: () => void;
  onAddMilestone: () => void;
}

interface Geometry {
  w: number;
  h: number;
  cx: number;
  cy: number;
  /** The radius of the ring you are on. */
  rc: number;
  /** The innermost a ring ahead may shrink to. */
  rMin: number;
  /** How far apart the rings you have passed stand. */
  gapOut: number;
}

function measure(w: number, h: number, wide: boolean): Geometry {
  // The stage already stops short of the milestone list, so its centre is the
  // orbit's centre.
  const cx = w / 2;
  const cy = h * (wide ? 0.42 : 0.4);
  const card = wide ? 300 : 280;
  const byWidth = (w / 2 - 24) / 1.18;
  const byFront = (h - cy - card) / 0.58;
  const byBack = (cy - 24) / 0.4;
  const rc = Math.max(120, Math.min(byWidth, byFront, byBack, 520));
  return { w, h, cx, cy, rc, rMin: Math.max(70, rc * 0.3), gapOut: rc * 0.2 };
}

/** Ring radius for ring `i` when ring `cur` is the one you are on. */
function radiusOf(i: number, cur: number, count: number, g: Geometry): number {
  if (i === cur) return g.rc;
  if (i < cur) return g.rc + (cur - i) * g.gapOut;
  const ahead = count - 1 - cur;
  const step = (g.rc - g.rMin) / Math.max(1, ahead);
  return g.rc - (i - cur) * step;
}

/** Where a point at the front of the plane lands on screen, below the centre. */
function frontY(r: number, tilt: number): number {
  const t = (tilt * Math.PI) / 180;
  const y = r * Math.cos(t);
  const z = r * Math.sin(t);
  return (y * PERSPECTIVE) / (PERSPECTIVE - z);
}

function shortest(from: number, to: number): number {
  let d = (to - from) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return from + d;
}

/* ------------------------------------------------------------------ */

function Dot({
  node,
  base: target,
  angle,
  radius,
  tilt,
  now,
  onOpen,
}: {
  node: GraphNode;
  /** Where on the ring this phase sits, in degrees; 90 is the front. */
  base: number;
  angle: MotionValue<number>;
  radius: MotionValue<number>;
  tilt: MotionValue<number>;
  now: boolean;
  onOpen: () => void;
}) {
  // The Now dot fills as its phase's tasks are done, so a Done that finishes
  // one task of several still visibly moves the orbit.
  const steps = node.task.subtasks ?? [];
  const share = steps.length ? steps.filter((x) => x.isCompleted).length / steps.length : 0;
  const base = useSpring(target, { stiffness: 46, damping: 16 });
  useEffect(() => {
    base.set(target);
  }, [target, base]);
  const transform = useTransform([base, angle, radius, tilt], ([b, a, r, t]: number[]) => {
    const th = ((b + a) * Math.PI) / 180;
    return `translate3d(${Math.cos(th) * r}px, ${Math.sin(th) * r}px, 0) rotateX(${-t}deg)`;
  });
  return (
    <motion.button
      type="button"
      tabIndex={-1}
      className="go-dot"
      data-state={node.state}
      data-now={now || undefined}
      style={{ transform, '--go-p': now ? share : 0 } as unknown as React.ComponentProps<typeof motion.button>['style']}
      onClick={onOpen}
      title={node.task.title}
      aria-hidden="true"
    />
  );
}

function Ring({
  phase,
  index,
  cur,
  count,
  geometry,
  promoted,
  tilt,
  still,
  hovered,
  onOpen,
}: {
  phase: GraphPhase;
  index: number;
  cur: number;
  count: number;
  geometry: Geometry;
  promoted: GraphNode | null;
  tilt: MotionValue<number>;
  still: boolean;
  hovered: boolean;
  onOpen: (milestoneId: string) => void;
}) {
  const isCur = index === cur;
  const nodes = phase.nodes;
  const n = Math.max(1, nodes.length);
  const nowIndex = isCur && promoted ? nodes.findIndex((x) => x.task.id === promoted.task.id) : -1;

  // The ring you are on turns its next phase to the front (90deg, nearest
  // you); every other ring keeps its own slow drift.
  const seed = (index * 47) % 360;
  /* The ring you are on fans its phases round the front: the Now phase
     nearest you, the ones done to its left, the ones ahead to its right,
     never further than 120deg either side. The back of the ring, which lies
     behind the goal, stays clear, and every Done visibly slides the dots. */
  const fan = nowIndex >= 0;
  const reach = Math.max(nowIndex, n - 1 - nowIndex);
  const step = reach > 0 ? Math.min(360 / n, 120 / reach) : 0;
  const baseOf = (j: number) => (fan ? 90 - (j - nowIndex) * step : (360 / n) * j);
  const target = fan ? 0 : seed;
  const spin = useSpring(target, { stiffness: 46, damping: 16 });
  const drift = useMotionValue(0);
  const angle = useTransform([spin, drift], ([s, d]: number[]) => s + d);

  useEffect(() => {
    if (isCur && drift.get() !== 0) {
      // Fold the drift into the spring so the ring turns from where it is.
      spin.jump(spin.get() + drift.get());
      drift.set(0);
    }
    spin.set(shortest(spin.get(), target));
  }, [isCur, target, spin, drift]);

  useAnimationFrame((_, delta) => {
    if (still || isCur) return;
    drift.set(drift.get() + delta * (index % 2 ? -0.0016 : 0.0022));
  });

  const r = radiusOf(index, cur, count, geometry);
  const radius = useSpring(r, { stiffness: 60, damping: 18 });
  useEffect(() => {
    radius.set(r);
  }, [r, radius]);
  const size = useTransform(radius, (v) => v * 2);
  const offset = useTransform(radius, (v) => -v);

  const passed = index < cur;
  const state = isCur ? 'current' : passed ? 'passed' : 'ahead';
  const fade = passed ? Math.max(0, 0.55 - (cur - index - 1) * 0.2) : 1;

  return (
    <div
      className="go-ring"
      data-state={state}
      data-hovered={hovered || undefined}
      /* Opacity on a preserve-3d element flattens it, which would lay every
         upright dot down into the plane; the fade rides a custom property
         that the line and each dot apply to themselves. */
      style={{ '--go-fade': fade, '--go-delay': `${120 + index * 70}ms` } as React.CSSProperties}
    >
      <motion.span
        className="go-ring-line"
        style={{ width: size, height: size, left: offset, top: offset }}
      />
      {nodes.map((node, j) => (
        <Dot
          key={node.task.id}
          node={node}
          base={baseOf(j)}
          angle={angle}
          radius={radius}
          tilt={tilt}
          now={j === nowIndex}
          onOpen={() => onOpen(phase.milestone.id)}
        />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */

export function GoalOrbit({
  goal,
  graph,
  progress,
  filters,
  onFilters,
  onStart,
  onDone,
  onOpenMilestone,
  onEditGoal,
  onAddMilestone,
}: GoalOrbitProps) {
  const still = Boolean(useReducedMotion());
  const stageRef = useRef<HTMLDivElement>(null);
  const [geometry, setGeometry] = useState<Geometry | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const ready = geometry !== null;
  const goalRef = useRef<HTMLDivElement>(null);
  const [hole, setHole] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = goalRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHole({ w: el.offsetWidth, h: el.offsetHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ready]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const sync = () => {
      const r = el.getBoundingClientRect();
      setGeometry(measure(r.width, r.height, window.innerWidth >= 900));
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The plan, in the order you travel it.
  const phases = useMemo(
    () => [...graph.phases].sort((a, b) => a.depth - b.depth || a.milestone.order - b.milestone.order),
    [graph.phases]
  );
  const promoted = graph.promoted;
  const cur = useMemo(() => {
    const byNow = promoted ? phases.findIndex((p) => p.milestone.id === promoted.milestone.id) : -1;
    if (byNow >= 0) return byNow;
    const open = phases.findIndex((p) => p.state !== 'done');
    return open >= 0 ? open : Math.max(0, phases.length - 1);
  }, [phases, promoted]);

  // The plane leans a few degrees toward the pointer.
  const lx = useMotionValue(0);
  const ly = useMotionValue(0);
  const leanX = useSpring(lx, { stiffness: 40, damping: 18 });
  const leanY = useSpring(ly, { stiffness: 40, damping: 18 });
  const tilt = useTransform(leanY, (v) => TILT + v * 5);
  const plane = useTransform(tilt, (t) => `rotateX(${t}deg)`);
  const world = useTransform(leanX, (v) => `rotateY(${v * 6}deg)`);
  function onMove(e: React.PointerEvent) {
    if (still || e.pointerType !== 'mouse' || !geometry) return;
    const r = e.currentTarget.getBoundingClientRect();
    lx.set(((e.clientX - r.left) / r.width - 0.5) * 2);
    ly.set(((e.clientY - r.top) / r.height - 0.5) * 2);
  }

  // The card hangs below the front of the ring you are on.
  const cardTop = useTransform(tilt, (t) => (geometry ? geometry.cy + frontY(geometry.rc, t) + 26 : 0));

  const leaf = promoted?.promotable ?? null;
  const parentTitle = promoted && leaf && leaf.id !== promoted.task.id ? promoted.task.title : null;
  const siblings = promoted?.task.subtasks ?? [];
  const stepOf =
    parentTitle && siblings.length > 1
      ? `${siblings.findIndex((x) => x.id === leaf!.id) + 1} of ${siblings.length}`
      : null;
  const why = goal.whyStatement?.trim() || goal.description?.trim() || '';
  const timeOn = (v?: number) => filters.maxMinutes === v;
  const energyOn = (v?: EnergyLevel) => (filters.energyLevel ?? 'any') === (v ?? 'any');

  return (
    <div className="go">
      <div
        ref={stageRef}
        className="go-stage"
        onPointerMove={onMove}
        onPointerLeave={() => {
          lx.set(0);
          ly.set(0);
        }}
      >
        {geometry && (
          <>
            <div
              className="go-space"
              style={
                {
                  perspectiveOrigin: `${geometry.cx}px ${geometry.cy}px`,
                  '--hx': `${geometry.cx}px`,
                  '--hy': `${geometry.cy - 18 - hole.h / 2}px`,
                  '--hw': `${(hole.w / 2) * 1.42 + 12}px`,
                  '--hh': `${(hole.h / 2) * 1.42 + 6}px`,
                } as React.CSSProperties
              }
            >
              <motion.div className="go-world" style={{ left: geometry.cx, top: geometry.cy, transform: world }}>
                <motion.div className="go-plane" style={{ transform: plane }}>
                  <span className="go-light" style={{ width: geometry.rc * 1.7, height: geometry.rc * 1.7 }} />
                  {phases.map((phase, i) => (
                    <Ring
                      key={phase.milestone.id}
                      phase={phase}
                      index={i}
                      cur={cur}
                      count={phases.length}
                      geometry={geometry}
                      promoted={promoted}
                      tilt={tilt}
                      still={still}
                      hovered={hovered === phase.milestone.id}
                      onOpen={onOpenMilestone}
                    />
                  ))}
                </motion.div>
              </motion.div>
            </div>

            {/* The goal, upright just above the point everything turns about.
                It sits outside the 3D scene; the rings are masked away from
                under it, so no line ever crosses its words. */}
            <div className="go-sun" style={{ left: geometry.cx, top: geometry.cy }}>
                  <motion.div
                    ref={goalRef}
                    className="go-goal"
                    initial={still ? false : { opacity: 0, y: 12, filter: 'blur(8px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    transition={{ duration: 0.9, ease: EASE }}
                  >
                    <h1 className="go-title">{goal.title}</h1>
                    {why && <p className="go-why">{why}</p>}
                    {progress && (
                      <p className="go-progress">
                        <span className="go-pct">{progress.percentage}</span>
                        <span className="go-pct-unit">%</span>
                        <span className="go-count">
                          {progress.completedTasks} of {progress.totalTasks} done
                        </span>
                        <button type="button" className="go-edit" onClick={onEditGoal} title="Edit goal">
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="sr-only">Edit goal</span>
                        </button>
                      </p>
                    )}
                  </motion.div>
                  <span className="go-core" aria-hidden="true" />
            </div>

            {/* The one thing to do now, hanging off the front of its ring. */}
            <motion.section
              className="go-now"
              style={{ top: cardTop, left: geometry.cx }}
              aria-label="Do this now"
            >
              <span className="go-stem" aria-hidden="true" />
              <AnimatePresence mode="popLayout" initial={false}>
                {leaf && promoted ? (
                  <motion.div
                    key={leaf.id}
                    className="go-card"
                    initial={still ? false : { opacity: 0, y: 22, scale: 0.97, filter: 'blur(6px)' }}
                    animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                    exit={still ? { opacity: 0 } : { opacity: 0, y: -18, scale: 0.96, filter: 'blur(6px)' }}
                    transition={{ duration: 0.5, ease: EASE }}
                  >
                    <p className="go-card-where">
                      <span className="truncate">
                        {promoted.milestone.title}
                        {parentTitle ? ` · ${parentTitle}` : ''}
                      </span>
                      {stepOf && <span className="go-card-step">{stepOf}</span>}
                    </p>
                    <h2 className="go-card-title">{leaf.title}</h2>
                    <p className="go-card-meta">
                      <span>{formatDuration(leaf.estimatedMinutes)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{leaf.energyLevel} energy</span>
                    </p>
                    <div className="go-card-actions">
                      <button type="button" className="go-start" onClick={onStart}>
                        <Play className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true" />
                        Start
                      </button>
                      <button type="button" className="go-done" onClick={() => onDone(promoted)}>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Done
                      </button>
                      <button
                        type="button"
                        className="go-open"
                        onClick={() => onOpenMilestone(promoted.milestone.id)}
                      >
                        <span>
                          Open<span className="go-open-more"> milestone</span>
                        </span>
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key={graph.finished ? 'finished' : 'none'}
                    className="go-card go-card-empty"
                    initial={still ? false : { opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.4, ease: EASE }}
                  >
                    {graph.finished ? (
                      <>
                        <h2 className="go-card-title">Every action is done.</h2>
                        <p className="go-card-meta">This goal is finished. Add a milestone to keep going, or start a new goal.</p>
                      </>
                    ) : graph.route.constrained ? (
                      <>
                        <h2 className="go-card-title">Nothing fits that right now.</h2>
                        <p className="go-card-meta">
                          {graph.route.ahead > 0
                            ? `${graph.route.ahead} that fit are behind milestones still open.`
                            : 'No open action suits that time and energy.'}
                        </p>
                        <div className="go-card-actions">
                          {graph.route.relief && (
                            <button type="button" className="go-done" onClick={() => onFilters(graph.route.relief!)}>
                              Loosen it
                            </button>
                          )}
                          <button type="button" className="go-open" onClick={() => onFilters({})}>
                            Clear time and energy
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <h2 className="go-card-title">Nothing is open yet.</h2>
                        <p className="go-card-meta">Open a milestone to add its first phase.</p>
                      </>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {!graph.finished && (
                <div className="go-fit" role="group" aria-label="What fits">
                  <div className="go-seg" role="group" aria-label="Time you have">
                    {TIME_STEPS.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        aria-pressed={timeOn(s.value)}
                        onClick={() => onFilters({ ...filters, maxMinutes: s.value })}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                  <div className="go-seg" role="group" aria-label="Energy you have">
                    {ENERGY_STEPS.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        aria-pressed={energyOn(s.value)}
                        onClick={() => onFilters({ ...filters, energyLevel: s.value ?? 'any' })}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </motion.section>
          </>
        )}
      </div>

      {/* The rings, as a list you can read and move through. */}
      <nav className="go-index" aria-label="Milestones">
        <ol>
          {phases.map((phase, i) => {
            const state = i === cur && !graph.finished ? 'current' : phase.state === 'done' ? 'done' : phase.state === 'locked' ? 'locked' : 'open';
            return (
              <li key={phase.milestone.id}>
                <button
                  type="button"
                  className="go-index-row"
                  data-state={state}
                  onClick={() => onOpenMilestone(phase.milestone.id)}
                  onPointerEnter={() => setHovered(phase.milestone.id)}
                  onPointerLeave={() => setHovered(null)}
                  onFocus={() => setHovered(phase.milestone.id)}
                  onBlur={() => setHovered(null)}
                  aria-current={state === 'current' ? 'step' : undefined}
                >
                  {/* A legend for the orbit: each mark is drawn the way its ring is. */}
                  <span className="go-index-mark" aria-hidden="true" />
                  <span className="go-index-title">
                    {phase.milestone.title}
                    <span className="sr-only">
                      {state === 'done' ? ', done' : state === 'locked' ? ', locked' : state === 'current' ? ', the one you are on' : ''}
                    </span>
                  </span>
                  <span className="go-index-count">
                    {phase.doneCount}/{phase.totalCount}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <button type="button" className="go-add" onClick={onAddMilestone}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Add a milestone
        </button>
      </nav>
    </div>
  );
}
