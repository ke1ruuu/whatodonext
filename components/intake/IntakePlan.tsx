'use client';

import React from 'react';
import type { WorkflowGraph } from '@/lib/workflowGraph';
import { RoadmapCanvas } from '@/components/workflow/RoadmapCanvas';
import { briefFacts, GoalBrief, horizonPhrase } from '@/lib/goalInterview';

interface IntakePlanProps {
  /** The sketch or the finished plan — the same object at two fidelities. */
  graph: WorkflowGraph;
  brief: GoalBrief;
  /** Phases in the outline, which is not the same as phases drawn while building. */
  phaseCount: number;
  /** What the build is doing, when one is running. Outranks the phase count. */
  status?: string;
  finished?: boolean;
  open: boolean;
  onToggle: () => void;
}

/**
 * The plan, drawn beside the conversation that is producing it.
 *
 * Its own component for one reason: the surface it belongs to cannot be looked
 * at without a running agent service and a signed-in user, and a column that
 * can only be seen in production is a column that quietly rots. The harness at
 * `/xd-preview/intake` mounts this with a seeded plan.
 *
 * It draws through `RoadmapCanvas` rather than anything lighter. A simpler
 * preview would have been less code and would have broken the one promise this
 * surface makes — that what you are watching is the plan you are about to keep.
 */
export const IntakePlan: React.FC<IntakePlanProps> = ({
  graph,
  brief,
  phaseCount,
  status,
  finished,
  open,
  onToggle,
}) => {
  const facts = briefFacts(brief);
  const drawn = graph.phases.length > 0;

  return (
    <section
      className="intake-sketch"
      data-open={open ? 'true' : 'false'}
      aria-label="The plan so far"
    >
      <div className="intake-sketch-head">
        <div className="min-w-0">
          <h2 className="type-label">{finished ? 'Your plan' : 'The plan so far'}</h2>
          {(status || phaseCount > 0) && (
            <p className="type-label t-tertiary intake-sketch-sub">
              {status ||
                `${phaseCount} ${phaseCount === 1 ? 'phase' : 'phases'} · ${horizonPhrase(
                  brief.targetDays
                )}`}
            </p>
          )}
        </div>
        {/* Only reachable below 1024px, where the drawing is a band rather than
            a column. Hidden rather than unmounted so the header keeps its
            shape across the breakpoint. */}
        <button
          type="button"
          className="btn btn-ghost btn-sm intake-sketch-toggle"
          aria-expanded={open}
          onClick={onToggle}
        >
          {open ? 'Hide' : 'Show'}
        </button>
      </div>

      <div className="intake-sketch-body">
        {drawn ? (
          <RoadmapCanvas
            goal={null}
            graph={graph}
            selectedPhaseId={null}
            onSelectPhase={() => {}}
            stretch
          />
        ) : (
          <div className="intake-blank">
            <p className="type-body t-tertiary">
              {brief.goal
                ? 'Nothing drawn yet — one more answer and the shape appears.'
                : 'Tell me what you want to get done and the plan starts here.'}
            </p>
          </div>
        )}
      </div>

      {facts.length > 0 && (
        <dl className="intake-facts">
          {facts.map((fact) => (
            <div key={fact.label} className="intake-fact">
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
};
