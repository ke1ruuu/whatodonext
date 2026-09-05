/**
 * Changing appearance, from the switch outward.
 *
 * Flipping `.dark` on <html> is instant — every token changes on the same
 * frame, and the whole page changes colour at once with no indication of what
 * caused it. That is the one moment in this product where a hard cut is a lie:
 * the user pressed a specific button, and the change belongs to that button.
 *
 * So the flip is wrapped in a view transition. The browser holds a picture of
 * the appearance being left, the class is set underneath it, and the new
 * appearance is revealed by a circle grown from the centre of the control that
 * was pressed until it clears the furthest corner of the viewport. The old
 * appearance is not animated at all — it simply sits there and is covered,
 * which is why the sweep reads as one surface arriving over another rather than
 * as a cross-fade.
 *
 * The stripping of the browser's default cross-fade lives in `globals.css`
 * under "Appearance, swept from the switch"; the two halves only work together.
 *
 * Anything the effect needs and cannot have — a browser without the API, or an
 * OS asking for less motion — falls back to the instant flip, which was the
 * whole behaviour before this file existed.
 */

/** Where the sweep starts, in viewport coordinates. */
export interface Origin {
  x: number;
  y: number;
  /** The pressed control's own radius, so the sweep starts at its edge. */
  r?: number;
}

/**
 * The system's soft curve — the same one as `--ease-soft`, spelled out because
 * the Web Animations API takes a curve and not a custom property.
 *
 * Not `--ease`, which is the exponential ease-out everything else on the page
 * arrives on. That curve is 55% travelled in its first tenth, which is right
 * for a small thing appearing and wrong for a wave crossing a whole screen —
 * it leaves the button like a shot and then crawls. This one accelerates in,
 * holds an even speed through the middle where most of the screen is, and
 * settles at the far corner.
 */
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';

/**
 * Long enough to watch the appearance travel — most of a second and a bit — and
 * still short enough that the page is never held hostage by a switch.
 */
const DURATION = 1100;

/**
 * The centre of the control that was pressed. Read it synchronously inside the
 * event handler — React clears `currentTarget` once the handler returns.
 */
export function originOf(el: Element | null | undefined): Origin | null {
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
    r: Math.min(rect.width, rect.height) / 2,
  };
}

/**
 * Run `apply` — which must set the appearance synchronously — underneath a
 * circular reveal centred on `origin`, or on the middle of the viewport when
 * the switch that was pressed has no position of its own.
 */
export function runThemeTransition(origin: Origin | null, apply: () => void): void {
  const canTransition =
    typeof document !== 'undefined' &&
    typeof document.startViewTransition === 'function';

  const reduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (!canTransition || reduced) {
    apply();
    return;
  }

  /* Some switches have no position — the command palette flips appearance from
     a list row that is about to be unmounted. Those sweep from the middle of
     the screen, which is still a place the change came from. */
  const from: Origin =
    origin ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 };

  const transition = document.startViewTransition(() => {
    apply();
  });

  transition.ready
    .then(() => {
      const { x, y } = from;

      /* The distance to the furthest corner. A switch in the top right has to
         throw the circle all the way to the bottom left, so the radius is
         measured, not guessed. */
      const radius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      /* Starting at the switch's own radius rather than at nothing. A circle
         growing from 0px spends its first frames as a speck under the pointer,
         which reads as a pop; starting at the size of the control it came out
         of, the button itself is the first thing to change. */
      const start = from.r ?? 0;

      document.documentElement.animate(
        {
          clipPath: [
            `circle(${start}px at ${x}px ${y}px)`,
            `circle(${radius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: DURATION,
          easing: EASE,
          pseudoElement: '::view-transition-new(root)',
        }
      );
    })
    .catch(() => {
      /* Pressing the switch again mid-sweep skips the transition in flight.
         The class was already set inside the callback, so the appearance is
         correct either way and there is nothing to undo. */
    });
}
