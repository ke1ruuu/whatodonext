'use client';

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Goal, TaskItem } from '@/types';
import { soundFX } from '@/lib/soundFX';
import {
  elapsedMs,
  endFocus,
  getFocusServerSnapshot,
  getFocusSnapshot,
  resetFocus,
  resumeFocus,
  startFocus,
  subscribeFocus,
  toggleFocusRunning,
} from '@/lib/focusSession';
import confetti from 'canvas-confetti';
import { X, Play, Pause, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { TimerSpine, formatClock } from '@/components/focus/TimerSpine';
import { ScratchCanvas } from '@/components/focus/ScratchCanvas';
import { SoundscapeSheet, SOUND_LABEL } from '@/components/focus/SoundscapeSheet';
import type { AmbientId } from '@/components/focus/SoundscapeTile';

interface FocusModeModalProps {
  isOpen: boolean;
  onClose: () => void;
  task: TaskItem | null;
  goal: Goal | null;
  onCompleteTask: (taskId: string, focusMinutesSpent: number) => void;
}

type Layer = 'timer' | 'canvas';

const TITLE_ID = 'focus-task-title';
const FALLBACK_GREYS = ['#f5f5f7', '#a1a1a6', '#86868b'];
/** Long enough to read as a fade, short enough not to trail the overlay closing. */
const AMBIENT_FADE_OUT = 0.18;

export const FocusModeModal: React.FC<FocusModeModalProps> = ({
  isOpen,
  onClose,
  task,
  goal,
  onCompleteTask,
}) => {
  /* The clock lives in `lib/focusSession`, not here. This component is the
     window onto a session, not its owner — closing it, navigating away or
     remounting on a changed key must not touch a running timer. */
  const session = useSyncExternalStore(
    subscribeFocus,
    getFocusSnapshot,
    getFocusServerSnapshot
  );

  /* Opening focus on a task starts a session, or picks up the one already
     running for it. Re-entering never restarts the clock. */
  useEffect(() => {
    if (!isOpen || !task) return;
    startFocus({
      id: task.id,
      goalId: task.goalId,
      title: task.title,
      estimatedMinutes: task.estimatedMinutes,
    });
  }, [isOpen, task]);

  const isRunning = session?.running ?? false;
  const totalSeconds = session?.totalSeconds ?? (task?.estimatedMinutes ?? 25) * 60;

  /* A local tick purely to repaint. The value shown is read from the wall
     clock, so a throttled or dropped tick costs nothing but a late repaint. */
  const [, repaint] = useState(0);
  const elapsed = Math.floor(elapsedMs(session) / 1000);

  const [ambientSound, setAmbientSound] = useState<AmbientId>('none');
  const [ambientVolume, setAmbientVolume] = useState(0.4);

  const [layer, setLayer] = useState<Layer>('timer');
  const [soundOpen, setSoundOpen] = useState(false);

  const [dockY, setDockY] = useState(0);
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  const rootRef = useRef<HTMLDivElement>(null);
  const horizonRef = useRef<HTMLDivElement>(null);
  const celebrated = useRef(false);

  const secondsRemaining = Math.max(0, totalSeconds - elapsed);
  const isFinished = elapsed >= totalSeconds;
  const pct = totalSeconds > 0 ? Math.min(100, (elapsed / totalSeconds) * 100) : 0;

  // ------------------------------------------------------------ timer

  useEffect(() => {
    if (!isOpen || !isRunning) return;
    let id: ReturnType<typeof setTimeout>;
    const tick = () => {
      repaint((n) => n + 1);
      schedule();
    };
    const schedule = () => {
      // The display changes once per elapsed second. Align each repaint with
      // that boundary instead of rendering four times for the same value.
      id = setTimeout(tick, 1000 - (elapsedMs(session) % 1000) + 16);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') repaint((n) => n + 1);
    };
    schedule();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isRunning, isOpen, session]);

  // The zero crossing, exactly once. The session store stops at the deadline.
  useEffect(() => {
    if (!isOpen || celebrated.current) return;
    if (totalSeconds > 0 && elapsed >= totalSeconds) {
      celebrated.current = true;
      soundFX.playCelebration();
    }
  }, [elapsed, totalSeconds, isOpen]);

  useEffect(
    () => () => {
      soundFX.stopAmbient();
    },
    []
  );

  // ------------------------------------------------------------ motion preference

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // ------------------------------------------------------------ the hairline dock

  useLayoutEffect(() => {
    if (!isOpen) return;
    const measure = () => {
      const root = rootRef.current;
      if (soundOpen && root) {
        const sheet = root.querySelector('.focus-sheet');
        if (sheet) {
          setDockY(sheet.getBoundingClientRect().top);
          return;
        }
      }
      if (layer === 'canvas') {
        setDockY(0);
        return;
      }
      const h = horizonRef.current;
      if (h) setDockY(h.getBoundingClientRect().top);
    };

    measure();
    // The sheet has not laid out on the frame it mounts.
    const raf = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    const ro = rootRef.current ? new ResizeObserver(measure) : null;
    if (ro && rootRef.current) ro.observe(rootRef.current);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', measure);
      ro?.disconnect();
    };
  }, [isOpen, layer, soundOpen, task?.id]);

  // ------------------------------------------------------------ actions

  /* Closing is not stopping. The session keeps running and the pill keeps
     showing it — the whole point is that stepping away from this window does
     not end what you started. */
  const closeAll = useCallback(() => {
    soundFX.stopAmbient(AMBIENT_FADE_OUT);
    onClose();
  }, [onClose]);

  const goUpOneLevel = useCallback(() => {
    if (soundOpen) {
      setSoundOpen(false);
      return;
    }
    if (layer === 'canvas') {
      setLayer('timer');
      return;
    }
    closeAll();
  }, [soundOpen, layer, closeAll]);

  /** The manual restart — the only thing that sends the clock back to zero. */
  const handleReset = useCallback(() => {
    soundFX.playClick();
    resetFocus();
    celebrated.current = false;
  }, []);

  const handleToggleRun = useCallback(() => {
    if (isFinished) {
      handleReset();
      resumeFocus();
    } else toggleFocusRunning();
  }, [isFinished, handleReset]);

  const handleAmbientChange = useCallback(
    (type: AmbientId) => {
      soundFX.playClick();
      setAmbientSound(type);
      if (type === 'none') soundFX.stopAmbient(AMBIENT_FADE_OUT);
      else soundFX.setAmbientSound(type, ambientVolume);
    },
    [ambientVolume]
  );

  const handleVolumeChange = useCallback((vol: number) => {
    setAmbientVolume(vol);
    // Rides the live gain node. Going back through setAmbientSound rebuilt the whole
    // graph — refilling a two-second noise buffer — on every event of the drag.
    soundFX.setAmbientVolume(vol);
  }, []);

  const handleDone = useCallback(() => {
    if (!task) return;
    soundFX.playComplete();
    soundFX.stopAmbient(AMBIENT_FADE_OUT);

    try {
      // Read the palette at call time so the burst is correct in either theme.
      let colors = FALLBACK_GREYS;
      try {
        const cs = getComputedStyle(document.documentElement);
        const resolved = ['--fg', '--fg-secondary', '--fg-tertiary']
          .map((v) => cs.getPropertyValue(v).trim())
          .filter(Boolean);
        if (resolved.length) colors = resolved;
      } catch {
        /* keep the fallback greys */
      }
      confetti({ particleCount: 80, spread: 80, origin: { y: 0.6 }, colors });
    } catch {
      /* confetti is decoration; never let it block completion */
    }

    // Ends the session and hands back what it actually credited.
    const minutesSpent = Math.max(1, endFocus());
    onCompleteTask(task.id, minutesSpent);
    onClose();
  }, [task, onCompleteTask, onClose]);

  // ------------------------------------------------------------ keyboard

  useEffect(() => {
    if (!isOpen) return;

    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing =
        !!t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.isContentEditable);
      const mod = e.metaKey || e.ctrlKey;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        // While typing, Escape belongs to the field: leave the note, keep the layer.
        // Going up a level here pulled the user out of the canvas mid-sentence, and
        // the note's own Escape handler never ran because this listener captures.
        if (typing) {
          t?.blur();
          return;
        }
        goUpOneLevel();
        return;
      }

      if (e.key === 'Tab') {
        const root = rootRef.current;
        if (!root) return;
        const nodes = Array.from(
          root.querySelectorAll<HTMLElement>(
            'button:not([disabled]), textarea, input, [href], [tabindex]:not([tabindex="-1"])'
          )
        ).filter((n) => n.offsetWidth > 0 || n.offsetHeight > 0);
        if (!nodes.length) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
        return;
      }

      if (mod && e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        handleDone();
        return;
      }

      // Everything else modified belongs to someone else — the canvas owns Cmd+Z.
      if (mod || e.altKey || typing) return;

      const k = e.key.toLowerCase();
      if (e.code === 'Space' || k === ' ') {
        // In canvas, space pans. Only the timer layer treats it as play/pause.
        if (layer === 'timer' && !soundOpen) {
          e.preventDefault();
          e.stopPropagation();
          handleToggleRun();
        }
        return;
      }
      if (k === 'c') {
        e.preventDefault();
        e.stopPropagation();
        setSoundOpen(false);
        setLayer('canvas');
      } else if (k === 's') {
        e.preventDefault();
        e.stopPropagation();
        setSoundOpen((o) => !o);
      } else if (k === 'r') {
        e.preventDefault();
        e.stopPropagation();
        handleReset();
      }
    };

    // Capture, so the overlay's keys never reach the app's own Cmd+K / Cmd+N bindings.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen, layer, soundOpen, goUpOneLevel, handleDone, handleReset, handleToggleRun]);

  // ------------------------------------------------------------ body + focus

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const returnTo = document.activeElement as HTMLElement | null;
    const raf = requestAnimationFrame(() => rootRef.current?.focus());
    return () => {
      cancelAnimationFrame(raf);
      if (returnTo && document.contains(returnTo)) returnTo.focus();
    };
  }, [isOpen]);

  if (!isOpen || !task) return null;

  const soundLabel = SOUND_LABEL[ambientSound];

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby={TITLE_ID}
      className="fixed inset-0 z-[100] overflow-hidden outline-none"
      style={{ background: 'var(--bg)', color: 'var(--fg)' }}
    >
      {layer === 'timer' ? (
        <TimerSpine
          titleId={TITLE_ID}
          title={task.title}
          description={task.description}
          secondsRemaining={secondsRemaining}
          isRunning={isRunning}
          isFinished={isFinished}
          goalTitle={goal?.title}
          goalCategory={goal?.category}
          onToggleRun={handleToggleRun}
          onReset={handleReset}
          onDone={handleDone}
          onOpenCanvas={() => setLayer('canvas')}
          onOpenSound={() => setSoundOpen(true)}
          soundLabel={soundLabel}
          soundOn={ambientSound !== 'none'}
          progressRef={horizonRef}
        />
      ) : (
        <>
          <ScratchCanvas taskId={task.id} />

          {/* The timer demoted to a readout. It must stay legible without competing. */}
          <div
            className="absolute left-4 top-4 z-10 flex items-center gap-1 rounded-[var(--r-pill)] py-1 pl-3.5 pr-1"
            style={{
              background: 'var(--bg-elevated)',
              border: '1px solid var(--separator)',
              boxShadow: 'var(--shadow-2)',
            }}
          >
            <span
              className="type-num text-[13px] tabular-nums"
              style={{ color: 'var(--fg)' }}
            >
              {formatClock(secondsRemaining)}
            </span>
            <button
              type="button"
              onClick={handleToggleRun}
              aria-label={isFinished ? 'Restart countdown' : isRunning ? 'Pause session' : 'Resume session'}
              title={isFinished ? 'Restart countdown' : isRunning ? 'Pause' : 'Resume'}
              className="ml-1.5 grid h-8 w-8 place-items-center rounded-full"
              style={{ color: 'var(--fg-secondary)' }}
            >
              {isFinished ? <RotateCcw className="h-[15px] w-[15px]" strokeWidth={1.75} /> : isRunning ? (
                <Pause className="h-[15px] w-[15px]" strokeWidth={1.75} />
              ) : (
                <Play className="ml-[1px] h-[15px] w-[15px]" strokeWidth={1.75} />
              )}
            </button>
            <button
              type="button"
              onClick={() => setSoundOpen(true)}
              aria-label={`Soundscape: ${soundLabel}. Change`}
              title="Soundscapes (S)"
              className="grid h-8 w-8 place-items-center rounded-full"
              style={{ color: 'var(--fg-secondary)' }}
            >
              {ambientSound !== 'none' ? (
                <Volume2 className="h-[15px] w-[15px]" strokeWidth={1.75} />
              ) : (
                <VolumeX className="h-[15px] w-[15px]" strokeWidth={1.75} />
              )}
            </button>
          </div>

          {/* The task keeps its accessible name in this layer too. */}
          <h1 id={TITLE_ID} className="sr-only">
            {task.title}
          </h1>
        </>
      )}

      {/* ONE hairline, three positions: the spine's horizon, the viewport top, the sheet edge. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-0 right-0 top-0 z-[45]"
        style={{
          height: 1,
          background: 'var(--separator)',
          transform: `translateY(${dockY}px)`,
          transition: reduced ? 'none' : 'transform var(--t-slow) var(--ease-soft)',
        }}
      >
        {/* Scaled, not widened. This ticks every second for the length of a
            session, and animating `width` relayouts the document on each one;
            a transform is composited and costs nothing. */}
        <div
          style={{
            height: 1,
            width: '100%',
            background: 'var(--fg)',
            transformOrigin: 'left',
            transform: `scaleX(${Math.min(Math.max(pct, 0), 100) / 100})`,
            transition: reduced ? 'none' : 'transform var(--t-base) var(--ease)',
          }}
        />
      </div>

      <button
        type="button"
        onClick={closeAll}
        aria-label="Leave focus"
        title="Leave focus (Esc)"
        className="absolute right-4 top-4 z-40 grid h-9 w-9 place-items-center rounded-full transition-colors"
        style={{ color: 'var(--fg-tertiary)' }}
      >
        <X className="h-[18px] w-[18px]" strokeWidth={1.75} />
      </button>

      <SoundscapeSheet
        open={soundOpen}
        current={ambientSound}
        volume={ambientVolume}
        onPick={handleAmbientChange}
        onVolume={handleVolumeChange}
        onClose={() => setSoundOpen(false)}
      />
    </div>
  );
};
