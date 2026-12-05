'use client';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pen, StickyNote, Eraser, Undo2, Redo2, Trash2, Maximize2 } from 'lucide-react';
import {
  DOT_GRID_SIZE,
  EMPTY_SCENE,
  MAX_SCALE,
  MIN_SCALE,
  NOTE_DEFAULT_W,
  STROKE_BASE_WIDTH,
  clampScale,
  clearScene,
  hitTestStroke,
  loadScene,
  newId,
  saveScene,
  smooth,
  strokePolygon,
  toWorld,
} from '@/lib/focusCanvas';
import type { El, Note, Pt, Scene, Stroke, Tone, View } from '@/lib/focusCanvas';

type Tool = 'ink' | 'note' | 'eraser';

/** Scene and its undo stacks move together, so one state holds all three. */
type Doc = { scene: Scene; past: El[][]; future: El[][] };

interface ScratchCanvasProps {
  taskId: string;
  onDirty?: () => void;
  className?: string;
}

const TONE_VAR: Record<Tone, string> = {
  0: '--fg',
  1: '--fg-secondary',
  2: '--fg-tertiary',
};

const HISTORY_CAP = 60;
const ERASER_RADIUS = 11;
const HINT_KEY = 'whatodonext_focus_canvas_hint_v1';

/**
 * A note restored from storage has no inline height, so it would come back
 * clamped to rows={1} with its text hidden until someone typed in it. Sizing
 * happens on mount here and on change in the handler. Module scope keeps the ref
 * identity stable, so React only calls this when a note actually mounts.
 */
function autosize(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
}

