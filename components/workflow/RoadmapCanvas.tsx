'use client';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Panel,
  useNodesState,
  type Edge,
  type Node,
  type NodeMouseHandler,
  type OnNodeDrag,
  type Viewport,
} from '@xyflow/react';
// base.css carries structure only. The library's full theme is deliberately not
// imported — every visible rule lives in globals.css so the canvas stays inside
// the app's achromatic system.
import '@xyflow/react/dist/base.css';

import {
  Check,
  ChevronsDownUp,
  ChevronsUpDown,
  Focus,
  Lock,
  Maximize2,
  Minus,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import type { Goal } from '@/types';
import { wouldCycle } from '@/lib/phaseGraph';
import { type WorkflowGraph, joinTitles } from '@/lib/workflowGraph';
import { counted } from '@/lib/intl';
import {
  type Box,
  type Level,
  type MilestoneFrame,
  type TreeNode,
  ROOT_ID,
  SIZE,
  buildTree,
  focusOf,
  layoutTree,
  milestoneFrames,
  milestoneOf,
  nearestVisible,
  treeLines,
  visibleIds,
} from '@/lib/canvasTree';
import { type ActionId, matchesBinding } from '@/lib/keymap';
import { useKeymap } from '@/lib/useKeymap';
import { TreeNodeCard, type TreeNodeData } from './TreeNodeCard';
import { BranchEdge, type BranchEdgeData } from './BranchEdge';
import { NextMilestone } from './NextMilestone';

// Defined at module scope: React Flow rebuilds its internal component map when
// these change identity, so an inline object would remount every node on every
// render.
const nodeTypes = { tree: TreeNodeCard };
const edgeTypes = { branch: BranchEdge };

/** The furthest out anyone can zoom, and what "fit" is allowed to reach. */
const MIN_ZOOM = 0.2;
const MAX_ZOOM = 1.6;

/**
 * The least an opening frame will zoom to.
 *
 * A 13px title at 0.5 renders at six pixels. Below this the frame stops
 * shrinking and the milestone runs off the edge instead; the fit button still
 * fits, because that is a question someone asked.
 */
const OPEN_MIN_ZOOM = 0.6;
const READING_ZOOM = 1;

/**
 * How much of the next milestone an opening frame leaves showing beside the
 * one in focus, in canvas units — the gap and a card's width. Enough to see
 * there is more, blurred, to the right.
 */
const PEEK = 360;

/** How far in from the open area's edge a milestone lands. */
const LANDING = 28;

const NO_FOLDS: ReadonlyMap<string, boolean> = new Map();

/** The container's size and what floats over it, in its own pixels. */
interface Room {
  w: number;
  h: number;
  head?: Box;
  chrome: Box[];
}

function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export interface CanvasInset {
  /** Space the inspector is occupying, so framing does not park a node under it. */
  right: number;
  /** The same, for the bottom sheet the inspector becomes below 1024px. */
  bottom?: number;
  /** The dock. It floats over the drawing permanently, so the framing owes it
      a band on every fit, not only while a panel happens to be open. */
  left?: number;
}

interface RoadmapCanvasProps {
  /** The plan itself, which folds and focus are remembered against. Null on the intake preview. */
  goal: Goal | null;
  graph: WorkflowGraph;
  selectedPhaseId: string | null;
  onSelectPhase: (id: string | null) => void;
  fullBleed?: boolean;
  stretch?: boolean;
  caption?: React.ReactNode;
  /** Milestone gates, set from a milestone's menu under "Starts after". */
  onConnectPhases?: (fromId: string, toId: string) => void;
  onDisconnectPhases?: (fromId: string, toId: string) => void;
  /** Present this and the canvas becomes editable; omit it and it is a map. */
  onRenameNode?: (kind: Level, id: string, title: string) => void;
  /** Siblings, reordered. Sent as the full new order under one parent. */
  onReorderNodes?: (kind: Level, parentId: string | undefined, ids: string[]) => void;
  /** Add a milestone — gated after `afterId` when one is given. */
  onCreateNode?: (kind: Level, afterId: string | undefined) => void;
  onDeleteNode?: (kind: Level, id: string) => void;
  /** Open a milestone in the milestone view, where the agent and the resources live. */
  onOpenPhase?: (phaseId: string) => void;
  inset?: CanvasInset;
  /** A failed save, said once over the canvas. */
  notice?: string | null;
  /**
   * Blur every milestone but the one in focus. Off for the intake preview,
   * where the whole plan being sketched is the point.
   */
  focusBlur?: boolean;
  /** Something is open over the canvas and owns the keyboard. */
  suspended?: boolean;
  /** Put this node's title into edit, once — a milestone just added is named on its card. */
  renameRequest?: string | null;
}

/** How far the drawn plan reaches, in canvas units, circles included. */
function extentOf(frames: MilestoneFrame[]) {
  if (!frames.length) return { left: 0, top: 0, right: 1, bottom: 1 };
  return {
    left: Math.min(...frames.map((f) => f.left)),
    top: 0,
    right: Math.max(...frames.map((f) => f.right)),
    bottom: Math.max(...frames.map((f) => (f.next ? f.next.y + 24 : f.foot))),
  };
}

interface MenuState {
  id: string;
  x: number;
  y: number;
}

export const RoadmapCanvas: React.FC<RoadmapCanvasProps> = ({
  goal,
  graph,
  selectedPhaseId,
  onSelectPhase,
  fullBleed,
  stretch,
  caption,
  onConnectPhases,
  onDisconnectPhases,
  onRenameNode,
  onReorderNodes,
  onCreateNode,
  onDeleteNode,
  onOpenPhase,
  inset,
  notice,
  focusBlur,
  suspended = false,
  renameRequest = null,
}) => {
  const editable = Boolean(onRenameNode);
  const reorderable = editable && Boolean(onReorderNodes);
  const keymap = useKeymap();
  const containerRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const toolsRef = useRef<HTMLDivElement>(null);

  const [renaming, setRenaming] = useState<string | null>(null);
  /* Adjusted during render rather than in an effect, so the card renders
     straight into its field instead of a frame later. */
  const [askedRename, setAskedRename] = useState<string | null>(null);
  if (renameRequest !== askedRename) {
    setAskedRename(renameRequest);
    if (renameRequest) setRenaming(renameRequest);
  }
  const [menu, setMenu] = useState<MenuState | null>(null);
  /* Deleting a milestone takes a second click on the same menu. */
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, zoom: 1 });
  const [localNotice, setLocalNotice] = useState<string | null>(null);

  /** Said once over the canvas, then gone. */
  const say = useCallback((message: string) => {
    setLocalNotice(message);
    window.setTimeout(() => setLocalNotice((n) => (n === message ? null : n)), 3600);
  }, []);

  const tree = useMemo(() => buildTree(graph), [graph]);

  /* ---- folding --------------------------------------------------------- */

  /* What the person chose to fold or unfold, per goal. Keyed rather than reset
     in an effect, so switching goals never draws one frame of the previous
     goal's folds over the next one's tree. */
  const planKey = goal?.id ?? 'draft';
  const [folds, setFolds] = useState<{ key: string; chosen: ReadonlyMap<string, boolean> }>(
    () => ({ key: planKey, chosen: NO_FOLDS })
  );
  const chosen = folds.key === planKey ? folds.chosen : NO_FOLDS;

  /* A finished branch starts folded. It is done, its insides are the least
     interesting part of the plan, and leaving it open spends the screen on
     work that is behind you. It unfolds like any other. */
  const isFolded = useCallback(
    (id: string) => {
      const choice = chosen.get(id);
      if (choice !== undefined) return choice;
      const node = tree.nodes.get(id);
      return Boolean(
        node && node.kind !== 'roadmap' && node.state === 'done' && node.childIds.length
      );
    },
    [chosen, tree]
  );

  const setFolded = useCallback(
    (entries: [string, boolean][]) => {
      setFolds((prev) => {
        const next = new Map(prev.key === planKey ? prev.chosen : NO_FOLDS);
        for (const [id, folded] of entries) next.set(id, folded);
        return { key: planKey, chosen: next };
      });
    },
    [planKey]
  );

  const visible = useMemo(() => visibleIds(tree, isFolded), [tree, isFolded]);
  const placement = useMemo(() => layoutTree(tree, isFolded), [tree, isFolded]);
  const frames = useMemo(
    () => milestoneFrames(tree, visible, placement),
    [tree, visible, placement]
  );
  const extent = useMemo(() => extentOf(frames), [frames]);

  /** Where `Now` is drawn: on the action, or on whatever has it folded away. */
  const nowAt = useMemo(
    () => nearestVisible(tree, visible, graph.promoted?.promotable.id),
    [tree, visible, graph.promoted]
  );

  /* ---- focus ----------------------------------------------------------- */

  /* The milestone in focus: the one chosen — by its circle, or by clicking
     into it — or else the one holding `Now`. Kept per goal, like the folds. */
  const [picked, setPicked] = useState<{ key: string; id: string } | null>(null);
  const nowMilestone =
    milestoneOf(tree, graph.promoted?.promotable.id) ?? frames[0]?.id;
  const pickedId =
    picked && picked.key === planKey && tree.nodes.has(picked.id) ? picked.id : undefined;
  const focusMilestone = pickedId ?? nowMilestone;

  const sharp = useMemo(
    () => (focusBlur ? focusOf(tree, focusMilestone) : null),
    [focusBlur, tree, focusMilestone]
  );

  /* The inked path leads to the thing being worked on in the milestone in
     focus: what was clicked there, else `Now` if it is there. */
  const toward = useMemo(() => {
    const promoted = graph.promoted?.promotable.id;
    if (!focusBlur) return promoted;
    const inFocus = (id: string | null | undefined) =>
      id && milestoneOf(tree, id) === focusMilestone ? id : undefined;
    return inFocus(selectedPhaseId) ?? inFocus(promoted);
  }, [focusBlur, tree, focusMilestone, selectedPhaseId, graph.promoted]);

  const projected = useMemo(() => {
    const nodes: Node[] = [];
    for (const id of tree.order) {
      if (!visible.has(id)) continue;
      const node = tree.nodes.get(id)!;
      if (node.kind === 'roadmap') continue;
      const { w, h } = SIZE[node.kind];
      const data: TreeNodeData = {
        node,
        folded: isFolded(id),
        flagged: id === nowAt,
        renaming: renaming === id,
        dim: Boolean(sharp && !sharp.has(id)),
      };
      nodes.push({
        id,
        type: 'tree',
        position: placement.get(id) ?? { x: 0, y: 0 },
        width: w,
        height: h,
        measured: { width: w, height: h },
        selected: id === selectedPhaseId,
        // Tasks and steps are reordered by dragging them among their siblings.
        // Milestones are not: their order is the gates', and a drop that
        // snapped back to where the gates put it would read as a refusal.
        draggable: reorderable && node.kind !== 'milestone',
        data,
      });
    }

    const edges: Edge[] = treeLines(tree, visible, toward).map((line) => {
      const target = tree.nodes.get(line.target)!;
      const data: BranchEdgeData = {
        state: target.state,
        route: target.route,
        lit: line.lit,
        dim: Boolean(sharp && !sharp.has(line.target)),
      };
      return {
        id: line.id,
        source: line.source,
        target: line.target,
        sourceHandle: 'down',
        targetHandle: 'in',
        type: 'branch',
        selectable: false,
        focusable: false,
        data,
      };
    });
    /* Siblings share a rail, so paint order decides what that rail looks
       like: faint lines first, the lit way to the thing being worked on last,
       so the darker stroke is always the one on top. */
    const weight = (edge: Edge) => {
      const line = edge.data as BranchEdgeData;
      if (line.lit) return 2;
      return line.dim || line.route === 'off' ? 0 : 1;
    };
    edges.sort((a, b) => weight(a) - weight(b));
    return { nodes, edges };
  }, [tree, visible, placement, isFolded, nowAt, renaming, selectedPhaseId, reorderable, sharp, toward]);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(projected.nodes);

  /* ---- the room -------------------------------------------------------- */

  /* The container, and the islands floating over it — a milestone lands below
     the caption, and the pinned circle keeps clear of whatever floats there. */
  const [room, setRoom] = useState<Room | null>(null);
  const measureRoom = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const origin = el.getBoundingClientRect();
    const boxOf = (node: HTMLElement | null): Box | undefined => {
      if (!node) return undefined;
      const r = node.getBoundingClientRect();
      if (!r.width || !r.height) return undefined;
      return {
        left: r.left - origin.left,
        top: r.top - origin.top,
        right: r.right - origin.left,
        bottom: r.bottom - origin.top,
      };
    };
    const head = boxOf(headRef.current);
    const next: Room = {
      w: el.clientWidth,
      h: el.clientHeight,
      head,
      chrome: [head, boxOf(toolsRef.current)].filter(
        (b): b is Box => Boolean(b)
      ),
    };
    setRoom((prev) =>
      prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next
    );
  }, []);

  /** The open part of the canvas: not under the dock or the inspector. */
  const openArea = useMemo<Box | null>(() => {
    if (!room) return null;
    return {
      left: inset?.left ?? 0,
      right: room.w - (inset?.right ?? 0),
      top: 0,
      bottom: room.h - (inset?.bottom ?? 0),
    };
  }, [room, inset?.left, inset?.right, inset?.bottom]);

  /** Where a milestone lands: in from the left, and below the caption. */
  const landing = useMemo(() => {
    if (!room || !openArea) return null;
    return {
      left: openArea.left + LANDING,
      top: Math.max(LANDING, (room.head?.bottom ?? 0) + 20),
      right: openArea.right - LANDING,
      bottom: openArea.bottom - LANDING,
    };
  }, [room, openArea]);

  /* ---- sliding --------------------------------------------------------- */

  /* Read by the slide, which starts from wherever the view is at that moment
     rather than from the render that created the handler. */
  const viewportRef = useRef(viewport);
  useEffect(() => {
    viewportRef.current = viewport;
  });

  const slideRaf = useRef<number | null>(null);
  const [sliding, setSliding] = useState(false);

  const stopSlide = useCallback(() => {
    if (slideRaf.current === null) return;
    cancelAnimationFrame(slideRaf.current);
    slideRaf.current = null;
    setSliding(false);
  }, []);
  useEffect(() => stopSlide, [stopSlide]);

  /**
   * Glide to a viewport rather than cut to it.
   *
   * The point of the slide is that you watch the plan carry on to the next
   * milestone — a cut would land you somewhere new with no sense of which way
   * you went. Longer distances take a little longer, up to a ceiling.
   */
  const slideTo = useCallback(
    (to: Viewport) => {
      stopSlide();
      const from = viewportRef.current;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setViewport(to);
        return;
      }
      const distance = Math.hypot(to.x - from.x, to.y - from.y);
      const duration = Math.min(760, 320 + distance * 0.16);
      const start = performance.now();
      setSliding(true);
      const step = (now: number) => {
        const t = Math.min((now - start) / duration, 1);
        const e = easeInOut(t);
        setViewport({
          x: from.x + (to.x - from.x) * e,
          y: from.y + (to.y - from.y) * e,
          zoom: from.zoom + (to.zoom - from.zoom) * e,
        });
        if (t < 1) {
          slideRaf.current = requestAnimationFrame(step);
        } else {
          slideRaf.current = null;
          setSliding(false);
        }
      };
      slideRaf.current = requestAnimationFrame(step);
    },
    [stopSlide]
  );

  /**
   * The viewport with a milestone in its place: its tree in from the left of
   * the open area, and — unless the row being read should be kept — its card
   * just below the caption.
   */
  const viewOf = useCallback(
    (milestoneId: string, from: Viewport, keepRow = false): Viewport | null => {
      const frame = frames.find((f) => f.id === milestoneId);
      if (!frame || !landing) return null;
      const z = from.zoom;
      return {
        x: landing.left - frame.left * z,
        y: keepRow ? from.y : landing.top,
        zoom: z,
      };
    },
    [frames, landing]
  );

  /**
   * Why a milestone cannot be entered yet, or nothing when it can.
   *
   * A milestone is entered once its gate is open — the work it waits on is
   * finished. In the plan's own order that is the milestone before it, so the
   * way on opens when the milestone you are in is done, and not before.
   */
  const blockedReason = useCallback(
    (milestoneId: string): string | null => {
      const node = tree.nodes.get(milestoneId);
      if (!node || node.state !== 'locked') return null;
      if (!node.waitsOn) return 'That milestone is still locked.';
      const left = counted(node.waitsOn.remaining, { one: 'task', other: 'tasks' });
      return `Finish ${joinTitles(node.waitsOn.titles)} first · ${left} left`;
    },
    [tree]
  );

  /** Bring a milestone into focus, and slide over to it — if it can be entered. */
  const focusOn = useCallback(
    (milestoneId: string, keepRow = false) => {
      const blocked = blockedReason(milestoneId);
      if (blocked) {
        say(blocked);
        return;
      }
      setPicked({ key: planKey, id: milestoneId });
      const to = viewOf(milestoneId, viewportRef.current, keepRow);
      if (to) slideTo(to);
    },
    [blockedReason, say, planKey, viewOf, slideTo]
  );

  /* ---- framing -------------------------------------------------------- */

  const frame = useCallback(
    (mode: 'fit' | 'open') => {
      if (!landing) return;
      const w = landing.right - landing.left;
      const h = landing.bottom - landing.top;
      if (w <= 0 || h <= 0) return;

      if (mode === 'fit') {
        const across = extent.right - extent.left;
        const down = extent.bottom - extent.top;
        const zoom = Math.max(Math.min(w / across, h / down, 1), MIN_ZOOM);
        setViewport({
          x: landing.left - extent.left * zoom,
          y: landing.top - extent.top * zoom,
          zoom,
        });
        return;
      }

      /* Opening lands on the milestone in focus, at a size where its whole
         width reads and the next one peeks in beside it — blurred, but there,
         so the plan visibly goes on. */
      const focus = frames.find((f) => f.id === focusMilestone) ?? frames[0];
      if (!focus) return;
      const zoom = Math.min(
        Math.max(w / (focus.right - focus.left + PEEK), OPEN_MIN_ZOOM),
        READING_ZOOM
      );
      let y = landing.top;
      // A long milestone opens on the row holding `Now`, not above it.
      const now = nowAt ? placement.get(nowAt) : undefined;
      if (now && milestoneOf(tree, nowAt) === focus.id) {
        const kind = tree.nodes.get(nowAt!)!.kind;
        const foot = (now.y + SIZE[kind].h) * zoom + y;
        if (foot > landing.bottom) {
          y = landing.top + h / 2 - (now.y + SIZE[kind].h / 2) * zoom;
        }
      }
      setViewport({ x: landing.left - focus.left * zoom, y, zoom });
    },
    [landing, extent, frames, focusMilestone, nowAt, placement, tree]
  );

  const fit = useCallback(() => frame('fit'), [frame]);

  /* The latest `frame`, for callers that must not re-subscribe on every
     projection — the resize observer, and the reframe after fold-all. */
  const frameRef = useRef(frame);
  useEffect(() => {
    frameRef.current = frame;
  });

  /* How the plan was last framed, so a container resize repeats that rather
     than replacing it. */
  const framedAs = useRef<'fit' | 'open'>('open');

  /** Set by fold-all and unfold-all, which change the plan too much to leave the view where it was. */
  const reframe = useRef(false);

  useEffect(() => {
    setNodes(projected.nodes);
    if (reframe.current) {
      reframe.current = false;
      framedAs.current = 'open';
      requestAnimationFrame(() => frameRef.current('open'));
    }
  }, [projected.nodes, setNodes]);

  /* Reframed when the plan itself changes — another goal, or nodes added or
     removed — and once the room has first been measured. */
  const planShape = `${planKey}:${tree.order.length}:${room ? 'measured' : 'unmeasured'}`;
  useEffect(() => {
    framedAs.current = 'open';
    const raf = requestAnimationFrame(() => frameRef.current('open'));
    return () => cancelAnimationFrame(raf);
  }, [planShape]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let size = `${el.clientWidth}x${el.clientHeight}`;
    const observer = new ResizeObserver(() => {
      measureRoom();
      // Observing fires once on attach; only a real change is a resize.
      const next = `${el.clientWidth}x${el.clientHeight}`;
      if (next === size) return;
      size = next;
      requestAnimationFrame(() => frameRef.current(framedAs.current));
    });
    for (const node of [el, headRef.current, toolsRef.current]) {
      if (node) observer.observe(node);
    }
    measureRoom();
    return () => observer.disconnect();
  }, [measureRoom]);

  /* The inspector covers most of one side. A node selected under it is panned
     just far enough to sit in the part of the canvas still showing. */
  useEffect(() => {
    const el = containerRef.current;
    const at = selectedPhaseId ? placement.get(selectedPhaseId) : undefined;
    const node = selectedPhaseId ? tree.nodes.get(selectedPhaseId) : undefined;
    if (!el || !at || !node) return;
    const { w, h } = SIZE[node.kind];
    const margin = 24;
    const minX = (inset?.left ?? 0) + margin;
    const maxX = el.clientWidth - (inset?.right ?? 0) - margin;
    const minY = margin;
    const maxY = el.clientHeight - (inset?.bottom ?? 0) - margin;
    setViewport((v) => {
      const sx = at.x * v.zoom + v.x;
      const sy = at.y * v.zoom + v.y;
      let dx = 0;
      let dy = 0;
      if (sx + w * v.zoom > maxX) dx = maxX - (sx + w * v.zoom);
      if (sx + dx < minX) dx = minX - sx;
      if (sy + h * v.zoom > maxY) dy = maxY - (sy + h * v.zoom);
      if (sy + dy < minY) dy = minY - sy;
      return dx || dy ? { ...v, x: v.x + dx, y: v.y + dy } : v;
    });
    // Deliberately not on `placement`: chasing the selection on every layout
    // change would fight the person.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPhaseId, inset?.left, inset?.right, inset?.bottom]);

  const nudgeZoom = useCallback((factor: number) => {
    setViewport((v) => ({
      ...v,
      zoom: Math.min(Math.max(v.zoom * factor, MIN_ZOOM), MAX_ZOOM),
    }));
  }, []);

  /* ---- folding, as gestures -------------------------------------------- */

  const toggle = useCallback(
    (id: string) => {
      const node = tree.nodes.get(id);
      if (!node || node.kind === 'roadmap' || !node.childIds.length) return;
      setFolded([[id, !isFolded(id)]]);
    },
    [tree, isFolded, setFolded]
  );

  const unfoldAll = useCallback(() => {
    reframe.current = true;
    setFolded(
      tree.order
        .filter((id) => id !== ROOT_ID && tree.nodes.get(id)!.childIds.length)
        .map((id) => [id, false])
    );
  }, [tree, setFolded]);

  /** Every milestone folded to its card — the plan at a glance, in a row. */
  const foldToMilestones = useCallback(() => {
    reframe.current = true;
    setFolded(
      (tree.nodes.get(ROOT_ID)?.childIds ?? []).map((id) => [id, true])
    );
  }, [tree, setFolded]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handler = (event: Event) => {
      const id = (event as CustomEvent<{ id: string }>).detail?.id;
      if (id) toggle(id);
    };
    el.addEventListener('rc:toggle', handler);
    return () => el.removeEventListener('rc:toggle', handler);
  }, [toggle]);

  /* ---- editing --------------------------------------------------------- */

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !onRenameNode) return;
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ id: string; title: string }>).detail;
      setRenaming(null);
      if (!detail) return;
      const node = tree.nodes.get(detail.id);
      if (node && detail.title !== node.title) {
        onRenameNode(node.kind, detail.id, detail.title);
      }
    };
    el.addEventListener('rc:rename-commit', handler);
    return () => el.removeEventListener('rc:rename-commit', handler);
  }, [tree, onRenameNode]);

  /** Everything drawn under a node, which travels with it when it is dragged. */
  const drawnBelow = useCallback(
    (id: string): string[] => {
      const out: string[] = [];
      const stack = [...(tree.nodes.get(id)?.childIds ?? [])];
      while (stack.length) {
        const next = stack.pop()!;
        if (!visible.has(next)) continue;
        out.push(next);
        stack.push(...(tree.nodes.get(next)?.childIds ?? []));
      }
      return out;
    },
    [tree, visible]
  );

  /* A task carries its steps with it while it is dragged, so what is being
     moved reads as the whole branch rather than a card torn off its children. */
  const handleNodeDrag: OnNodeDrag<Node> = useCallback(
    (_event, node) => {
      const home = placement.get(node.id);
      if (!home) return;
      const moving = new Set(drawnBelow(node.id));
      if (!moving.size) return;
      const dx = node.position.x - home.x;
      const dy = node.position.y - home.y;
      setNodes((current) =>
        current.map((n) => {
          const at = moving.has(n.id) ? placement.get(n.id) : undefined;
          return at ? { ...n, position: { x: at.x + dx, y: at.y + dy } } : n;
        })
      );
    },
    [drawnBelow, placement, setNodes]
  );

  /**
   * Dropping a task or step among its siblings rewrites their order. Both
   * hang down a rail, so the drop is ranked by height against the siblings'
   * centres, the parent is renumbered, and the layout puts it in place.
   */
  const handleNodeDragStop: OnNodeDrag<Node> = useCallback(
    (_event, node) => {
      const moved = tree.nodes.get(node.id);
      const parent = moved?.parentId ? tree.nodes.get(moved.parentId) : undefined;
      if (!onReorderNodes || !moved || !parent) return;
      const half = SIZE[moved.kind].h / 2;
      const ordered = parent.childIds
        .map((id) => ({
          id,
          y: (id === node.id ? node.position.y : placement.get(id)?.y ?? 0) + half,
        }))
        .sort((a, b) => a.y - b.y)
        .map((n) => n.id);
      if (ordered.join() !== parent.childIds.join()) {
        onReorderNodes(moved.kind, parent.id, ordered);
      } else {
        // Snap it home: the layout is the source of truth for position.
        setNodes(projected.nodes);
      }
    },
    [tree, onReorderNodes, placement, projected.nodes, setNodes]
  );

  /* ---- pointer --------------------------------------------------------- */

  /* Clicking a card selects it, and brings its milestone into focus — sliding
     over only as far as it takes to show that tree, and keeping the row you
     clicked on where it was. A locked milestone stays blurred: selecting one
     of its cards says why rather than entering it. */
  const handleNodeClick: NodeMouseHandler = useCallback(
    (_event, node) => {
      setMenu(null);
      const milestone = milestoneOf(tree, node.id);
      if (focusBlur && milestone && milestone !== focusMilestone) {
        /* Not selected either: selecting opens the milestone's sheet and pans
           the canvas over to it, which is going there by another door. */
        const blocked = blockedReason(milestone);
        if (blocked) {
          say(blocked);
          return;
        }
        onSelectPhase(node.id);
        focusOn(milestone, true);
        return;
      }
      onSelectPhase(node.id);
    },
    [onSelectPhase, tree, focusBlur, focusMilestone, blockedReason, say, focusOn]
  );

  const handleNodeDoubleClick: NodeMouseHandler = useCallback(
    (_event, node) => toggle(node.id),
    [toggle]
  );

  const handleNodeContextMenu: NodeMouseHandler = useCallback(
    (event, node) => {
      if (!editable) return;
      event.preventDefault();
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || !tree.nodes.has(node.id)) return;
      /* The menu alone, without selecting: selecting a milestone opens it in
         the milestone view, which would cover the menu it was opened with. */
      setMenu({
        id: node.id,
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
      setConfirmingDelete(false);
    },
    [tree, editable]
  );

  /* Only a deselect: focus stays where it is, so a stray click on empty canvas
     does not throw the view back to another milestone. */
  const handlePaneClick = useCallback(() => {
    setMenu(null);
    setRenaming(null);
    onSelectPhase(null);
  }, [onSelectPhase]);

  /** Add a milestone: at the end of the plan, or gated after the one given. */
  const addMilestone = useCallback(
    (from: TreeNode | undefined) => {
      if (!onCreateNode) return;
      setMenu(null);
      onCreateNode('milestone', from?.kind === 'milestone' ? from.id : undefined);
    },
    [onCreateNode]
  );

  /* ---- keyboard -------------------------------------------------------- */

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.isContentEditable ||
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      ) {
        return;
      }
      if (suspended) return;

      if (event.key === 'Escape') {
        if (menu) return setMenu(null);
        if (renaming) return setRenaming(null);
        if (selectedPhaseId) return onSelectPhase(null);
        // Nothing left to close: back to the milestone holding `Now`.
        if (pickedId && nowMilestone && pickedId !== nowMilestone) {
          setPicked(null);
          const to = viewOf(nowMilestone, viewportRef.current);
          if (to) slideTo(to);
        }
        return;
      }

      const act = (id: ActionId) => matchesBinding(event, keymap[id]);

      if (act('fitView')) {
        event.preventDefault();
        framedAs.current = 'fit';
        return fit();
      }
      if (act('zoomIn')) {
        event.preventDefault();
        return nudgeZoom(1.2);
      }
      if (act('zoomOut')) {
        event.preventDefault();
        return nudgeZoom(1 / 1.2);
      }
      if (act('expandAll')) {
        event.preventDefault();
        return unfoldAll();
      }
      if (act('collapseAll')) {
        event.preventDefault();
        return foldToMilestones();
      }

      const node = selectedPhaseId ? tree.nodes.get(selectedPhaseId) : undefined;
      if (!node) return;

      if (act('openPhase')) {
        event.preventDefault();
        return toggle(node.id);
      }
      if (!editable) return;
      if (act('branchPhase') && onCreateNode && node.kind === 'milestone') {
        event.preventDefault();
        return addMilestone(node);
      }
      if (act('deletePhase') && onDeleteNode && node.kind !== 'roadmap') {
        event.preventDefault();
        return onDeleteNode(node.kind, node.id);
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    addMilestone,
    editable,
    fit,
    foldToMilestones,
    keymap,
    menu,
    nowMilestone,
    nudgeZoom,
    onCreateNode,
    onDeleteNode,
    onSelectPhase,
    pickedId,
    renaming,
    selectedPhaseId,
    slideTo,
    suspended,
    toggle,
    tree,
    unfoldAll,
    viewOf,
  ]);

  /* ---- the menu -------------------------------------------------------- */

  const menuNode = menu ? tree.nodes.get(menu.id) ?? null : null;

  /* The gates, editable from the milestone they hold back — "what does this
     start after" is asked of the milestone itself, the one place the answer
     is about. */
  const gateChoices = useMemo(() => {
    if (!menuNode || menuNode.kind !== 'milestone') return [];
    if (!onConnectPhases || !onDisconnectPhases) return [];
    const pairs = graph.dependencies;
    return (tree.nodes.get(ROOT_ID)?.childIds ?? [])
      .filter((id) => id !== menuNode.id)
      .map((id) => {
        const gate = pairs.find((d) => d.fromId === id && d.toId === menuNode.id);
        return {
          id,
          title: tree.nodes.get(id)?.title ?? '',
          on: Boolean(gate),
          fixed: Boolean(gate?.generated),
          loops: !gate && wouldCycle(pairs, id, menuNode.id),
        };
      });
  }, [menuNode, graph.dependencies, tree, onConnectPhases, onDisconnectPhases]);

  const menuFolded = menuNode ? isFolded(menuNode.id) : false;

  return (
    <div
      className={`rc${fullBleed ? ' rc-full' : ''}${stretch ? ' rc-stretch' : ''}`}
      ref={containerRef}
      /* A hand on the canvas takes over from a slide in progress. Listened for
         here rather than through React Flow's move events, which also fire for
         the slide's own viewport updates and would cancel it on its first
         frame. */
      onPointerDownCapture={stopSlide}
      onWheelCapture={stopSlide}
    >
      <ReactFlow
        nodes={nodes}
        edges={projected.edges}
        onNodesChange={onNodesChange}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={handleNodeClick}
        onNodeDoubleClick={handleNodeDoubleClick}
        onNodeContextMenu={handleNodeContextMenu}
        onNodeDrag={handleNodeDrag}
        onNodeDragStop={handleNodeDragStop}
        onPaneClick={handlePaneClick}
        viewport={viewport}
        onViewportChange={setViewport}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        nodesDraggable={reorderable}
        nodesConnectable={false}
        elementsSelectable
        edgesFocusable={false}
        proOptions={{ hideAttribution: true }}
        panOnScroll
        selectionOnDrag={false}
        zoomOnDoubleClick={false}
        deleteKeyCode={null}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          size={1.1}
          color="var(--separator-strong)"
        />

        {room && openArea && (
          <NextMilestone
            frames={frames}
            viewport={viewport}
            area={openArea}
            chrome={room.chrome}
            focusId={focusBlur ? focusMilestone : undefined}
            titleOf={(id) => tree.nodes.get(id)?.title ?? ''}
            away={sliding}
            onNext={(id) => focusOn(id)}
            onBlocked={say}
          />
        )}

        <Panel position="top-left">
          <div className="tn-head" ref={headRef}>
            {caption}
            {editable && onCreateNode && (
              <button
                type="button"
                className="tn-add"
                onClick={() => addMilestone(undefined)}
                title="Add a milestone to the roadmap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden />
                <span>milestone</span>
              </button>
            )}
          </div>
        </Panel>

        <Panel position="top-right">
          <div className="rc-tools" ref={toolsRef}>
            <button
              type="button"
              className="rc-tool"
              onClick={foldToMilestones}
              aria-label="Fold to milestones"
              title="Fold to milestones (⌘⇧U)"
            >
              <ChevronsDownUp className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="button"
              className="rc-tool"
              onClick={unfoldAll}
              aria-label="Unfold everything"
              title="Unfold everything (⌘⇧E)"
            >
              <ChevronsUpDown className="h-4 w-4" aria-hidden />
            </button>
            <span className="rc-tools-sep" aria-hidden />
            <button
              type="button"
              className="rc-tool"
              data-step
              onClick={() => nudgeZoom(1 / 1.2)}
              aria-label="Zoom out"
              title="Zoom out (⌘−)"
            >
              <Minus className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="button"
              className="rc-tool"
              data-step
              onClick={() => nudgeZoom(1.2)}
              aria-label="Zoom in"
              title="Zoom in (⌘+)"
            >
              <Plus className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="button"
              className="rc-tool"
              onClick={() => {
                framedAs.current = 'fit';
                fit();
              }}
              aria-label="Fit the roadmap in view"
              title="Fit to view (⌘0)"
            >
              <Maximize2 className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </Panel>

      </ReactFlow>

      {menu && menuNode && (
        <>
          <button
            type="button"
            className="rc-menu-scrim"
            aria-label="Close menu"
            onClick={() => setMenu(null)}
            onContextMenu={(event) => {
              event.preventDefault();
              setMenu(null);
            }}
          />
          <div
            className="rc-menu"
            style={{
              left: menu.x,
              top: menu.y,
              maxHeight: `calc(100% - ${menu.y}px - 12px)`,
            }}
            role="menu"
            aria-label={menuNode.title}
          >
            {menuNode.kind === 'milestone' && onOpenPhase && (
              <button
                type="button"
                role="menuitem"
                className="rc-menu-item"
                onClick={() => {
                  setMenu(null);
                  onOpenPhase(menuNode.id);
                }}
              >
                <Focus className="h-3.5 w-3.5" aria-hidden />
                Open
              </button>
            )}
            {menuNode.kind === 'milestone' && onCreateNode && (
              <button
                type="button"
                role="menuitem"
                className="rc-menu-item"
                onClick={() => addMilestone(menuNode)}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden />
                Add milestone after
              </button>
            )}

            {menuNode.childIds.length > 0 && (
              <button
                type="button"
                role="menuitem"
                className="rc-menu-item"
                onClick={() => {
                  setMenu(null);
                  toggle(menuNode.id);
                }}
              >
                {menuFolded ? (
                  <ChevronsUpDown className="h-3.5 w-3.5" aria-hidden />
                ) : (
                  <ChevronsDownUp className="h-3.5 w-3.5" aria-hidden />
                )}
                {menuFolded ? 'Unfold branch' : 'Fold branch'}
              </button>
            )}

            <button
              type="button"
              role="menuitem"
              className="rc-menu-item"
              onClick={() => {
                setMenu(null);
                setRenaming(menuNode.id);
              }}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden />
              Rename
            </button>

            {gateChoices.length > 0 && (
              <>
                <span className="rc-menu-sep" aria-hidden />
                <span className="rc-menu-label">Starts after</span>
                {gateChoices.map((choice) => (
                  <button
                    key={choice.id}
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={choice.on}
                    className="rc-menu-item rc-menu-check"
                    disabled={choice.fixed || choice.loops}
                    title={
                      choice.fixed
                        ? 'Part of the generated roadmap'
                        : choice.loops
                          ? 'That would loop the plan back on itself'
                          : undefined
                    }
                    onClick={() => {
                      if (choice.on) onDisconnectPhases?.(choice.id, menuNode.id);
                      else onConnectPhases?.(choice.id, menuNode.id);
                    }}
                  >
                    <span className="rc-menu-tick" aria-hidden>
                      {choice.fixed ? (
                        <Lock className="h-3 w-3" />
                      ) : choice.on ? (
                        <Check className="h-3 w-3" />
                      ) : null}
                    </span>
                    <span className="truncate">{choice.title}</span>
                  </button>
                ))}
              </>
            )}

            {onDeleteNode && (
              <>
                <span className="rc-menu-sep" aria-hidden />
                {confirmingDelete && menuNode.kind === 'milestone' ? (
                  <div className="rc-menu-confirm" role="alertdialog" aria-label="Delete milestone">
                    <p>
                      Delete <strong>{menuNode.title}</strong>
                      {menuNode.childIds.length
                        ? ` and its ${counted(menuNode.childIds.length, { one: 'task', other: 'tasks' })}`
                        : ''}
                      ? This can’t be undone.
                    </p>
                    <button
                      type="button"
                      className="rc-menu-item rc-menu-danger"
                      autoFocus
                      onClick={() => {
                        setMenu(null);
                        onDeleteNode(menuNode.kind, menuNode.id);
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      Delete it
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    className="rc-menu-item rc-menu-danger"
                    onClick={() => {
                      if (menuNode.kind === 'milestone') return setConfirmingDelete(true);
                      setMenu(null);
                      onDeleteNode(menuNode.kind, menuNode.id);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    Delete {menuNode.kind}
                  </button>
                )}
              </>
            )}
          </div>
        </>
      )}

      {(notice ?? localNotice) && (
        <p className="rc-notice" role="status">
          {notice ?? localNotice}
        </p>
      )}
    </div>
  );
};
