'use client';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { LayoutGroup, motion, type Transition } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Ellipsis,
  Globe,
  Lock,
  Maximize2,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { Goal, TaskItem } from '@/types';
import type { GraphNode, GraphPhase, WorkflowGraph } from '@/lib/workflowGraph';
import { joinTitles } from '@/lib/workflowGraph';
import { addTaskAction, addTaskResourcesAction, deleteTaskAction } from '@/app/actions/goals';
import { counted, formatDuration } from '@/lib/intl';
import { soundFX } from '@/lib/soundFX';
import {
  elapsedMs,
  endFocus,
  getFocusServerSnapshot,
  getFocusSnapshot,
  resetFocus,
  startFocus,
  subscribeFocus,
  toggleFocusRunning,
} from '@/lib/focusSession';
import { formatClock } from '@/components/focus/TimerSpine';
import { EASE, MotionRoot } from '@/components/motion/primitives';
import { PhaseAgent, SUGGESTIONS } from './PhaseAgent';
import { ResourceList } from './ResourceList';
import { clip, useTaskAgent } from './useTaskAgent';

/* ---------------------------------------------------------------------------
   Words. In this view a milestone reads as phases, and a phase as tasks. The
   data says milestone → tasks → steps, so a "phase" below is a task and a
   "task" is one of its steps. A task with no steps of its own is its own
   single task. The code keeps the data's names; only the screen says these.
   --------------------------------------------------------------------------- */

const PHASE = { one: 'phase', other: 'phases' };
const TASK = { one: 'task', other: 'tasks' };

type State = 'done' | 'open' | 'locked';

/** A task, as the screen says it: one step of a phase. */
interface Leaf {
  step: TaskItem;
  at: number;
  of: number;
  state: State;
}

/** A phase, as the screen says it: one task of the milestone, with its steps. */
interface Part {
  task: TaskItem;
  node: GraphNode;
  leaves: Leaf[];
  state: State;
  done: number;
  minutesLeft: number;
}

function partsOf(phase: GraphPhase): Part[] {
  return phase.nodes.map((node) => {
    const task = node.task;
    const steps = task.subtasks?.length ? task.subtasks : [task];
    const leaves: Leaf[] = steps.map((step, at) => ({
      step,
      at,
      of: steps.length,
      state:
        task.isCompleted || step.isCompleted
          ? 'done'
          : node.state === 'locked'
            ? 'locked'
            : 'open',
    }));
    const done = leaves.filter((l) => l.state === 'done').length;
    return {
      task,
      node,
      leaves,
      state: task.isCompleted ? 'done' : node.state === 'locked' ? 'locked' : 'open',
      done,
      minutesLeft: leaves
        .filter((l) => l.state !== 'done')
        .reduce((sum, l) => sum + l.step.estimatedMinutes, 0),
    };
  });
}

/** The phase the roadmap points at, when it is in this milestone; else the first still open. */
function nowPartOf(phase: GraphPhase, parts: Part[]): Part | undefined {
  const promoted =
    phase.nodes.find((n) => n.state === 'current') ??
    (phase.state === 'active' ? phase.nodes.find((n) => n.state === 'available') : undefined);
  return (
    (promoted && parts.find((p) => p.task.id === promoted.task.id)) ??
    parts.find((p) => p.state === 'open') ??
    parts.find((p) => p.state !== 'done')
  );
}

/** A phase's tasks are a sequence: only the next unfinished one may be ticked. */
const firstOpen = (part: Part) => part.leaves.find((l) => l.state !== 'done');
const lastDone = (part: Part) => [...part.leaves].reverse().find((l) => l.state === 'done');
const canTick = (part: Part, leaf: Leaf) => leaf.state === 'open' && firstOpen(part) === leaf;
const canUndo = (part: Part, leaf: Leaf) => leaf.state === 'done' && lastDone(part) === leaf;

/* ---- the Sunsama track ---------------------------------------------------------
   In zen a phase's tasks sit on one horizontal track: the task you are on is
   the one raised card, centred, and the rest recede to either side by scale —
   done to the left, ahead to the right. Past the last task is the end of the
   phase, a stop of its own. */

/** The track stop past a phase's last task. Lives in the URL as `task=end`. */
const END_ID = 'end';
const GAP = 26;
/** Rendered either side of the centre; the outermost pair waits unseen. */
const REACH = 4;

/**
 * How large a card stands at each distance from the centre. The near pair is
 * sized to fit whole beside the centre card when there is room — a neighbour
 * cut off at the edge reads as a fault, not as "more this way" — and never
 * drawn smaller than a third, where its title stops being readable.
 */
function scalesFor(card: number, stage: number): number[] {
  const room = stage > 0 ? (stage / 2 - card / 2 - GAP - 20) / card : 0.56;
  const near = Math.max(0.36, Math.min(0.56, room));
  return [1, near, near * 0.78, near * 0.62, near * 0.5];
}

/** The centre of the card `d` stops from the cursor, in px from the track's middle. */
function offsetX(d: number, card: number, stage: number, scales: number[]): number {
  if (d === 0) return 0;
  const n = Math.abs(d);
  const scale = (k: number) => scales[Math.min(k, scales.length - 1)];
  let x = card / 2 + GAP;
  for (let k = 1; k < n; k++) x += card * scale(k) + GAP;
  x += (card * scale(n)) / 2;
  // On a narrow window pull the near pair in until a sliver of each shows.
  if (n === 1 && stage > 0) x = Math.min(x, stage / 2 - 22 + (card * scale(1)) / 2);
  return Math.sign(d) * x;
}

/* ---- motion ---------------------------------------------------------------
   The view's one authored moment: a title carries across levels. Click a phase
   and its row's title travels up into the page's heading; go back and it
   travels down into its row. Everything else rises in once, out of the house's
   soft blur, behind it. */

const MORPH: Transition = { layout: { duration: 0.52, ease: EASE } };
const RISE = {
  initial: { opacity: 0, y: 14, filter: 'blur(6px)' },
  animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
  transition: { duration: 0.5, ease: EASE, delay: 0.12 },
};

