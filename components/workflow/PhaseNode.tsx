'use client';

import React from 'react';
import { Handle, Position, NodeProps } from '@xyflow/react';
import { Check, ChevronDown, Lock } from 'lucide-react';
import type { FlowPhaseData } from '@/lib/workflowGraph';

/**
 * One phase on the canvas.
 *
 * The outline used to be a rough.js sketch. It is a real card now: at six or
 * twelve nodes with wires you can rewire, a drawn box costs legibility for
 * character, and the character moved to the wires — which is where the drawn
 * line actually says something, since a wobbling connector still reads as a
 * plan someone sketched rather than a diagram that generated itself.
 *
 * Everything else stays a label: title, progress, and for the phase holding the
 * promoted task, one line of what that task is. The detail lives in the
 * inspector, or the canvas becomes the list it replaced.
 */
export const PhaseNode: React.FC<NodeProps> = ({ data, selected }) => {
  const { phase, index, isCurrentPhase, currentTitle, editable, route, routeStop, routeKey, open } =
    data as FlowPhaseData;
  const actions = phase.milestone.tasks?.length ?? 0;
  const pct = phase.totalCount
    ? Math.round((phase.doneCount / phase.totalCount) * 100)
    : 0;

  return (
    <div
      className="rc-node"
      data-state={phase.state}
      data-selected={selected ? 'true' : 'false'}
      data-current={isCurrentPhase ? 'true' : 'false'}
      data-route={route}
      // Each stop along the route lights a beat after the one before it, so a
      // change of constraint reads as a path being traced rather than as the
      // whole canvas blinking.
      style={{ '--rc-stop': routeStop } as React.CSSProperties}
      role="button"
      tabIndex={0}
      aria-label={`${phase.milestone.title}, phase ${index + 1} of the roadmap. ${
        phase.doneCount
      } of ${phase.totalCount} done. ${
        phase.state === 'locked'
          ? 'Locked.'
          : phase.state === 'done'
            ? 'Complete.'
            : 'In progress.'
      }${
        route === 'none'
          ? ''
          : route === 'on'
            ? ` ${phase.fitCount} ${
                phase.fitCount === 1 ? 'action fits' : 'actions fit'
              } the time and energy you have.`
            : ' Nothing here fits the time and energy you have.'
      }`}
    >
      {/* One port each way, on the sides the reading direction implies: work
          leaves a phase on the right and arrives at the next on the left. The
          four-sided arrangement the serpentine needed is gone with it — a
          free-positioned graph has no fixed geometry to accommodate. */}
      <Handle
        type="target"
        id="in"
        position={Position.Left}
        isConnectable={editable}
        className="rc-port rc-port-in"
      />
      <Handle
        type="source"
        id="out"
        position={Position.Right}
        isConnectable={editable}
        className="rc-port rc-port-out"
      />
      {/* Where a detailed task connects from below. Not a port anyone can pull
          from — the sub-graph is derived from the breakdown, not wired by hand
          — but React Flow needs a real handle to anchor the edge to, and
          without it the task-to-phase wire was silently dropped. */}
      <Handle
        type="target"
        id="down"
        position={Position.Bottom}
        isConnectable={false}
        className="rc-port rc-port-anchor"
      />

      {/* No phase number. The old serpentine numbered 1..6 because it drew one
          chain, but this graph branches — two phases can be equally next, and
          stamping an ordinal on them would assert a sequence the plan does not
          have. Position on the canvas and the wires between the cards are the
          honest answer to "what comes first". */}
      <h3 className="rc-node-title">{phase.milestone.title}</h3>

      {isCurrentPhase && currentTitle && (
        <p className="rc-node-now">
          <span className="rc-node-flag">Now</span>
          {currentTitle}
        </p>
      )}

      <div className="rc-node-foot">
        {/* A phase made on the canvas has no actions yet, and a 0/0 meter
            measures nothing — it says "empty" and "not started" in the same
            shape, which are different things. */}
        {phase.totalCount > 0 ? (
          <>
            <div className="rc-bar">
              <div className="rc-bar-fill" style={{ width: `${pct}%` }} />
            </div>
            <span className="rc-node-count">
              {phase.doneCount}/{phase.totalCount}
            </span>
          </>
        ) : (
          <span className="rc-node-count rc-node-count-empty">No actions yet</span>
        )}
        {/* What the constraint found here, in words as well as in weight — a
            card that is only brighter than its neighbours has told you nothing
            you could repeat, and the aria-label above says the same thing at
            length. Keyed on the constraint so changing it replays the entrance
            on a card that was already lit and would not otherwise re-mount. */}
        {route === 'on' && (
          <span key={routeKey} className="rc-node-fit" aria-hidden>
            {phase.fitCount} fit
          </span>
        )}
        {phase.state === 'done' && <Check className="rc-node-icon" aria-hidden />}
        {phase.state === 'locked' && <Lock className="rc-node-icon" aria-hidden />}
      </div>

      {/* Depth, on request. It sits on the bottom edge and points at the space
          the actions will occupy, so the control and its result are in the same
          place. Selecting the phase is a different intent with a different
          answer — the sheet — so this is its own target rather than a second
          meaning for clicking the card.

          The event goes up rather than through a prop: React Flow instantiates
          node components itself, so there is no parent in this tree to hand a
          callback down, and the canvas listens on its own container. */}
      {actions > 0 && (
        <button
          type="button"
          className="rc-unfold"
          data-open={open ? 'true' : 'false'}
          aria-expanded={open}
          title={open ? 'Hide these actions' : `Show the ${actions} actions here`}
          onClick={(event) => {
            event.stopPropagation();
            event.currentTarget.dispatchEvent(
              new CustomEvent('rc:unfold', {
                detail: { id: phase.milestone.id, kind: 'phase' },
                bubbles: true,
              })
            );
          }}
        >
          <ChevronDown className="h-3.5 w-3.5" aria-hidden />
          <span className="sr-only">
            {open
              ? `Hide the actions in ${phase.milestone.title}`
              : `Show the ${actions} actions in ${phase.milestone.title}`}
          </span>
        </button>
      )}
    </div>
  );
};
