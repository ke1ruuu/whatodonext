'use client';

import React from 'react';
import { Play, Pause } from 'lucide-react';

export type AmbientId = 'none' | 'whitenoise' | 'rain' | 'ocean' | 'cafe';

/**
 * These are the real BiquadFilter settings each soundscape is built from in
 * lib/soundFX.ts. The tile art below is DERIVED from them — band density from
 * the cutoff frequency, bloom from how low that cutoff sits, contrast from Q.
 * So the picture is a readout of the sound, not decoration: a low, soft café
 * hum blooms, and 1500 Hz white noise reads as fine even grain. If you change a
 * filter in soundFX.ts, change it here too and the art follows.
 */
const FILTER: Record<AmbientId, { hz: number; q: number; axis: 'v' | 'h' }> = {
  rain: { hz: 900, q: 1.5, axis: 'v' },
  ocean: { hz: 450, q: 0.8, axis: 'h' },
  cafe: { hz: 320, q: 0.7, axis: 'h' },
  whitenoise: { hz: 1500, q: 1.0, axis: 'v' },
  none: { hz: 0, q: 0, axis: 'v' },
};

function art(id: AmbientId): React.CSSProperties {
  const f = FILTER[id];
  if (id === 'none') return {};

  const bands = Math.max(6, Math.round(f.hz / 42)); // 1500Hz -> 36 fine, 320Hz -> 8 broad
  const period = 100 / bands;
  const blur = Math.min(6, Math.max(0.8, 1600 / f.hz)); // low cutoff -> heavy bloom
  const alpha = Math.min(0.5, 0.13 + f.q * 0.16); // Q is edge definition
  const angle = f.axis === 'v' ? 90 : 0;

  // The bands are struck in --fg, so they are dark ink on a light tile and light
  // ink on a dark one. A fixed white would vanish against --bg-sunken in light mode.
  const ink = (a: number) => `color-mix(in srgb, var(--fg) ${Math.round(a * 100)}%, transparent)`;

  return {
    backgroundImage: [
      `repeating-linear-gradient(${angle}deg, ${ink(alpha)} 0 ${period * 0.34}%, transparent ${period * 0.34}% ${period}%)`,
      `repeating-linear-gradient(${angle}deg, ${ink(alpha * 0.55)} 0 ${period * 0.17}%, transparent ${period * 0.17}% ${period * 1.63}%)`,
    ].join(','),
    filter: `blur(${blur}px)`,
  };
}

interface SoundscapeTileProps {
  id: AmbientId;
  label: string;
  sublabel: string;
  isPlaying: boolean;
  onSelect: () => void;
}

export const SoundscapeTile: React.FC<SoundscapeTileProps> = ({
  id,
  label,
  sublabel,
  isPlaying,
  onSelect,
}) => (
  <button
    type="button"
    onClick={onSelect}
    aria-pressed={isPlaying}
    aria-label={`${label}. ${sublabel}`}
    className="focus-tile group block w-full text-left"
  >
    <div
      className="relative isolate mb-2.5 aspect-square w-full overflow-hidden rounded-[var(--r-sm)]"
      style={{
        background: 'var(--bg-sunken)',
        boxShadow: isPlaying ? 'inset 0 0 0 1px var(--fg)' : 'inset 0 0 0 1px var(--separator)',
      }}
    >
      {/* Derived texture. Scaled past the edge so the blur has no seam to show. */}
      {id === 'none' ? (
        <span
          className="absolute left-1/2 top-1/2 h-px w-1/3 -translate-x-1/2 -translate-y-1/2"
          style={{ background: 'var(--separator-strong)' }}
          aria-hidden="true"
        />
      ) : (
        <span
          className="absolute -inset-4 opacity-80"
          style={art(id)}
          aria-hidden="true"
        />
      )}

      <span className="focus-fab absolute bottom-2 right-2 grid h-9 w-9 place-items-center rounded-full" aria-hidden="true">
        {isPlaying ? (
          <Pause className="h-4 w-4" strokeWidth={2} style={{ color: 'var(--bg)' }} />
        ) : (
          <Play className="ml-[1px] h-4 w-4" strokeWidth={2} style={{ color: 'var(--bg)' }} />
        )}
      </span>
    </div>

    <div className="flex items-center gap-1.5">
      <span
        className="type-title truncate text-[13px]"
        style={{ color: isPlaying ? 'var(--fg)' : 'var(--fg-secondary)', fontWeight: isPlaying ? 600 : 500 }}
      >
        {label}
      </span>
      {isPlaying && id !== 'none' && (
        <span className="focus-eq shrink-0" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      )}
    </div>
    <span className="type-label block truncate text-[11px]" style={{ color: 'var(--fg-tertiary)' }}>
      {sublabel}
    </span>
  </button>
);
