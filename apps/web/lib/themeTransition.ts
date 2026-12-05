/** Circular theme reveal. Its animation is declared in globals.css so the
 * first captured frame is already clipped at the toggle, before JS resumes. */

/** The initiating control and its position in viewport coordinates. */
export interface Origin {
  x: number;
  y: number;
  element?: Element;
}

let activeTransition: ViewTransition | null = null;

/** Save currentTarget while React's event handler still owns it. */
export function originOf(el: Element | null | undefined): Origin | null {
  if (!el?.isConnected) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
    element: el,
  };
}

/** apply must commit the theme and its React state synchronously. */
export function runThemeTransition(origin: Origin | null, apply: () => void): void {
  activeTransition?.skipTransition();

  if (
    typeof document === 'undefined' ||
    typeof document.startViewTransition !== 'function' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    apply();
    return;
  }

  const root = document.documentElement;
  // Settle color/layout transitions BEFORE measuring. Disabling an in-flight
  // nav transition can move the toggle hundreds of pixels from the click.
  root.setAttribute('data-theme-transition', '');
  const from = (origin?.element ? originOf(origin.element) : origin) ??
    originOf(document.querySelector('[data-theme-toggle]'));

  const clear = () => {
    root.removeAttribute('data-theme-transition');
    root.style.removeProperty('--theme-reveal-x');
    root.style.removeProperty('--theme-reveal-y');
    root.style.removeProperty('--theme-reveal-radius');
  };

  // A missing or detached control has no meaningful reveal origin.
  if (!from) {
    activeTransition = null;
    clear();
    apply();
    return;
  }

  const { x, y } = from;
  const radius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  ) + 1;
  root.style.setProperty('--theme-reveal-x', `${x}px`);
  root.style.setProperty('--theme-reveal-y', `${y}px`);
  root.style.setProperty('--theme-reveal-radius', `${radius}px`);

  let transition: ViewTransition;
  try {
    transition = document.startViewTransition(apply);
  } catch {
    activeTransition = null;
    clear();
    apply();
    return;
  }
  activeTransition = transition;

  const cleanup = () => {
    // A skipped transition must not clear a newer reveal's coordinates.
    if (activeTransition !== transition) return;
    activeTransition = null;
    clear();
  };
  void transition.finished.then(cleanup, cleanup);
  void transition.ready.catch(() => transition.skipTransition());
}
