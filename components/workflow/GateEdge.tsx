'use client';

import React, { useState } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  type ConnectionLineComponentProps,
  type EdgeProps,
} from '@xyflow/react';
import { Lock, Plus, X } from 'lucide-react';
import type { FlowGateData } from '@/lib/workflowGraph';

/**
 * The wire between two phases.
 *
 * It used to be drawn with rough.js, and DESIGN.md pinned that as the one place
 * the roadmap still read as something sketched rather than generated. It was
 * carrying too much: at a hundred-odd wires the wobble was most of why the
 * canvas felt chaotic, and the pencil's character was being spent on lines that
 * said nothing. The frames took over the job of saying what belongs to what,
 * and the wires that survived — two to eight of them, one per gate — are the
 * load-bearing ones. Those are drawn crisply, because a gate is a fact about
 * the plan and a fact should not wobble.
 *
 * Uniform stroke, rounded corners, one small arrowhead, circular ports. The
 * register is a node editor's, and the character moved to where it belongs:
 * the frames, the type, and the one authored moment when a constraint changes
 * which steps are live.
 */

/* ---- the path a wire takes between two ports ----
 *
 * Written in flow space: `u` runs along the direction the roadmap flows and `v`
 * across it, and `P` puts a point back into screen coordinates. The roadmap
 * runs top to bottom, and expressing the geometry on an abstract axis is what
 * lets that be one constant rather than a rewrite.
 *
 * A forward wire leaves its frame along the flow, eases across, and arrives
 * along the flow — so the arrowhead always points the way the plan goes, and
 * two frames offset from each other are joined by one smooth S rather than a
 * diagonal.
 *
 * Backwards is the case that cannot ease. A target *behind* its source has to
 * double back, and a bezier asked to do that loops through the frames in
 * between. It routes instead — out, across a lane beside the row, and back in
 * — on generous corner radii, so the turns read as a detour rather than as
 * plumbing.
 */

/**
 * The chain flows left to right.
 *
 * This is one constant because the geometry below is written in flow space
 * rather than in screen coordinates — `u` along the flow, `v` across it. The
 * canvas has now run left-to-right, then top-to-bottom, and back again, and
 * each change cost this line rather than a re-tuning of every control arm.
 */
const VERTICAL = false;

/** Screen coordinates to flow space. */
function toFlow(x: number, y: number): [number, number] {
  return VERTICAL ? [y, x] : [x, y];
}

/** One point, flow space to the two numbers an SVG path wants. */
function P(u: number, v: number): string {
  return VERTICAL ? `${v} ${u}` : `${u} ${v}`;
}

/**
 * How far the control arms reach along the flow.
 *
 * Proportional to the gap, so a short hop stays taut and a long one still eases
 * rather than running straight and then turning a corner at the port. Capped,
 * because past a point more arm only makes the wire bulge.
 */
function armFor(du: number): number {
  return Math.max(Math.min(Math.abs(du) * 0.5, 96), 24);
}

/**
 * The lane a doubled-back wire runs along.
 *
 * Beside the target rather than midway between the ports: midway lands inside
 * whichever frame sits between them, and the wire would saw through it.
 */
function laneFor(sv: number, tv: number): number {
  const beside = tv - 120;
  return beside > sv + 40 ? beside : (sv + tv) / 2;
}

/** Where the wire's badge belongs — on the line, not on the chord. */
export function wireLabelPoint(
  sx: number,
  sy: number,
  tx: number,
  ty: number
): { x: number; y: number } {
  const [su, sv] = toFlow(sx, sy);
  const [tu, tv] = toFlow(tx, ty);
  const u = (su + tu) / 2;
  const v = tu >= su ? (sv + tv) / 2 : laneFor(sv, tv);
  return VERTICAL ? { x: v, y: u } : { x: u, y: v };
}

function curve(sx: number, sy: number, tx: number, ty: number): string {
  const [su, sv] = toFlow(sx, sy);
  const [tu, tv] = toFlow(tx, ty);

  if (tu >= su) {
    /* One cubic with both arms along the flow. Every tangent is parallel to
       the flow — at the source and at the head — which is what lets the
       arrowhead be drawn as a fixed shape pointing along +u. */
    const arm = armFor(tu - su);
    return [
      `M ${P(su, sv)}`,
      `C ${P(su + arm, sv)}, ${P(tu - arm, tv)}, ${P(tu, tv)}`,
    ].join(' ');
  }

  // Far enough clear of both frames to turn without clipping their corners.
  const out = 40;
  const lane = laneFor(sv, tv);
  /* Half the shortest run the detour can have, so a radius can never invert a
     corner however tight the two ports are. */
  const r = Math.max(
    Math.min(20, Math.abs(lane - sv) / 2, Math.abs(tu - su) / 2 + out),
    0
  );
  const outward = Math.sign(lane - sv) || 1;
  const inward = Math.sign(tv - lane) || 1;

  return [
    `M ${P(su, sv)}`,
    `L ${P(su + out - r, sv)}`,
    `Q ${P(su + out, sv)}, ${P(su + out, sv + outward * r)}`,
    `L ${P(su + out, lane - outward * r)}`,
    `Q ${P(su + out, lane)}, ${P(su + out - r, lane)}`,
    `L ${P(tu - out + r, lane)}`,
    `Q ${P(tu - out, lane)}, ${P(tu - out, lane + inward * r)}`,
    `L ${P(tu - out, tv - inward * r)}`,
    `Q ${P(tu - out, tv)}, ${P(tu - out + r, tv)}`,
    `L ${P(tu, tv)}`,
  ].join(' ');
}

