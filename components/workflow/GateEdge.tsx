'use client';

import React, { useState } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  type ConnectionLineComponentProps,
  type EdgeProps,
} from '@xyflow/react';
import rough from 'roughjs';
import { Lock, X } from 'lucide-react';
import type { FlowGateData } from '@/lib/workflowGraph';

/**
 * The wire between two phases, drawn by hand.
 *
 * The nodes went crisp; the wires did not. A ruled 1px connector would make
 * this canvas indistinguishable from every other node editor, and the drawn
 * line is the one place the roadmap still reads as something sketched out
 * rather than generated.
 */
const generator = rough.generator();

/**
 * Hand-drawn paths, cached.
 *
 * Regenerating the wobble every frame makes a dragged node trail a shimmering
 * wire, and rough.js is not cheap enough to run per frame per edge anyway.
 * Endpoints are quantized to a 4px grid so a slow drag reuses entries instead
 * of minting one per pixel, and the map is capped — the old cache keyed on raw
 * coordinates and grew without bound the moment nodes could move.
 */
const CACHE_LIMIT = 400;
const pathCache = new Map<string, string>();

function cached(key: string, build: () => string): string {
  const hit = pathCache.get(key);
  if (hit) return hit;
  const value = build();
  // Cheapest sound eviction: drop the whole map rather than track recency.
  // It refills from the visible edges within a frame or two.
  if (pathCache.size >= CACHE_LIMIT) pathCache.clear();
  pathCache.set(key, value);
  return value;
}

const q = (n: number) => Math.round(n / 4) * 4;

/* ---- the path a wire takes between two ports ----
 *
 * Forward wires arc. The old forward case was a single cubic with both control
 * arms horizontal, which is a fine curve for two ports at different heights and
 * a dead straight line for two at the same height — and the generated roadmap
 * lays its phases out in a row, so the whole opening journey was drawn with a
 * ruler. The arc below is the fix: the wire leaves its phase horizontally,
 * rises through an apex in the gutter, and comes back down to arrive
 * horizontally, so the roadmap reads as a route someone traced rather than a
 * bus running between pins.
 *
 * Backwards is the case that cannot arc. Work leaves a phase on the right and
 * enters the next on the left, so when the layout wraps to a new band the
 * target sits below *and* to the left of its source. Bowing that swings the
 * curve a couple of hundred pixels past the right edge of the drawing and cuts
 * it across every card in between.
 *
 * So a backwards wire is routed instead — out of the source, down into the
 * gutter between the bands, along it, and up into the target — on generous
 * corner radii, so the turns still read as curves rather than as plumbing.
 */

/**
 * How far a forward wire lifts off the straight line between its ports.
 *
 * Negative is up, into the band gap above the row, which the layout leaves free
 * by construction. Down is where a phase hangs its sub-graph once a task is
 * broken down, and an arc that sagged into that space would cross the steps.
 *
 * A wire that already climbs or drops between two stacked phases is curved by
 * its own geometry; piling a full arc on top of that swings it into the cards
 * it passes, so the lift relaxes as the drop grows.
 */
function bowFor(dx: number, dy: number): number {
  const slack = 1 - Math.min(Math.abs(dy) / 240, 0.72);
  return -Math.min(dx * 0.28, 52) * slack;
}

/**
 * Where the wire's label belongs.
 *
 * On a forward wire that is the apex of the arc — the midpoint is the chord,
 * and a badge placed there sits off the line it belongs to. A rerouted wire
 * runs along a lane well below its midpoint, so it reports the lane instead.
 */
export function wireLabelPoint(
  sx: number,
  sy: number,
  tx: number,
  ty: number
): { x: number; y: number } {
  if (tx >= sx) {
    return {
      x: (sx + tx) / 2,
      y: (sy + ty) / 2 + bowFor(tx - sx, ty - sy),
    };
  }
  return { x: (sx + tx) / 2, y: laneFor(sy, ty) };
}

