'use client';

/**
 * Ultra-high-performance GPU Canvas PixelField with Dynamic Cursor Scanning,
 * Pixelized Light Fade-In/Fade-Out, and Cluster Illumination.
 *
 * When the cursor changes pixels, light fades out from the previous location with
 * an asynchronous pixelated dither dissolution, while the new target area
 * progressively resolves and fades in with a tactile digital shimmer.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';

const COLS = 16;
const ROWS = 20;
const CELL_SIZE = 11; // px
const CELL_RADIUS = 2; // px
const PROXIMITY_RADIUS = 5.2; // In cell units

/** Where each of the eight candidate actions lives in the field. */
const ANCHORS: [number, number][] = [
  [4, 5],
  [11, 8],
  [6, 14],
  [13, 3],
  [9, 17],
  [3, 11],
  [14, 12],
  [8, 2],
];

/** Fast deterministic hash */
function hash(n: number): number {
  let x = (n + 0x9e3779b9) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
  x = x ^ (x >>> 15);
  return (x >>> 0) / 4294967296;
}

interface PixelData {
  col: number;
  row: number;
  baseOpacity: number;
  freq: number;
  phase: number;
  isStar: boolean;
  starFreq: number;
  ditherOffset: number;
}

interface TrailPoint {
  x: number;
  y: number;
  startTime: number;
}

