'use client';

import React, { useEffect, useRef, useState } from 'react';
import { TaskConversation, type Turn } from './TaskConversation';
import {
  Check,
  Lock,
  Pencil,
  Sparkles,
  SquareArrowOutUpRight,
  Trash2,
  X,
} from 'lucide-react';
import type { TaskItem } from '@/types';
import { counted } from '@/lib/intl';
import {
  GraphNode,
  GraphPhase,
  WorkflowGraph,
  joinTitles,
} from '@/lib/workflowGraph';

interface PhaseLink {
  title: string;
  generated: boolean;
}

/**
 * A list of linked phases, each carrying its link's kind.
 *
 * The dot matches the wire's colour on the canvas, so the panel and the drawing
 * are saying the same thing two ways — and the title attribute says it in words
 * for anyone who cannot use the colour at all.
 */
function renderLinks(links: PhaseLink[]) {
  return links.map((link, i) => (
    <React.Fragment key={link.title}>
      {i > 0 && <span aria-hidden>, </span>}
      <span
        className="rc-link"
        data-kind={link.generated ? 'core' : 'added'}
        title={link.generated ? 'Part of the generated roadmap' : 'A link you added'}
      >
        <span className="rc-link-dot" aria-hidden />
        {link.title}
        <span className="sr-only">
          {link.generated ? ' (generated roadmap link)' : ' (link you added)'}
        </span>
      </span>
    </React.Fragment>
  ));
}

interface PhaseInspectorProps {
  phase: GraphPhase | null;
  graph: WorkflowGraph;
  onClose: () => void;
  onToggleTask: (taskId: string) => void;
  onEditTask: (task: TaskItem) => void;
  onOpenPhase: (phaseId: string) => void;
  onDeletePhase: (phaseId: string) => void;
  /** Commit a new title. Called on blur or Enter, never per keystroke. */
  onRenamePhase: (phaseId: string, title: string) => void;
  /** The canvas menu can ask the panel to open straight into the rename. */
  renaming?: boolean;
  onRenamingChange?: (renaming: boolean) => void;
  /** Deleting is confirmed in the footer, not in a browser dialog. */
  confirmingDelete?: boolean;
  onConfirmingDeleteChange?: (confirming: boolean) => void;

  /* ---- the agent conversation ---- */
  /** Which action is being detailed, if any. */
  detailTaskId?: string | null;
  onDetailTaskChange?: (taskId: string | null) => void;
  turns?: Turn[];
  detailBusy?: boolean;
  detailError?: string | null;
  onAskAgent?: (task: TaskItem, instruction: string) => void;
}

/**
 * The phase, opened.
 *
 * Clicking a node used to leave the canvas for a page, which meant losing the
 * map to read what was in one box. This is the panel that replaces that trip:
 * it floats over the right of the drawing, inset like the dock, and the canvas
 * keeps running underneath it.
 *
 * Deliberately not a dialog. It does not trap focus and it does not dim the
 * canvas, because the whole point is that you can select the next node with the
 * panel still open. The full page survives for a phase worth reading at length
 * — the header links out to it.
 */
