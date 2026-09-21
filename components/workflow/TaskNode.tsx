'use client';

import React from 'react';
import { Handle, Position, NodeProps } from '@xyflow/react';
import { Check, ChevronDown, Lock } from 'lucide-react';
import type { FlowTaskData } from '@/lib/workflowGraph';

/**
 * A task on the canvas, and the steps under it.
 *
 * Only tasks that have been broken down appear here — the phase is the unit
 * until someone asks for detail. A detail node carries its own step count; a
 * step node is a single line and a checkbox, because at this depth the canvas
 * is showing structure, not content.
 *
 * Smaller and quieter than a phase card on purpose: the sub-graph has to read
 * as subordinate to the phase it hangs from, or the drawing loses its top
 * level the moment one task is expanded.
 */
export const TaskNode: React.FC<NodeProps> = ({ data, selected }) => {
  const { task, kind, state, doneCount, totalCount, route, open, folded } =
    data as FlowTaskData;
  const isStep = kind === 'step';
  const fit =
    route === 'none'
      ? ''
      : route === 'on'
        ? ' Fits the time and energy you have.'
        : ' Does not fit the time and energy you have.';

  return (
    <div
      className="rc-task-node"
      data-kind={kind}
      data-state={state}
      data-selected={selected ? 'true' : 'false'}
      data-route={route}
      data-folded={folded ? 'true' : 'false'}
      role="button"
      tabIndex={0}
      aria-label={
        isStep
          ? `Step: ${task.title}. ${state === 'done' ? 'Done.' : 'Not done.'}${fit}`
          : `Detailed task: ${task.title}. ${doneCount} of ${totalCount} steps done.${fit}`
      }
    >
      {/* The sub-graph runs vertically — steps feed their task, the task feeds
          its phase — so these ports are on the top and bottom edges rather
          than the left and right a phase uses. */}
      <Handle type="source" id="up" position={Position.Top} isConnectable={false} />
      <Handle type="target" id="down" position={Position.Bottom} isConnectable={false} />

      <span className="rc-task-node-mark" aria-hidden>
        {state === 'done' && <Check className="h-3 w-3" />}
        {state === 'locked' && <Lock className="h-3 w-3" />}
      </span>

      <span className="rc-task-node-body">
        <span className="rc-task-node-title">{task.title}</span>
        {/* The step meter goes once the action itself is done. "0/3 steps"
            under a struck-through title is measuring something that has
            stopped being a question. */}
        {!isStep && totalCount > 0 && state !== 'done' && (
          <span className="rc-task-node-meta">
            {doneCount}/{totalCount} steps · {task.estimatedMinutes} min
          </span>
        )}
        {/* A step's own terms, on the step. These are the whole reason one
            branch of a task is live and the others are not, and a fork you
            cannot read the terms of is just a shape.

            On its own line rather than beside the title: a step card is 198px
            and the title, the cost and the `Now` flag do not fit across one of
            them without the title becoming three characters and an ellipsis. */}
        {isStep && (
          <span className="rc-task-node-cost" aria-hidden>
            {task.estimatedMinutes}m · {task.energyLevel}
          </span>
        )}
      </span>

      {state === 'current' && (
        <span className="rc-task-node-flag" aria-hidden>
          Now
        </span>
      )}

      {/* An action opens into its micro-steps the same way a phase opens into
          its actions, on the same control in the same place. */}
      {!isStep && totalCount > 0 && (
        <button
          type="button"
          className="rc-unfold"
          data-open={open ? 'true' : 'false'}
          aria-expanded={Boolean(open)}
          title={open ? 'Hide these steps' : `Show the ${totalCount} steps here`}
          onClick={(event) => {
            event.stopPropagation();
            event.currentTarget.dispatchEvent(
              new CustomEvent('rc:unfold', {
                detail: { id: task.id, kind: 'task' },
                bubbles: true,
              })
            );
          }}
        >
          <ChevronDown className="h-3 w-3" aria-hidden />
          <span className="sr-only">
            {open
              ? `Hide the steps in ${task.title}`
              : `Show the ${totalCount} steps in ${task.title}`}
          </span>
        </button>
      )}
    </div>
  );
};
