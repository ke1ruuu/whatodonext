'use client';

import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Lock,
  Plus,
  Sparkles,
} from 'lucide-react';
import type { Goal, TaskItem } from '@/types';
import { GraphNode, GraphPhase, WorkflowGraph, joinTitles } from '@/lib/workflowGraph';
import { WorkingFace } from './WorkingFace';
import { counted, formatNumber } from '@/lib/intl';

/**
 * Which step in an ordered checklist may change state next.
 *
 * A breakdown is a sequence — warm up, do the work, check it — so its boxes are
 * a stack, not a set. You may tick the first unfinished step and untick the last
 * finished one; nothing else moves. That keeps the list from developing holes,
 * and it keeps "where was I" answerable by looking rather than remembering.
 *
 * Untick stays available on purpose. Gating forward is the rule the sequence
 * earns; gating backward would only trap a misclick.
 */
function stepGate(steps: { id: string; isCompleted: boolean }[]) {
  const nextToDo = steps.find((s) => !s.isCompleted)?.id ?? null;
  const lastDone = [...steps].reverse().find((s) => s.isCompleted)?.id ?? null;
  return (id: string) => id === nextToDo || id === lastDone;
}

/** A line of feedback, and optionally the way to take back what caused it. */
export interface Notice {
  id: string;
  message: string;
  undo?: () => void;
}

/**
 * Minutes, said the way a person would say them.
 *
 * A phase can legitimately hold several days of work, and "1470 min" in a
 * status bar is both unreadable and quietly discouraging. Past ninety minutes
 * this switches to hours, and the group separator keeps four figures legible in
 * the cases that still reach them.
 */
function duration(minutes: number): { value: string; unit: string } {
  if (minutes < 90) return { value: formatNumber(minutes), unit: 'm' };
  const hours = minutes / 60;
  return {
    value: formatNumber(hours, { maximumFractionDigits: hours < 10 ? 1 : 0 }),
    unit: 'h',
  };
}

export interface PhaseViewProps {
  graph: WorkflowGraph;
  phase: GraphPhase;
  index: number;
  goal: Goal | null;
  notice: Notice | null;
  onBack: () => void;
  onOpenPhase: (phaseId: string) => void;
  onToggle: (taskId: string) => void;
  onBreakDown: (task: TaskItem) => void;
  onEditTask: (task: TaskItem) => void;
  onOpenFocus: (task: TaskItem) => void;
  onDefer: (taskId: string) => void;
  onDelete: (taskId: string) => void;
  onReorder: (ids: string[]) => void;
  onAdd: (title: string) => void;
  /**
   * The agent column. A slot rather than props for the agent itself, so this
   * component stays the phase's layout and the fixture harness can mount it
   * without a live agent behind it.
   */
  agent?: React.ReactNode;
  /** Point the agent column at one action. Absent when there is no agent. */
  onAsk?: (taskId: string) => void;
  /** Which action the column is on, so the left can mark the matching row. */
  askingId?: string | null;
  /** Dismiss the toast early — taking the undo also takes the notice away. */
  onDismissNotice?: () => void;
}

/**
 * The phase, rendered.
 *
 * One column, and the action leads it.
 *
 * This used to be a two-column page: the work on the left, an agent panel on
 * the right. It read as two documents sharing a top edge — different heights,
 * different surfaces, no shared rhythm — and it buried the one thing the
 * product exists to answer. Between the page title and the action you were
 * meant to start sat a five-fact metadata block; the action itself was the
 * third heading you met.
 *
 * That inverted the product. This app's whole claim is that it picks the next
 * action so you do not have to, and a layout that opens with position,
 * progress, minutes-remaining and two dependency lists is a layout arguing the
 * opposite. So the order here is: the action, at full measure and alone; then
 * the agent, attached to it; then everything else, below, as reference.
 *
 * Context did not disappear — it moved into a bar that stays with you while
 * you scroll, which is more useful than a block you read once and scroll past.
 *
 * Split from the route so the layout can be mounted against fixture data as
 * well as a live session — a page whose only way to be seen is a signed-in
 * database round trip is a page nobody checks before shipping.
 */
