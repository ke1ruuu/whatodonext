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
  MiniMap,
  Panel,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
  type NodeMouseHandler,
  type OnConnectEnd,
  type OnNodeDrag,
  type Viewport,
} from '@xyflow/react';
// base.css carries structure only. The library's full theme is deliberately not
// imported — every visible rule lives in globals.css so the canvas stays inside
// the app's achromatic system.
import '@xyflow/react/dist/base.css';

import { Maximize2, Minus, Pencil, Plus, SquareArrowOutUpRight, Trash2 } from 'lucide-react';
import { wouldCycle } from '@/lib/phaseGraph';
import {
  NODE_W,
  type CanvasExpansion,
  WorkflowGraph,
  toFlowGraph,
} from '@/lib/workflowGraph';
import { useSettlingPositions } from '@/lib/canvasMotion';
import { PhaseNode } from './PhaseNode';
import { TaskNode } from './TaskNode';
import { DetailEdge, GateConnectionLine, GateEdge } from './GateEdge';

// Defined at module scope: React Flow rebuilds its internal component map when
// these change identity, so an inline object would remount every node on every
// render.
const nodeTypes = { phase: PhaseNode, task: TaskNode };
const edgeTypes = { gate: GateEdge, detail: DetailEdge };

const MINIMAP_FROM = 12;

/**
 * How far "fit the whole roadmap" is allowed to zoom out.
 *
 * A true fit of a four-column band into a 402px phone lands around 0.26, where
 * a 15px title renders at four pixels — the whole roadmap on screen and not one
 * word of it readable. Below this the fit stops shrinking and the drawing runs
 * off the edge instead, which panning can solve and illegibility cannot.
 */
const FIT_MIN_ZOOM = 0.45;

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
  graph: WorkflowGraph;
  selectedPhaseId: string | null;
  onSelectPhase: (phaseId: string | null) => void;
  /** Give the canvas the height of the screen rather than a fixed band. */
  fullBleed?: boolean;
  /**
   * Fill whatever the parent gives it, rather than a screen or a fixed band.
   *
   * For the canvas beside the intake conversation, which lives in a column of
   * someone else's height. Also drops the frame: inside a split layout the
   * column edge is already the boundary, and a second border around it would
   * read as a widget on a page rather than as the sheet the workspace shows.
   */
  stretch?: boolean;
  /** Floated over the drawing, top-left: what sheet is this. */
  caption?: React.ReactNode;
  /** Floated over the drawing, bottom: what is being filtered. */
  constraints?: React.ReactNode;
  /** Present these and the canvas becomes editable; omit them and it is a map. */
  onMovePhase?: (phaseId: string, x: number, y: number) => void;
  onConnectPhases?: (fromId: string, toId: string) => void;
  onDisconnectPhases?: (fromId: string, toId: string) => void;
  onCreatePhase?: (at: { x: number; y: number }, fromId?: string) => void;
  onDeletePhase?: (phaseId: string) => void;
  onRenamePhase?: (phaseId: string) => void;
  onOpenPhase?: (phaseId: string) => void;
  inset?: CanvasInset;
  /** A message from the page — a failed save, usually. Outranks the canvas's own. */
  notice?: string | null;
  /** Where the canvas sends its own refusals, so one line reports both. */
  onNotice?: (message: string) => void;
}

/** Bounding box of the drawing, in canvas coordinates. */
function graphBounds(
  nodes: { position: { x: number; y: number }; width: number; height: number }[]
) {
  if (!nodes.length) return { x: 0, y: 0, w: 1, h: 1 };
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.position.x);
    minY = Math.min(minY, n.position.y);
    maxX = Math.max(maxX, n.position.x + n.width);
    maxY = Math.max(maxY, n.position.y + n.height);
  }
  return { x: minX, y: minY, w: Math.max(maxX - minX, 1), h: Math.max(maxY - minY, 1) };
}

interface MenuState {
  phaseId: string;
  x: number;
  y: number;
}

