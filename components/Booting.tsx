'use client';

import React, { useEffect, useState } from 'react';

/**
 * The wait, as the app asking its own question.
 *
 * "Connecting to database…" described the plumbing. This types the product's
 * name the way someone would type it into a prompt — which is the thing the
 * whole app is for — and the caret answers the only question a loading state
 * has to: is this alive, or has it hung.
 *
 * No spinner and no icon. A caret already means "working" to everyone who has
 * used a computer, and it is the one motion that belongs to a product about
 * deciding what to type next.
 */
const WORD = 'whatodonext';

/** Letters land at a human rate, not a machine one. */
const STEP_MS = 62;

interface BootingProps {
  /** Said quietly under the word, once the wait is long enough to need it. */
  hint?: string;
  /** How long before the hint appears. */
  hintAfterMs?: number;
}

export const Booting: React.FC<BootingProps> = ({
  hint = 'Getting your roadmap',
  hintAfterMs = 1600,
}) => {
  /* Read once, during the initial state, rather than assigned from an effect.
     Someone who asked for less motion should never see the first frame of the
     typing, and an effect that corrects it afterwards has already shown it. */
  const [reduced] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const [typed, setTyped] = useState(() => (reduced ? WORD.length : 0));
  const [showHint, setShowHint] = useState(() => reduced);

  useEffect(() => {
    if (reduced) return;

    const tick = window.setInterval(() => {
      setTyped((n) => {
        if (n >= WORD.length) {
          window.clearInterval(tick);
          return n;
        }
        return n + 1;
      });
    }, STEP_MS);

    const hintTimer = window.setTimeout(() => setShowHint(true), hintAfterMs);

    return () => {
      window.clearInterval(tick);
      window.clearTimeout(hintTimer);
    };
  }, [hintAfterMs, reduced]);

  const done = typed >= WORD.length;

  return (
    <div className="boot" role="status" aria-live="polite">
      <p className="boot-word">
        {/* The whole word is in the accessible name from the start; the
            per-letter reveal is decoration and is hidden from assistive tech,
            which would otherwise announce eleven separate fragments. */}
        <span className="sr-only">{WORD} — loading</span>
        <span aria-hidden>
          {WORD.slice(0, typed)}
          <span
            className="boot-caret"
            data-blink={done && !reduced ? 'true' : 'false'}
            data-hidden={reduced ? 'true' : 'false'}
          />
        </span>
      </p>

      <p className="boot-hint" data-on={showHint ? 'true' : 'false'} aria-hidden>
        {hint}
      </p>
    </div>
  );
};
