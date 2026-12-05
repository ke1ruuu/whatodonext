'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { GripVertical, Pause, Play, RotateCcw } from 'lucide-react';
import {
  elapsedMs,
  getFocusServerSnapshot,
  getFocusSnapshot,
  resetFocus,
  resumeFocus,
  subscribeFocus,
  toggleFocusRunning,
} from '@/lib/focusSession';
import { useDragPosition } from '@/lib/dragPosition';

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rest = s % 60;
  if (m >= 60) {
    return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
  }
  return `${m}:${String(rest).padStart(2, '0')}`;
}

interface FocusPillProps {
  /** Reopen the session's window. Given the task id the session is on. */
  onOpen: (taskId: string) => void;
  /** True while the full focus window is up, so the pill stands down. */
  hidden?: boolean;
}

/**
 * The running session, while you are somewhere else.
 *
 * Closing the focus window no longer ends the timer, which makes an indicator
 * necessary rather than decorative: without one a session would keep counting
 * with nothing on screen to say so. It names the task, shows the clock, and
 * takes you back.
 *
 * The countdown is the liveness signal. A pulsing dot beside a number that is
 * already changing every second would be decoration standing in for the thing
 * it decorates.
 */
export const FocusPill: React.FC<FocusPillProps> = ({ onOpen, hidden }) => {
  const session = useSyncExternalStore(
    subscribeFocus,
    getFocusSnapshot,
    getFocusServerSnapshot
  );

  const [, repaint] = useState(0);
  const running = session?.running ?? false;
  /* Above the early return, as every hook must be — the pill unmounts whenever
     no session is running, and a conditional hook would break on the next one. */
  const { ref, dragProps, gripProps, style, dragging } = useDragPosition('wtdn.fp.spot');

  useEffect(() => {
    if (!session || !running || hidden) return;
    const id = setInterval(() => repaint((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [session, running, hidden]);

  if (!session || hidden) return null;

  const elapsed = Math.floor(elapsedMs(session) / 1000);
  const remaining = Math.max(0, session.totalSeconds - elapsed);
  const finished = remaining === 0;

  return (
    <div
      ref={ref}
      className="fp"
      style={style}
      data-running={running ? 'true' : 'false'}
      data-dragging={dragging ? 'true' : 'false'}
      {...dragProps}
    >
      {/* The handle. Also the keyboard's way in: arrows nudge, Escape puts it
          back in the corner it shipped in. */}
      <span
        className="fp-grip"
        role="button"
        aria-label="Move the focus session. Arrow keys nudge, Escape returns it to the corner."
        title="Drag to move"
        {...gripProps}
      >
        <GripVertical className="h-3.5 w-3.5" aria-hidden />
      </span>

      <button
        type="button"
        className="fp-body"
        onClick={() => onOpen(session.taskId)}
        title="Back to focus"
      >
        <span className="fp-title">{session.title}</span>
        <span className="fp-clock">
          {clock(remaining)}
          {finished ? <span className="fp-paused"> · finished</span>
            : !running && <span className="fp-paused"> · paused</span>}
        </span>
      </button>

      <button
        type="button"
        className="fp-toggle"
        onClick={() => {
          if (finished) {
            resetFocus();
            resumeFocus();
          } else toggleFocusRunning();
        }}
        title={finished ? 'Restart countdown' : running ? 'Pause' : 'Resume'}
      >
        {finished ? <RotateCcw className="h-3.5 w-3.5" aria-hidden /> : running ? (
          <Pause className="h-3.5 w-3.5" aria-hidden />
        ) : (
          <Play className="h-3.5 w-3.5" aria-hidden />
        )}
        <span className="sr-only">{finished ? 'Restart countdown' : running ? 'Pause session' : 'Resume session'}</span>
      </button>
    </div>
  );
};
