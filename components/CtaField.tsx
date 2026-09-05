'use client';

/**
 * The ground underneath the closing call to action.
 *
 * The last screen of the page is one sentence and one door, so the argument
 * gets made behind them rather than in more copy. A loose field of ticks — the
 * actions it considered, scattered and in no order — drifts on its own until a
 * front of light crosses the section and pulls everything it touches onto a
 * single line, drawing that line as it goes. It is the whole product as one
 * gesture: many things, then one, in order.
 *
 * MONOLITH rules hold. One ink at low alpha, no third hue, and the ink is read
 * off the live theme every frame so the switch in the nav lands immediately.
 * Everything is a single canvas capped at 2× DPR, parked whenever the section is
 * off screen or the tab is in the background, and reduced to one still frame
 * when the OS asks for less motion.
 */

import { useEffect, useMemo, useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';

/* --- The field ----------------------------------------------------------- */

const COLS = 24;
const ROWS = 13;

/** Where the chosen line settles, as a share of the section's height. */
const ALIGN_Y = 0.72;

/** Seconds between passes, and how long a pass takes to cross. */
const PERIOD = 7.6;
const CROSS = 3.2;

/** Half-width of the light front, in normalised x. */
const BAND = 0.15;

/** Every aligned tick relaxes to this width, so the line reads as one line. */
const ALIGNED_W = 15;

/** Fast deterministic hash — the field is the same field on every machine. */
function hash(n: number): number {
  let x = (n + 0x9e3779b9) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
  x = x ^ (x >>> 15);
  return (x >>> 0) / 4294967296;
}

interface Tick {
  x: number; // 0..1 across the section
  y: number; // 0..1 down the section
  w: number; // px
  base: number; // resting alpha
  freq: number; // ambient twinkle rate
  phase: number;
}

function buildField(): Tick[] {
  const ticks: Tick[] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c;
      // A lattice with jitter, so it reads as a list that came apart rather
      // than as confetti. Density leans right, away from the copy.
      const jx = (hash(i * 3) - 0.5) * 0.055;
      const jy = (hash(i * 5) - 0.5) * 0.05;
      const x = (c + 0.5) / COLS + jx;
      const y = (r + 0.5) / ROWS + jy;
      if (hash(i * 11) < 0.26) continue; // holes, so the lattice never shows

      const lean = 0.45 + 0.55 * x;
      ticks.push({
        x,
        y,
        w: 7 + hash(i * 17) * 22,
        base: (0.05 + hash(i * 19) * 0.13) * lean,
        freq: 0.5 + hash(i * 23) * 1.3,
        phase: hash(i * 29) * Math.PI * 2,
      });
    }
  }
  return ticks;
}

