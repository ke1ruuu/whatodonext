'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowRight, Check, CircleAlert, CornerDownLeft, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { EASE } from '@/components/motion/primitives';
import type { Problem } from './support';

/* Every field on these pages is labelled by the question above it (`#au-q`),
   so the display sentence is also what a screen reader announces on focus. */

/** Restart the nudge each time `nudge` changes, and put the caret back. */
function useNudge(nudge: number, target: React.RefObject<HTMLElement | null>, input: React.RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    if (!nudge) return;
    const el = target.current;
    if (el) {
      el.classList.remove('au-nudge');
      void el.offsetWidth;
      el.classList.add('au-nudge');
    }
    input.current?.focus();
  }, [nudge, target, input]);
}

export function Note({ id, problem, hint }: { id: string; problem?: Problem | null; hint?: React.ReactNode }) {
  return (
    <p id={id} className="au-note" data-tone={problem ? 'error' : undefined} aria-live="polite">
      {problem ? (
        <>
          <CircleAlert aria-hidden="true" />
          <span>
            {problem.message}
            {problem.action && (
              <>
                {' '}
                {problem.action.href ? (
                  <Link href={problem.action.href} className="au-link">
                    {problem.action.label}
                  </Link>
                ) : (
                  <button type="button" className="au-link" onClick={problem.action.onClick}>
                    {problem.action.label}
                  </button>
                )}
              </>
            )}
          </span>
        </>
      ) : (
        hint
      )}
    </p>
  );
}

export function AuthField({
  value,
  onChange,
  type = 'text',
  name,
  autoComplete,
  inputMode,
  placeholder,
  hint,
  problem,
  nudge = 0,
  reveal = false,
  children,
}: {
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'email' | 'password';
  name: string;
  autoComplete: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  placeholder?: string;
  hint?: React.ReactNode;
  problem?: Problem | null;
  nudge?: number;
  /** A password field with a show/hide control on the rule. */
  reveal?: boolean;
  /** Rendered between the rule and the note — the length meter, say. */
  children?: React.ReactNode;
}) {
  const [shown, setShown] = useState(false);
  const noteId = useId();
  const field = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useNudge(nudge, field, input);

  return (
    <div>
      <div ref={field} className="au-field" data-invalid={Boolean(problem)} data-reveal={reveal}>
        <input
          ref={input}
          className="au-input"
          name={name}
          type={reveal ? (shown ? 'text' : 'password') : type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          inputMode={inputMode}
          placeholder={placeholder}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
          aria-labelledby="au-q"
          aria-describedby={noteId}
          aria-invalid={Boolean(problem)}
        />
        {reveal && (
          <button
            type="button"
            className="btn-icon au-reveal"
            onClick={() => {
              setShown((s) => !s);
              input.current?.focus();
            }}
            aria-pressed={shown}
            title={shown ? 'Hide password' : 'Show password'}
          >
            {shown ? <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" /> : <Eye className="h-[18px] w-[18px]" aria-hidden="true" />}
            <span className="sr-only">{shown ? 'Hide password' : 'Show password'}</span>
          </button>
        )}
      </div>
      {children}
      <Note id={noteId} problem={problem} hint={hint} />
    </div>
  );
}

/** Six cells, one input. Submits itself on the sixth digit. */
export function CodeField({
  value,
  onChange,
  onComplete,
  hint,
  problem,
  nudge = 0,
}: {
  value: string;
  onChange: (value: string) => void;
  onComplete: (code: string) => void;
  hint?: React.ReactNode;
  problem?: Problem | null;
  nudge?: number;
}) {
  const [focused, setFocused] = useState(false);
  const noteId = useId();
  const field = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useNudge(nudge, field, input);

  const at = Math.min(value.length, 5);

  return (
    <div>
      <div ref={field} className="au-code">
        {Array.from({ length: 6 }, (_, i) => {
          const digit = value[i];
          const active = focused && i === at && value.length < 6;
          return (
            <span key={i} className="au-code-cell" data-filled={Boolean(digit)} data-active={active} aria-hidden="true">
              {digit ? (
                <motion.span
                  key={digit}
                  initial={{ opacity: 0, y: 8, filter: 'blur(5px)' }}
                  animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                  transition={{ duration: 0.32, ease: EASE }}
                >
                  {digit}
                </motion.span>
              ) : active ? (
                <span className="au-caret" />
              ) : null}
            </span>
          );
        })}
        <input
          ref={input}
          className="au-code-input"
          name="code"
          value={value}
          onChange={(event) => {
            const next = event.target.value.replace(/\D/g, '').slice(0, 6);
            onChange(next);
            if (next.length === 6) onComplete(next);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={6}
          autoFocus
          aria-labelledby="au-q"
          aria-describedby={noteId}
          aria-invalid={Boolean(problem)}
        />
      </div>
      <Note id={noteId} problem={problem} hint={hint} />
    </div>
  );
}

/** Length toward the minimum, as a share — the app's own `.meter`. */
export function LengthMeter({ length, min }: { length: number; min: number }) {
  const met = length >= min;
  return (
    <div className="au-meter" data-met={met}>
      <span className="meter" aria-hidden="true">
        <span style={{ transform: `scaleX(${Math.min(length / min, 1)})` }} />
      </span>
      {met ? (
        <span className="inline-flex items-center gap-1.5">
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          {min}+ characters
        </span>
      ) : (
        <span>
          {length} / {min}
          <span className="sr-only"> characters</span>
        </span>
      )}
    </div>
  );
}

/** The primary action and its keyboard hint. Busy keeps the button at full
 *  strength — it is working, not unavailable — and the handler ignores
 *  repeat presses instead. */
export function Continue({ busy, label = 'Continue', busyLabel }: { busy: boolean; label?: string; busyLabel: string }) {
  return (
    <div className="au-actions">
      <button type="submit" className="btn btn-primary" aria-busy={busy}>
        {busy ? (
          <>
            <LoaderCircle className="au-spin h-4 w-4" aria-hidden="true" />
            {busyLabel}
          </>
        ) : (
          <>
            {label}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </>
        )}
      </button>
      <span className="au-enter" aria-hidden="true">
        <span className="kbd">
          <CornerDownLeft className="h-3 w-3" />
        </span>
        or press Enter
      </span>
    </div>
  );
}

/** Quiet alternatives under the action: resend, another method, back. */
export function Minor({ children }: { children: React.ReactNode }) {
  return <div className="au-minor">{children}</div>;
}

export function MinorButton({
  onClick,
  disabled,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button type="button" className="btn btn-ghost btn-sm" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}