interface Notice {
  id: string;
  message: string;
  undo?: () => void;
}

export interface MilestoneViewProps {
  goal: Goal;
  graph: WorkflowGraph;
  phase: GraphPhase;
  /** From the URL: the phase open, and the task in zen. Null is the level above. */
  partId: string | null;
  leafId: string | null;
  /** Move between levels inside the view. */
  /** From the URL: the task lifted out of the track into zen. */
  zen?: boolean;
  onNavigate: (to: { part: string | null; leaf: string | null; zen?: boolean }) => void;
  /** Keys stand down while a modal — edit task, the palette — sits over the view. */
  paused?: boolean;
  onClose: () => void;
  onOpenMilestone: (milestoneId: string) => void;
  /** Mark several at once: a task, and the phase its last task finishes. */
  onSetDone: (ids: string[], done: boolean) => void;
  onBankFocus: (minutes: number) => void;
  onEditTask: (task: TaskItem) => void;
  onRenameMilestone: (milestoneId: string, title: string) => void;
  onDeleteMilestone: (milestoneId: string) => void;
  patchGoal: (fn: (goal: Goal) => Goal) => void;
}

/**
 * A milestone, opened — three levels down to one task.
 *
 * Clicking a milestone shows its phases. Clicking a phase shows its tasks.
 * Clicking a task opens zen: that task alone at display size, a clock, Done,
 * and the next task waiting — the way Sunsama's focus mode holds one thing on
 * screen and moves on when it is finished.
 *
 * The agent and the phase's resources never leave. They stand in a rail on the
 * right at every level, so help is one glance sideways rather than a scroll or
 * a button away: hiding the tools to manufacture focus only makes the person
 * hunt for them.
 */
