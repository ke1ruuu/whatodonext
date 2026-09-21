'use client';

import React from 'react';
import { Check, Layers, Play, Pencil, SkipForward, Sparkles, Trash2 } from 'lucide-react';
import { TaskItem } from '@/types';
import { GraphNode } from '@/lib/workflowGraph';
import { soundFX } from '@/lib/soundFX';

const CONTEXT_LABEL: Record<string, string> = {
  quick_win: 'quick win',
  deep_work: 'deep work',
  creative: 'creative',
  admin: 'admin',
  research: 'research',
};

/**
 * The action you are on, at the size of the page's subject.
 *
 * This used to be a card with a kicker reading "Now · <phase name>" above the
 * title — a label doing work the position already did. On a page that is named
 * for the phase and leads its left column with this action, being first *is*
 * being now. So the title simply leads, at display size, and the one primary
 * control on the page sits under it.
 */
export const WorkingFace: React.FC<{
  node: GraphNode;
  onCompleteTask: (taskId: string) => void;
  onBreakDownTask: (task: TaskItem) => void;
  onEditTask: (task: TaskItem) => void;
  onOpenFocus: (task: TaskItem) => void;
  onDeferTask: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  /** Open the agent against this action. Absent on surfaces with no agent. */
  onAsk?: (taskId: string) => void;
  /** True while the agent column is on this action. Drives the button's state. */
  asking?: boolean;
  /**
   * Whether a step may change state. The breakdown is a sequence, so only the
   * next undone step and the last done one are live — see `stepGate`.
   */
  stepEnabled?: (stepId: string) => boolean;
  canDefer: boolean;
}> = ({
  node,
  onCompleteTask,
  onBreakDownTask,
  onEditTask,
  onOpenFocus,
  onDeferTask,
  onDeleteTask,
  onAsk,
  asking = false,
  stepEnabled,
  canDefer,
}) => {
  const { task } = node;
  const steps = task.subtasks ?? [];

  return (
    <article className="wf-now" aria-current="step">
      <h2 className="wf-now-title">{task.title}</h2>

      {task.description && <p className="wf-now-body">{task.description}</p>}

      {/* Plain text, separated by spaces rather than pills. Three facts do not
          need three containers. */}
      <p className="wf-now-facts">
        <span>{task.estimatedMinutes} min</span>
        <span>{task.energyLevel} energy</span>
        <span>{CONTEXT_LABEL[task.context] ?? task.context}</span>
      </p>

      {steps.length > 0 && (
        <ol className="wf-now-steps">
          {steps.map((sub) => (
            <li key={sub.id} data-done={sub.isCompleted ? 'true' : 'false'}>
              <button
                type="button"
                className="wf-now-step"
                disabled={stepEnabled ? !stepEnabled(sub.id) : false}
                onClick={() => onCompleteTask(sub.id)}
                aria-pressed={sub.isCompleted}
              >
                <span className="wf-now-step-mark" aria-hidden>
                  {sub.isCompleted && <Check className="h-3 w-3" />}
                </span>
                <span className="wf-now-step-title">{sub.title}</span>
                <span className="wf-now-step-min">{sub.estimatedMinutes}m</span>
              </button>
            </li>
          ))}
        </ol>
      )}

      <div className="wf-now-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            soundFX.playFocusStart();
            onOpenFocus(task);
          }}
        >
          <Play className="h-4 w-4" aria-hidden />
          Start focus
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            soundFX.playComplete();
            onCompleteTask(task.id);
          }}
        >
          <Check className="h-4 w-4" aria-hidden />
          Mark done
        </button>

        {/* The rest are quieter by an order of magnitude: they change the task
            rather than advancing it. */}
        <span className="wf-now-minor">
          {onAsk && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onAsk(task.id)}
              aria-expanded={asking}
              title="Break this down, or send the agent to find material for it"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
              Ask agent
            </button>
          )}
          {/* The one-click breakdown, kept only where the agent is not reachable
              — beside "Ask agent" it is the same act with less control. */}
          {!onAsk && steps.length === 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onBreakDownTask(task)}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden />
              Break down
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onEditTask(task)}
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden />
            Edit
          </button>
          {canDefer && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onDeferTask(task.id)}
              title="Move on to something else for now"
            >
              <SkipForward className="h-3.5 w-3.5" aria-hidden />
              Not now
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm wf-now-del"
            onClick={() => onDeleteTask(task.id)}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
            Delete
          </button>
        </span>
      </div>
    </article>
  );
};