export function CtaField() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();

  /* Pointer, in normalised section coordinates. Undefined until it arrives, so
     the glow drifts on its own path rather than sitting in a corner. */
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const glow = useRef({ x: 0.66, y: 0.5 });

  /* Deterministic, so it is built once on mount and never rebuilt. */
  const field = useMemo(() => buildField(), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;

    const measure = () => {
      const rect = wrap.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    /* --- One frame ------------------------------------------------------- */

    const draw = (clock: number, dt: number) => {
      if (width === 0 || height === 0) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const isDark = document.documentElement.classList.contains('dark');
      const ink = isDark ? '255, 255, 255' : '29, 29, 31';
      const lift = isDark ? 1 : 0.82; // black ink on a light ground needs less

      /* The pass. `front` runs a little past both edges so ticks at the very
         left and right get their turn too. */
      const phase = (clock % PERIOD) / CROSS;
      const sweeping = !reduced && phase <= 1;
      const eased = 1 - Math.pow(1 - Math.min(phase, 1), 3);
      const front = sweeping ? eased * 1.3 - 0.15 : -2;

      /* 1. The glow. Follows the pointer when there is one, otherwise walks a
            slow figure of its own. Either way it only ever lights the ink. */
      const idle = {
        x: 0.62 + Math.sin(clock * 0.11) * 0.22,
        y: 0.48 + Math.cos(clock * 0.083) * 0.24,
      };
      const want = pointer.current ?? idle;
      const ease = reduced ? 1 : Math.min(1, dt * 3.4);
      glow.current.x += (want.x - glow.current.x) * ease;
      glow.current.y += (want.y - glow.current.y) * ease;

      const gx = glow.current.x * width;
      const gy = glow.current.y * height;
      const gr = Math.max(220, Math.min(width, height) * 0.62);
      const gradient = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
      gradient.addColorStop(0, `rgba(${ink}, ${0.05 * lift})`);
      gradient.addColorStop(0.45, `rgba(${ink}, ${0.022 * lift})`);
      gradient.addColorStop(1, `rgba(${ink}, 0)`);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);

      /* 2. The line it is drawing. Laid down behind the front, brightest at the
            head, then let go once the pass is over. */
      const alignPy = Math.round(ALIGN_Y * height) + 0.5;
      if (sweeping) {
        const drawn = Math.max(0, Math.min(1, front)) * width;
        const fade = phase < 0.72 ? 1 : Math.max(0, 1 - (phase - 0.72) / 0.28);
        if (drawn > 1) {
          const rule = ctx.createLinearGradient(0, 0, drawn, 0);
          rule.addColorStop(0, `rgba(${ink}, ${0.05 * fade * lift})`);
          rule.addColorStop(0.72, `rgba(${ink}, ${0.16 * fade * lift})`);
          rule.addColorStop(1, `rgba(${ink}, ${0.34 * fade * lift})`);
          ctx.fillStyle = rule;
          ctx.fillRect(0, alignPy - 0.5, drawn, 1);
        }

        /* 3. The front itself — a soft vertical band, not an edge. */
        const fx = front * width;
        const bw = BAND * width;
        const band = ctx.createLinearGradient(fx - bw, 0, fx + bw * 0.55, 0);
        band.addColorStop(0, `rgba(${ink}, 0)`);
        band.addColorStop(0.66, `rgba(${ink}, ${0.028 * fade * lift})`);
        band.addColorStop(0.82, `rgba(${ink}, ${0.05 * fade * lift})`);
        band.addColorStop(1, `rgba(${ink}, 0)`);
        ctx.fillStyle = band;
        ctx.fillRect(fx - bw, 0, bw * 1.55, height);
      }

      /* 4. The field. Each tick drifts, twinkles, and — when the front reaches
            it — swings onto the line, brightens, and takes the common width. */
      for (let i = 0; i < field.length; i++) {
        const t = field[i];
        let y = t.y;
        let w = t.w;
        let alpha = t.base;

        if (!reduced) {
          alpha *= 0.72 + 0.28 * Math.sin(clock * t.freq + t.phase);
          y += Math.sin(clock * 0.36 + t.phase) * 0.006;

          const d = Math.abs(t.x - front);
          if (d < BAND) {
            const k = Math.cos((d / BAND) * Math.PI * 0.5);
            const pull = Math.pow(k, 1.35);
            y += (ALIGN_Y - t.y) * pull * 0.94;
            w += (ALIGNED_W - w) * pull;
            alpha += k * 0.42 * lift;
          }
        }

        // The glow lights what is near it, the way the cluster does in the hero.
        const dx = (t.x - glow.current.x) * width;
        const dy = (y - glow.current.y) * height;
        const near = 1 - Math.min(1, Math.hypot(dx, dy) / gr);
        alpha += near * near * 0.11 * lift;

        ctx.fillStyle = `rgba(${ink}, ${Math.max(0.012, Math.min(0.85, alpha))})`;
        ctx.beginPath();
        ctx.roundRect(t.x * width - w / 2, y * height - 1, w, 2, 1);
        ctx.fill();
      }

      /* 5. The one it picked. Sits on the line out in the open air to the
            right, pulsing a ring the way the hero's target does. */
      const px = 0.87 * width;
      ctx.fillStyle = `rgba(${ink}, ${isDark ? 0.62 : 0.4})`;
      ctx.beginPath();
      ctx.roundRect(px - ALIGNED_W / 2, alignPy - 1.5, ALIGNED_W, 3, 1.5);
      ctx.fill();

      if (!reduced) {
        const ring = (clock % 2.6) / 2.6;
        const rw = ALIGNED_W * (1 + ring * 4.2);
        const rh = 3 + ring * 26;
        ctx.strokeStyle = `rgba(${ink}, ${(1 - ring) * (isDark ? 0.32 : 0.2)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(px - rw / 2, alignPy - rh / 2, rw, rh, rh / 2);
        ctx.stroke();
      }
    };

    /* --- Running it, only when it is worth running ----------------------- */

    let raf = 0;
    let running = false;
    let onScreen = false;
    let clock = 0;
    let last = 0;

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      clock += dt;
      draw(clock, dt);
      raf = requestAnimationFrame(frame);
    };

    const sync = () => {
      const should =
        onScreen && !reduced && document.visibilityState === 'visible';
      if (should && !running) {
        running = true;
        last = performance.now();
        raf = requestAnimationFrame(frame);
      } else if (!should && running) {
        running = false;
        cancelAnimationFrame(raf);
      }
    };

    measure();
    draw(0, 0.016); // a first frame, so nothing pops in when the section arrives

    const io = new IntersectionObserver(
      ([entry]) => {
        onScreen = entry.isIntersecting;
        sync();
      },
      { rootMargin: '160px 0px' }
    );
    io.observe(wrap);

    const ro = new ResizeObserver(() => {
      measure();
      if (!running) draw(clock, 0.016);
    });
    ro.observe(wrap);

    const onPointer = (e: PointerEvent) => {
      const rect = wrap.getBoundingClientRect();
      if (rect.height === 0) return;
      pointer.current = {
        x: (e.clientX - rect.left) / rect.width,
        y: (e.clientY - rect.top) / rect.height,
      };
    };
    const onLeave = () => {
      pointer.current = null;
    };

    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('pointerdown', onPointer, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    document.addEventListener('visibilitychange', sync);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [reduced, field]);

  /* A little parallax, so the ground and the copy are not welded together. The
     wrapper overhangs the section top and bottom by the distance it travels, so
     the drift never uncovers an edge. */
  const { scrollYProgress } = useScroll({
    target: wrapRef,
    offset: ['start end', 'end start'],
  });
  const y = useTransform(scrollYProgress, [0, 1], reduced ? [0, 0] : [22, -22]);

  return (
    <motion.div
      ref={wrapRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 select-none"
      style={{
        top: '-4%',
        bottom: '-4%',
        y,
        maskImage:
          'radial-gradient(135% 118% at 68% 52%, #000 34%, rgba(0,0,0,0.62) 66%, transparent 100%)',
        WebkitMaskImage:
          'radial-gradient(135% 118% at 68% 52%, #000 34%, rgba(0,0,0,0.62) 66%, transparent 100%)',
      }}
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </motion.div>
  );
}