export const MilestoneView: React.FC<MilestoneViewProps> = ({
  goal,
  graph,
  phase,
  partId,
  leafId,
  zen = false,
  onNavigate,
  paused = false,
  onClose,
  onOpenMilestone,
  onSetDone,
  onBankFocus,
  onEditTask,
  onRenameMilestone,
  onDeleteMilestone,
  patchGoal,
}) => {
  const milestone = phase.milestone;
  const rootRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const readRef = useRef<HTMLElement>(null);

  /* ---- notices, and the way back out of a destructive act ---- */

  const [notice, setNotice] = useState<Notice | null>(null);
  const notify = useCallback((message: string, undo?: () => void) => {
    setNotice({ id: `${Date.now()}`, message, undo });
  }, []);
  /* Long enough to read; longer when there is an Undo to decide on and reach. */
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(
      () => setNotice((n) => (n?.id === notice.id ? null : n)),
      notice.undo ? 9000 : 4000
    );
    return () => window.clearTimeout(id);
  }, [notice]);

  const agent = useTaskAgent({ goal, milestoneTitle: milestone.title, patchGoal, notify });

  /* ---- where the view stands ---- */

  const parts = useMemo(() => partsOf(phase), [phase]);
  const nowPart = useMemo(() => nowPartOf(phase, parts), [phase, parts]);
  const nowLeaf = nowPart ? firstOpen(nowPart) : undefined;

  const part = partId ? parts.find((p) => p.task.id === partId) : undefined;
  /* Opening a phase lands on its next open task, or on the end of the track
     when every task is done. A re-split replaces every step id, so a task
     that no longer exists falls back the same way rather than to nothing. */
  const nextOpen = part ? firstOpen(part) : undefined;
  const atEnd = Boolean(part && (leafId === END_ID || (!leafId && !nextOpen)));
  const leaf =
    part && !atEnd
      ? leafId
        ? (part.leaves.find((l) => l.step.id === leafId) ?? nextOpen ?? part.leaves[0])
        : nextOpen
      : undefined;
  /* Three levels: the milestone's phases, a phase's tasks on the Sunsama
     track, and one task lifted off it into zen. */
  const level: 'milestone' | 'track' | 'zen' = part ? (zen && leaf ? 'zen' : 'track') : 'milestone';
  /* Where the track stands: a task's index, or one past the last. */
  const cursor = part ? (atEnd ? part.leaves.length : leaf ? part.leaves.indexOf(leaf) : 0) : 0;

  /** A phase opens straight onto its track, at the task that is next. */
  const openPart = useCallback(
    (p: Part) => {
      const next = firstOpen(p);
      onNavigate({ part: p.task.id, leaf: next ? next.step.id : END_ID });
    },
    [onNavigate]
  );
  const openLeaf = useCallback(
    (p: Part, l: Leaf) => onNavigate({ part: p.task.id, leaf: l.step.id }),
    [onNavigate]
  );
  /** Move the track to a stop: a task's index, or the end. */
  const goStop = useCallback(
    (p: Part, index: number) => {
      const i = Math.max(0, Math.min(p.leaves.length, index));
      onNavigate({ part: p.task.id, leaf: i === p.leaves.length ? END_ID : p.leaves[i].step.id });
    },
    [onNavigate]
  );
  /** Lift one task off the track into zen. */
  const enterZen = useCallback(
    (p: Part, l: Leaf) => onNavigate({ part: p.task.id, leaf: l.step.id, zen: true }),
    [onNavigate]
  );
  const up = useCallback(() => {
    if (level === 'zen' && part && leaf) onNavigate({ part: part.task.id, leaf: leaf.step.id });
    else if (level === 'track') onNavigate({ part: null, leaf: null });
    else onClose();
  }, [level, part, leaf, onNavigate, onClose]);

  /* ---- the clock, shared with the focus window and the pill ---- */

  const session = useSyncExternalStore(subscribeFocus, getFocusSnapshot, getFocusServerSnapshot);
  const [, repaint] = useState(0);
  useEffect(() => {
    if (!session?.running) return;
    let id: ReturnType<typeof setTimeout>;
    const schedule = () => {
      // Repaint on each second's boundary rather than several times within it.
      id = setTimeout(() => {
        repaint((n) => n + 1);
        schedule();
      }, 1000 - (elapsedMs(session) % 1000) + 16);
    };
    schedule();
    return () => clearTimeout(id);
  }, [session]);

  const elapsed = Math.floor(elapsedMs(session) / 1000);
  const totalSeconds = session?.totalSeconds ?? 0;
  const finished = Boolean(session) && elapsed >= totalSeconds;

  /* The zero crossing, said once per run. Credited time only grows, so it
     tells one finished run of the same task from the next. */
  const rang = useRef<string | null>(null);
  useEffect(() => {
    if (!session || !finished) return;
    const key = `${session.taskId}:${session.focusedMs}`;
    if (rang.current === key) return;
    rang.current = key;
    soundFX.playCelebration();
  }, [session, finished]);

  const start = useCallback(
    (l: Leaf) => {
      startFocus({
        id: l.step.id,
        goalId: goal.id,
        title: l.step.title,
        estimatedMinutes: l.step.estimatedMinutes,
      });
      soundFX.playFocusStart();
    },
    [goal.id]
  );

  const toggleTimer = useCallback(
    (p: Part, l: Leaf) => {
      if (!canTick(p, l)) return;
      if (session?.taskId !== l.step.id) return start(l);
      if (finished) resetFocus();
      toggleFocusRunning();
      soundFX.playClick();
    },
    [session, finished, start]
  );

  /* ---- finishing and reopening ---- */

  const complete = useCallback(
    (p: Part, l: Leaf) => {
      if (!canTick(p, l)) return;
      const ids = [l.step.id];
      /* The last task finishes its phase too. Without it a phase with every
         task ticked would sit open, and the roadmap's Now would point at a
         container with nothing left in it to do. */
      if (l.step.id !== p.task.id && !p.task.isCompleted && p.leaves.every((x) => x === l || x.state === 'done')) {
        ids.push(p.task.id);
      }
      if (session && ids.includes(session.taskId)) {
        const minutes = endFocus();
        if (minutes > 0) onBankFocus(minutes);
      }
      soundFX.playComplete();
      onSetDone(ids, true);
      // Like Sunsama: finishing moves you on. In zen the next task takes the
      // screen; on the track it slides one stop. Past the phase's last task
      // either way lands on the track's end, where the phase hands on.
      const next = p.leaves[p.leaves.indexOf(l) + 1];
      if (zen && next) enterZen(p, next);
      else goStop(p, p.leaves.indexOf(l) + 1);
    },
    [session, onBankFocus, onSetDone, goStop, zen, enterZen]
  );

  const reopen = useCallback(
    (p: Part, l: Leaf) => {
      if (!canUndo(p, l)) return;
      const ids = [l.step.id];
      if (p.task.isCompleted && l.step.id !== p.task.id) ids.push(p.task.id);
      onSetDone(ids, false);
    },
    [onSetDone]
  );

  /* ---- the milestone's own edits ---- */

  const [menu, setMenu] = useState<null | 'open' | 'add' | 'delete'>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [newPhase, setNewPhase] = useState('');

  const commitRename = () => {
    const next = (draft ?? '').trim();
    setDraft(null);
    if (next && next !== milestone.title) onRenameMilestone(milestone.id, next);
  };

  const addPhase = useCallback(
    async (raw: string) => {
      const title = raw.trim();
      if (!title) return;
      const highest = milestone.tasks.reduce((m, t) => Math.max(m, t.order), 0);
      const task: TaskItem = {
        id: `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        milestoneId: milestone.id,
        goalId: goal.id,
        title,
        estimatedMinutes: 30,
        energyLevel: 'medium',
        context: 'deep_work',
        isCompleted: false,
        order: highest + 1,
      };
      patchGoal((g) => ({
        ...g,
        milestones: g.milestones.map((m) =>
          m.id === milestone.id ? { ...m, tasks: [...m.tasks, task] } : m
        ),
      }));
      soundFX.playPop();
      setNewPhase('');
      setMenu(null);
      if (!(await addTaskAction(task))) {
        patchGoal((g) => ({
          ...g,
          milestones: g.milestones.map((m) =>
            m.id === milestone.id ? { ...m, tasks: m.tasks.filter((t) => t.id !== task.id) } : m
          ),
        }));
        notify('Could not add that phase.');
      }
    },
    [goal.id, milestone, patchGoal, notify]
  );

  /**
   * Delete a phase, recoverably. The server removes its tasks with it, so the
   * whole subtree is held for the undo — restoring only the phase would strip
   * a breakdown the person spent a model call on.
   */
  const deletePhase = async (task: TaskItem) => {
    setMenu(null);
    if (partId === task.id) onNavigate({ part: null, leaf: null });
    const restore = (g: Goal): Goal => ({
      ...g,
      milestones: g.milestones.map((m) =>
        m.id === task.milestoneId ? { ...m, tasks: [...m.tasks, task] } : m
      ),
    });
    patchGoal((g) => ({
      ...g,
      milestones: g.milestones.map((m) => ({ ...m, tasks: m.tasks.filter((t) => t.id !== task.id) })),
    }));
    if (!(await deleteTaskAction(task.id))) {
      patchGoal(restore);
      notify('Could not delete that phase.');
      return;
    }
    notify(`Deleted "${clip(task.title)}".`, () => {
      patchGoal(restore);
      void (async () => {
        const back = await addTaskAction(task);
        for (const step of task.subtasks ?? []) await addTaskAction(step);
        for (const link of task.resources ?? []) await addTaskResourcesAction(task.id, [link]);
        if (!back) notify('Could not restore that phase.');
      })();
    });
  };

  /* ---- keys ---- */

  useEffect(() => {
    if (paused) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const target = event.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

      if (event.key === 'Escape') {
        event.preventDefault();
        if (menu) return setMenu(null);
        if (typing) {
          target?.blur();
          rootRef.current?.focus({ preventScroll: true });
          return;
        }
        return up();
      }
      if (typing || event.altKey) return;

      if (event.key === '/') {
        event.preventDefault();
        fieldRef.current?.focus();
        return;
      }
      if ((level !== 'zen' && level !== 'track') || !part) return;

      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        if (leaf) complete(part, leaf);
      } else if (event.metaKey || event.ctrlKey) {
        return;
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        const to = cursor + (event.key === 'ArrowLeft' ? -1 : 1);
        if (level === 'zen') {
          // Zen stays zen: the arrows trade one task for the next.
          const next = part.leaves[to];
          if (next) {
            event.preventDefault();
            enterZen(part, next);
          }
        } else if (to >= 0 && to <= part.leaves.length) {
          event.preventDefault();
          goStop(part, to);
        }
      } else if (event.key === ' ') {
        // A focused button already answers Space; only claim it from the page.
        if (target && target !== document.body && target !== rootRef.current) return;
        event.preventDefault();
        if (leaf) toggleTimer(part, leaf);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paused, menu, level, part, leaf, cursor, up, complete, goStop, enterZen, toggleTimer]);

  /* The track is laid out from its own width, measured as it mounts. */
  const [trackW, setTrackW] = useState(0);
  const trackObserver = useRef<ResizeObserver | null>(null);
  const trackRef = useCallback((el: HTMLDivElement | null) => {
    trackObserver.current?.disconnect();
    trackObserver.current = null;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setTrackW(entry.contentRect.width));
    observer.observe(el);
    trackObserver.current = observer;
  }, []);

  /* Focus moves in on open and goes back to whatever opened the view. */
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    rootRef.current?.focus({ preventScroll: true });
    return () => opener?.focus?.({ preventScroll: true });
  }, []);

  /* ---- what the milestone sits between ---- */

  const upstream = phase.gate?.upstream ?? [];
  const downstream = graph.dependencies
    .filter((d) => d.fromId === milestone.id)
    .map((d) => graph.phases.find((p) => p.milestone.id === d.toId))
    .filter((p): p is GraphPhase => Boolean(p));
  const partsDone = parts.filter((p) => p.state === 'done').length;
  const minutesLeft = parts.reduce((sum, p) => sum + p.minutesLeft, 0);
  const allDone = parts.length > 0 && partsDone === parts.length;
  const lockedWhy = upstream.length
    ? `Opens when ${joinTitles(upstream.map((m) => m.title))} ${upstream.length === 1 ? 'is' : 'are'} done`
    : 'Opens when the milestone before it is done';

  /* The rail is about one phase: the one open, or at the top level the one
     the roadmap points at. */
  const subject = (part ?? nowPart)?.task ?? null;

  /* ---- pieces ---- */

  const station = (state: State, now: boolean) => (
    <span className="mv-station" data-state={state} data-now={now} aria-hidden />
  );

  /* On a phone the trail has no room for three names, so it says one: the
     way back up, named for where it goes. */
  const parentTitle =
    level === 'zen' ? 'All tasks' : level === 'track' ? milestone.title : 'Roadmap';
  const crumbs = (
    <>
    <button type="button" className="mv-crumb mv-crumb-up" onClick={up}>
      <ArrowLeft className="h-4 w-4" aria-hidden />
      <span className="mv-crumb-text">{parentTitle}</span>
    </button>
    <nav className="mv-crumbs" aria-label="Where you are">
      <button type="button" className="mv-crumb mv-crumb-home" onClick={onClose}>
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Roadmap
      </button>
      {level !== 'milestone' && (
        <>
          <span className="mv-crumb-sep" aria-hidden>/</span>
          <button
            type="button"
            className="mv-crumb"
            onClick={() => onNavigate({ part: null, leaf: null })}
          >
            <motion.span key={`mv-${milestone.id}`} layoutId={`mv-${milestone.id}`} transition={MORPH} className="mv-crumb-text">
              {milestone.title}
            </motion.span>
          </button>
        </>
      )}
      {(level === 'track' || level === 'zen') && part && (
        <>
          <span className="mv-crumb-sep" aria-hidden>/</span>
          <button
            type="button"
            className="mv-crumb"
            onClick={() => onNavigate({ part: part.task.id, leaf: null })}
          >
            <motion.span key={`mv-${part.task.id}`} layoutId={`mv-${part.task.id}`} transition={MORPH} className="mv-crumb-text">
              {part.task.title}
            </motion.span>
          </button>
        </>
      )}
      {level === 'zen' && part && leaf && (
        <>
          <span className="mv-crumb-sep" aria-hidden>/</span>
          <button
            type="button"
            className="mv-crumb"
            onClick={() => onNavigate({ part: part.task.id, leaf: leaf.step.id })}
          >
            <span className="mv-crumb-text">{leaf.step.title}</span>
          </button>
        </>
      )}
    </nav>
    </>
  );

  const renderMilestone = () => (
    <section className="mv-level" aria-labelledby="mv-title">
      <header className="mv-head">
        {draft !== null ? (
          <input
            className="mv-rename"
            value={draft}
            autoFocus
            aria-label="Milestone name"
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commitRename}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                commitRename();
              } else if (event.key === 'Escape') {
                event.stopPropagation();
                setDraft(null);
              }
            }}
          />
        ) : (
          <h1 id="mv-title" className="mv-title">
            <motion.span key={`mv-${milestone.id}`} layoutId={`mv-${milestone.id}`} transition={MORPH} className="mv-title-text">
              {milestone.title}
            </motion.span>
          </h1>
        )}
        <motion.div {...RISE}>
          <p className="mv-meta">
            {phase.state === 'locked' ? (
              <>
                <Lock className="h-3.5 w-3.5" aria-hidden /> {lockedWhy}
              </>
            ) : allDone ? (
              `All ${counted(parts.length, PHASE)} done`
            ) : (
              `${partsDone} of ${counted(parts.length, PHASE)} done · ${formatDuration(minutesLeft)} left`
            )}
          </p>
          {nowPart && nowLeaf && phase.state !== 'locked' && (
            <div className="mv-lead">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => enterZen(nowPart, nowLeaf)}
              >
                <Play className="h-4 w-4" aria-hidden />
                Focus on the next task
              </button>
              <span className="mv-lead-what">
                {nowLeaf.step.title} · {formatDuration(nowLeaf.step.estimatedMinutes)}
              </span>
            </div>
          )}
        </motion.div>
      </header>

      {parts.length ? (
        <ol className="mv-list" aria-label="Phases">
          {parts.map((p) => {
            // A locked milestone has no Now: nothing in it can be started yet.
            const isNow = p === nowPart && p.state === 'open';
            return (
              <li
                key={p.task.id}
                className="mv-row"
                data-state={p.state}
                data-now={isNow}
                style={
                  isNow && p.leaves.length
                    ? ({ '--done': p.done / p.leaves.length } as React.CSSProperties)
                    : undefined
                }
              >
                <button type="button" className="mv-row-hit" onClick={() => openPart(p)}>
                  {station(p.state, isNow)}
                  <span className="mv-row-body">
                    <motion.span
                      key={`mv-${p.task.id}`} layoutId={`mv-${p.task.id}`}
                      transition={MORPH}
                      className="mv-row-title"
                    >
                      {p.task.title}
                    </motion.span>
                    <span className="mv-row-meta">
                      {p.state === 'locked'
                        ? `Locked · ${p.node.blockedBy ?? 'waits on an earlier phase'}`
                        : p.leaves.length > 1 || p.task.subtasks?.length
                          ? `${p.done} of ${counted(p.leaves.length, TASK)} done · ${formatDuration(p.state === 'done' ? p.task.estimatedMinutes : p.minutesLeft)}${p.state === 'done' ? '' : ' left'}`
                          : `One task · ${formatDuration(p.task.estimatedMinutes)}`}
                    </span>
                  </span>
                  <span className="mv-row-end">
                    {isNow && <span className="mv-now">Now</span>}
                    {p.state === 'done' && <span className="mv-row-done">Done</span>}
                    <ChevronRight className="mv-row-go h-4 w-4" aria-hidden />
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      ) : (
        <motion.form
          {...RISE}
          className="mv-empty"
          onSubmit={(event) => {
            event.preventDefault();
            void addPhase(newPhase);
          }}
        >
          <p>No phases in this milestone yet.</p>
          <div className="mv-add">
            <input
              className="mv-field"
              value={newPhase}
              onChange={(event) => setNewPhase(event.target.value)}
              placeholder="Name the first phase"
              aria-label="Name the first phase"
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={!newPhase.trim()}>
              Add
            </button>
          </div>
        </motion.form>
      )}

      <motion.footer {...RISE} className="mv-ends">
        {upstream.length > 0 && <span>After {joinTitles(upstream.map((m) => m.title))}</span>}
        {downstream.length > 0 &&
          (allDone ? (
            <span className="mv-ends-next">
              Then
              {downstream.map((p) => (
                <button
                  key={p.milestone.id}
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => onOpenMilestone(p.milestone.id)}
                >
                  {p.milestone.title}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </button>
              ))}
            </span>
          ) : (
            <span>Then {joinTitles(downstream.map((p) => p.milestone.title))}</span>
          ))}
      </motion.footer>
    </section>
  );

  /**
   * The clock and the moves for one task — on the track's centre card, and
   * in zen. On the track, Start runs the clock and lifts the task into zen in
   * one press; in zen it only runs the clock.
   */
  const renderWork = (p: Part, l: Leaf, where: 'track' | 'zen') => {
    const timing = session?.taskId === l.step.id;
    const other = session && !timing ? session : null;
    const clock = timing
      ? finished
        ? '00:00'
        : formatClock(totalSeconds - elapsed)
      : formatClock(l.step.estimatedMinutes * 60);

    if (l.state === 'locked') {
      return (
        <p className="mv-why">
          <Lock className="h-4 w-4" aria-hidden />
          <span>Opens when {p.node.blockedBy ?? 'the milestone before it is done'}.</span>
        </p>
      );
    }
    if (l.state === 'done') {
      return (
        <div className="mv-act">
          <p className="mv-finish-word">
            <Check className="h-5 w-5" aria-hidden /> Done
          </p>
          {canUndo(p, l) && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => reopen(p, l)}>
              <Undo2 className="h-3.5 w-3.5" aria-hidden />
              Not done yet
            </button>
          )}
        </div>
      );
    }
    if (!canTick(p, l)) {
      /* A task can't start before the one ahead of it, but it is never a dead
         end: its estimate still reads, and the task in the way is one press
         from here — centred on the track, or taking zen's place. */
      const first = firstOpen(p);
      return (
        <>
          <p className="mv-clock" aria-live="off">
            {clock}
          </p>
          {first && (
            <p className="mv-why">
              <span>
                Comes after{' '}
                <button
                  type="button"
                  className="mv-why-link"
                  onClick={() =>
                    where === 'zen' ? enterZen(p, first) : goStop(p, p.leaves.indexOf(first))
                  }
                >
                  {first.step.title}
                </button>
                .
              </span>
            </p>
          )}
        </>
      );
    }
    return (
      <>
        <p className="mv-clock" data-live={timing} aria-live="off">
          {clock}
          {timing && (
            <span className="mv-clock-line" aria-hidden>
              <span
                style={{
                  transform: `scaleX(${totalSeconds ? Math.min(1, elapsed / totalSeconds) : 0})`,
                }}
              />
            </span>
          )}
        </p>
        <div className="mv-act">
          {timing ? (
            <button type="button" className="btn btn-secondary" onClick={() => toggleTimer(p, l)}>
              {session?.running ? (
                <Pause className="h-4 w-4" aria-hidden />
              ) : finished ? (
                <RotateCcw className="h-4 w-4" aria-hidden />
              ) : (
                <Play className="h-4 w-4" aria-hidden />
              )}
              {session?.running ? 'Pause' : finished ? 'Again' : 'Resume'}
            </button>
          ) : where === 'track' ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                start(l);
                enterZen(p, l);
              }}
            >
              <Play className="h-4 w-4" aria-hidden />
              Start
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={() => start(l)}>
              <Play className="h-4 w-4" aria-hidden />
              Start timer
            </button>
          )}
          {/* Start leads until the clock runs; then finishing is the move. */}
          <button
            type="button"
            className={`btn ${timing ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => complete(p, l)}
          >
            <Check className="h-4 w-4" aria-hidden />
            Done
          </button>
          {where === 'track' && timing && (
            <button type="button" className="btn btn-ghost" onClick={() => enterZen(p, l)}>
              <Maximize2 className="h-4 w-4" aria-hidden />
              Zen
            </button>
          )}
        </div>
        {other && (
          <p className="mv-aside">
            A timer is running on “{clip(other.title, 36)}”. Starting here stops it.
          </p>
        )}
      </>
    );
  };

  /**
   * Zen: one task, lifted off the track, with nothing around it but the
   * help rail. Done brings on the next task of the phase in its place.
   */
  const renderFocus = (p: Part, l: Leaf) => {
    const single = !p.task.subtasks?.length;
    const titleKey = `mv-${single ? `${l.step.id}-own` : l.step.id}`;
    return (
      <section className="mv-focus" aria-labelledby="mv-title">
        <h1 id="mv-title" className="mv-focus-title" data-done={l.state === 'done'}>
          <motion.span key={titleKey} layoutId={titleKey} transition={MORPH} className="mv-title-text">
            {l.step.title}
          </motion.span>
        </h1>
        <motion.div key={l.step.id} {...RISE} className="mv-focus-body">
          <p className="mv-meta mv-meta-dots">
            {!single && (
              <span>
                Task {l.at + 1} of {l.of}
              </span>
            )}
            <span>{formatDuration(l.step.estimatedMinutes)}</span>
            <span>{l.step.energyLevel} energy</span>
            <button
              type="button"
              className="btn-icon mv-edit"
              onClick={() => onEditTask(l.step)}
              title={`Edit ${l.step.title}`}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden />
              <span className="sr-only">Edit {l.step.title}</span>
            </button>
          </p>
          {renderWork(p, l, 'zen')}
        </motion.div>
        <p className="mv-keys mv-focus-keys" aria-hidden>
          <span><kbd className="kbd">Space</kbd> timer</span>
          <span><kbd className="kbd">⌘</kbd><kbd className="kbd">↵</kbd> done</span>
          <span><kbd className="kbd">←</kbd><kbd className="kbd">→</kbd> tasks</span>
          <span><kbd className="kbd">/</kbd> ask</span>
          <span><kbd className="kbd">Esc</kbd> back to the track</span>
        </p>
      </section>
    );
  };

  /** One task on the track. Only the centre card carries controls. */
  const renderTaskCard = (p: Part, l: Leaf, centre: boolean) => {
    const single = !p.task.subtasks?.length;
    const ticking = canTick(p, l);
    const titleKey = `mv-${single ? `${l.step.id}-own` : l.step.id}`;
    const status =
      l.state === 'done'
        ? 'Done'
        : l.state === 'locked'
          ? 'Locked'
          : ticking
            ? 'Up now'
            : formatDuration(l.step.estimatedMinutes);

    return (
      <article className="mv-card" data-state={l.state}>
        <h2 className="mv-card-title" id={centre ? 'mv-title' : undefined}>
          {l.state === 'done' && !centre && <Check className="mv-card-check" aria-hidden />}
          {/* The centre title is the one that carries in from the phase's
              list; the receding ones are plain text. */}
          {centre ? (
            <button
              type="button"
              className="mv-card-open"
              onClick={() => enterZen(p, l)}
              title="Open in zen"
            >
              <motion.span key={titleKey} layoutId={titleKey} transition={MORPH} className="mv-title-text">
                {l.step.title}
              </motion.span>
            </button>
          ) : (
            <span className="mv-title-text">{l.step.title}</span>
          )}
        </h2>

        <div className="mv-fold" data-open={centre} inert={!centre}>
          <div>
            <p className="mv-meta mv-meta-dots mv-card-meta">
              {!single && (
                <span>
                  Task {l.at + 1} of {l.of}
                </span>
              )}
              <span>{formatDuration(l.step.estimatedMinutes)}</span>
              <span>{l.step.energyLevel} energy</span>
              <button
                type="button"
                className="btn-icon mv-edit"
                onClick={() => onEditTask(l.step)}
                title={`Edit ${l.step.title}`}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden />
                <span className="sr-only">Edit {l.step.title}</span>
              </button>
            </p>

            {renderWork(p, l, 'track')}
          </div>
        </div>

        <div className="mv-fold" data-open={!centre} aria-hidden>
          <div>
            <p className="mv-card-status">{status}</p>
          </div>
        </div>
      </article>
    );
  };

  /** The stop past a phase's last task: where the phase hands on. */
  const renderEndCard = (p: Part, centre: boolean) => {
    const phaseDone = p.leaves.every((x) => x.state === 'done');
    const left = p.leaves.filter((x) => x.state !== 'done').length;
    const nextPart = parts.find((x) => x !== p && x.state === 'open');
    const nextPartLeaf = nextPart ? firstOpen(nextPart) : undefined;
    const now = firstOpen(p);
    return (
      <article className="mv-card mv-card-end" data-state={phaseDone ? 'done' : 'open'}>
        <h2 className="mv-card-title" id={centre ? 'mv-title' : undefined}>
          <span className="mv-title-text">
            {phaseDone ? (allDone ? 'Milestone done.' : 'Phase done.') : 'End of this phase.'}
          </span>
        </h2>
        <div className="mv-fold" data-open={centre} inert={!centre}>
          <div>
            {phaseDone ? (
              <div className="mv-act">
                {nextPart && nextPartLeaf ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => openLeaf(nextPart, nextPartLeaf)}
                  >
                    Next: {clip(nextPartLeaf.step.title, 34)}
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </button>
                ) : (
                  downstream.map((d) => (
                    <button
                      key={d.milestone.id}
                      type="button"
                      className="btn btn-primary"
                      onClick={() => onOpenMilestone(d.milestone.id)}
                    >
                      {d.milestone.title}
                      <ArrowRight className="h-4 w-4" aria-hidden />
                    </button>
                  ))
                )}
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => onNavigate({ part: null, leaf: null })}
                >
                  All phases
                </button>
              </div>
            ) : (
              <>
                <p className="mv-meta mv-card-meta">
                  {counted(left, TASK)} to go in {clip(p.task.title, 40)}.
                </p>
                {now && (
                  <div className="mv-act">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => goStop(p, p.leaves.indexOf(now))}
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden />
                      Back to {clip(now.step.title, 28)}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
        <div className="mv-fold" data-open={!centre} aria-hidden>
          <div>
            <p className="mv-card-status">{phaseDone ? 'Phase done' : 'End'}</p>
          </div>
        </div>
      </article>
    );
  };

  /**
   * The Sunsama view: the phase's tasks on one horizontal track, the one you
   * picked centred and the road either side of it. Done slides the whole
   * track one stop; Start, or the task itself, lifts it out into zen.
   */
  const renderTrack = (p: Part) => {
    const END = p.leaves.length;
    const first = firstOpen(p);
    const nowIndex = first ? p.leaves.indexOf(first) : END;
    /* On a desktop the centre card gives way so the near pair always fits
       whole beside it at no less than a third of its size — a neighbour or a
       station cut off at the edge reads as a fault. A phone is too narrow for
       that at any size, and shows slivers instead. */
    const card = Math.round(
      Math.max(
        260,
        trackW >= 768
          ? Math.min(520, (trackW / 2 - GAP - 20) / (0.5 + 0.36))
          : Math.min(520, trackW - 48)
      )
    );
    const scales = scalesFor(card, trackW);
    /* Where a stop's station sits — the card's left edge — and where its card
       ends, in px from the track's left. The rule runs from the first station
       to the end card's far edge; the ink from the first station to the next
       open task. Both are clamped to what is on screen. */
    const scaleAt = (i: number) => scales[Math.min(Math.abs(i - cursor), scales.length - 1)];
    const centreOf = (i: number) => trackW / 2 + offsetX(i - cursor, card, trackW, scales);
    const stationAt = (i: number) => centreOf(i) - (card * scaleAt(i)) / 2;
    const clampX = (x: number) => Math.max(0, Math.min(trackW, x));
    const ruleFrom = clampX(stationAt(0));
    const ruleTo = clampX(centreOf(END) + (card * scaleAt(END)) / 2);
    const inkTo = clampX(stationAt(nowIndex));
    const span = (from: number, to: number) =>
      trackW
        ? `translateX(${from}px) scaleX(${Math.max(0, to - from) / trackW})`
        : 'scaleX(0)';
    const slots: number[] = [];
    for (let i = Math.max(0, cursor - REACH); i <= Math.min(END, cursor + REACH); i++) slots.push(i);

    return (
      <section className="mv-trackview" aria-labelledby="mv-title">
        <div className="mv-track" ref={trackRef}>
          <span className="mv-track-rule" aria-hidden style={{ transform: span(ruleFrom, ruleTo) }} />
          <span className="mv-track-ink" aria-hidden style={{ transform: span(ruleFrom, inkTo) }} />
          <ol className="mv-track-row" aria-label={`Tasks in ${p.task.title}`}>
            {trackW > 0 &&
              slots.map((index) => {
                const d = index - cursor;
                const n = Math.abs(d);
                const centre = d === 0;
                const scale = scales[Math.min(n, scales.length - 1)];
                const x = offsetX(d, card, trackW, scales);
                const l = p.leaves[index];
                return (
                  <li
                    key={l ? l.step.id : END_ID}
                    className="mv-slot"
                    data-d={Math.min(n, REACH)}
                    aria-current={centre ? 'step' : undefined}
                    aria-hidden={centre ? undefined : true}
                    style={
                      {
                        width: card,
                        transform: `translate(calc(-50% + ${x}px), -50%) scale(${scale})`,
                        zIndex: 10 - n,
                        '--scale': scale,
                      } as React.CSSProperties
                    }
                  >
                    {/* The station where the rule arrives at this stop, held at
                        one size whatever the card's scale. */}
                    <span
                      className="mv-slot-station"
                      aria-hidden
                      data-state={l ? l.state : p.leaves.every((x) => x.state === 'done') ? 'done' : 'end'}
                      data-now={index === nowIndex}
                    />
                    {l ? renderTaskCard(p, l, centre) : renderEndCard(p, centre)}
                    {!centre && (
                      <button
                        type="button"
                        className="mv-slot-hit"
                        tabIndex={-1}
                        onClick={() => goStop(p, index)}
                        aria-label={l ? `Go to ${l.step.title}` : 'Go to the end of this phase'}
                      />
                    )}
                  </li>
                );
              })}
          </ol>
        </div>

        <p className="sr-only" aria-live="polite">
          {cursor < END
            ? `${p.leaves[cursor].step.title}. Task ${cursor + 1} of ${END}.`
            : 'End of this phase.'}
        </p>

        <p className="mv-keys" aria-hidden>
          <span><kbd className="kbd">←</kbd><kbd className="kbd">→</kbd> move</span>
          <span><kbd className="kbd">Space</kbd> timer</span>
          <span><kbd className="kbd">⌘</kbd><kbd className="kbd">↵</kbd> done</span>
          <span><kbd className="kbd">/</kbd> ask</span>
          <span><kbd className="kbd">Esc</kbd> back</span>
        </p>
      </section>
    );
  };

  /* ---- the rail: resources, then the agent ---- */

  const resources = subject?.resources ?? [];
  const busyHere = agent.busy && subject && agent.busy.taskId === subject.id ? agent.busy.mode : null;
  const busyTask = agent.busy
    ? goal.milestones.flatMap((m) => m.tasks).find((t) => t.id === agent.busy?.taskId)
    : undefined;

  const rail = (
    <aside className="mv-rail" aria-label="Help with this phase">
      {subject ? (
        <>
          <section ref={readRef} className="mv-rail-read" aria-labelledby="mv-read-head">
            <h2 id="mv-read-head" className="mv-rail-head">
              Resources
              {resources.length > 0 && <span className="mv-count">{resources.length}</span>}
            </h2>
            <p className="mv-rail-for" title={subject.title}>
              For {subject.title}
            </p>
            {resources.length > 0 ? (
              <ResourceList resources={resources} onRemove={(id) => void agent.removeResource(id)} />
            ) : busyHere === 'research' ? (
              <p className="mv-rail-empty">Searching the web. What it finds lands here.</p>
            ) : (
              <div className="mv-rail-empty">
                <p>Nothing saved for this phase yet.</p>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={Boolean(agent.busy)}
                  onClick={() => void agent.send(subject.id, 'research', SUGGESTIONS.research[0])}
                >
                  <Globe className="h-3.5 w-3.5" aria-hidden />
                  Find docs and videos
                </button>
              </div>
            )}
          </section>

          <section className="mv-rail-agent" aria-labelledby="mv-agent-head">
            <h2 id="mv-agent-head" className="mv-rail-head">
              Agent
            </h2>
            <PhaseAgent
              key={`${subject.id}-${subject.isCompleted}`}
              subject={subject}
              turns={agent.threadFor(subject.id)}
              busy={busyHere}
              error={agent.errorFor(subject.id)}
              onSend={(mode, text) => void agent.send(subject.id, mode, text)}
              onRetry={agent.hasAsked(subject.id) ? () => agent.retry(subject.id) : undefined}
              waiting={
                agent.busy && !busyHere
                  ? `The agent is busy with “${clip(busyTask?.title ?? 'another phase', 32)}”. Ask here when it’s done.`
                  : null
              }
              fieldRef={fieldRef}
            />
          </section>
        </>
      ) : (
        <p className="mv-rail-empty mv-rail-none">
          {parts.length ? 'Every phase here is done.' : 'Add a phase and its help appears here.'}
        </p>
      )}
    </aside>
  );

  return (
    <MotionRoot>
      <div
        ref={rootRef}
        className="mv"
        data-level={level}
        role="dialog"
        aria-modal="true"
        aria-labelledby="mv-title"
        tabIndex={-1}
      >
        <LayoutGroup id="mv">
          <div className="mv-main">
            <div className="mv-top">
              {crumbs}
              {/* Below the desktop the rail follows the work, so it gets a way
                  in from the top: help one tap away rather than a screen down. */}
              {subject && (
                <div className="mv-jump">
                  <button
                    type="button"
                    className="mv-jump-btn"
                    onClick={() => readRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  >
                    Resources
                    {resources.length > 0 && <span className="mv-count">{resources.length}</span>}
                  </button>
                  <button
                    type="button"
                    className="mv-jump-btn"
                    onClick={() => fieldRef.current?.focus()}
                  >
                    Agent
                  </button>
                </div>
              )}
              <div className="mv-menu-wrap">
                <button
                  type="button"
                  className="btn-icon"
                  aria-haspopup="menu"
                  aria-expanded={menu !== null}
                  onClick={() => setMenu(menu ? null : 'open')}
                  title="Milestone options"
                >
                  <Ellipsis className="h-4 w-4" aria-hidden />
                  <span className="sr-only">Milestone options</span>
                </button>
                {menu && (
                  <>
                    <button
                      type="button"
                      className="mv-menu-scrim"
                      aria-label="Close menu"
                      tabIndex={-1}
                      onClick={() => setMenu(null)}
                    />
                    <div className="mv-menu" role="menu" aria-label={milestone.title}>
                      {menu === 'add' ? (
                        <form
                          className="mv-menu-form"
                          onSubmit={(event) => {
                            event.preventDefault();
                            void addPhase(newPhase);
                          }}
                        >
                          <input
                            className="mv-field"
                            value={newPhase}
                            autoFocus
                            onChange={(event) => setNewPhase(event.target.value)}
                            placeholder="What does this phase cover?"
                            aria-label="New phase"
                          />
                          <button type="submit" className="btn btn-primary btn-sm" disabled={!newPhase.trim()}>
                            Add
                          </button>
                        </form>
                      ) : menu === 'delete' ? (
                        <div className="mv-confirm" role="alertdialog" aria-label="Delete milestone">
                          <p>
                            Delete <strong>{milestone.title}</strong>
                            {milestone.tasks.length ? ` and its ${counted(milestone.tasks.length, PHASE)}` : ''}?
                            This can’t be undone.
                          </p>
                          <div className="mv-confirm-row">
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMenu('open')}>
                              Keep it
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm mv-danger"
                              autoFocus
                              onClick={() => {
                                setMenu(null);
                                onClose();
                                onDeleteMilestone(milestone.id);
                              }}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            role="menuitem"
                            className="mv-menu-item"
                            autoFocus
                            onClick={() => {
                              setMenu(null);
                              onNavigate({ part: null, leaf: null });
                              setDraft(milestone.title);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden />
                            Rename milestone
                          </button>
                          <button type="button" role="menuitem" className="mv-menu-item" onClick={() => setMenu('add')}>
                            <Plus className="h-3.5 w-3.5" aria-hidden />
                            Add a phase
                          </button>
                          {part && (
                            <>
                              <span className="mv-menu-sep" aria-hidden />
                              <button
                                type="button"
                                role="menuitem"
                                className="mv-menu-item"
                                onClick={() => {
                                  setMenu(null);
                                  onEditTask(part.task);
                                }}
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden />
                                <span className="truncate">Edit “{clip(part.task.title, 28)}”</span>
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                className="mv-menu-item"
                                onClick={() => void deletePhase(part.task)}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden />
                                <span className="truncate">Delete “{clip(part.task.title, 28)}”</span>
                              </button>
                            </>
                          )}
                          <span className="mv-menu-sep" aria-hidden />
                          <button
                            type="button"
                            role="menuitem"
                            className="mv-menu-item mv-menu-danger"
                            onClick={() => setMenu('delete')}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden />
                            Delete milestone
                          </button>
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="mv-stage">
              {level === 'zen' && part && leaf
                ? renderFocus(part, leaf)
                : level === 'track' && part
                ? renderTrack(part)
                : renderMilestone()}
            </div>
          </div>
        </LayoutGroup>

        {rail}

        {notice && (
          <div className="mv-notice" role="status">
            <p>{notice.message}</p>
            {notice.undo && (
              <button
                type="button"
                onClick={() => {
                  notice.undo?.();
                  setNotice(null);
                }}
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>
    </MotionRoot>
  );
};
