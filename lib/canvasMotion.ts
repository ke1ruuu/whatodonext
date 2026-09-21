import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Node positions that travel to where they are going instead of appearing there.
 *
 * The canvas rearranges for two reasons, and both of them are answers to
 * something the person just did: unfolding a card puts new nodes on the sheet
 * and pushes the column below it down, and changing the time or energy setting
 * moves every micro-step onto or off the through line under its task. Neither
 * reads as a rearrangement if it happens between two frames — it reads as the
 * drawing having been replaced.
 *
 * ### Why this is not a CSS transition
 *
 * React Flow paints a node with `transform: translate(...)`, so a transition on
 * `.react-flow__node` would glide the cards for free. The wires would not come
 * with them: edge paths are recomputed from the *store's* positions on every
 * render, so a transitioned card slides while the line attached to it has
 * already snapped to the destination, and for four hundred milliseconds the
 * sub-graph is visibly unhooked from itself.
 *
 * Interpolating the positions themselves keeps the two in step, because the
 * edges are derived from exactly the numbers being interpolated.
 */

/** Long enough to read as travel, short enough not to be in the way. */
const DURATION = 420;

/**
 * Exponential ease-out, matching the character of `--ease` in globals.css.
 *
 * Everything on this canvas starts moving at speed and settles, rather than
 * winding up — which is the difference between a drawing that responds and one
 * that performs.
 */
function ease(t: number): number {
  return 1 - Math.pow(1 - t, 4);
}

export interface XY {
  x: number;
  y: number;
}

interface Target {
  id: string;
  position: XY;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface SettlingPositions {
  /**
   * Where a node should be drawn this frame, or nothing for one this hook has
   * not seen yet — in which case its own target is already the right answer.
   *
   * A function rather than the map itself: the map is a ref that the frame
   * loop mutates, and handing it out during render would be reading a ref at
   * the one moment React cannot guarantee it is current. Call this from the
   * effect that consumes it.
   */
  positionOf: (id: string) => XY | undefined;
  /**
   * Bumped on every frame of a run.
   *
   * The positions live in a ref, so there is nothing whose identity changes to
   * drive a consumer's effect. This is that: depend on it to push the
   * interpolated positions wherever they need to go, and the effect runs once
   * per frame while something is travelling and not at all while nothing is.
   */
  version: number;
  /**
   * Adopt a position without travelling to it.
   *
   * For a node the person has just dragged: React Flow already moved it, and
   * the cache still holds where it used to be. Without this the node would
   * snap back to its old spot on the next projection and glide to the place it
   * was already dropped.
   */
  settle: (id: string, position: XY) => void;
}

/**
 * @param targets    Where every node belongs now.
 * @param originOf   For a node appearing for the first time, the node it should
 *                   emerge from — its parent, so unfolding reads as the cards
 *                   coming out of the one that was clicked rather than fading
 *                   in where they land.
 */
export function useSettlingPositions(
  targets: Target[],
  originOf: (id: string) => string | undefined
): SettlingPositions {
  /* The rendered position of every node, mutated in place by the frame loop.
     Held in a ref rather than in state because it changes sixty times a second
     and only the tick below needs to cause a render. */
  const at = useRef(new Map<string, XY>());
  const from = useRef(new Map<string, XY>());
  const to = useRef(new Map<string, XY>());
  const startedAt = useRef(0);
  const frame = useRef(0);
  const [version, tick] = useState(0);

  /* A version that changes only when a destination actually changes, so a
     re-render for any other reason does not restart the animation mid-flight. */
  const signature = targets
    .map((t) => `${t.id}:${Math.round(t.position.x)},${Math.round(t.position.y)}`)
    .join('|');

  const positionOf = useCallback((id: string) => at.current.get(id), []);

  const settle = useCallback((id: string, position: XY) => {
    at.current.set(id, position);
    from.current.set(id, position);
    to.current.set(id, position);
  }, []);

  useEffect(() => {
    const next = new Map(targets.map((t) => [t.id, t.position]));

    // Nodes that have left the sheet stop being tracked, or the cache grows
    // for the life of the session as phases are unfolded and folded again.
    for (const id of [...at.current.keys()]) {
      if (next.has(id)) continue;
      at.current.delete(id);
      from.current.delete(id);
      to.current.delete(id);
    }

    const instant = prefersReducedMotion();
    let moving = false;

    for (const [id, target] of next) {
      const current = at.current.get(id);
      if (current) {
        if (current.x !== target.x || current.y !== target.y) moving = true;
        from.current.set(id, current);
      } else {
        /* New this frame. It starts on top of its parent and travels out, so
           the unfold is the card it came from opening rather than three cards
           materialising in formation below it. A node with no parent — a phase
           — simply begins where it belongs. */
        const origin = originOf(id);
        const seed = (origin ? at.current.get(origin) : undefined) ?? target;
        at.current.set(id, seed);
        from.current.set(id, seed);
        if (seed.x !== target.x || seed.y !== target.y) moving = true;
      }
      to.current.set(id, target);
    }

    /* Nothing to travel, or a reader who has asked not to watch things
       travel. No frame loop and no tick: this effect runs before the one that
       reads the positions back out, so setting them here is enough for the
       same render to draw them in the right place. */
    if (!moving || instant) {
      for (const [id, target] of next) at.current.set(id, target);
      return;
    }

    startedAt.current = performance.now();
    cancelAnimationFrame(frame.current);

    const step = () => {
      const elapsed = performance.now() - startedAt.current;
      const t = Math.min(elapsed / DURATION, 1);
      const eased = ease(t);
      for (const [id, target] of to.current) {
        const start = from.current.get(id) ?? target;
        at.current.set(id, {
          x: start.x + (target.x - start.x) * eased,
          y: start.y + (target.y - start.y) * eased,
        });
      }
      tick((n) => n + 1);
      if (t < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);

    return () => cancelAnimationFrame(frame.current);
    // `signature` is the real input: it changes exactly when a node's
    // destination does, which is the only thing that should start a run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  return { positionOf, version, settle };
}