export const ScratchCanvas: React.FC<ScratchCanvasProps> = ({ taskId, onDirty, className }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [doc, setDoc] = useState<Doc>(() => ({ scene: loadScene(taskId), past: [], future: [] }));
  const [tool, setTool] = useState<Tool>('ink');
  const [tone, setTone] = useState<Tone>(0);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [hintDismissed, setHintDismissed] = useState(() => {
    try {
      return localStorage.getItem(HINT_KEY) === 'seen';
    } catch {
      return true;
    }
  });
  const [focusedNote, setFocusedNote] = useState<string | null>(null);

  // Live interaction state lives in refs so pointermove never re-renders.
  const drawing = useRef<Pt[] | null>(null);
  const panning = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const draggingNote = useRef<{ id: string; dx: number; dy: number; before: El[]; moved: boolean } | null>(null);
  const dragTo = useRef<{ id: string; x: number; y: number } | null>(null);
  const dragFrame = useRef<number | null>(null);
  const noteEditBefore = useRef<El[] | null>(null);
  const spaceHeld = useRef(false);
  const frame = useRef<number | null>(null);
  // Read inside requestAnimationFrame, so both are synced in a layout effect
  // below — never written during render.
  const sceneRef = useRef<Scene>(EMPTY_SCENE);
  const toneRef = useRef<Tone>(0);

  const scene = doc.scene;
  const els = scene.els;
  const view = scene.view;
  const canUndo = doc.past.length > 0;
  const canRedo = doc.future.length > 0;

  const notes = useMemo(() => els.filter((e): e is Note => e.kind === 'note'), [els]);
  const strokeCount = useMemo(() => els.reduce((n, e) => n + (e.kind === 'stroke' ? 1 : 0), 0), [els]);

  // ------------------------------------------------------------ save

  // The scene loads once, in the state initializer. taskId is stable for this
  // component's life: FocusModeModal is keyed by task id at its callsite, so a
  // different task remounts the whole overlay rather than swapping this prop.
  useEffect(() => {
    if (!taskId) return;
    const t = window.setTimeout(() => saveScene(taskId, doc.scene), 600);
    return () => window.clearTimeout(t);
  }, [doc.scene, taskId]);

  const dismissHint = useCallback(() => {
    setHintDismissed(true);
    try {
      localStorage.setItem(HINT_KEY, 'seen');
    } catch {
      /* nothing to recover — the hint just returns next session */
    }
  }, []);

  // ------------------------------------------------------------ mutation

  const commit = useCallback(
    (next: El[]) => {
      setDoc((d) => ({
        scene: { ...d.scene, els: next },
        past: [...d.past.slice(-HISTORY_CAP + 1), d.scene.els],
        future: [],
      }));
      onDirty?.();
      if (!hintDismissed) dismissHint();
    },
    [onDirty, hintDismissed, dismissHint]
  );

  const undo = useCallback(() => {
    setDoc((d) => {
      if (!d.past.length) return d;
      return {
        scene: { ...d.scene, els: d.past[d.past.length - 1] },
        past: d.past.slice(0, -1),
        future: [...d.future, d.scene.els],
      };
    });
  }, []);

  const redo = useCallback(() => {
    setDoc((d) => {
      if (!d.future.length) return d;
      return {
        scene: { ...d.scene, els: d.future[d.future.length - 1] },
        past: [...d.past, d.scene.els],
        future: d.future.slice(0, -1),
      };
    });
  }, []);

  const clearAll = useCallback(() => {
    commit([]);
    clearScene(taskId);
    setConfirmingClear(false);
  }, [commit, taskId]);

  const setView = useCallback((fn: (v: View) => View) => {
    setDoc((d) => ({ ...d, scene: { ...d.scene, view: fn(d.scene.view) } }));
  }, []);

  /**
   * Records a finished direct manipulation. Dragging a note and typing into one
   * mutate the scene continuously, so they cannot push history per event — one
   * ⌘Z would give back a single pixel or a single letter. Instead the gesture
   * snapshots before it starts and calls this once when it ends, so one ⌘Z
   * reverses the whole drag, or the whole visit to that note.
   */
  const markHistory = useCallback((before: El[]) => {
    setDoc((d) => ({
      ...d,
      past: [...d.past.slice(-HISTORY_CAP + 1), before],
      future: [],
    }));
  }, []);

  // ------------------------------------------------------------ rendering

  const paint = useCallback(() => {
    frame.current = null;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    const cs = getComputedStyle(container);
    const inkFor = (t: Tone) => cs.getPropertyValue(TONE_VAR[t]).trim() || '#888';

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const v = sceneRef.current.view;
    ctx.translate(v.x, v.y);
    ctx.scale(v.scale, v.scale);

    const fill = (pts: Pt[], t: Tone) => {
      const poly = strokePolygon(pts, STROKE_BASE_WIDTH);
      if (poly.length < 3) return;
      ctx.beginPath();
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i += 1) ctx.lineTo(poly[i].x, poly[i].y);
      ctx.closePath();
      ctx.fillStyle = inkFor(t);
      ctx.fill();
    };

    for (const el of sceneRef.current.els) {
      if (el.kind === 'stroke') fill(el.pts, el.tone);
    }
    if (drawing.current && drawing.current.length) fill(smooth(drawing.current), toneRef.current);
  }, []);

  const schedule = useCallback(() => {
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(paint);
  }, [paint]);

  useLayoutEffect(() => {
    sceneRef.current = scene;
    toneRef.current = tone;
    schedule();
  }, [scene, tone, schedule]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver(() => schedule());
    ro.observe(container);
    // The ink colors are CSS variables, so a theme flip must repaint.
    const mo = new MutationObserver(() => schedule());
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [schedule]);

  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      if (dragFrame.current !== null) cancelAnimationFrame(dragFrame.current);
    },
    []
  );

  // ------------------------------------------------------------ pointer

  const rect = () => containerRef.current?.getBoundingClientRect() ?? new DOMRect();

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wantsPan = spaceHeld.current || e.button === 1 || e.altKey;
    e.currentTarget.setPointerCapture(e.pointerId);

    if (wantsPan) {
      panning.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
      return;
    }
    if (e.button !== 0) return;

    const w = toWorld(view, e.clientX, e.clientY, rect());

    if (tool === 'note') {
      const note: Note = { kind: 'note', id: newId(), x: w.x, y: w.y, w: NOTE_DEFAULT_W, text: '' };
      commit([...els, note]);
      setFocusedNote(note.id);
      setTool('ink');
      return;
    }

    if (tool === 'eraser') {
      const r = ERASER_RADIUS / view.scale;
      const kept = els.filter((el) => !(el.kind === 'stroke' && hitTestStroke(el, w.x, w.y, r)));
      if (kept.length !== els.length) commit(kept);
      return;
    }

    drawing.current = [{ x: w.x, y: w.y, p: e.pressure || 0.5 }];
    schedule();
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (panning.current) {
      const p = panning.current;
      setView((v) => ({ ...v, x: p.vx + (e.clientX - p.x), y: p.vy + (e.clientY - p.y) }));
      return;
    }

    const r = rect();

    if (tool === 'eraser' && e.buttons === 1) {
      const w = toWorld(view, e.clientX, e.clientY, r);
      const rad = ERASER_RADIUS / view.scale;
      const kept = els.filter((el) => !(el.kind === 'stroke' && hitTestStroke(el, w.x, w.y, rad)));
      if (kept.length !== els.length) commit(kept);
      return;
    }

    if (!drawing.current) return;
    // Coalesced events give the full sample rate even when frames are dropped.
    const raw = typeof e.nativeEvent.getCoalescedEvents === 'function' ? e.nativeEvent.getCoalescedEvents() : [];
    const samples = raw.length ? raw : [e.nativeEvent];
    for (const s of samples) {
      const w = toWorld(view, s.clientX, s.clientY, r);
      drawing.current.push({ x: w.x, y: w.y, p: s.pressure || 0.5 });
    }
    schedule();
  };

  const endPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    panning.current = null;

    const pts = drawing.current;
    drawing.current = null;
    if (!pts || pts.length === 0) return;
    const stroke: Stroke = { kind: 'stroke', id: newId(), tone, pts: smooth(pts) };
    commit([...els, stroke]);
  };

  // Wheel must be a native non-passive listener; React's onWheel cannot preventDefault.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = container.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        setView((v) => {
          const next = clampScale(v.scale * Math.exp(-e.deltaY * 0.0025));
          // Keep the point under the cursor fixed while scaling.
          const cx = e.clientX - r.left;
          const cy = e.clientY - r.top;
          const k = next / v.scale;
          return { scale: next, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
        });
      } else {
        setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
      }
    };

    container.addEventListener('wheel', onWheel, { passive: false });
    return () => container.removeEventListener('wheel', onWheel);
  }, [setView]);

  // Space pans instead of scrolling, and only while nothing else owns the key.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      // A focused button must still activate on Space, and a note must still
      // receive the character — so the canvas only claims it when the key would
      // otherwise do nothing.
      const el = e.target as HTMLElement | null;
      if (el?.closest?.('button, textarea, input, select, a[href], [role="slider"], [contenteditable="true"]')) {
        return;
      }
      spaceHeld.current = true;
      e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceHeld.current = false;
    };
    const blur = () => {
      spaceHeld.current = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  // ------------------------------------------------------------ notes

  const updateNote = (id: string, patch: Partial<Note>) => {
    setDoc((d) => ({
      ...d,
      scene: {
        ...d.scene,
        els: d.scene.els.map((el) => (el.kind === 'note' && el.id === id ? { ...el, ...patch } : el)),
      },
    }));
    onDirty?.();
  };

  const onNoteBlur = (n: Note) => {
    setFocusedNote((f) => (f === n.id ? null : f));
    const before = noteEditBefore.current;
    noteEditBefore.current = null;
    if (n.text.trim() === '') {
      commit(els.filter((el) => el.id !== n.id));
      return;
    }
    // One entry for the visit, not one per keystroke.
    if (before) {
      const was = before.find((el) => el.id === n.id);
      if (was && was.kind === 'note' && was.text !== n.text) markHistory(before);
    }
  };

  const startNoteDrag = (e: React.PointerEvent, n: Note) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const w = toWorld(view, e.clientX, e.clientY, rect());
    draggingNote.current = { id: n.id, dx: w.x - n.x, dy: w.y - n.y, before: els, moved: false };
  };

  const moveNoteDrag = (e: React.PointerEvent) => {
    const d = draggingNote.current;
    if (!d) return;
    const w = toWorld(view, e.clientX, e.clientY, rect());
    d.moved = true;
    dragTo.current = { id: d.id, x: w.x - d.dx, y: w.y - d.dy };
    // One state write per frame. Pointermove fires far faster than the display.
    if (dragFrame.current !== null) return;
    dragFrame.current = requestAnimationFrame(() => {
      dragFrame.current = null;
      const p = dragTo.current;
      if (p) updateNote(p.id, { x: p.x, y: p.y });
    });
  };

  const endNoteDrag = (e: React.PointerEvent) => {
    const el = e.currentTarget as HTMLElement;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    const d = draggingNote.current;
    draggingNote.current = null;
    if (dragFrame.current !== null) {
      cancelAnimationFrame(dragFrame.current);
      dragFrame.current = null;
    }
    // Land on the last position the pointer actually reached, not the last frame.
    const p = dragTo.current;
    dragTo.current = null;
    if (d && p) updateNote(p.id, { x: p.x, y: p.y });
    if (d?.moved) markHistory(d.before);
  };

  // ------------------------------------------------------------ shortcuts

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.isContentEditable);
      const mod = e.metaKey || e.ctrlKey;

      // A note is a real textarea with its own undo stack. Stealing ⌘Z here would
      // erase a stroke while the user was trying to take back a word.
      if (typing) return;

      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod || e.altKey) return;

      const k = e.key.toLowerCase();
      if (k === 'v') setTool('ink');
      else if (k === 'n') setTool('note');
      else if (k === 'e') setTool('eraser');
      else if (k === '1') setTone(0);
      else if (k === '2') setTone(1);
      else if (k === '3') setTone(2);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  // ------------------------------------------------------------ chrome

  const dotSize = DOT_GRID_SIZE * view.scale;

  const toolBtn = (id: Tool, Icon: typeof Pen, label: string, hint: string) => (
    <button
      key={id}
      type="button"
      onClick={() => setTool(id)}
      aria-label={label}
      aria-pressed={tool === id}
      title={`${label} (${hint})`}
      className="grid h-9 w-9 place-items-center rounded-[var(--r-sm)] transition-colors"
      style={
        tool === id
          ? { background: 'var(--fg)', color: 'var(--bg)' }
          : { color: 'var(--fg-secondary)' }
      }
    >
      <Icon className="h-[17px] w-[17px]" strokeWidth={1.75} />
    </button>
  );

  const iconBtn = (
    onClick: () => void,
    Icon: typeof Pen,
    label: string,
    hint: string,
    disabled = false
  ) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={hint ? `${label} (${hint})` : label}
      className="grid h-9 w-9 place-items-center rounded-[var(--r-sm)] transition-colors disabled:opacity-30"
      style={{ color: 'var(--fg-secondary)' }}
    >
      <Icon className="h-[17px] w-[17px]" strokeWidth={1.75} />
    </button>
  );

  return (
    <div
      ref={containerRef}
      className={`focus-dots relative h-full w-full touch-none overflow-hidden ${className ?? ''}`}
      style={{
        backgroundSize: `${dotSize}px ${dotSize}px`,
        backgroundPosition: `${view.x}px ${view.y}px`,
      }}
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={
          strokeCount === 0
            ? 'Ink layer, empty'
            : `Ink layer, ${strokeCount} ${strokeCount === 1 ? 'stroke' : 'strokes'}`
        }
        className="absolute inset-0 h-full w-full"
        style={{ cursor: tool === 'eraser' ? 'crosshair' : tool === 'note' ? 'copy' : 'crosshair' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
      />

      {/* Notes are real textareas so text editing, IME and screen readers all work. */}
      <div className="pointer-events-none absolute inset-0">
        {notes.map((n) => (
          <div
            key={n.id}
            className="focus-note pointer-events-auto absolute"
            style={{
              transform: `translate(${n.x * view.scale + view.x}px, ${n.y * view.scale + view.y}px) scale(${view.scale})`,
              transformOrigin: '0 0',
              width: n.w,
              background: 'var(--bg-elevated)',
              outline: focusedNote === n.id ? '1px solid var(--ring)' : undefined,
            }}
          >
            <div
              onPointerDown={(e) => startNoteDrag(e, n)}
              onPointerMove={moveNoteDrag}
              onPointerUp={endNoteDrag}
              onPointerCancel={endNoteDrag}
              className="h-4 w-full cursor-grab active:cursor-grabbing"
              aria-hidden="true"
            />
            <textarea
              ref={autosize}
              value={n.text}
              autoFocus={focusedNote === n.id}
              onChange={(e) => {
                updateNote(n.id, { text: e.target.value });
                e.currentTarget.style.height = 'auto';
                e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
              }}
              onFocus={() => {
                setFocusedNote(n.id);
                // Snapshot once per visit, so one ⌘Z takes back the whole edit.
                if (!noteEditBefore.current) noteEditBefore.current = els;
              }}
              onBlur={() => onNoteBlur(n)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') e.currentTarget.blur();
              }}
              aria-label="Canvas note"
              placeholder="Note"
              rows={1}
              className="type-body block w-full resize-none bg-transparent px-3 pb-3 outline-none placeholder:opacity-45"
              style={{ color: 'var(--fg)', caretColor: 'var(--fg)' }}
            />
          </div>
        ))}
      </div>

      {/* Toolbar island */}
      <div
        className="absolute left-1/2 top-4 flex -translate-x-1/2 items-center gap-1 rounded-[var(--r-lg)] p-1"
        style={{
          background: 'var(--bg-elevated)',
          border: '1px solid var(--separator)',
          boxShadow: 'var(--shadow-2)',
        }}
        role="toolbar"
        aria-label="Canvas tools"
      >
        {toolBtn('ink', Pen, 'Ink', 'V')}
        {toolBtn('note', StickyNote, 'Note', 'N')}
        {toolBtn('eraser', Eraser, 'Eraser', 'E')}

        <span className="mx-1 h-5 w-px" style={{ background: 'var(--separator)' }} aria-hidden="true" />

        {([0, 1, 2] as Tone[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              setTone(t);
              setTool('ink');
            }}
            aria-label={['Darkest ink', 'Mid ink', 'Lightest ink'][t]}
            aria-pressed={tone === t}
            title={`${['Darkest', 'Mid', 'Lightest'][t]} ink (${t + 1})`}
            className="grid h-9 w-7 place-items-center"
          >
            <span
              className="block h-[15px] w-[15px] rounded-full transition-transform"
              style={{
                background: `var(${TONE_VAR[t]})`,
                transform: tone === t ? 'scale(1)' : 'scale(0.62)',
                boxShadow: tone === t ? '0 0 0 1.5px var(--bg-elevated), 0 0 0 3px var(--fg)' : undefined,
              }}
            />
          </button>
        ))}

        <span className="mx-1 h-5 w-px" style={{ background: 'var(--separator)' }} aria-hidden="true" />

        {iconBtn(undo, Undo2, 'Undo', '⌘Z', !canUndo)}
        {iconBtn(redo, Redo2, 'Redo', '⇧⌘Z', !canRedo)}

        {confirmingClear ? (
          <div className="flex items-center gap-1 pl-1">
            <button
              type="button"
              onClick={clearAll}
              className="type-label rounded-[var(--r-sm)] px-2 py-1.5"
              style={{ background: 'var(--fg)', color: 'var(--bg)' }}
            >
              Clear all
            </button>
            <button
              type="button"
              onClick={() => setConfirmingClear(false)}
              className="type-label rounded-[var(--r-sm)] px-2 py-1.5"
              style={{ color: 'var(--fg-secondary)' }}
            >
              Keep
            </button>
          </div>
        ) : (
          iconBtn(() => setConfirmingClear(true), Trash2, 'Clear canvas', '', els.length === 0)
        )}
      </div>

      {/* Zoom readout */}
      <div className="absolute bottom-4 right-4 flex items-center gap-1">
        <button
          type="button"
          onClick={() => setView(() => ({ x: 0, y: 0, scale: 1 }))}
          aria-label="Reset view"
          title="Reset view"
          className="type-num rounded-[var(--r-sm)] px-2 py-1.5 text-[12px] transition-colors"
          style={{ color: 'var(--fg-tertiary)' }}
        >
          {Math.round(view.scale * 100)}%
        </button>
        <button
          type="button"
          onClick={() => setView((v) => ({ ...v, scale: clampScale(v.scale >= MAX_SCALE ? MIN_SCALE : v.scale + 0.25) }))}
          aria-label="Zoom in"
          title="Zoom in"
          className="grid h-8 w-8 place-items-center rounded-[var(--r-sm)]"
          style={{ color: 'var(--fg-tertiary)' }}
        >
          <Maximize2 className="h-[15px] w-[15px]" strokeWidth={1.75} />
        </button>
      </div>

      {!hintDismissed && els.length === 0 && (
        <p
          className="type-label pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2 text-center"
          style={{ color: 'var(--fg-tertiary)' }}
        >
          Draw anywhere · N for a note · space-drag to pan
        </p>
      )}
    </div>
  );
};
