'use client';

import React from 'react';
import type { Viewport } from '@xyflow/react';
import { ChevronRight, Lock } from 'lucide-react';
import type { Box, MilestoneFrame } from '@/lib/canvasTree';
import { joinTitles } from '@/lib/workflowGraph';
import { counted } from '@/lib/intl';

interface NextMilestoneProps {
  frames: MilestoneFrame[];
  viewport: Viewport;
  /** The open part of the container, in its own pixels. */
  area: Box;
  /** What floats over the canvas, for the pinned circle to keep clear of. */
  chrome: Box[];
  /** The milestone in focus — its circle leads the way, and stays reachable. */
  focusId?: string;
  titleOf: (id: string) => string;
  /** The view is moving; the circles step aside until it settles. */
  away: boolean;
  onNext: (toId: string) => void;
  /** Pressed while locked: say why, rather than go. */
  onBlocked: (reason: string) => void;
}

/** Why a locked circle will not go yet, in the words the label and the notice share. */
function blockedBy(next: NonNullable<MilestoneFrame['next']>): string {
  if (!next.waitsOn) return 'Finish this milestone first';
  const left = counted(next.waitsOn.remaining, { one: 'task', other: 'tasks' });
  return `Finish ${joinTitles(next.waitsOn.titles)} first · ${left} left`;
}

/** How far the pinned circle sits in from the bottom of the open area. */
const PIN_INSET = 30;
/** Room for the label beside the focused circle, which the pin keeps clear too. */
const LABEL_W = 260;

/**
 * The circle at the foot of each milestone's rail, and the dashed run down
 * to it. Pressing it slides the view on to the next milestone and brings that
 * one into focus.
 *
 * The focused milestone's circle is pinned to the bottom edge while its real
 * place is further down: a milestone with a dozen tasks is taller than the
 * screen, and the way on should not be something you have to scroll to find.
 * It sits on the rail either way, so it still reads as where the rail goes.
 *
 * While the next milestone is still gated on this one it wears a lock and says
 * what is left. Pressing it then explains instead of going: the plan's order
 * is the point of the plan, and skipping ahead of it is not a way on.
 */
export const NextMilestone: React.FC<NextMilestoneProps> = ({
  frames,
  viewport,
  area,
  chrome,
  focusId,
  titleOf,
  away,
  onNext,
  onBlocked,
}) => {
  const { x: vx, y: vy, zoom } = viewport;

  const circles = frames.flatMap((frame) => {
    if (!frame.next) return [];
    const x = frame.trunkX * zoom + vx;
    if (x < area.left - 24 || x > area.right + 24) return [];
    const focused = frame.id === focusId;
    const from = frame.trunkEnd * zoom + vy;
    let y = frame.next.y * zoom + vy;
    let pinned = false;

    if (focused) {
      let floor = area.bottom - PIN_INSET;
      for (const box of chrome) {
        const across = x + 20 + LABEL_W > box.left && x - 20 < box.right;
        if (across && box.bottom > floor - 20 && box.top < area.bottom) {
          floor = Math.min(floor, box.top - 24);
        }
      }
      const start = frame.trunkStart * zoom + vy;
      if (y > floor && start < floor) {
        y = floor;
        pinned = true;
      }
    }
    if (y < area.top - 24 || y > area.bottom + 24) return [];
    return [{ frame, next: frame.next, x, y, from, focused, pinned }];
  });

  return (
    <div className="rt-next-layer" data-away={away ? 'true' : 'false'}>
      <svg aria-hidden>
        {circles.map(
          (c) =>
            c.y - 16 > c.from && (
              <path
                key={c.frame.id}
                className="rt-next-run"
                data-focused={c.focused ? 'true' : 'false'}
                d={`M ${c.x} ${c.from} L ${c.x} ${c.y - 16}`}
              />
            )
        )}
      </svg>
      {circles.map((c) => {
        const title = titleOf(c.next.targetId);
        const locked = c.next.locked;
        const reason = locked ? blockedBy(c.next) : '';
        return (
          <button
            key={c.frame.id}
            type="button"
            className="rt-next"
            style={{ left: c.x, top: c.y }}
            data-focused={c.focused ? 'true' : 'false'}
            data-pinned={c.pinned ? 'true' : 'false'}
            data-locked={locked ? 'true' : 'false'}
            aria-disabled={locked}
            onClick={() => (locked ? onBlocked(reason) : onNext(c.next.targetId))}
            aria-label={
              locked
                ? `Next milestone, ${title}, is locked. ${reason}.`
                : `Next milestone: ${title}`
            }
          >
            {locked ? (
              <Lock className="rt-next-icon" aria-hidden />
            ) : (
              <ChevronRight className="rt-next-icon" aria-hidden />
            )}
            <span className="rt-next-label">
              <span className="rt-next-kicker">{locked ? 'Locked' : 'Next'}</span>
              {locked ? reason : title}
            </span>
          </button>
        );
      })}
    </div>
  );
};
