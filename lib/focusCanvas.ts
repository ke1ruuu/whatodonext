/**
 * The element model behind the focus canvas.
 *
 * Ink and notes live in ONE ordered list so a single undo stack covers both —
 * erasing a stroke and deleting a note are the same operation to the caller.
 * Nothing here touches React or the DOM; the renderer owns all of that.
 */

export type Tone = 0 | 1 | 2; // 0 -> --fg, 1 -> --fg-secondary, 2 -> --fg-tertiary

export type Pt = { x: number; y: number; p: number }; // world coords, p = pressure 0..1

export type Stroke = { kind: 'stroke'; id: string; tone: Tone; pts: Pt[] };
export type Note = { kind: 'note'; id: string; x: number; y: number; w: number; text: string };
export type El = Stroke | Note;

export type View = { x: number; y: number; scale: number };
export type Scene = { els: El[]; view: View };

export const MIN_SCALE = 0.25;
export const MAX_SCALE = 4;

/** World units between grid dots. The renderer and any snap logic read this. */
export const DOT_GRID_SIZE = 22;

export const NOTE_DEFAULT_W = 208;
export const STROKE_BASE_WIDTH = 3.2;

/** Past this a scene stops being a scratchpad, and localStorage stops being free. */
const MAX_ELEMENTS = 1200;
/** Scenes are kept for the most recent N tasks, newest first. */
const MAX_TASKS = 24;

export const EMPTY_SCENE: Scene = { els: [], view: { x: 0, y: 0, scale: 1 } };

// ---------------------------------------------------------------- identity

let idCounter = 0;

export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  idCounter += 1;
  const t = typeof performance !== 'undefined' ? Math.floor(performance.now() * 1000) : idCounter;
  return `e${t.toString(36)}${idCounter.toString(36)}`;
}

// ---------------------------------------------------------------- geometry

export function clampScale(s: number): number {
  if (!Number.isFinite(s)) return 1;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));
}

export function toWorld(v: View, clientX: number, clientY: number, rect: DOMRect) {
  return {
    x: (clientX - rect.left - v.x) / v.scale,
    y: (clientY - rect.top - v.y) / v.scale,
  };
}

export function toScreen(v: View, x: number, y: number, rect: DOMRect) {
  return {
    x: x * v.scale + v.x + rect.left,
    y: y * v.scale + v.y + rect.top,
  };
}

const MIN_DIST = 1.2; // world px; closer samples are jitter, not intent

/**
 * Decimate then subdivide. One Chaikin pass is enough to kill the polyline
 * facets you otherwise see at scale > 2, and it keeps both endpoints exact so
 * a stroke still starts and ends where the pointer did.
 */
export function smooth(pts: Pt[]): Pt[] {
  if (pts.length < 3) return pts.slice();

  const keep: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i += 1) {
    const last = keep[keep.length - 1];
    const dx = pts[i].x - last.x;
    const dy = pts[i].y - last.y;
    const far = dx * dx + dy * dy >= MIN_DIST * MIN_DIST;
    if (far) keep.push(pts[i]);
    else if (i === pts.length - 1) keep[keep.length - 1] = pts[i];
  }
  if (keep.length < 3) return keep;

  const out: Pt[] = [keep[0]];
  for (let i = 0; i < keep.length - 1; i += 1) {
    const a = keep[i];
    const b = keep[i + 1];
    out.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25, p: a.p * 0.75 + b.p * 0.25 });
    out.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75, p: a.p * 0.25 + b.p * 0.75 });
  }
  out.push(keep[keep.length - 1]);
  return out;
}

/**
 * A variable-width outline to fill, not a path to stroke. This is the whole
 * difference between ink and a 2px line: width tracks stylus pressure when the
 * device reports it, and falls back to velocity (fast = thin) when it does not,
 * which is every mouse and trackpad. Returns a closed polygon: down one side,
 * back along the other.
 */