function laneFor(sy: number, ty: number): number {
  const above = ty - 100;
  return above > sy + 40 ? above : (sy + ty) / 2;
}

function curve(sx: number, sy: number, tx: number, ty: number): string {
  if (tx >= sx) {
    const dx = tx - sx;
    const dy = ty - sy;
    /* Two cubics meeting at the apex rather than one across the whole span.
       A single cubic can only bow by tilting its control arms, which tilts the
       ends with them — and the arrowhead is drawn as two strokes on the
       assumption that the wire arrives along +x. Splitting at the apex keeps
       every tangent horizontal: at the source, at the top of the arc, and at
       the head. */
    const mx = (sx + tx) / 2;
    const my = (sy + ty) / 2 + bowFor(dx, dy);
    // Long enough to leave the card cleanly, short enough not to overshoot the
    // apex on a tight span.
    const arm = Math.max(dx * 0.22, 26);
    const crest = Math.max(dx * 0.2, 24);
    return [
      `M ${sx} ${sy}`,
      `C ${sx + arm} ${sy}, ${mx - crest} ${my}, ${mx} ${my}`,
      `C ${mx + crest} ${my}, ${tx - arm} ${ty}, ${tx} ${ty}`,
    ].join(' ');
  }

  // Far enough clear of both cards to turn without clipping their corners.
  const out = 44;
  /* The lane runs just above the target rather than midway between the two
     ports. Midway was the gutter between bands only while every phase was a
     lone card — once a phase can carry a sub-graph the upper band grows
     downward and the midpoint lands inside it, so the wrap-around wire sawed
     straight through the steps. The strip immediately above the target row is
     the band gap, and is free by construction. */
  const lane = laneFor(sy, ty);
  /* 44 is the ceiling the geometry allows: a backwards wire's horizontal run
     is at least 2 × `out` long, so a radius up to half of that can never
     invert the corners. Bigger radii turn the two elbows into quarter-arcs,
     which is what keeps a wrapped wire in the same hand as the arcs above it. */
  const r = Math.min(44, Math.abs(lane - sy) / 2 || 44);

  return [
    `M ${sx} ${sy}`,
    `C ${sx + out} ${sy}, ${sx + out} ${sy}, ${sx + out} ${sy + Math.sign(lane - sy) * r}`,
    `L ${sx + out} ${lane - Math.sign(lane - sy) * r}`,
    `Q ${sx + out} ${lane}, ${sx + out - r} ${lane}`,
    `L ${tx - out + r} ${lane}`,
    `Q ${tx - out} ${lane}, ${tx - out} ${lane + Math.sign(ty - lane) * r}`,
    `L ${tx - out} ${ty - Math.sign(ty - lane) * r}`,
    `C ${tx - out} ${ty}, ${tx - out} ${ty}, ${tx} ${ty}`,
  ].join(' ');
}

/** The pencil version of that curve, plus its arrowhead. */
function handWire(
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  open: boolean,
  seed: number
): string {
  const key = `${q(sx)},${q(sy)},${q(tx)},${q(ty)},${open ? 1 : 0},${seed}`;
  return cached(key, () => {
    const drawable = generator.path(curve(sx, sy, tx, ty), {
      seed,
      roughness: 0.9,
      bowing: 1.1,
      strokeWidth: 1.5,
      // A closed gate is dashed. It is the same distinction a locked node
      // makes, so the wire and the box agree without a legend.
      strokeLineDash: open ? undefined : [8, 7],
    });
    return generator
      .toPaths(drawable)
      .map((p) => p.d)
      .join(' ');
  });
}

/**
 * The arrowhead.
 *
 * Drawn as two strokes rather than an SVG marker: a marker inherits none of the
 * roughness and would put a machined triangle at the end of a sketched line.
 * The curve always arrives horizontally — both control arms are horizontal — so
 * the head always points along +x.
 */
