'use client';

import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { SoundscapeTile } from './SoundscapeTile';
import type { AmbientId } from './SoundscapeTile';

const TILES: Array<{ id: AmbientId; label: string; sublabel: string }> = [
  { id: 'none', label: 'Silence', sublabel: 'No ambience' },
  { id: 'rain', label: 'Rain', sublabel: 'Steady and close' },
  { id: 'ocean', label: 'Ocean', sublabel: 'Slow swells' },
  { id: 'cafe', label: 'Café', sublabel: 'Low room hum' },
  { id: 'whitenoise', label: 'White noise', sublabel: 'Even, full spectrum' },
];

export const SOUND_LABEL: Record<AmbientId, string> = {
  none: 'Silence',
  rain: 'Rain',
  ocean: 'Ocean',
  cafe: 'Café',
  whitenoise: 'White noise',
};

interface SoundscapeSheetProps {
  open: boolean;
  current: AmbientId;
  volume: number;
  onPick: (id: AmbientId) => void;
  onVolume: (v: number) => void;
  onClose: () => void;
}

export const SoundscapeSheet: React.FC<SoundscapeSheetProps> = ({
  open,
  current,
  volume,
  onPick,
  onVolume,
  onClose,
}) => {
  const sheetRef = useRef<HTMLDivElement>(null);
  const restoreTo = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    restoreTo.current = document.activeElement as HTMLElement | null;
    const first = sheetRef.current?.querySelector<HTMLElement>('button, [href], input');
    first?.focus();
    return () => {
      // Send the keyboard back where it came from, not to the top of the overlay.
      const back = restoreTo.current;
      if (back && document.contains(back)) back.focus();
    };
  }, [open]);

  if (!open) return null;

  const pct = Math.round(volume * 100);

  return (
    <>
      <div
        className="absolute inset-0 z-20"
        style={{ background: 'var(--scrim)' }}
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label="Soundscapes"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
          }
        }}
        className="focus-sheet absolute inset-x-0 bottom-0 z-30 px-[var(--gutter)] pb-8 pt-6"
        style={{
          background: 'var(--bg-elevated)',
          borderTop: '1px solid var(--separator)',
          boxShadow: 'var(--shadow-3)',
          borderTopLeftRadius: 'var(--r-xl)',
          borderTopRightRadius: 'var(--r-xl)',
        }}
      >
        <div className="mx-auto w-full max-w-[880px]">
          <div className="mb-5 flex items-baseline justify-between">
            <h2 className="type-title" style={{ color: 'var(--fg)' }}>
              Soundscapes
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close soundscapes"
              title="Close (Esc)"
              className="grid h-8 w-8 place-items-center rounded-[var(--r-sm)]"
              style={{ color: 'var(--fg-tertiary)' }}
            >
              <X className="h-[17px] w-[17px]" strokeWidth={1.75} />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-5">
            {TILES.map((t) => (
              <SoundscapeTile
                key={t.id}
                id={t.id}
                label={t.label}
                sublabel={t.sublabel}
                isPlaying={current === t.id}
                onSelect={() => onPick(t.id)}
              />
            ))}
          </div>

          {/* Always mounted. A control that appears on selection shifts the grid it sits under. */}
          <div
            className="mt-7 flex items-center gap-4 pt-5 transition-opacity"
            style={{
              borderTop: '1px solid var(--separator)',
              opacity: current === 'none' ? 0.45 : 1,
            }}
          >
            <label className="type-label shrink-0" htmlFor="focus-volume" style={{ color: 'var(--fg-secondary)' }}>
              Volume
            </label>
            <input
              id="focus-volume"
              type="range"
              min={0}
              max={100}
              step={1}
              value={pct}
              onChange={(e) => onVolume(Number(e.target.value) / 100)}
              aria-label="Ambient volume"
              aria-valuetext={`${pct} percent`}
              className="focus-range h-1 w-full"
              style={{
                background: `linear-gradient(to right, var(--fg) 0 ${pct}%, var(--separator-strong) ${pct}% 100%)`,
              }}
            />
            <span
              className="type-num w-9 shrink-0 text-right text-[12px]"
              style={{ color: 'var(--fg-tertiary)' }}
            >
              {pct}
            </span>
          </div>
        </div>
      </div>
    </>
  );
};