export function strokePolygon(pts: Pt[], baseWidth: number): Array<{ x: number; y: number }> {
  const n = pts.length;
  if (n === 0) return [];

  if (n === 1) {
    const r = baseWidth * 0.5;
    const dot: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 14; i += 1) {
      const a = (i / 14) * Math.PI * 2;
      dot.push({ x: pts[0].x + Math.cos(a) * r, y: pts[0].y + Math.sin(a) * r });
    }
    return dot;
  }

  // Mice report a constant 0.5; a real stylus varies. Range, not value, tells us which.
  let pMin = 1;
  let pMax = 0;
  for (const p of pts) {
    if (p.p < pMin) pMin = p.p;
    if (p.p > pMax) pMax = p.p;
  }
  const hasPressure = pMax - pMin > 0.04;

  const speed = new Array<number>(n).fill(0);
  for (let i = 1; i < n; i += 1) {
    speed[i] = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  speed[0] = speed[1] ?? 0;

  // Unsmoothed speed makes the width chatter on every sample.
  const sm = speed.map((_, i) => {
    const a = speed[Math.max(0, i - 1)];
    const b = speed[i];
    const c = speed[Math.min(n - 1, i + 1)];
    return (a + b + b + c) / 4;
  });

  const taperSpan = Math.max(1, Math.min(6, (n - 1) / 2));
  const halfAt = (i: number) => {
    let t: number;
    if (hasPressure) {
      t = 0.35 + pts[i].p * 0.9;
    } else {
      const s = Math.min(1, sm[i] / 9);
      t = 1.15 - s * 0.55;
    }
    const fromEnd = Math.min(i, n - 1 - i) / taperSpan;
    const taper = Math.max(0.28, Math.min(1, fromEnd));
    return baseWidth * 0.5 * t * taper;
  };

  const left: Array<{ x: number; y: number }> = [];
  const right: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < n; i += 1) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(n - 1, i + 1)];
    let dx = next.x - prev.x;
    let dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const h = halfAt(i);
    left.push({ x: pts[i].x - dy * h, y: pts[i].y + dx * h });
    right.push({ x: pts[i].x + dy * h, y: pts[i].y - dx * h });
  }
  right.reverse();
  return left.concat(right);
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Stroke-level hit test — the eraser removes whole strokes, as Excalidraw does. */
export function hitTestStroke(s: Stroke, wx: number, wy: number, r: number): boolean {
  const pts = s.pts;
  if (pts.length === 0) return false;
  if (pts.length === 1) return Math.hypot(wx - pts[0].x, wy - pts[0].y) <= r;
  for (let i = 1; i < pts.length; i += 1) {
    if (distToSegment(wx, wy, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y) <= r) return true;
  }
  return false;
}

// ---------------------------------------------------------------- persistence

const KEY = 'whatodonext_focus_canvas_v1';
const SCHEMA = 1;

type Persisted = { v: number; order: string[]; scenes: Record<string, Scene> };

const q = (n: number) => Math.round(n * 100) / 100;

function shrink(scene: Scene): Scene {
  const els = scene.els.slice(-MAX_ELEMENTS).map((el): El => {
    if (el.kind === 'stroke') {
      return {
        ...el,
        pts: el.pts.map((p) => ({ x: q(p.x), y: q(p.y), p: Math.round(p.p * 100) / 100 })),
      };
    }
    return { ...el, x: q(el.x), y: q(el.y), w: q(el.w) };
  });
  return {
    els,
    view: { x: q(scene.view.x), y: q(scene.view.y), scale: q(scene.view.scale) },
  };
}

function readAll(): Persisted {
  const empty: Persisted = { v: SCHEMA, order: [], scenes: {} };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Persisted;
    if (!parsed || parsed.v !== SCHEMA || typeof parsed.scenes !== 'object') return empty;
    return {
      v: SCHEMA,
      order: Array.isArray(parsed.order) ? parsed.order : [],
      scenes: parsed.scenes,
    };
  } catch {
    return empty;
  }
}

function writeAll(next: Persisted): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch (e) {
    // Quota, or Safari private mode. A scratchpad is not worth throwing over.
    console.error('Failed to save focus canvas', e);
  }
}

function isScene(s: unknown): s is Scene {
  if (!s || typeof s !== 'object') return false;
  const c = s as Scene;
  return Array.isArray(c.els) && !!c.view && typeof c.view.scale === 'number';
}

export function loadScene(taskId: string): Scene {
  if (!taskId) return EMPTY_SCENE;
  const all = readAll();
  const found = all.scenes[taskId];
  if (!isScene(found)) return EMPTY_SCENE;
  return { els: found.els, view: { ...found.view, scale: clampScale(found.view.scale) } };
}

export function saveScene(taskId: string, scene: Scene): void {
  if (!taskId) return;
  const all = readAll();
  all.scenes[taskId] = shrink(scene);
  all.order = [taskId, ...all.order.filter((id) => id !== taskId)];
  while (all.order.length > MAX_TASKS) {
    const drop = all.order.pop();
    if (drop) delete all.scenes[drop];
  }
  writeAll(all);
}

export function clearScene(taskId: string): void {
  if (!taskId) return;
  const all = readAll();
  delete all.scenes[taskId];
  all.order = all.order.filter((id) => id !== taskId);
  writeAll(all);
}
