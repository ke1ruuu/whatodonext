'use client';

import React from 'react';
import { BaseEdge, type EdgeProps } from '@xyflow/react';
import type { NodeState, RoutePosition } from '@/lib/workflowGraph';

export interface BranchEdgeData extends Record<string, unknown> {
  /** The child's state — a line reads as whatever it leads to. */
  state: NodeState;
  route: RoutePosition;
  /** This line is on the way to the node in focus. */
  lit: boolean;
  /** It leads outside the focused milestone, so it recedes with it. */
  dim: boolean;
}

/** How round the turn in is. Capped by the run, so a short one cannot invert. */
const RADIUS = 10;

/**
 * From a node's foot to one of its children: straight down the rail, then a
 * rounded turn in. Siblings share the rail, so they hang off one line the way
 * an outline's children hang off their heading.
 */
function railPath(sx: number, sy: number, tx: number, ty: number): string {
  const r = Math.max(Math.min(RADIUS, (ty - sy) / 2, (tx - sx) / 2), 0);
  return [
    `M ${sx} ${sy}`,
    `L ${sx} ${ty - r}`,
    `Q ${sx} ${ty} ${sx + r} ${ty}`,
    `L ${tx} ${ty}`,
  ].join(' ');
}

export const BranchEdge: React.FC<EdgeProps> = ({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
}) => {
  const line = data as BranchEdgeData | undefined;
  return (
    <g
      className="tb"
      data-state={line?.state ?? 'available'}
      data-route={line?.route ?? 'none'}
      data-lit={line?.lit ? 'true' : 'false'}
      data-dim={line?.dim ? 'true' : 'false'}
    >
      <BaseEdge
        id={id}
        path={railPath(sourceX, sourceY, targetX, targetY)}
        className="tb-line"
        interactionWidth={0}
      />
    </g>
  );
};
