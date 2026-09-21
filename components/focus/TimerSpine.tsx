'use client';

import React from 'react';
import { Play, Pause, RotateCcw, PenLine, Volume2, VolumeX } from 'lucide-react';
import { CategoryIcon } from '@/components/CategoryIcon';
import type { GoalCategory } from '@/types';

interface TimerSpineProps {
  title: string;
  description?: string;
  secondsRemaining: number;
  isRunning: boolean;
  isFinished: boolean;
  goalTitle?: string;
  goalCategory?: GoalCategory;
  onToggleRun: () => void;
  onReset: () => void;
  onDone: () => void;
  onOpenCanvas: () => void;
  onOpenSound: () => void;
  soundLabel: string;
  soundOn: boolean;
  progressRef?: React.Ref<HTMLDivElement>;
  titleId: string;
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m < 10 ? `0${m}` : m}:${r < 10 ? `0${r}` : r}`;
}

export const TimerSpine: React.FC<TimerSpineProps> = ({
  title,
  description,
  secondsRemaining,
  isRunning,
  isFinished,
  goalTitle,
  goalCategory,
  onToggleRun,
  onReset,
  onDone,
  onOpenCanvas,
  onOpenSound,
  soundLabel,
  soundOn,
  progressRef,
  titleId,
}) => {
  // Recomputed only when the minute changes, so the attribute is not rewritten every tick.
  const mins = Math.ceil(secondsRemaining / 60);
  const spoken = isFinished
    ? 'Countdown finished'
    : `${mins} ${mins === 1 ? 'minute' : 'minutes'} remaining`;

  return (
    <div className="flex h-full flex-col">
      <header className="flex min-h-[2rem] items-center px-[var(--gutter)] pt-6">
        {goalTitle && (
          <span className="flex items-center gap-2 truncate" style={{ color: 'var(--fg-secondary)' }}>
            <CategoryIcon category={goalCategory} className="h-[15px] w-[15px] shrink-0" strokeWidth={1.75} />
            <span className="type-label truncate">{goalTitle}</span>
          </span>
        )}
      </header>

      {/* Weighted a little above true centre — the controls below carry visual mass. */}
      <div className="flex flex-1 flex-col justify-center pb-[7vh]">
        {/* The measure is set in rem, not ch. `34ch` resolved against this
            div's inherited body size — about 270px — and the gutter padding
            then took most of that, so a 36px title was laid out in a 160px
            column and clamped to an ellipsis three words in. */}
        <div className="mx-auto w-full max-w-[34rem] px-[var(--gutter)] text-center">
          <h1
            id={titleId}
            className="type-headline"
            style={{
              color: 'var(--fg)',
              display: '-webkit-box',
              WebkitLineClamp: 3,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {title}
          </h1>
          {description && (
            <p className="type-body mt-3 line-clamp-2" style={{ color: 'var(--fg-tertiary)' }}>
              {description}
            </p>
          )}
        </div>

        <div
          role="timer"
          aria-live="off"
          aria-label={spoken}
          className="type-num mt-9 text-center tabular-nums"
          style={{
            color: 'var(--fg)',
            fontSize: 'clamp(3.25rem, 13vw, 6rem)',
            lineHeight: 0.95,
            fontWeight: 300,
            // Tabular figures already hold their column; tightening them fights that.
            letterSpacing: '-0.02em',
          }}
        >
          {formatClock(secondsRemaining)}
        </div>

        {/* Where the session horizon sits in this layer. The line itself is owned by the
            shell and animates between here, the viewport top, and the sheet's edge — one
            element, three positions — so this only reserves the space and reports its Y. */}
        <div ref={progressRef} data-horizon className="mt-9 h-px w-full" aria-hidden="true" />

        <div className="mt-9 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={onReset}
            aria-label="Reset timer"
            title="Reset (R)"
            className="grid h-11 w-11 place-items-center rounded-full transition-colors"
            style={{ background: 'var(--fill)', color: 'var(--fg-secondary)' }}
          >
            <RotateCcw className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={onToggleRun}
            aria-label={isFinished ? 'Restart countdown' : isRunning ? 'Pause session' : 'Resume session'}
            title={isFinished ? 'Restart (Space)' : isRunning ? 'Pause (Space)' : 'Resume (Space)'}
            className="grid h-[60px] w-[60px] place-items-center rounded-full transition-transform active:scale-[0.97]"
            style={{ background: 'var(--fg)', color: 'var(--bg)', boxShadow: 'var(--shadow-2)' }}
          >
            {isFinished ? <RotateCcw className="h-6 w-6" strokeWidth={2} /> : isRunning ? (
              <Pause className="h-6 w-6" strokeWidth={2} />
            ) : (
              <Play className="ml-[2px] h-6 w-6" strokeWidth={2} />
            )}
          </button>

          <button
            type="button"
            onClick={onDone}
            title="Mark done (⌘↵)"
            className="type-label h-11 rounded-full px-5 transition-colors"
            style={{ background: 'var(--fill)', color: 'var(--fg)' }}
          >
            Done
          </button>
        </div>
      </div>

      {/* The two entrances to the other layers. Text, not pills — they must stay quiet. */}
      <footer className="flex items-center justify-center gap-7 px-[var(--gutter)] pb-7">
        <button
          type="button"
          onClick={onOpenCanvas}
          title="Open canvas (C)"
          className="type-label flex items-center gap-2 transition-colors"
          style={{ color: 'var(--fg-secondary)' }}
        >
          <PenLine className="h-[15px] w-[15px]" strokeWidth={1.75} />
          Canvas
        </button>
        <button
          type="button"
          onClick={onOpenSound}
          title="Change soundscape (S)"
          className="type-label flex items-center gap-2 transition-colors"
          style={{ color: 'var(--fg-secondary)' }}
        >
          {soundOn ? (
            <Volume2 className="h-[15px] w-[15px]" strokeWidth={1.75} />
          ) : (
            <VolumeX className="h-[15px] w-[15px]" strokeWidth={1.75} />
          )}
          {soundLabel}
        </button>
      </footer>
    </div>
  );
};