function handArrow(tx: number, ty: number, seed: number): string {
  const key = `arrow:${q(tx)},${q(ty)},${seed}`;
  return cached(key, () => {
    const size = 7;
    const parts = [
      generator.line(tx - size, ty - size * 0.62, tx, ty, {
        seed,
        roughness: 0.7,
        strokeWidth: 1.5,
      }),
      generator.line(tx - size, ty + size * 0.62, tx, ty, {
        seed: seed + 1,
        roughness: 0.7,
        strokeWidth: 1.5,
      }),
    ];
    return parts
      .flatMap((d) => generator.toPaths(d))
      .map((p) => p.d)
      .join(' ');
  });
}

/** Stable per-edge seed, so a wire's character belongs to the wire. */
function seedFor(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return Math.abs(h) % 2048;
}

interface GateEdgeProps extends EdgeProps {
  data?: FlowGateData;
}

export const GateEdge: React.FC<GateEdgeProps> = ({
  id,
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
  const seed = seedFor(id);

  const d = handWire(sourceX, sourceY, targetX, targetY, open, seed);
  const arrow = handArrow(targetX, targetY, seed);
  const { x: midX, y: midY } = wireLabelPoint(sourceX, sourceY, targetX, targetY);
  const armed = hovered || selected;

  return (
    <g
      className="rc-gate"
      data-open={open ? 'true' : 'false'}
      data-armed={armed ? 'true' : 'false'}
      data-kind={generated ? 'core' : 'added'}
      data-route={data?.route ?? 'none'}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      {/* The line you can actually hit. A 1.5px pencil stroke is not a pointer
          target, so a fat transparent copy of the same curve carries the
          hover and the click. */}
      <path
        className="rc-wire-hit"
        d={curve(sourceX, sourceY, targetX, targetY)}
        strokeWidth={interactionWidth ?? 22}
      />
      <BaseEdge id={id} path={d} className="rc-wire" />
      <path className="rc-wire rc-wire-arrow" d={arrow} />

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
          {armed ? (
            generated ? (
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
                className="rc-gate-cut"
                // The delete is dispatched rather than called through a prop:
                // React Flow instantiates edge components itself, so there is no
                // parent in this tree to hand a callback down.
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
            )
          ) : (
            !open &&
            remaining > 0 && (
              <span className="rc-wire-badge">
                {remaining} to go
              </span>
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
 * Same pencil, no arrowhead and no cache — this one is redrawn every frame by
 * definition, and caching a path that never repeats only fills the map.
 */
export const GateConnectionLine: React.FC<ConnectionLineComponentProps> = ({
  fromX,
  fromY,
  toX,
  toY,
  connectionStatus,
}) => {
  const drawable = generator.path(curve(fromX, fromY, toX, toY), {
    seed: 7,
    roughness: 0.9,
    bowing: 1.1,
    strokeWidth: 1.5,
  });
  const d = generator
    .toPaths(drawable)
    .map((p) => p.d)
    .join(' ');

  return (
    <g className="rc-connecting" data-status={connectionStatus ?? 'default'}>
      <path d={d} fill="none" />
      <circle cx={toX} cy={toY} r={3.5} />
    </g>
  );
};

/**
 * The line joining a step to its task, and a task to its phase.
 *
 * Deliberately plain: no pencil, no arrowhead, no label. These are containment,
 * not sequence — "this belongs to that" — and drawing them with the same wobble
 * as a gate would make the sub-graph compete with the roadmap it hangs from.
 *
 * The one thing they do carry is the route, because under a constraint the line
 * from a task down to the step that suits you is the way through it.
 */
export const DetailEdge: React.FC<EdgeProps & { data?: FlowGateData }> = ({
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
}) => {
  const midY = (sourceY + targetY) / 2;
  const d = `M ${sourceX} ${sourceY} C ${sourceX} ${midY}, ${targetX} ${midY}, ${targetX} ${targetY}`;
  /* Containment is still not sequence — but which step a constraint leaves you
     on *is* the descent through this task, so the wire to it says so while the
     wires to the others step back. */
  return <path className="rc-detail-wire" data-route={data?.route ?? 'none'} d={d} />;
};