export function PixelField({ chosenIndex }: { chosenIndex: number }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();

  // Active target coordinates currently targeted by the scanning cursor
  const [activeTarget, setActiveTarget] = useState<[number, number]>(() => {
    return ANCHORS[chosenIndex % ANCHORS.length];
  });

  const lastUserInteraction = useRef<number>(0);
  const trailRef = useRef<TrailPoint[]>([]);
  const activeRef = useRef(false);

  // Update target immediately when user interacts with hero controls
  useEffect(() => {
    const anchor = ANCHORS[chosenIndex % ANCHORS.length];
    setActiveTarget((prev) => {
      if (prev[0] !== anchor[0] || prev[1] !== anchor[1]) {
        // Record trail for pixelated fade out
        trailRef.current.push({
          x: prev[0],
          y: prev[1],
          startTime: performance.now(),
        });
        if (trailRef.current.length > 3) trailRef.current.shift();
      }
      return anchor;
    });
    lastUserInteraction.current = Date.now();
  }, [chosenIndex]);

  // Ambient scanning: Cursor periodically seeks new pixels across the grid
  useEffect(() => {
    if (reduced) return;

    const interval = setInterval(() => {
      if (!activeRef.current) return;
      const now = Date.now();
      if (now - lastUserInteraction.current > 3200) {
        let nextTarget: [number, number];
        if (Math.random() < 0.6) {
          nextTarget = ANCHORS[Math.floor(Math.random() * ANCHORS.length)];
        } else {
          const randCol = 2 + Math.floor(Math.random() * (COLS - 4));
          const randRow = 2 + Math.floor(Math.random() * (ROWS - 4));
          nextTarget = [randCol, randRow];
        }

        setActiveTarget((prev) => {
          if (prev[0] !== nextTarget[0] || prev[1] !== nextTarget[1]) {
            trailRef.current.push({
              x: prev[0],
              y: prev[1],
              startTime: performance.now(),
            });
            if (trailRef.current.length > 3) trailRef.current.shift();
          }
          return nextTarget;
        });
      }
    }, 2800);

    return () => clearInterval(interval);
  }, [reduced]);

  // Current smoothly interpolated cursor coordinates
  const currentCursor = useRef({ x: activeTarget[0], y: activeTarget[1] });
  
  // Flash and shockwave state on every lock-on
  const waveState = useRef({
    originX: activeTarget[0],
    originY: activeTarget[1],
    active: true,
    startTime: 0,
    flashIntensity: 1.0,
  });

  // Pre-generate deterministic pixel properties
  const pixels = useMemo(() => {
    const arr: PixelData[] = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const idx = r * COLS + c;
        const bias = 0.5 + 0.5 * (c / (COLS - 1));
        const baseOpacity = (0.06 + hash(idx) * 0.22) * bias;
        const freq = 0.7 + hash(idx * 7) * 1.5;
        const phase = hash(idx * 13) * Math.PI * 2;
        const isStar = hash(idx * 29) > 0.82;
        const starFreq = 0.5 + hash(idx * 31) * 0.8;
        const ditherOffset = hash(idx * 43) * 0.25;

        arr.push({
          col: c,
          row: r,
          baseOpacity,
          freq,
          phase,
          isStar,
          starFreq,
          ditherOffset,
        });
      }
    }
    return arr;
  }, []);

  // Trigger flash and expanding shockwave on target change
  useEffect(() => {
    waveState.current = {
      originX: activeTarget[0],
      originY: activeTarget[1],
      active: true,
      startTime: performance.now(),
      flashIntensity: 1.0,
    };
  }, [activeTarget]);

  // Draw only while the desktop field is visible and the tab is active.
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let animId: number;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let onScreen = false;
    let running = false;
    const desktop = window.matchMedia('(min-width: 1024px)');

    const handleResize = () => {
      const rect = container.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    const drawRoundRect = (
      c: CanvasRenderingContext2D,
      x: number,
      y: number,
      w: number,
      h: number,
      r: number
    ) => {
      c.beginPath();
      c.roundRect(x, y, w, h, r);
      c.fill();
    };

    let prevTime = performance.now();

    const render = (time: number) => {
      const dt = Math.min((time - prevTime) / 1000, 0.1);
      prevTime = time;

      if (width === 0 || height === 0) {
        return;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const isDark = document.documentElement.classList.contains('dark');
      const baseR = isDark ? 255 : 29;
      const baseG = isDark ? 255 : 29;
      const baseB = isDark ? 255 : 31;

      // Smoothly glide cursor crosshairs toward activeTarget
      const lerpSpeed = 7.0 * dt;
      currentCursor.current.x += (activeTarget[0] - currentCursor.current.x) * lerpSpeed;
      currentCursor.current.y += (activeTarget[1] - currentCursor.current.y) * lerpSpeed;

      const currentX = ((currentCursor.current.x + 0.5) / COLS) * width;
      const currentY = ((currentCursor.current.y + 0.5) / ROWS) * height;

      // 1. Draw Subtle Crosshair Lines
      ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.1)';
      ctx.fillRect(0, Math.round(currentY), width, 1);
      ctx.fillRect(Math.round(currentX), 0, 1, height);

      // 2. Compute Shockwave expansion & Flash decay
      let waveDist = -1;
      let flashBonus = 0;
      if (waveState.current.active && !reduced) {
        const elapsed = (time - waveState.current.startTime) / 1000;
        waveDist = elapsed * 15;
        flashBonus = Math.max(0, 1.0 - elapsed * 1.5);

        if (waveDist > 25 && flashBonus <= 0) {
          waveState.current.active = false;
        }
      }

      const tSec = time / 1000;

      // 3. Draw Ambient Spotlight Glow Behind the Current Cluster
      if (!reduced) {
        const clusterRadiusPx = (PROXIMITY_RADIUS / COLS) * width;
        const glowGrad = ctx.createRadialGradient(
          currentX,
          currentY,
          CELL_SIZE * 0.5,
          currentX,
          currentY,
          clusterRadiusPx
        );
        const glowIntensity = isDark ? 0.15 + flashBonus * 0.22 : 0.09 + flashBonus * 0.14;
        glowGrad.addColorStop(0, `rgba(${baseR}, ${baseG}, ${baseB}, ${glowIntensity})`);
        glowGrad.addColorStop(0.5, `rgba(${baseR}, ${baseG}, ${baseB}, ${glowIntensity * 0.45})`);
        glowGrad.addColorStop(1, `rgba(${baseR}, ${baseG}, ${baseB}, 0)`);
        ctx.fillStyle = glowGrad;
        ctx.beginPath();
        ctx.arc(currentX, currentY, clusterRadiusPx, 0, Math.PI * 2);
        ctx.fill();
      }

      const trails = trailRef.current;

      // Clean up old trails (older than 1.4s)
      trailRef.current = trails.filter((tr) => (time - tr.startTime) < 1400);

      // 4. Render Pixel Grid with Pixelized Fade-In/Out & Shimmer
      for (let i = 0; i < pixels.length; i++) {
        const p = pixels[i];
        let alpha = p.baseOpacity;
        let dynamicCellSize = CELL_SIZE;

        if (!reduced) {
          // Continuous ambient twinkle
          const twinkle = Math.sin(tSec * p.freq + p.phase);
          alpha += twinkle * 0.1;

          // Sparkling star flares
          if (p.isStar) {
            const starPulse = Math.pow(Math.max(0, Math.sin(tSec * p.starFreq + p.phase)), 4);
            alpha += starPulse * 0.35;
          }

          // A) Pixelated Light Fade-In (Target Arrival Proximity)
          const distToCursor = Math.hypot(
            p.col - currentCursor.current.x,
            p.row - currentCursor.current.y
          );

          if (distToCursor < PROXIMITY_RADIUS) {
            const normalizedDist = distToCursor / PROXIMITY_RADIUS;
            // Progressive pixelated dither resolve: Pixels step in based on hash and distance
            const ditherStep = Math.sin(tSec * 4 + p.ditherOffset * 10) * 0.06;
            const proximityFactor = Math.pow(Math.max(0, 1.0 - normalizedDist), 1.35) + ditherStep;
            
            if (proximityFactor > 0.05) {
              // Quantize light into discrete digital pixel steps (pixelized luminescence)
              const steppedLight = Math.ceil(proximityFactor * 6) / 6;
              alpha += steppedLight * (0.48 + flashBonus * 0.42);
              dynamicCellSize = CELL_SIZE + steppedLight * 2.0;
            }
          }

          // B) Pixelated Light Fade-Out (Previous Locations Trail Decay)
          for (let t = 0; t < trails.length; t++) {
            const tr = trails[t];
            const trailElapsed = (time - tr.startTime) / 1000;
            if (trailElapsed < 1.3) {
              const distToTrail = Math.hypot(p.col - tr.x, p.row - tr.y);
              if (distToTrail < PROXIMITY_RADIUS) {
                const trailFalloff = Math.max(0, 1.0 - distToTrail / PROXIMITY_RADIUS);
                // Asynchronous pixelated dissolution (each pixel drops at slightly different rate)
                const ditherDecay = Math.max(0, 1.0 - (trailElapsed + p.ditherOffset * 0.6) / 1.1);
                const steppedTrail = Math.floor((trailFalloff * ditherDecay) * 5) / 5;
                if (steppedTrail > 0) {
                  alpha += steppedTrail * 0.42;
                }
              }
            }
          }

          // C) Active Lock-on Flash on the exact chosen pixel
          if (p.col === waveState.current.originX && p.row === waveState.current.originY) {
            alpha += flashBonus * 0.95;
            dynamicCellSize = CELL_SIZE + flashBonus * 2.5;
          }

          // D) Shockwave ripple radiating outward
          if (waveDist > 0) {
            const distFromOrigin = Math.hypot(
              p.col - waveState.current.originX,
              p.row - waveState.current.originY
            );
            const diff = Math.abs(distFromOrigin - waveDist);
            if (diff < 2.4) {
              const waveIntensity = Math.cos((diff / 2.4) * Math.PI * 0.5);
              alpha += waveIntensity * 0.45;
            }
          }
        }

        alpha = Math.max(0.03, Math.min(1.0, alpha));

        ctx.fillStyle = `rgba(${baseR}, ${baseG}, ${baseB}, ${alpha})`;
        const drawPx = ((p.col + 0.5) / COLS) * width - dynamicCellSize / 2;
        const drawPy = ((p.row + 0.5) / ROWS) * height - dynamicCellSize / 2;
        drawRoundRect(ctx, drawPx, drawPy, dynamicCellSize, dynamicCellSize, CELL_RADIUS);
      }

      // 5. Draw Traveling Cursor Target with Radiant Core
      const targetPx = currentX - CELL_SIZE / 2;
      const targetPy = currentY - CELL_SIZE / 2;

      // Solid Highlighted Target Pixel
      ctx.fillStyle = `rgba(${baseR}, ${baseG}, ${baseB}, ${0.95 + flashBonus * 0.05})`;
      drawRoundRect(ctx, targetPx, targetPy, CELL_SIZE, CELL_SIZE, CELL_RADIUS);

      if (!reduced) {
        // Dynamic expanding ring from current cursor
        const ringProgress = (tSec % 2.0) / 2.0;
        const ringScale = 1.0 + ringProgress * 2.8;
        const ringAlpha = (1.0 - ringProgress) * (0.55 + flashBonus * 0.4);
        const ringW = CELL_SIZE * ringScale;
        const ringH = CELL_SIZE * ringScale;
        const ringX = currentX - ringW / 2;
        const ringY = currentY - ringH / 2;

        ctx.strokeStyle = `rgba(${baseR}, ${baseG}, ${baseB}, ${ringAlpha})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(ringX, ringY, ringW, ringH, CELL_RADIUS * 1.5);
        ctx.stroke();

        // Extra Flash Burst Ring upon fresh lock-on
        if (flashBonus > 0.05) {
          const flashRingScale = 1.0 + (1.0 - flashBonus) * 4.5;
          const flashRingW = CELL_SIZE * flashRingScale;
          const flashRingH = CELL_SIZE * flashRingScale;
          ctx.strokeStyle = `rgba(${baseR}, ${baseG}, ${baseB}, ${flashBonus * 0.85})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(
            currentX - flashRingW / 2,
            currentY - flashRingH / 2,
            flashRingW,
            flashRingH,
            CELL_RADIUS * 2
          );
          ctx.stroke();
        }
      }

      ctx.restore();

      if (running) {
        animId = requestAnimationFrame(render);
      }
    };

    const sync = () => {
      const shouldRun = onScreen && desktop.matches && !reduced &&
        document.visibilityState === 'visible' && width > 0 && height > 0;
      activeRef.current = shouldRun;
      if (shouldRun && !running) {
        running = true;
        prevTime = performance.now();
        animId = requestAnimationFrame(render);
      } else if (!shouldRun && running) {
        running = false;
        cancelAnimationFrame(animId);
      }
      if (reduced && onScreen && desktop.matches && width > 0 && height > 0) {
        render(performance.now());
      }
    };

    handleResize();
    const resizeObserver = new ResizeObserver(() => {
      handleResize();
      sync();
    });
    resizeObserver.observe(container);
    const intersectionObserver = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      sync();
    }, { rootMargin: '160px 0px' });
    intersectionObserver.observe(container);
    document.addEventListener('visibilitychange', sync);
    desktop.addEventListener('change', sync);

    return () => {
      activeRef.current = false;
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener('visibilitychange', sync);
      desktop.removeEventListener('change', sync);
    };
  }, [reduced, activeTarget, pixels]);

  /* --- Scroll parallax on the container --- */
  const { scrollY } = useScroll();
  const driftY = useTransform(scrollY, [0, 800], reduced ? [0, 0] : [0, -60]);
  const fade = useTransform(scrollY, [0, 620], reduced ? [1, 1] : [1, 0.08]);

  return (
    <motion.div
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 right-0 top-0 bottom-0 hidden select-none overflow-hidden lg:block z-0"
      style={{
        width: 'min(50%, 46rem)',
        paddingRight: '1.8vw',
        y: driftY,
        opacity: fade,
        maskImage:
          'linear-gradient(to left, #000 65%, rgba(0,0,0,0.65) 88%, transparent 100%)',
        WebkitMaskImage:
          'linear-gradient(to left, #000 65%, rgba(0,0,0,0.65) 88%, transparent 100%)',
      }}
    >
      <div ref={containerRef} className="absolute inset-0">
        <canvas ref={canvasRef} className="block w-full h-full" />
      </div>
    </motion.div>
  );
}
