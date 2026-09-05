'use client';

import React from 'react';
import { TaskItem, Milestone } from '@/types';
import { contextLabel, energyLabel, formatDuration } from '@/lib/ui';
import { Timer, Check, Scissors, Plus, Pencil } from 'lucide-react';

interface DynamicNextCardProps {
  task: TaskItem | null;
  milestone: Milestone | null;
  reason: string;
  onCompleteTask: (taskId: string) => void;
  onBreakDownTask: (task: TaskItem) => void;
  onEditTask?: (task: TaskItem) => void;
  onOpenFocusModal: (task?: TaskItem) => void;
  onOpenPromptModal: () => void;
}

/**
 * The statement.
 *
 * The single next action, set at the display step with nothing above it — no
 * label, no card, no border. It settles out of a soft blur and its meta
 * arrives a beat behind. Everything else on the page is 12–15px so that this
 * is the only thing the eye can land on first.
 */
export const DynamicNextCard: React.FC<DynamicNextCardProps> = ({
  task,
  milestone,
  reason,
  onCompleteTask,
  onBreakDownTask,
  onEditTask,
  onOpenFocusModal,
  onOpenPromptModal,
}) => {
  if (!task) {
    return (
      <section aria-label="Next action" className="py-14 sm:py-20">
        <h1 className="type-display animate-settle mb-6">Nothing left.</h1>
        <p className="type-read t-secondary animate-fade-in mb-9">
          Every action on this goal is done, or the filters are hiding what is
          left. Clear a filter to bring deferred work back, or start something
          new.
        </p>
        <button
          type="button"
          className="btn btn-primary animate-fade-in"
          onClick={onOpenPromptModal}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New goal
        </button>
      </section>
    );
  }

  const meta = [
    formatDuration(task.estimatedMinutes),
    energyLabel(task.energyLevel),
    contextLabel(task.context),
  ].filter(Boolean);

  const subtasks = task.subtasks ?? [];
  const subtasksDone = subtasks.filter((s) => s.isCompleted).length;

  return (
    <section aria-label="Next action" className="py-12 sm:py-16">
      {/* THE STATEMENT. Nothing sits above it. */}
      <h1 key={task.id} className="type-display animate-settle mb-7">
        {task.title}
      </h1>

      {/* The meta line: duration, energy, shape, and where it sits. */}
      <div
        className="animate-fade-in mb-8 flex flex-wrap items-center gap-x-2.5 gap-y-2"
        style={{ animationDelay: '90ms' }}
      >
        {meta.map((item, i) => (
          <React.Fragment key={item}>
            {i > 0 && (
              <span className="t-tertiary select-none" aria-hidden="true">
                &middot;
              </span>
            )}
            <span className="type-label">{item}</span>
          </React.Fragment>
        ))}
        {milestone && (
          <>
            <span className="t-tertiary select-none" aria-hidden="true">
              &middot;
            </span>
            <span className="type-label">{milestone.title}</span>
          </>
        )}
      </div>

      {/* Why the engine picked this one. */}
      {reason && (
        <p
          className="type-read t-secondary animate-fade-in mb-9"
          style={{ animationDelay: '140ms' }}
        >
          {reason}
        </p>
      )}

      {task.description && (
        <p
          className="type-body t-secondary animate-fade-in mb-9 max-w-[var(--measure)]"
          style={{ animationDelay: '160ms' }}
        >
          {task.description}
        </p>
      )}

      <div
        className="animate-fade-in flex flex-wrap items-center gap-2.5"
        style={{ animationDelay: '200ms' }}
      >
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => onOpenFocusModal(task)}
        >
          <Timer className="h-4 w-4" aria-hidden="true" />
          Start focus
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => onCompleteTask(task.id)}
        >
          <Check className="h-4 w-4" aria-hidden="true" />
          Mark done
        </button>
        {onEditTask && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onEditTask(task)}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
            Edit
          </button>
        )}
        {subtasks.length === 0 && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onBreakDownTask(task)}
          >
            <Scissors className="h-4 w-4" aria-hidden="true" />
            Break it down
          </button>
        )}
      </div>

      {/* The micro-steps, once this action has been broken down. */}
      {subtasks.length > 0 && (
        <div className="mt-11 max-w-[var(--measure)]">
          <div className="hairline mb-1 flex items-baseline justify-between pb-2">
            <h2 className="type-eyebrow">Steps</h2>
            <span className="type-label type-num">
              {subtasksDone}/{subtasks.length}
            </span>
          </div>
          <ul className="stagger -mx-3">
            {subtasks.map((sub) => (
              <li key={sub.id} className="row">
                <button
                  type="button"
                  className="check"
                  data-checked={sub.isCompleted}
                  onClick={() => onCompleteTask(sub.id)}
                  aria-pressed={sub.isCompleted}
                  aria-label={`${sub.isCompleted ? 'Reopen' : 'Complete'} ${sub.title}`}
                />
                <span
                  className={`type-body flex-1 ${sub.isCompleted ? 'done-text' : ''}`}
                >
                  {sub.title}
                </span>
                <span className="type-label type-num t-tertiary whitespace-nowrap">
                  {formatDuration(sub.estimatedMinutes)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
