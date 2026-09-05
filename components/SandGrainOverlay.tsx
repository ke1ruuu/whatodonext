'use client';

import React from 'react';

/**
 * High-Visibility Sandblasted Matte Fine-Grain Texture Overlay.
 *
 * Combines high-frequency fractal sand grit with micro-stipple sand crystals,
 * making the tactile 4K sand grain texture prominently visible while keeping
 * the background rich, dark, and beautifully legible.
 */

const FINE_GRAIN_SVG = `data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='fineSand'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='4' stitchTiles='stitch'/%3E%3CfeColorMatrix type='matrix' values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.42 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23fineSand)'/%3E%3C/svg%3E`;

export function SandGrainOverlay({
  opacity = 0.65,
  className = '',
}: {
  opacity?: number;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 select-none overflow-hidden ${className}`}
      style={{ opacity }}
    >
      {/* 1. High-Definition Micro Sand Grains */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: `url("${FINE_GRAIN_SVG}")`,
          backgroundSize: '130px 130px',
          backgroundRepeat: 'repeat',
          mixBlendMode: 'screen',
        }}
      />

      {/* 2. Tactile Micro-Stipple Sand Point Lattice */}
      <div
        className="absolute inset-0 opacity-40"
        style={{
          backgroundImage: `radial-gradient(circle at center, rgba(255, 255, 255, 0.35) 0.65px, transparent 0.65px)`,
          backgroundSize: '6px 6px',
          backgroundRepeat: 'repeat',
          mixBlendMode: 'screen',
        }}
      />

      {/* 3. Soft Radial Depth Vignette */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse at 50% 30%, rgba(255, 255, 255, 0.04) 0%, transparent 75%)',
        }}
      />
    </div>
  );
}
