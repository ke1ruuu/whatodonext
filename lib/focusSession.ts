/**
 * The running focus session, held outside React.
 *
 * The timer used to live in `FocusModeModal`'s own state, which meant closing
 * the modal destroyed it and reopening started a fresh clock at zero. Worse,
 * both call sites keyed the modal on the promoted task, so finishing anything
 * changed the key, remounted the component and silently reset a session that
 * was still running.
 *
 * A countdown outlives the modal, the page, and a reload, but stops at its
 * deadline. Only an explicit reset starts a new countdown.
 *
 * Elapsed time is never accumulated by ticking. It is derived from the wall
 * clock — a backgrounded tab throttles `setInterval` to roughly once a minute,
 * which would credit a finished 25-minute session with three.
 */

const KEY = 'whatodonext_focus_session_v1';

export interface FocusSession {
  taskId: string;
  goalId: string;
  /** Kept on the session so the pill can name the task without loading a goal. */
  title: string;
  /** The task's estimate at the time it was started. */
  totalSeconds: number;
  /** When the current running segment began, or null while paused. */
  startedAt: number | null;
  /** Milliseconds from segments already closed out. */
  bankedMs: number;
  /**
   * Credited time, which a reset must not erase. The clock can go back to zero;
   * the minutes someone actually spent cannot.
   */
  focusedMs: number;
  running: boolean;
}

let session: FocusSession | null = null;
let hydrated = false;
let deadline: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function read(): FocusSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FocusSession;
    if (!parsed?.taskId || !parsed.goalId ||
      !Number.isFinite(parsed.totalSeconds) || parsed.totalSeconds <= 0 ||
      !Number.isFinite(parsed.bankedMs) || parsed.bankedMs < 0 ||
      !Number.isFinite(parsed.focusedMs) || parsed.focusedMs < 0 ||
      typeof parsed.running !== 'boolean' ||
      (parsed.startedAt !== null && !Number.isFinite(parsed.startedAt))) return null;
    return parsed;
  } catch {
    return null;
  }
}

function persist(next: FocusSession | null) {
  try {
    if (next) window.localStorage.setItem(KEY, JSON.stringify(next));
    else window.localStorage.removeItem(KEY);
  } catch {
    // A private window can refuse storage. The session still works for this
    // tab's lifetime; it just will not survive a reload.
  }
}

function settle(s: FocusSession | null, now = Date.now()): FocusSession | null {
  if (!s || elapsedMs(s, now) < s.totalSeconds * 1000) return s;
  if (!s.running && s.bankedMs === s.totalSeconds * 1000) return s;
  return {
    ...s,
    running: false,
    startedAt: null,
    bankedMs: s.totalSeconds * 1000,
    focusedMs: focusedMs(s, now),
  };
}

function scheduleDeadline() {
  clearTimeout(deadline);
  deadline = undefined;
  if (!session?.running) return;
  const remaining = session.totalSeconds * 1000 - elapsedMs(session);
  deadline = setTimeout(() => {
    const next = settle(session);
    if (next !== session) write(next);
    else scheduleDeadline();
  }, Math.min(remaining, 2_147_483_647));
}

function write(next: FocusSession | null) {
  session = settle(next);
  persist(session);
  scheduleDeadline();
  for (const fn of listeners) fn();
}

/** Lazily read storage once, so the first snapshot already has any live session. */
function current(): FocusSession | null {
  if (!hydrated && typeof window !== 'undefined') {
    hydrated = true;
    const saved = read();
    session = settle(saved);
    if (session !== saved) persist(session);
    scheduleDeadline();
  }
  return session;
}

export function subscribeFocus(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/**
 * The snapshot deliberately excludes elapsed time.
 *
 * `useSyncExternalStore` requires a value that is stable between real changes,
 * and a time-derived number never is — returning one would re-render every
 * consumer on every check. Consumers compute elapsed from `startedAt` and
 * `bankedMs` on their own tick.
 */
export function getFocusSnapshot(): FocusSession | null {
  return current();
}

export function getFocusServerSnapshot(): FocusSession | null {
  return null;
}

/** Milliseconds on the clock right now. */
export function elapsedMs(s: FocusSession | null, now = Date.now()): number {
  if (!s) return 0;
  return Math.min(s.totalSeconds * 1000, s.bankedMs + liveMs(s, now));
}

function liveMs(s: FocusSession, now: number): number {
  const live = s.running && s.startedAt !== null ? Math.max(0, now - s.startedAt) : 0;
  return Math.min(live, Math.max(0, s.totalSeconds * 1000 - s.bankedMs));
}

/** Credit only the countdown; repair banked overtime from older saved sessions. */
export function focusedMs(s: FocusSession | null, now = Date.now()): number {
  if (!s) return 0;
  const overtime = Math.max(0, s.bankedMs - s.totalSeconds * 1000);
  return Math.max(0, s.focusedMs - overtime) + liveMs(s, now);
}

/**
 * Begin a session, or hand back the one already running for this task.
 *
 * Re-entering focus on the task you are already timing must not restart it:
 * that is the whole point. A different task replaces the session, because two
 * concurrent timers is not a thing anyone asked for and the pill could only
 * name one of them.
 */
export function startFocus(task: {
  id: string;
  goalId: string;
  title: string;
  estimatedMinutes: number;
}): FocusSession {
  const live = current();
  if (live && live.taskId === task.id) return live;

  const next: FocusSession = {
    taskId: task.id,
    goalId: task.goalId,
    title: task.title,
    totalSeconds: Math.max(1, task.estimatedMinutes) * 60,
    startedAt: Date.now(),
    bankedMs: 0,
    focusedMs: 0,
    running: true,
  };
  write(next);
  return next;
}

/** Close out the running segment, keeping every earned millisecond. */
export function pauseFocus() {
  const s = current();
  if (!s || !s.running) return;
  const now = Date.now();
  write({
    ...s,
    running: false,
    startedAt: null,
    bankedMs: elapsedMs(s, now),
    focusedMs: focusedMs(s, now),
  });
}

export function resumeFocus() {
  const s = current();
  if (!s || s.running || elapsedMs(s) >= s.totalSeconds * 1000) return;
  write({ ...s, running: true, startedAt: Date.now() });
}

export function toggleFocusRunning() {
  const s = current();
  if (!s) return;
  if (s.running) pauseFocus();
  else resumeFocus();
}

/** The manual restart. The clock returns to zero; credited time does not. */
export function resetFocus() {
  const s = current();
  if (!s) return;
  const now = Date.now();
  write({
    ...s,
    bankedMs: 0,
    focusedMs: focusedMs(s, now),
    startedAt: s.running ? now : null,
  });
}

/** End it. Returns the minutes to credit, so the caller can bank them. */
export function endFocus(): number {
  const s = current();
  if (!s) return 0;
  const minutes = Math.round(focusedMs(s) / 60000);
  write(null);
  return minutes;
}

/** Deleting a roadmap must also remove its independent, persisted countdown. */
export function discardFocusForGoal(goalId: string): void {
  if (current()?.goalId === goalId) write(null);
}

/** Reconcile against the full goal list, including unloaded roadmap summaries. */
export function reconcileFocusGoals(goalIds: readonly string[]): void {
  const s = current();
  if (s && !goalIds.includes(s.goalId)) write(null);
}