export const RoadmapCanvas: React.FC<RoadmapCanvasProps> = ({
  graph,
  selectedPhaseId,
  onSelectPhase,
  fullBleed,
  stretch,
  caption,
  constraints,
  onMovePhase,
  onConnectPhases,
  onDisconnectPhases,
  onCreatePhase,
  onDeletePhase,
  onRenamePhase,
  onOpenPhase,
  inset,
  notice: externalNotice,
  onNotice,
}) => {
  const editable = Boolean(onMovePhase && onConnectPhases);

  /* What has been opened, and nothing more.
     Every task now arrives from the generator already broken into micro-steps,
     so a six-phase roadmap is a hundred-odd nodes if depth is drawn on the
     strength of having any. The sheet stays the roadmap until a card is asked
     to open, which keeps the opening view the same size whatever the plan
     underneath it weighs. */
  const [expanded, setExpanded] = useState<CanvasExpansion>(() => ({
    phases: new Set<string>(),
    tasks: new Set<string>(),
  }));

  const projected = useMemo(
    () => toFlowGraph(graph, { editable, expanded }),
    [graph, editable, expanded]
  );
  const containerRef = useRef<HTMLDivElement>(null);

  /* A child's parent, for the unfold: a task belongs to its phase and a step to
     its task, and the containment wires already say so. Reading it back off
     them beats threading a second copy of the same fact through the
     projection. */
  const originOf = useCallback(
    (id: string) =>
      projected.edges.find((e) => e.type === 'detail' && e.source === id)?.target,
    [projected.edges]
  );
  const motion = useSettlingPositions(projected.nodes, originOf);
  const [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, zoom: 1 });
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [localNotice, setLocalNotice] = useState<string | null>(null);

  // React Flow renders nodes with visibility:hidden until it has measured them,
  // then reports the size back as a `dimensions` change. Without an
  // onNodesChange handler that change is dropped, the store never marks the
  // nodes measured, and they stay invisible forever — present in the DOM, at
  // the right coordinates, and unpaintable.
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(
    projected.nodes as unknown as Node[]
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(
    projected.edges as unknown as Edge[]
  );

  // Re-project when the goal changes: completing a task moves the promoted
  // node and can open a gate. Measurements already in the store are preserved
  // so this does not send the nodes back to hidden.
  useEffect(() => {
    setNodes((current) => {
      const measured = new Map(current.map((n) => [n.id, n.measured]));
      return (projected.nodes as unknown as Node[]).map((next) => ({
        ...next,
        // Where it is this frame, which is on its way to `next.position`
        // whenever the drawing has just rearranged.
        position: motion.positionOf(next.id) ?? next.position,
        measured: next.measured ?? measured.get(next.id),
        selected: next.id === selectedPhaseId,
      }));
    });
    // `motion.version` is what re-runs this once per frame while the drawing
    // is rearranging; `positionOf` is stable and only reads the positions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projected, selectedPhaseId, setNodes, motion.positionOf, motion.version]);

  useEffect(() => {
    setEdges(projected.edges as unknown as Edge[]);
  }, [projected, setEdges]);

  /* A message that names what went wrong and then gets out of the way. The app
     has no toast system and this canvas is not the place to introduce one. */
  const say = useCallback(
    (message: string) => {
      if (onNotice) {
        onNotice(message);
        return;
      }
      setLocalNotice(message);
      window.setTimeout(
        () => setLocalNotice((n) => (n === message ? null : n)),
        4000
      );
    },
    [onNotice]
  );

  const notice = externalNotice ?? localNotice;

  /* ---- framing -------------------------------------------------------- */

  /**
   * The viewport is computed here rather than delegated to fitView, because the
   * fit has to respect the inspector: framing a roadmap into the full width
   * parks half of it under an open panel.
   */
  const fit = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const b = graphBounds(projected.nodes);
    const pad = el.clientWidth < 640 ? 20 : 72;
    const right = inset?.right ?? 0;
    const left = inset?.left ?? 0;
    const bottom = inset?.bottom ?? 0;
    const w = el.clientWidth - pad * 2 - right - left;
    const h = el.clientHeight - pad * 2 - bottom;
    if (w <= 0 || h <= 0) return;
    const zoom = Math.max(Math.min(w / b.w, h / b.h, 1), FIT_MIN_ZOOM);
    /* Centre the drawing in the space it has — but only when it fits.
       Once the zoom floor has clamped, the drawing is wider than the frame and
       half of `w - b.w * zoom` is negative, which slid the whole graph back
       underneath the dock it was just given room to clear. Overflow goes to
       the right and the bottom, where panning can reach it. */
    setViewport({
      x: left + pad + Math.max(0, (w - b.w * zoom) / 2) - b.x * zoom,
      y: pad + Math.max(0, (h - b.h * zoom) / 2) - b.y * zoom,
      zoom,
    });
  }, [projected.nodes, inset?.right, inset?.left, inset?.bottom]);

  /* Frame on mount and whenever the roadmap itself gains or loses a phase.

     This used to key on the total node count so that a sub-graph could not be
     created off-screen — back when sub-graphs appeared on their own, as the
     result of asking an agent to break an action down. Unfolding is a deliberate
     click on a specific card now, and that card is on screen by definition, so
     reframing the whole drawing in response would take the viewport away from
     the person at the exact moment they were drilling into it. Not keyed on the
     graph either, because completing a task must not yank the view mid-read. */
  const phaseCount = graph.phases.length;
  useEffect(() => {
    const raf = requestAnimationFrame(fit);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phaseCount]);

  /* The container's size, not the window's.

     `window.resize` covers the workspace, where the canvas is the viewport. It
     does not cover a canvas living in a column of someone else's height — the
     intake band opening on a phone, or a split column reflowing — because none
     of those fire a window resize. A drawing framed for a size it no longer
     has is off-centre at best and off-screen at worst. */
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => fit());
    observer.observe(el);
    return () => observer.disconnect();
  }, [fit]);

  /**
   * Keep the selected phase out from under the inspector.
   *
   * Selecting a node opens a panel over the right of the canvas, and the node
   * you just clicked is very often what it covers. Rather than reframing the
   * whole drawing, this slides the viewport the minimum distance that brings
   * the node back into the clear.
   */
  useEffect(() => {
    const el = containerRef.current;
    const right = inset?.right ?? 0;
    const bottom = inset?.bottom ?? 0;
    const leftInset = inset?.left ?? 0;
    if (!el || !selectedPhaseId || (right <= 0 && bottom <= 0 && leftInset <= 0)) return;

    const node = projected.nodes.find((n) => n.id === selectedPhaseId);
    if (!node) return;

    setViewport((v) => {
      let { x, y } = v;

      if (right > 0 || leftInset > 0) {
        const nodeLeft = node.position.x * v.zoom + v.x;
        const nodeRight = nodeLeft + node.width * v.zoom;
        const min = leftInset + 24;
        const max = el.clientWidth - right - 24;
        if (nodeRight > max) x += max - nodeRight;
        else if (nodeLeft < min) x += min - nodeLeft;
      }

      // The sheet takes the bottom of a phone, and the node that opened it is
      // usually exactly what it covers.
      if (bottom > 0) {
        const top = node.position.y * v.zoom + v.y;
        const nodeBottom = top + node.height * v.zoom;
        const limit = el.clientHeight - bottom - 16;
        if (nodeBottom > limit) y += limit - nodeBottom;
        else if (top < 16) y += 16 - top;
      }

      return x === v.x && y === v.y ? v : { ...v, x, y };
    });
  }, [selectedPhaseId, inset?.right, inset?.bottom, inset?.left, projected.nodes]);

  const nudgeZoom = useCallback(
    (factor: number) => {
      const el = containerRef.current;
      if (!el) return;
      const cx = ((inset?.left ?? 0) + el.clientWidth - (inset?.right ?? 0)) / 2;
      const cy = (el.clientHeight - (inset?.bottom ?? 0)) / 2;
      setViewport((v) => {
        const zoom = Math.min(1.6, Math.max(0.3, v.zoom * factor));
        // Zoom about the centre of the visible frame, not the origin.
        return {
          x: cx - ((cx - v.x) / v.zoom) * zoom,
          y: cy - ((cy - v.y) / v.zoom) * zoom,
          zoom,
        };
      });
    },
    [inset?.left, inset?.right, inset?.bottom]
  );

  /* ---- editing -------------------------------------------------------- */

  const dependencies = graph.dependencies;

  /** Rejected at the drop, so an impossible wire is never drawn. */
  const isValidConnection = useCallback(
    (connection: Connection | Edge) => {
      const { source, target } = connection;
      if (!source || !target || source === target) return false;
      if (dependencies.some((d) => d.fromId === source && d.toId === target)) {
        return false;
      }
      return !wouldCycle(dependencies, source, target);
    },
    [dependencies]
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      const { source, target } = connection;
      if (!source || !target || !onConnectPhases) return;
      if (!isValidConnection(connection)) {
        say('That connection would loop the roadmap back on itself.');
        return;
      }
      onConnectPhases(source, target);
    },
    [isValidConnection, onConnectPhases, say]
  );

  /**
   * Letting go over empty canvas makes a phase there.
   *
   * The gesture a node editor teaches: pull a wire out of a node, drop it on
   * nothing, and the thing you were about to connect to gets created already
   * wired. Without it, adding a phase means finding a button and then drawing
   * the connection as a second step.
   */
  const handleConnectEnd: OnConnectEnd = useCallback(
    (event, connectionState) => {
      if (!onCreatePhase) return;
      if (connectionState.isValid) return;

      const fromId = connectionState.fromNode?.id;
      if (!fromId) return;

      /* Only empty canvas makes a phase.
         A wire released over an existing card is someone aiming at that card
         and missing its port by a few pixels — spawning a new phase on top of
         the one they were pointing at is the worst possible reading of the
         gesture. Say why the connection was refused instead, and if the target
         was simply missed, leave the drawing untouched. */
      const toId = connectionState.toNode?.id;
      if (toId) {
        if (toId === fromId) return;
        say(
          dependencies.some((d) => d.fromId === fromId && d.toId === toId)
            ? 'Those phases are already connected.'
            : 'That connection would loop the roadmap back on itself.'
        );
        return;
      }

      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const point = 'changedTouches' in event ? event.changedTouches[0] : event;
      const clientX = (point as { clientX: number }).clientX;
      const clientY = (point as { clientY: number }).clientY;

      // Screen back to canvas coordinates, then offset so the new node lands
      // centred on the pointer rather than hanging off its bottom-right.
      const x = (clientX - rect.left - viewport.x) / viewport.zoom - NODE_W / 2;
      const y = (clientY - rect.top - viewport.y) / viewport.zoom - 60;
      onCreatePhase({ x, y }, fromId);
    },
    [dependencies, onCreatePhase, say, viewport]
  );

  const handleNodeDragStop: OnNodeDrag<Node> = useCallback(
    (_event, node) => {
      // Task nodes are positioned relative to their phase, so only a phase
      // drag is a position anyone meant to save.
      if (node.type !== 'phase') return;
      // React Flow has already put it here; tell the motion cache so the next
      // projection does not animate it back from where it started.
      motion.settle(node.id, node.position);
      onMovePhase?.(node.id, Math.round(node.position.x), Math.round(node.position.y));
    },
    [motion, onMovePhase]
  );

  /* The cut button lives inside an edge React Flow instantiates itself, so
     there is no parent in that tree to pass a callback to. It raises an event
     instead, and the canvas listens for it here. */
  /* The unfold buttons live inside nodes React Flow instantiates itself, so
     there is no parent in that tree to pass a callback to. They raise an event
     and the canvas listens for it here — the same arrangement the gate's cut
     button uses. */
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ id: string; kind: 'phase' | 'task' }>)
        .detail;
      if (!detail) return;
      setExpanded((prev) => {
        if (detail.kind === 'task') {
          const tasks = new Set(prev.tasks);
          if (!tasks.delete(detail.id)) tasks.add(detail.id);
          return { ...prev, tasks };
        }
        const phases = new Set(prev.phases);
        if (phases.add(detail.id) && !prev.phases.has(detail.id)) {
          return { ...prev, phases };
        }
        /* Folding a phase closes whatever was open inside it. Leaving those
           task ids behind would reopen the phase later already drilled two
           levels deep, which is not where anyone left it. */
        phases.delete(detail.id);
        const owned = new Set(
          graph.phases
            .find((p) => p.milestone.id === detail.id)
            ?.milestone.tasks?.map((t) => t.id) ?? []
        );
        const tasks = new Set([...prev.tasks].filter((id) => !owned.has(id)));
        return { phases, tasks };
      });
    };
    el.addEventListener('rc:unfold', handler);
    return () => el.removeEventListener('rc:unfold', handler);
  }, [graph.phases]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !onDisconnectPhases) return;
    const handler = (event: Event) => {
      const id = (event as CustomEvent<{ id: string }>).detail?.id;
      const edge = projected.edges.find((e) => e.id === id);
      if (edge) onDisconnectPhases(edge.source, edge.target);
    };
    el.addEventListener('rc:cut-gate', handler);
    return () => el.removeEventListener('rc:cut-gate', handler);
  }, [onDisconnectPhases, projected.edges]);

  /* ---- pointer and keyboard ------------------------------------------- */

  /** The phase a node belongs to — itself for a phase, its owner for a task. */
  const phaseOf = useCallback(
    (nodeId: string): string | null => {
      if (graph.phases.some((p) => p.milestone.id === nodeId)) return nodeId;
      const owner = graph.phases.find((p) =>
        (p.milestone.tasks || []).some(
          (t) => t.id === nodeId || (t.subtasks || []).some((sub) => sub.id === nodeId)
        )
      );
      return owner?.milestone.id ?? null;
    },
    [graph.phases]
  );

  /* A task node opens the phase that owns it. The sheet is where task detail
     lives, so clicking a step on the canvas takes you to the place that can
     actually show and change it, rather than selecting a node with no panel. */
  const handleNodeClick: NodeMouseHandler = useCallback(
    (_event, node) => {
      setMenu(null);
      onSelectPhase(phaseOf(node.id));
    },
    [onSelectPhase, phaseOf]
  );

  const handleNodeDoubleClick: NodeMouseHandler = useCallback(
    (_event, node) => {
      const phaseId = phaseOf(node.id);
      if (phaseId) onOpenPhase?.(phaseId);
    },
    [onOpenPhase, phaseOf]
  );

  const handleNodeContextMenu: NodeMouseHandler = useCallback(
    (event, node) => {
      // Only phases have a menu: rename and delete are phase operations, and
      // a task's own controls live in the sheet.
      if (!editable || node.type !== 'phase') return;
      event.preventDefault();
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      setMenu({
        phaseId: node.id,
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
      onSelectPhase(node.id);
    },
    [editable, onSelectPhase]
  );

  const handlePaneClick = useCallback(() => {
    setMenu(null);
    onSelectPhase(null);
  }, [onSelectPhase]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      // Never steal a key from something being typed into.
      if (
        target &&
        (target.isContentEditable ||
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      ) {
        return;
      }
      /* Nor from the sheet. It owns its own Escape and Tab, and a nudge key
         pressed while its buttons have focus would move a phase nobody is
         looking at, behind a scrim. */
      if (target?.closest('.rc-sheet-layer')) return;

      if (event.key === 'Escape') {
        if (menu) {
          setMenu(null);
          return;
        }
        if (selectedPhaseId) onSelectPhase(null);
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key === '0') {
        event.preventDefault();
        fit();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && (event.key === '=' || event.key === '+')) {
        event.preventDefault();
        nudgeZoom(1.2);
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key === '-') {
        event.preventDefault();
        nudgeZoom(1 / 1.2);
        return;
      }

      if (!editable || !selectedPhaseId) return;

      // Arrow keys nudge the selected phase — the only way to place a node
      // precisely without a pointer, and the only way at all on a keyboard.
      const step = event.shiftKey ? 40 : 8;
      const delta =
        event.key === 'ArrowLeft'
          ? [-step, 0]
          : event.key === 'ArrowRight'
            ? [step, 0]
            : event.key === 'ArrowUp'
              ? [0, -step]
              : event.key === 'ArrowDown'
                ? [0, step]
                : null;
      if (delta) {
        event.preventDefault();
        const node = projected.nodes.find(
          (n) => n.id === selectedPhaseId && n.type === 'phase'
        );
        if (node) {
          onMovePhase?.(
            selectedPhaseId,
            Math.round(node.position.x + delta[0]),
            Math.round(node.position.y + delta[1])
          );
        }
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    editable,
    fit,
    menu,
    nudgeZoom,
    onMovePhase,
    onSelectPhase,
    projected.nodes,
    selectedPhaseId,
  ]);

  const menuPhase = menu
    ? graph.phases.find((p) => p.milestone.id === menu.phaseId)
    : null;

  return (
    <div
      className={`rc${fullBleed ? ' rc-full' : ''}${stretch ? ' rc-stretch' : ''}`}
      ref={containerRef}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={handleNodeClick}
        onNodeDoubleClick={handleNodeDoubleClick}
        onNodeContextMenu={handleNodeContextMenu}
        onNodeDragStop={handleNodeDragStop}
        onPaneClick={handlePaneClick}
        onConnect={handleConnect}
        onConnectEnd={handleConnectEnd}
        isValidConnection={isValidConnection}
        connectionLineComponent={GateConnectionLine}
        viewport={viewport}
        onViewportChange={setViewport}
        minZoom={0.3}
        maxZoom={1.6}
        nodesDraggable={editable}
        nodesConnectable={editable}
        elementsSelectable
        edgesFocusable={editable}
        proOptions={{ hideAttribution: true }}
        panOnScroll
        selectionOnDrag={false}
        zoomOnDoubleClick={false}
        // Delete is handled here, with a confirmation. React Flow's own
        // shortcut would take a phase and its tasks with no way back.
        deleteKeyCode={null}
      >
        {/* The dot grid is what makes this read as a canvas rather than a
            diagram pasted onto a page. */}
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          size={1.1}
          color="var(--separator-strong)"
        />

        {/* A minimap is dead weight on a roadmap that fits on screen. It earns
            its corner once the drawing is bigger than the window. */}
        {phaseCount >= MINIMAP_FROM && (
          <MiniMap
            className="rc-minimap"
            pannable
            zoomable
            ariaLabel="Roadmap overview"
            nodeColor="var(--separator-strong)"
            maskColor="var(--rc-minimap-mask)"
          />
        )}

        <Panel position="top-right">
          <div className="rc-tools">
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
              onClick={fit}
              aria-label="Fit the whole roadmap in view"
              title="Fit to view (⌘0)"
            >
              <Maximize2 className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </Panel>

        {caption && <Panel position="top-left">{caption}</Panel>}
        {constraints && <Panel position="bottom-center">{constraints}</Panel>}
      </ReactFlow>

      {menu && menuPhase && (
        <>
          {/* Closes the menu on the next click anywhere, including a click that
              is about to land on the canvas behind it. */}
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
            style={{ left: menu.x, top: menu.y }}
            role="menu"
            aria-label={menuPhase.milestone.title}
          >
            <button
              type="button"
              role="menuitem"
              className="rc-menu-item"
              onClick={() => {
                setMenu(null);
                onOpenPhase?.(menu.phaseId);
              }}
            >
              <SquareArrowOutUpRight className="h-3.5 w-3.5" aria-hidden />
              Open phase
            </button>
            <button
              type="button"
              role="menuitem"
              className="rc-menu-item"
              onClick={() => {
                setMenu(null);
                onRenamePhase?.(menu.phaseId);
              }}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden />
              Rename
            </button>
            <span className="rc-menu-sep" aria-hidden />
            <button
              type="button"
              role="menuitem"
              className="rc-menu-item rc-menu-danger"
              onClick={() => {
                setMenu(null);
                onDeletePhase?.(menu.phaseId);
              }}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
              Delete phase
            </button>
          </div>
        </>
      )}

      {notice && (
        <p className="rc-notice" role="status">
          {notice}
        </p>
      )}
    </div>
  );
};
