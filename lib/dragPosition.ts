'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface Point {
  x: number;
  y: number;
}

/** Where a floating element sits, or null while it still uses its CSS corner. */
type Spot = Point | null;

const MARGIN = 8;
/** Movement before a press becomes a drag rather than a click. */
const SLOP = 4;
/** One arrow press. Shift multiplies it — coarse and fine, like every canvas. */
const NUDGE = 16;

function clamp(spot: Point, el: HTMLElement): Point {
  const { width, height } = el.getBoundingClientRect();
  return {
    x: Math.min(Math.max(spot.x, MARGIN), Math.max(MARGIN, window.innerWidth - width - MARGIN)),
    y: Math.min(Math.max(spot.y, MARGIN), Math.max(MARGIN, window.innerHeight - height - MARGIN)),
  };
}

function read(key: string): Spot {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return typeof parsed?.x === 'number' && typeof parsed?.y === 'number' ? parsed : null;
  } catch {
    // Private windows and blocked site data both throw here. A floating thing
    // that cannot remember where it was put is still perfectly usable.
    return null;
  }
}

function write(key: string, spot: Spot): void {
  try {
    if (spot) window.localStorage.setItem(key, JSON.stringify(spot));
    else window.localStorage.removeItem(key);
  } catch {
    /* See read(). */
  }
}

/**
 * Make a floating element draggable, and remember where it was left.
 *
 * Written for the focus pill, which is fixed to a corner and therefore
 * sometimes sits exactly where you are trying to work — over the agent's
 * composer, most reliably. The fix is not a better corner; any fixed corner is
 * wrong for someone. It is letting the thing be moved.
 *
 * Three properties this has that a naive `onMouseMove` version does not:
 *
 * * **A press is still a click.** Nothing becomes a drag until the pointer has
 *   travelled `SLOP` pixels, and the click that follows a real drag is
 *   swallowed — so the pill's buttons keep working and dragging never fires
 *   them by accident.
 * * **It cannot be lost.** The position is clamped to the viewport on drop and
 *   again whenever the window resizes, so a pill parked bottom-right on a wide
 *   display does not end up off-screen on a narrow one.
 * * **A keyboard can move it.** The grip is focusable and arrow keys nudge it,
 *   because "drag it out of the way" should not require a pointer.
 *
 * Pointer capture means the drag survives the cursor leaving the element, which
 * is the difference between dragging something and chasing it.
 */
export function useDragPosition(storageKey: string) {
  const ref = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<Spot>(null);
  const [dragging, setDragging] = useState(false);
  /* Set the moment a press turns into a drag, read by the click handler that
     fires afterwards, then cleared. A ref rather than state because the click
     lands in the same tick and must not wait for a render. */
  const movedRef = useRef(false);
  const originRef = useRef<{ pointer: Point; start: Point; capture: Element } | null>(null);

  // Restore on mount rather than in initial state: localStorage is not there
  // during the server render, and reading it in a `useState` initialiser would
  // desync the first client paint from the markup it hydrates.
  useEffect(() => {
    const stored = read(storageKey);
    if (!stored) return;
    const el = ref.current;
    setSpot(el ? clamp(stored, el) : stored);
  }, [storageKey]);

  // A window that got smaller must not strand it outside the viewport.
  useEffect(() => {
    if (!spot) return;
    const onResize = () => {
      const el = ref.current;
      if (el) setSpot((s) => (s ? clamp(s, el) : s));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [spot]);

  const onPointerDown = useCallback((event: React.PointerEvent) => {
    // Cleared first and unconditionally. A drag that ends somewhere no click
    // follows would otherwise leave this set, and the next honest click on the
    // pill — minutes later — would be swallowed as if it had been a drag.
    movedRef.current = false;

    const el = ref.current;
    if (!el || event.button !== 0) return;

    // Every part of the surface can start a drag, buttons included: "drag it
    // anywhere" should not mean "first find the handle". The buttons keep
    // working because a press only becomes a drag past SLOP, and only a real
    // drag swallows the click that follows it.
    const box = el.getBoundingClientRect();
    originRef.current = {
      pointer: { x: event.clientX, y: event.clientY },
      start: { x: box.left, y: box.top },
      capture: event.target as Element,
    };
    // Capturing on the wrapper retargets the eventual click away from its
    // buttons. Keep the original target; pointer events still bubble here.
    originRef.current.capture.setPointerCapture(event.pointerId);
  }, []);

  const onPointerMove = useCallback((event: React.PointerEvent) => {
    const origin = originRef.current;
    const el = ref.current;
    if (!origin || !el) return;

    const dx = event.clientX - origin.pointer.x;
    const dy = event.clientY - origin.pointer.y;
    if (!movedRef.current && Math.hypot(dx, dy) < SLOP) return;

    if (!movedRef.current) {
      movedRef.current = true;
      setDragging(true);
    }
    setSpot(clamp({ x: origin.start.x + dx, y: origin.start.y + dy }, el));
  }, []);

  const onPointerUp = useCallback(
    (event: React.PointerEvent) => {
      const capture = originRef.current?.capture;
      if (capture?.hasPointerCapture(event.pointerId)) capture.releasePointerCapture(event.pointerId);
      originRef.current = null;
      if (!movedRef.current) return;
      setDragging(false);
      // `movedRef` stays set for exactly one click — the one the browser fires
      // next, which onClickCapture swallows. See onPointerDown for the case
      // where that click never comes.
      setSpot((s) => {
        write(storageKey, s);
        return s;
      });
    },
    [storageKey]
  );

  /** Swallow the click that follows a drag, so dropping never activates. */
  const onClickCapture = useCallback((event: React.MouseEvent) => {
    if (!movedRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    movedRef.current = false;
  }, []);

  const onGripKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      const step = event.shiftKey ? NUDGE * 4 : NUDGE;
      const delta: Record<string, Point> = {
        ArrowLeft: { x: -step, y: 0 },
        ArrowRight: { x: step, y: 0 },
        ArrowUp: { x: 0, y: -step },
        ArrowDown: { x: 0, y: step },
      };
      const move = delta[event.key];
      const el = ref.current;

      if (move && el) {
        event.preventDefault();
        const box = el.getBoundingClientRect();
        const next = clamp({ x: box.left + move.x, y: box.top + move.y }, el);
        setSpot(next);
        write(storageKey, next);
        return;
      }
      // Back to the corner it shipped in, for anyone who has moved it somewhere
      // they regret and does not want to drag it back by hand.
      if (event.key === 'Escape' && spot) {
        event.preventDefault();
        setSpot(null);
        write(storageKey, null);
      }
    },
    [storageKey, spot]
  );

  return {
    ref,
    /** Spread onto the floating element. */
    dragProps: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onClickCapture },
    /** Spread onto the grip, which is what a keyboard drags with. */
    gripProps: { onKeyDown: onGripKeyDown, tabIndex: 0, 'data-grip': true as const },
    /** Absolute placement once moved; `undefined` keeps the CSS corner. */
    style: spot ? { left: spot.x, top: spot.y, right: 'auto', bottom: 'auto' } : undefined,
    dragging,
    moved: spot !== null,
  };
}
