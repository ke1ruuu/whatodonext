'use client';

import React from 'react';
import type { ThinkingLine as Line } from '@/lib/thinking';

/**
 * What the agent is doing, while it does it.
 *
 * Sits where the agent's next turn will appear, in the same column at the same
 * indent, so the wait happens in the place the answer is coming to rather than
 * in a widget beside it.
 *
 * The dots are the app's own idiom and stay. What changes is that they now
 * have something to say. No spinner, no sparkle, no shimmer across the text —
 * a shimmer is gradient text, and this system does not have gradient text.
 */
export const ThinkingLine: React.FC<{ line: Line }> = ({ line }) => (
  <p className="intake-thinking" role="status" aria-live="polite">
    <span className="dots" aria-hidden>
      <span />
      <span />
      <span />
    </span>
    {/* Keyed on the text so a new stage replays its entrance. Without the key
        React reuses the node, the words swap between two frames, and the one
        signal that the wait is progressing is lost. */}
    <span key={line.text} className="intake-thinking-text">
      {line.text}
    </span>
    {line.showElapsed && (
      <span className="intake-thinking-time" aria-hidden>
        {line.seconds}s
      </span>
    )}
  </p>
);