export const PhaseView: React.FC<PhaseViewProps> = ({
  graph,
  phase,
  index,
  goal,
  notice,
  onBack,
  onOpenPhase,
  onToggle,
  onBreakDown,
  onEditTask,
  onOpenFocus,
  onDefer,
  onDelete,
  onReorder,
  onAdd,
  agent,
  onAsk,
  askingId = null,
  onDismissNotice,
}) => {
  const [showDone, setShowDone] = useState(false);
  const [adding, setAdding] = useState('');
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const addRef = useRef<HTMLInputElement>(null);

  const nudge = (ids: string[], taskId: string, delta: number) => {
    const from = ids.indexOf(taskId);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= ids.length) return;
    const next = [...ids];
    next.splice(to, 0, next.splice(from, 1)[0]);
    onReorder(next);
  };

  const previous = index > 0 ? graph.phases[index - 1] : null;
  const next = index < graph.phases.length - 1 ? graph.phases[index + 1] : null;

  const current = phase.nodes.find((n) => n.state === 'current') ?? null;
  const upNext = phase.nodes.filter(
    (n) => n.state !== 'done' && n.task.id !== current?.task.id
  );
  const done = phase.nodes.filter((n) => n.state === 'done');
  const openIds = phase.nodes.filter((n) => n.state !== 'done').map((n) => n.task.id);
  const minutesLeft = phase.nodes
    .filter((n) => n.state !== 'done')
    .reduce((sum, n) => sum + n.task.estimatedMinutes, 0);

  const upstream = phase.gate?.upstream ?? [];
  const upstreamNames = upstream.map((u) => u.title);
  const downstream = graph.dependencies
    .filter((d) => d.fromId === phase.milestone.id)
    .map((d) => ({
      milestone: graph.phases.find((p) => p.milestone.id === d.toId)?.milestone,
      generated: Boolean(d.generated),
    }))
    .filter((d): d is { milestone: NonNullable<typeof d.milestone>; generated: boolean } =>
      Boolean(d.milestone)
    );

  const ratio = phase.totalCount ? phase.doneCount / phase.totalCount : 0;
  const left = duration(minutesLeft);
  /* One action at a time is the product's whole claim, so the list enforces it:
     while something is promoted, the rest of the phase is read-only. "Not now"
     on the promoted action is the way past it, and the banner says so. */
  const heldBack = Boolean(current);
  const heroSteps = current?.task.subtasks ?? [];
  const heroGate = stepGate(heroSteps);

  /** One row in the up-next list. Draggable by pointer, nudgeable by key. */
  const row = (node: GraphNode) => {
    const gated = node.state === 'locked';
    const steps = node.task.subtasks ?? [];
    const at = openIds.indexOf(node.task.id);
    const asking = askingId === node.task.id;
    // Blocked by an upstream phase, or simply not your turn yet. The row is
    // read-only either way; only the sentence under it differs.
    const locked = gated || heldBack;
    const gateStep = stepGate(steps);

    return (
      <li
        key={node.task.id}
        className="pp-row"
        data-state={node.state}
        data-asking={asking ? 'true' : 'false'}
        data-drag={dragId === node.task.id ? 'true' : 'false'}
        data-over={overId === node.task.id && dragId !== node.task.id ? 'true' : 'false'}
        draggable={!locked}
        onDragStart={(e) => {
          setDragId(node.task.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => {
          setDragId(null);
          setOverId(null);
        }}
        onDragOver={(e) => {
          if (!dragId || dragId === node.task.id) return;
          e.preventDefault();
          setOverId(node.task.id);
        }}
        onDrop={(e) => {
          e.preventDefault();
          const moved = dragId;
          setDragId(null);
          setOverId(null);
          if (!moved || moved === node.task.id) return;
          const ids = [...openIds];
          const from = ids.indexOf(moved);
          const to = ids.indexOf(node.task.id);
          if (from < 0 || to < 0) return;
          ids.splice(to, 0, ids.splice(from, 1)[0]);
          onReorder(ids);
        }}
      >
        <div className="pp-row-main">
          <button
            type="button"
            className="pp-row-hit"
            disabled={locked}
            onClick={() => onToggle(node.task.id)}
            aria-pressed={false}
            title={
              gated
                ? undefined
                : heldBack
                  ? `Finish "${current?.task.title}" first, or set it aside with "Not now".`
                  : undefined
            }
          >
            <span className="pp-check" aria-hidden />
            <span className="pp-row-body">
              <span className="pp-row-title">{node.task.title}</span>
              <span className="pp-row-meta">
                <span>{node.task.estimatedMinutes} min</span>
                <span>{node.task.energyLevel} energy</span>
                {(node.task.resources?.length ?? 0) > 0 && (
                  <span>
                    {counted(node.task.resources!.length, {
                      one: 'link',
                      other: 'links',
                    })}
                  </span>
                )}
                {/* Only when this one action is blocked inside an otherwise
                    open phase. When the whole phase is gated the banner above
                    has already said so, and repeating it per row is four
                    copies of one fact. */}
                {gated && phase.state !== 'locked' && upstreamNames.length > 0 && (
                  <span>waiting on {joinTitles(upstreamNames)}</span>
                )}
              </span>
            </span>
          </button>

          {/* A pointer drags; a keyboard needs these. Same meaning, same place,
              so neither input is the second-class one. */}
          {!locked && (
            <span className="pp-row-move">
              {onAsk && (
                <button
                  type="button"
                  className="pp-row-ask"
                  onClick={() => onAsk(node.task.id)}
                  title="Ask the agent about this"
                  aria-pressed={asking}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden />
                  <span className="sr-only">Ask the agent about {node.task.title}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => nudge(openIds, node.task.id, -1)}
                disabled={at <= 0}
                title="Move up"
              >
                <ChevronUp className="h-3.5 w-3.5" aria-hidden />
                <span className="sr-only">Move {node.task.title} up</span>
              </button>
              <button
                type="button"
                onClick={() => nudge(openIds, node.task.id, 1)}
                disabled={at < 0 || at >= openIds.length - 1}
                title="Move down"
              >
                <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                <span className="sr-only">Move {node.task.title} down</span>
              </button>
            </span>
          )}
        </div>

        {steps.length > 0 && (
          <ul className="pp-row-steps">
            {steps.map((sub) => (
              <li key={sub.id} data-done={sub.isCompleted ? 'true' : 'false'}>
                <button
                  type="button"
                  disabled={locked || !gateStep(sub.id)}
                  onClick={() => onToggle(sub.id)}
                >
                  <span className="pp-check pp-check-sm" aria-hidden>
                    {sub.isCompleted && <Check className="h-2.5 w-2.5" />}
                  </span>
                  {sub.title}
                </button>
              </li>
            ))}
          </ul>
        )}


      </li>
    );
  };

  return (
    <main className="pp">
      {/* Context, kept rather than read once. It stays at the top of the
          viewport so where-am-I is always a glance away and never a block you
          scroll past to reach your work. */}
      <header className="pp-bar">
        <div className="pp-bar-in">
          <nav className="pp-crumbs" aria-label="Breadcrumb">
            <button type="button" className="pp-back" onClick={() => onBack()}>
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              {goal?.title ?? 'Roadmap'}
            </button>
            <span className="pp-crumb-sep" aria-hidden>
              /
            </span>
            <h1 className="pp-here">{phase.milestone.title}</h1>
          </nav>

          <dl className="pp-stat">
            <div>
              <dt>Phase</dt>
              <dd>
                <span className="pp-num">{index + 1}</span>
                <span className="pp-dim">/{graph.phases.length}</span>
              </dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd>
                <span className="pp-num">{phase.doneCount}</span>
                <span className="pp-dim">/{phase.totalCount}</span>
              </dd>
            </div>
            {minutesLeft > 0 && (
              <div>
                <dt>Left</dt>
                <dd>
                  <span className="pp-num">{left.value}</span>
                  <span className="pp-dim">{left.unit}</span>
                </dd>
              </div>
            )}
          </dl>
        </div>

        {/* Progress as the bar's own edge. The figures above say it exactly;
            this says it pre-attentively, in the place a progress line already
            belongs — the boundary between chrome and work. */}
        <div
          className="pp-rule"
          role="progressbar"
          aria-valuenow={phase.doneCount}
          aria-valuemin={0}
          aria-valuemax={phase.totalCount}
          aria-label={`${phase.doneCount} of ${phase.totalCount} actions done`}
        >
          <span style={{ transform: `scaleX(${ratio})` }} />
        </div>
      </header>

      <div className="pp-body" data-split={agent ? 'true' : 'false'}>
        <div className="pp-work">
        {phase.state === 'locked' && upstreamNames.length > 0 && (
          <p className="pp-locked">
            <Lock className="h-4 w-4 shrink-0" aria-hidden />
            <span>
              Nothing here can start yet. <strong>{joinTitles(upstreamNames)}</strong> has{' '}
              {counted(phase.gate?.remaining ?? 0, { one: 'action', other: 'actions' })}{' '}
              left.
            </span>
          </p>
        )}

        {/* The subject of the page. Alone, at full measure, first. */}
        {current && (
          <section className="pp-hero">
            <WorkingFace
              node={current}
              onCompleteTask={onToggle}
              onBreakDownTask={onBreakDown}
              onEditTask={onEditTask}
              onOpenFocus={onOpenFocus}
              onDeferTask={(id) => onDefer(id)}
              onDeleteTask={onDelete}
              onAsk={onAsk}
              asking={askingId === current.task.id}
              stepEnabled={heroGate}
              canDefer={openIds.length > 1}
            />
          </section>
        )}

        {phase.nodes.length > 0 && !current && phase.state === 'done' && (
          <p className="pp-cleared">
            Every action in this phase is done.
            {next && ` ${next.milestone.title} is open.`}
          </p>
        )}

        {/* Nothing in the phase at all. The old layout said "Nothing in it yet"
            in a metadata cell, which named the state and offered no way out of
            it; the agent can fill this phase, and that is the thing worth
            saying to someone looking at an empty one. */}
        {phase.nodes.length === 0 && (
          <section className="pp-empty">
            <h2 className="pp-empty-head">Nothing in this phase yet.</h2>
            <p className="pp-empty-text">
              Add the first action below, or describe what this phase has to
              produce and let the agent break it into steps.
            </p>
          </section>
        )}

        {/* Everything past here is reference: what comes after the thing you
            are on. It is quieter, denser, and deliberately below the fold. */}
        <div className="pp-ref">
          {upNext.length > 0 && (
            <section className="pp-band">
              <h2 className="pp-band-head">
                {current ? 'Then' : 'To do'}
                <span className="pp-band-count">{upNext.length}</span>
              </h2>
              {/* Said once, above the list, rather than on every row. A rule
                  that repeats itself four times reads as four rules. */}
              {heldBack && (
                <p className="pp-band-note">
                  These wait until the action above is done. Not the one you want
                  right now? Set it aside with <strong>Not now</strong>.
                </p>
              )}
              <ul className="pp-rows">{upNext.map(row)}</ul>
            </section>
          )}

          {/* Adding belongs to the list, not to a button that opens something. */}
          <form
            className="pp-add"
            onSubmit={(e) => {
              e.preventDefault();
              const t = adding.trim();
              if (!t) return;
              onAdd(t);
              setAdding('');
              addRef.current?.focus();
            }}
          >
            <Plus className="h-4 w-4" aria-hidden />
            <input
              ref={addRef}
              value={adding}
              onChange={(e) => setAdding(e.target.value)}
              placeholder={phase.nodes.length ? 'Add an action' : 'Add the first action'}
              aria-label="Add an action to this phase"
            />
            {adding.trim() && (
              <button type="submit" className="btn btn-secondary btn-sm">
                Add
              </button>
            )}
          </form>

          {done.length > 0 && (
            <section className="pp-band">
              <button
                type="button"
                className="pp-band-head pp-band-toggle"
                onClick={() => setShowDone((v) => !v)}
                aria-expanded={showDone}
              >
                Done
                <span className="pp-band-count">{done.length}</span>
                <ChevronDown
                  className="pp-band-chev h-3.5 w-3.5"
                  data-open={showDone ? 'true' : 'false'}
                  aria-hidden
                />
              </button>
              {showDone && (
                <ul className="pp-rows pp-rows-done">
                  {done.map((node) => (
                    <li key={node.task.id} className="pp-row" data-state="done">
                      <div className="pp-row-main">
                        <button
                          type="button"
                          className="pp-row-hit"
                          onClick={() => onToggle(node.task.id)}
                          aria-pressed
                        >
                          <span className="pp-check" aria-hidden>
                            <Check className="h-3 w-3" />
                          </span>
                          <span className="pp-row-body">
                            <span className="pp-row-title">{node.task.title}</span>
                          </span>
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {/* Where this phase sits in the roadmap. Last, because it is the
              question you ask once you are done here, not on arrival. */}
          {(previous || next || downstream.length > 0) && (
            <footer className="pp-where">
              {previous && (
                <button
                  type="button"
                  className="pp-where-go"
                  onClick={() => onOpenPhase(previous.milestone.id)}
                >
                  <span className="pp-where-dir">Before</span>
                  <span className="pp-where-name">{previous.milestone.title}</span>
                </button>
              )}
              {next && (
                <button
                  type="button"
                  className="pp-where-go"
                  onClick={() => onOpenPhase(next.milestone.id)}
                >
                  <span className="pp-where-dir">After</span>
                  <span className="pp-where-name">{next.milestone.title}</span>
                </button>
              )}
              {downstream.length > 0 && (
                <div className="pp-where-unlocks">
                  <span className="pp-where-dir">Finishing this unlocks</span>
                  <span className="pp-where-links">
                    {downstream.map((d) => (
                      <span
                        key={d.milestone.id}
                        className="rc-link"
                        data-kind={d.generated ? 'core' : 'added'}
                      >
                        <span className="rc-link-dot" aria-hidden />
                        {d.milestone.title}
                      </span>
                    ))}
                  </span>
                </div>
              )}
            </footer>
          )}
        </div>
        </div>

        {agent}
      </div>

      {notice && (
        /* `alert` rather than `status` once it carries an undo: this is the
           only route back from a destructive act, and a polite live region can
           sit unread behind whatever else the screen reader is saying until
           the window has closed. */
        <div
          className="pp-notice"
          key={notice.id}
          role={notice.undo ? 'alert' : 'status'}
        >
          <p className="pp-notice-text">{notice.message}</p>
          {notice.undo && (
            <button
              type="button"
              className="pp-notice-undo"
              onClick={() => {
                notice.undo?.();
                onDismissNotice?.();
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
    </main>
  );
};