export const PhaseInspector: React.FC<PhaseInspectorProps> = ({
  phase,
  graph,
  onClose,
  onToggleTask,
  onEditTask,
  onOpenPhase,
  onDeletePhase,
  onRenamePhase,
  renaming = false,
  onRenamingChange,
  confirmingDelete = false,
  onConfirmingDeleteChange,
  detailTaskId = null,
  onDetailTaskChange,
  turns = [],
  detailBusy = false,
  detailError = null,
  onAskAgent,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  /* Held in a ref so the focus-trap effect depends only on which phase is
     open. Callers pass an inline arrow, so depending on `onClose` directly
     re-ran the whole setup every render — re-focusing the sheet's first
     control on each pass and stealing focus from whatever you had just
     clicked. */
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  const phaseId = phase?.milestone.id;
  const title = phase?.milestone.title ?? '';

  /* The rename field is uncommitted text, so it lives in state — but it is
     seeded from the title rather than synced to it. Adjusting during render
     keyed on which phase is being renamed is React's own answer here; an
     effect that assigns the draft would render once with the previous phase's
     text still in the box. */
  const [draft, setDraft] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const editKey = renaming && phaseId ? phaseId : null;
  if (editing !== editKey) {
    setEditing(editKey);
    setDraft(null);
  }
  const value = draft ?? title;

  // A new phase starts at the top of its own list, not wherever the last one
  // was scrolled to.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [phaseId]);

  /* The sheet covers the canvas behind a scrim, so it is modal in fact and has
     to be modal in behaviour: focus moves in on open, Tab cycles inside, Esc
     closes, and focus returns to whatever opened it. Declaring `aria-modal`
     without this tells a screen-reader user the canvas is unreachable while
     Tab walks them straight into it. */
  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    const opener = document.activeElement as HTMLElement | null;

    const focusable = () =>
      Array.from(
        sheet.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);

    focusable()[0]?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // The rename field owns its own Escape — it reverts the draft.
        if ((event.target as HTMLElement)?.tagName === 'INPUT') return;
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    sheet.addEventListener('keydown', onKey);
    return () => {
      sheet.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, [phaseId]);

  /* Entering rename selects the whole title, so the common case — a generated
     placeholder being replaced wholesale — is one keystroke rather than a
     manual select-all. */
  useEffect(() => {
    if (!renaming) return;
    const raf = requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => cancelAnimationFrame(raf);
  }, [renaming, phaseId]);

  if (!phase) return null;

  const pct = phase.totalCount
    ? Math.round((phase.doneCount / phase.totalCount) * 100)
    : 0;
  const open = phase.nodes.filter((n) => n.state !== 'done');
  const minutes = open.reduce((sum, n) => sum + n.task.estimatedMinutes, 0);

  /* An empty or unchanged title is a no-op rather than an error: someone who
     opens the field and thinks better of it should not have to undo anything. */
  const commitRename = () => {
    const next = value.trim();
    if (next && next !== phase.milestone.title) {
      onRenamePhase(phase.milestone.id, next);
    }
  };

  /* Each link, with whether it is the agent's spine or one the user drew. The
     canvas says this in colour; a panel read aloud needs it in words. */
  const linksIn = (phase.gate?.upstream ?? []).map((m) => ({
    title: m.title,
    generated: graph.dependencies.some(
      (d) => d.fromId === m.id && d.toId === phase.milestone.id && d.generated
    ),
  }));

  const linksOut = graph.dependencies
    .filter((d) => d.fromId === phase.milestone.id)
    .map((d) => {
      const m = graph.phases.find((p) => p.milestone.id === d.toId)?.milestone;
      return m ? { title: m.title, generated: Boolean(d.generated) } : null;
    })
    .filter((l): l is { title: string; generated: boolean } => Boolean(l));

  const upstream = phase.gate?.upstream ?? [];

  const detailTask =
    phase.nodes.find((n) => n.task.id === detailTaskId)?.task ?? null;

  return (
    <div className="rc-sheet-layer" key={phase.milestone.id}>
      {/* The ground behind the sheet is blurred rather than merely dimmed, so
          the canvas stays legible as context without competing for attention.
          It is also the dismiss target. */}
      <button
        type="button"
        className="rc-sheet-scrim"
        aria-label="Close phase"
        onClick={onClose}
      />
      <aside
        ref={sheetRef}
        className="rc-inspect"
        role="dialog"
        aria-modal="true"
        aria-label={`Phase: ${phase.milestone.title}`}
      >
      <header className="rc-inspect-head">
        {/* The title leads. "Phase 3 of 6" sat above it as a kicker, and on a
            branching roadmap it was also wrong — two phases can be equally
            next. Where this phase sits is answered properly below, by name,
            in Waits on / Unlocks. */}
        <div className="rc-inspect-headings">
          {renaming ? (
            <input
              ref={inputRef}
              className="rc-inspect-rename"
              value={value}
              aria-label="Phase title"
              onChange={(event) => setDraft(event.target.value)}
              onBlur={() => {
                commitRename();
                onRenamingChange?.(false);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  commitRename();
                  onRenamingChange?.(false);
                }
                if (event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                  setDraft(null);
                  onRenamingChange?.(false);
                }
              }}
            />
          ) : (
            <h2 className="rc-inspect-title">
              {phase.milestone.title}
              <button
                type="button"
                className="rc-inspect-rename-btn"
                onClick={() => onRenamingChange?.(true)}
                title="Rename this phase"
              >
                <Pencil className="h-3 w-3" aria-hidden />
                <span className="sr-only">Rename phase</span>
              </button>
            </h2>
          )}
        </div>
        <button
          type="button"
          className="rc-inspect-x"
          onClick={onClose}
          title="Close (Esc)"
        >
          <X className="h-4 w-4" aria-hidden />
          <span className="sr-only">Close phase panel</span>
        </button>
      </header>

      <div className="rc-inspect-status">
        <span className="rc-inspect-chip" data-state={phase.state}>
          {phase.state === 'done' && <Check className="h-3 w-3" aria-hidden />}
          {phase.state === 'locked' && <Lock className="h-3 w-3" aria-hidden />}
          {phase.state === 'active'
            ? 'In progress'
            : phase.state === 'done'
              ? 'Complete'
              : 'Locked'}
        </span>
        {/* No meter on an empty phase: a 0/0 bar measures nothing. */}
        {phase.totalCount > 0 && (
          <>
            <span className="rc-inspect-meter" aria-hidden>
              <span className="rc-inspect-meter-fill" style={{ width: `${pct}%` }} />
            </span>
            <span className="rc-inspect-count">
              {phase.doneCount}/{phase.totalCount}
            </span>
          </>
        )}
      </div>

      {/* Two columns: what the phase contains on the left, the agent that
          changes it on the right. They are peers — reading the actions and
          asking for different ones are the two things this sheet is for — and
          stacking them made the conversation a footer you had to scroll past
          the whole task list to reach. */}
      <div className="rc-inspect-body">
      <div className="rc-inspect-scroll" ref={scrollRef}>
        {phase.milestone.description && (
          <p className="rc-inspect-lede">{phase.milestone.description}</p>
        )}

        {phase.state === 'locked' && upstream.length > 0 && (
          <p className="rc-inspect-locked">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>
              Waiting on <strong>{joinTitles(upstream.map((u) => u.title))}</strong> —{' '}
              {counted(phase.gate?.remaining ?? 0, { one: 'action', other: 'actions' })}{' '}
              left there.
            </span>
          </p>
        )}

        {/* The wires, in words. Someone reading this panel with a screen reader
            gets no help at all from an SVG curve. */}
        {(linksIn.length > 0 || linksOut.length > 0) && (
          <dl className="rc-inspect-wires">
            {linksIn.length > 0 && (
              <div>
                <dt>Waits on</dt>
                <dd>{renderLinks(linksIn)}</dd>
              </div>
            )}
            {linksOut.length > 0 && (
              <div>
                <dt>Unlocks</dt>
                <dd>{renderLinks(linksOut)}</dd>
              </div>
            )}
          </dl>
        )}

        {/* An empty phase gets no count line. "Every action here is done" is
            true of zero actions and reads as a lie next to "no actions yet". */}
        {phase.nodes.length > 0 && (
          <p className="rc-inspect-label">
            {open.length > 0
              ? `${counted(open.length, { one: 'action', other: 'actions' })} left · ${minutes} min`
              : 'Every action here is done'}
          </p>
        )}

        {phase.nodes.length === 0 ? (
          <p className="rc-inspect-empty">
            Nothing in this phase yet. Open it to add the first action.
          </p>
        ) : (
          <ul className="rc-inspect-tasks">
            {phase.nodes.map((node: GraphNode) => (
              <li key={node.task.id} className="rc-task" data-state={node.state}>
                <button
                  type="button"
                  className="rc-task-hit"
                  disabled={node.state === 'locked'}
                  onClick={() => onToggleTask(node.task.id)}
                  aria-pressed={node.state === 'done'}
                >
                  <span className="rc-task-check" aria-hidden>
                    {node.state === 'done' && <Check className="h-3 w-3" />}
                  </span>
                  <span className="rc-task-body">
                    <span className="rc-task-title">{node.task.title}</span>
                    <span className="rc-task-meta">
                      <span>{node.task.estimatedMinutes} min</span>
                      <span>{node.task.energyLevel} energy</span>
                      {node.state === 'current' && (
                        <span className="rc-task-now">Now</span>
                      )}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className="rc-task-detail"
                  data-on={detailTaskId === node.task.id ? 'true' : 'false'}
                  onClick={() =>
                    onDetailTaskChange?.(
                      detailTaskId === node.task.id ? null : node.task.id
                    )
                  }
                  title={`Detail ${node.task.title} with the agent`}
                >
                  <Sparkles className="h-3 w-3" aria-hidden />
                  <span className="sr-only">
                    Detail {node.task.title} with the agent
                  </span>
                </button>
                <button
                  type="button"
                  className="rc-task-edit"
                  onClick={() => onEditTask(node.task)}
                  title={`Edit ${node.task.title}`}
                >
                  <Pencil className="h-3 w-3" aria-hidden />
                  <span className="sr-only">Edit {node.task.title}</span>
                </button>

                {/* The steps the agent produced, under the action they belong
                    to. The canvas draws the same tree; this is the readable
                    version of it. */}
                {(node.task.subtasks?.length ?? 0) > 0 && (
                  <ul className="rc-steps">
                    {node.task.subtasks!.map((sub) => (
                      <li key={sub.id} className="rc-step" data-done={sub.isCompleted}>
                        <button
                          type="button"
                          className="rc-step-hit"
                          onClick={() => onToggleTask(sub.id)}
                          aria-pressed={sub.isCompleted}
                        >
                          <span className="rc-task-check" aria-hidden>
                            {sub.isCompleted && <Check className="h-3 w-3" />}
                          </span>
                          <span className="rc-step-title">{sub.title}</span>
                          <span className="rc-step-min">{sub.estimatedMinutes}m</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* The agent, in the sheet. Detailing an action is the one thing here
          that changes the plan rather than recording progress against it, so
          it gets its own column rather than a button in a row. */}
      {onAskAgent && (
        <TaskConversation
          task={detailTask}
          turns={turns}
          busy={detailBusy}
          error={detailError}
          onSend={(instruction) => {
            if (detailTask) onAskAgent(detailTask, instruction);
          }}
          onPickTask={() => {
            const first = phase.nodes.find((n) => n.state !== 'done')?.task
              ?? phase.nodes[0]?.task;
            if (first) onDetailTaskChange?.(first.id);
          }}
        />
      )}
      </div>

      {/* The confirmation is a row in the panel, not a browser dialog: it can
          say exactly what is about to be lost, in the product's own voice, and
          it does not seize the window to ask. */}
      {confirmingDelete ? (
        <footer className="rc-inspect-foot rc-inspect-foot-danger">
          <p className="rc-inspect-confirm">
            Delete this phase{' '}
            {phase.totalCount > 0 && (
              <>and its {counted(phase.totalCount, { one: 'action', other: 'actions' })}</>
            )}
            ? This cannot be undone.
          </p>
          <div className="rc-inspect-confirm-row">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onConfirmingDeleteChange?.(false)}
            >
              Keep it
            </button>
            <button
              type="button"
              className="btn btn-sm rc-inspect-del-go"
              onClick={() => onDeletePhase(phase.milestone.id)}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
              Delete phase
            </button>
          </div>
        </footer>
      ) : (
        <footer className="rc-inspect-foot">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onOpenPhase(phase.milestone.id)}
          >
            <SquareArrowOutUpRight className="h-3.5 w-3.5" aria-hidden />
            Open phase
          </button>
          <button
            type="button"
            className="rc-inspect-del"
            onClick={() => onConfirmingDeleteChange?.(true)}
            title="Delete this phase"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
            <span className="sr-only">Delete phase</span>
          </button>
        </footer>
      )}
      </aside>
    </div>
  );
};