/**
 * The arrowhead.
 *
 * Drawn rather than left to an SVG marker, because a marker inherits the
 * stroke's dash — and a closed gate is dashed, which would have chopped the
 * head into fragments. The curve always arrives along the flow, so the shape
 * is fixed and only its origin moves.
 */
function arrowPath(tx: number, ty: number): string {
  const [tu, tv] = toFlow(tx, ty);
  const size = 6.5;
  const spread = 4.4;
  const pt = (u: number, v: number) => P(u, v);
  return [
    `M ${pt(tu, tv)}`,
    `L ${pt(tu - size, tv - spread)}`,
    `L ${pt(tu - size, tv + spread)}`,
    'Z',
  ].join(' ');
}

interface GateEdgeProps extends EdgeProps {
  data?: FlowGateData;
}

export const GateEdge: React.FC<GateEdgeProps> = ({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
  selected,
  interactionWidth,
}) => {
  const [hovered, setHovered] = useState(false);
  const open = data?.open ?? true;
  const remaining = data?.remaining ?? 0;
  const generated = data?.generated ?? false;
  /* An order edge carries the generator's suggested sequence and nothing else.
     It blocks nothing, so it gets no "n to go" badge, no cut and no insert —
     the way to change it is to drag a node past its neighbour. */
  const gate = (data?.kind ?? 'gate') === 'gate';

  const d = curve(sourceX, sourceY, targetX, targetY);
  const { x: midX, y: midY } = wireLabelPoint(sourceX, sourceY, targetX, targetY);
  const armed = hovered || selected;

  return (
    <g
      className="rc-gate"
      data-open={open ? 'true' : 'false'}
      data-armed={armed ? 'true' : 'false'}
      data-kind={gate ? (generated ? 'core' : 'added') : 'order'}
      data-route={data?.route ?? 'none'}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      {/* The line you can actually hit. A 1.5px stroke is not a pointer target,
          so a fat transparent copy of the same path carries the hover and the
          click. */}
      <path
        className="rc-wire-hit"
        d={d}
        strokeWidth={interactionWidth ?? 22}
      />
      <BaseEdge id={id} path={d} className="rc-wire" />
      <path className="rc-wire-arrow" d={arrowPath(targetX, targetY)} />

      <EdgeLabelRenderer>
        <div
          className="rc-gate-label nodrag nopan"
          style={{ transform: `translate(-50%, -50%) translate(${midX}px, ${midY}px)` }}
          data-armed={armed ? 'true' : 'false'}
          // Repeated from the group above rather than inherited:
          // EdgeLabelRenderer portals this out of the SVG entirely, so nothing
          // that keys off the edge's own <g> can reach it.
          data-route={data?.route ?? 'none'}
          onPointerEnter={() => setHovered(true)}
          onPointerLeave={() => setHovered(false)}
        >
          {armed && gate ? (
            <span className="rc-gate-acts">
              {/* Insert a phase between these two.

                  Borrowed from n8n, where hovering a connection offers to drop
                  a node into it, and it lands here because the gesture and the
                  meaning already matched: this wire *is* the place a phase
                  would go. It retires a branch action that existed only in a
                  context menu, which is to say only for people who thought to
                  right-click. */}
              <button
                type="button"
                className="rc-gate-act"
                onClick={(event) => {
                  event.stopPropagation();
                  event.currentTarget.dispatchEvent(
                    new CustomEvent('rc:insert-phase', {
                      detail: { fromId: source, toId: target },
                      bubbles: true,
                    })
                  );
                }}
                title="Add a phase between these"
              >
                <Plus className="h-3 w-3" aria-hidden />
                <span className="sr-only">Add a phase between these two</span>
              </button>

              {generated ? (
                /* The generated chain is the roadmap. Hovering it shows why it
                   has no cut rather than showing a cut that would refuse. */
                <span className="rc-gate-lock" title="Part of the generated roadmap">
                  <Lock className="h-3 w-3" aria-hidden />
                  <span className="sr-only">
                    This link is part of the generated roadmap and cannot be removed
                  </span>
                </span>
              ) : (
                <button
                  type="button"
                  className="rc-gate-act rc-gate-cut"
                  // Dispatched rather than called through a prop: React Flow
                  // instantiates edge components itself, so there is no parent
                  // in this tree to hand a callback down.
                  onClick={(event) => {
                    event.stopPropagation();
                    event.currentTarget.dispatchEvent(
                      new CustomEvent('rc:cut-gate', { detail: { id }, bubbles: true })
                    );
                  }}
                  title="Remove this connection"
                >
                  <X className="h-3 w-3" aria-hidden />
                  <span className="sr-only">Remove this connection</span>
                </button>
              )}
            </span>
          ) : (
            gate &&
            !open &&
            remaining > 0 && (
              <span className="rc-wire-badge">{remaining} to go</span>
            )
          )}
        </div>
      </EdgeLabelRenderer>
    </g>
  );
};

/**
 * The wire that follows the pointer mid-drag.
 *
 * Same geometry, no arrowhead — the end is under the cursor and a head there
 * fights the pointer for the same few pixels.
 */
export const GateConnectionLine: React.FC<ConnectionLineComponentProps> = ({
  fromX,
  fromY,
  toX,
  toY,
  connectionStatus,
}) => (
  <g className="rc-connecting" data-status={connectionStatus ?? 'default'}>
    <path d={curve(fromX, fromY, toX, toY)} fill="none" />
    <circle cx={toX} cy={toY} r={3.5} />
  </g>
);
