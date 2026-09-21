import { FilterOptions, Goal, Milestone, PhaseDependency, TaskItem } from '@/types';
import {
  effectiveDependencies,
  PhaseGate,
  PhaseState,
  resolveGates,
  topoOrder,
} from '@/lib/phaseGraph';

/**
 * Derives the dependency graph the workflow page draws.
 *
 * The shape follows the generator: `services/agents/app/domain.py` makes every
 * task in phase N depend on *all* of phase N-1, and leaves tasks within a phase
 * as siblings. So the real dependency is a gate between phases, not an edge
 * between tasks — drawing task-to-task edges would render n×m lines that all
 * mean the same single thing.
 *
 * Those gates are now the user's to rewire, and live in `goal.dependencies`.
 * `lib/phaseGraph.ts` owns resolving them; this file turns the result into
 * something to draw. Prerequisites on the task are still the source of truth
 * for whether something is blocked *inside* an open phase.
 */

export type NodeState = 'done' | 'current' | 'available' | 'locked';
export type { PhaseState };

export interface GraphNode {
  task: TaskItem;
  milestone: Milestone;
  state: NodeState;
  /** Set on locked nodes: what has to finish first, in words. */
  blockedBy?: string;
  /**
   * What you would actually do here — `task` itself, or the best of its steps
   * once it has been broken down.
   *
   * A decomposed task is a container, not an action: the point of breaking it
   * into micro-steps is that the step is the thing you sit down and do. So the
   * canvas keeps counting, drawing and locking at the task level, and this is
   * the one place that descends to the leaf. Focus mode opens it, and the
   * sub-graph gives it the `Now` badge.
   */
  promotable: TaskItem;
  /** That action suits the time and energy the person said they have. */
  fits: boolean;
}

export interface GraphPhase {
  milestone: Milestone;
  nodes: GraphNode[];
  state: PhaseState;
  doneCount: number;
  totalCount: number;
  /** Longest path from a root. Position in the plan, now that order is only a tiebreak. */
  depth: number;
  /** The gate standing before this phase. Absent when nothing feeds it. */
  gate?: { open: boolean; remaining: number; upstream: Milestone[] };
  /** Unfinished actions here that suit the constraint. Total count when there is none. */
  fitCount: number;
  /** `fitCount > 0`: this phase is a stop on the route the constraint lights up. */
  onRoute: boolean;
}

/**
 * What the time-and-energy constraint found on the roadmap.
 *
 * Setting a constraint used to be invisible: it nudged the score behind the
 * promoted action and changed nothing a person could see. It draws a route
 * now — the phases holding work that suits the state they are actually in —
 * and this is the sentence that route can say about itself.
 */
export interface RouteSummary {
  /** Time or energy is set, so the canvas is lighting a route rather than all of it. */
  constrained: boolean;
  /** The constraint that drew it, carried so the projection can test a step against it. */
  filters: FilterOptions;
  /**
   * Fitting actions in a phase whose gate is open — the ones a person could
   * start on right now.
   *
   * Split from `ahead` because the difference is the whole answer. A route
   * that reports "10 fit" while every one of them is behind a closed gate has
   * told someone with twenty minutes that they have ten things to choose from,
   * and they have none.
   */
  ready: number;
  /** Fitting actions further along the route, still gated. */
  ahead: number;
  /** Phases holding at least one fitting action, open or gated. */
  phases: number;
  /**
   * The nearest looser setting with work behind it, offered when the current
   * one has none. A constraint that finds nothing is a dead end unless the way
   * out is in the same place as the wall.
   */
  relief?: FilterOptions;
}

export interface WorkflowGraph {
  phases: GraphPhase[];
  /** The single node the UI puts the user on. Named `promoted` rather than
      `current` because React Compiler treats a `.current` field as a ref. */
  promoted: GraphNode | null;
  /** The edges as resolved — stored ones, or the synthesized linear chain. */
  dependencies: PhaseDependency[];
  doneCount: number;
  totalCount: number;
  /** True once every task is complete. */
  finished: boolean;
  /** The route the current time and energy setting lights up. */
  route: RouteSummary;
}

function taskIsBlocked(task: TaskItem, completed: Set<string>): boolean {
  if (!task.prerequisites || task.prerequisites.length === 0) return false;
  return task.prerequisites.some((id) => !completed.has(id));
}

/**
 * The actions a task is actually offering right now.
 *
 * Its unfinished, unblocked steps once it has been broken down; the task
 * itself when it has not, or when every step under it is already done and the
 * task is somehow still open. Never empty, so callers can take the best of it
 * without a fallback.
 */
function leavesOf(task: TaskItem, completed: Set<string>): TaskItem[] {
  const steps = (task.subtasks ?? []).filter(
    (sub) => !sub.isCompleted && !taskIsBlocked(sub, completed)
  );
  return steps.length ? steps : [task];
}

/** Time or energy is set, so there is a route to draw rather than a whole map. */
export function isConstrained(filters: FilterOptions): boolean {
  return (
    filters.maxMinutes !== undefined ||
    (filters.energyLevel !== undefined && filters.energyLevel !== 'any')
  );
}

/**
 * Does this action suit the state the person said they are in?
 *
 * Time is a ceiling — "I have thirty minutes" rules out the hour-long task and
 * nothing else. Energy is an exact level, and deliberately so: a low-energy
 * task is *suited to low energy*, not merely survivable at high, and matching
 * exactly is what makes Low, Mid and High light three genuinely different
 * routes instead of three nested subsets of the same one.
 *
 * Note this is a different question from `scoreTask`'s. Scoring ranks the
 * actions that qualify; this decides which ones qualify at all.
 */
export function taskFits(task: TaskItem, filters: FilterOptions): boolean {
  if (filters.maxMinutes !== undefined && task.estimatedMinutes > filters.maxMinutes) {
    return false;
  }
  if (
    filters.energyLevel !== undefined &&
    filters.energyLevel !== 'any' &&
    task.energyLevel !== filters.energyLevel
  ) {
    return false;
  }
  return true;
}

/** The rungs the constraint island offers, loosest last. */
const TIME_RUNGS: (number | undefined)[] = [15, 30, 60, undefined];

/**
 * The nearest loosening of a constraint that actually has work behind it.
 *
 * Tried in order of how much of the person's own answer it discards: more
 * time first, because "I have a bit longer" is the smaller concession, then
 * their energy, then both. Returns nothing when the roadmap has no unfinished
 * work left to find under any setting.
 */
function nearestRelief(
  pool: TaskItem[],
  filters: FilterOptions
): FilterOptions | undefined {
  const has = (next: FilterOptions) => pool.some((task) => taskFits(task, next));

  // Strictly looser rungs only. Keyed on the value rather than on the index,
  // so a `maxMinutes` the island never offered still relaxes upward instead of
  // being handed a tighter rung as "relief".
  const current = filters.maxMinutes;
  const looser = TIME_RUNGS.filter(
    (rung) => current !== undefined && (rung === undefined || rung > current)
  );
  for (const maxMinutes of looser) {
    const next = { ...filters, maxMinutes };
    if (has(next)) return next;
  }

  const relaxedEnergy: FilterOptions = { ...filters, energyLevel: 'any' };
  if (has(relaxedEnergy)) return relaxedEnergy;

  const cleared: FilterOptions = { ...filters, maxMinutes: undefined, energyLevel: 'any' };
  return has(cleared) ? cleared : undefined;
}

/**
 * How good a next action this is.
 *
 * The only scorer in the app. There used to be a second one in
 * `lib/nextActionEngine.ts` with the same weights and a different candidate
 * set — it ranked steps, this ranked tasks — so the canvas and focus mode
 * routinely named different actions from the same roadmap. That file is gone
 * and this is what both read.
 */
function scoreTask(
  task: TaskItem,
  depth: number,
  filters: FilterOptions,
  /**
   * Where this candidate sits in its phase, as a rank the whole phase shares.
   *
   * Not `task.order`, because a micro-step's order counts from one inside its
   * own parent: step 1 of the fourth action and step 1 of the first action
   * both carry order 1, and ranking them against each other on that number
   * throws away which action the phase does first. The caller folds the parent
   * in, so a whole action's worth of precedence outweighs a step's.
   */
  rank: number
): number {
  let score = 100;
  // Depth, not `milestone.order`: two phases running in parallel are equally
  // next, and ordering them by the number they happened to be created with
  // would pick a winner the plan does not have.
  score -= depth * 20;
  score -= (rank - 1) * 5;
  if (task.parentTaskId) score += 35;

  if (filters.maxMinutes) {
    score += task.estimatedMinutes <= filters.maxMinutes ? 30 : -40;
  }
  if (filters.energyLevel && filters.energyLevel !== 'any') {
    if (task.energyLevel === filters.energyLevel) score += 25;
    else if (filters.energyLevel === 'low' && task.energyLevel === 'high') score -= 35;
  }
  if (filters.context && filters.context !== 'any' && task.context === filters.context) {
    score += 20;
  }
  return score;
}

/** "Research and Backend" — an upstream list a sentence can hold. */
export function joinTitles(titles: string[]): string {
  if (titles.length === 0) return '';
  if (titles.length === 1) return titles[0];
  if (titles.length === 2) return `${titles[0]} and ${titles[1]}`;
  return `${titles.slice(0, -1).join(', ')}, and ${titles[titles.length - 1]}`;
}

export function buildWorkflowGraph(
  goal: Goal | null,
  filters: FilterOptions = {},
  /**
   * Tasks the user has pushed aside with "Not now". They stay available and
   * keep their place in the phase — they are simply not promoted while a
   * sibling can take the slot. Without this a one-at-a-time page can trap
   * someone on a task they cannot start.
   */
  deferred: ReadonlySet<string> = new Set()
): WorkflowGraph {
  const constrained = isConstrained(filters);
  const empty: WorkflowGraph = {
    phases: [],
    promoted: null,
    dependencies: [],
    doneCount: 0,
    totalCount: 0,
    finished: false,
    route: { constrained, filters, ready: 0, ahead: 0, phases: 0 },
  };
  if (!goal?.milestones?.length) return empty;

  const dependencies = effectiveDependencies(goal);
  const gates = resolveGates(goal.milestones, dependencies);

  // Drawn and read in dependency order, so a phase never appears before
  // something it waits on — whatever numbers the milestones carry.
  const order = topoOrder(goal.milestones, dependencies);
  const byId = new Map(goal.milestones.map((m) => [m.id, m]));
  const milestones = order.map((id) => byId.get(id)!).filter(Boolean);

  const completed = new Set<string>();
  for (const m of milestones) {
    for (const t of m.tasks || []) {
      if (t.isCompleted) completed.add(t.id);
      for (const sub of t.subtasks || []) {
        if (sub.isCompleted) completed.add(sub.id);
      }
    }
  }

  let doneCount = 0;
  let totalCount = 0;
  const eligible: { node: GraphNode; score: number }[] = [];
  /** Every unfinished action, for the relief search when nothing fits. */
  const unfinished: TaskItem[] = [];

  const phases: GraphPhase[] = milestones.map((milestone) => {
    const gate: PhaseGate = gates.get(milestone.id)!;
    const tasks = [...(milestone.tasks || [])].sort((a, b) => a.order - b.order);
    const phaseDone = tasks.filter((t) => t.isCompleted).length;
    totalCount += tasks.length;
    doneCount += phaseDone;

    const blockedBy = gate.upstream.length
      ? `${gate.remaining} left in ${joinTitles(gate.upstream.map((u) => u.title))}`
      : 'an earlier task';

    const nodes: GraphNode[] = tasks.map((task) => {
      if (task.isCompleted) {
        return {
          task,
          milestone,
          state: 'done' as NodeState,
          promotable: task,
          fits: false,
        };
      }

      /* Rank what this task is offering, and keep the winner. Scoring the
         leaves rather than the task is what activates the +35 a micro-step
         carries: a broken-down task's steps are the actions, and preferring
         them is the product's own principle, not a tiebreak. */
      const leaves = leavesOf(task, completed);
      unfinished.push(...leaves);
      const best = leaves
        .map((leaf, i) => ({
          leaf,
          fits: taskFits(leaf, filters),
          // A fifth of a place per step, so the steps of one action stay
          // together and in order between the actions either side of them.
          score: scoreTask(leaf, gate.depth, filters, task.order + i * 0.2),
        }))
        .sort((a, b) => {
          if (constrained && a.fits !== b.fits) return a.fits ? -1 : 1;
          return b.score - a.score;
        })[0];

      /* The route runs through locked phases too. A constraint answers "where
         can work of this shape be done", and the honest answer includes the
         stops further along — a person planning their afternoon wants to see
         three stations ahead, not only the platform they are standing on.

         `fits` is asked of the leaf, so a ninety-minute task holding one
         fifteen-minute step still lights under a fifteen-minute constraint.
         That keeps the card's "2 fit" tag counting the same four actions its
         "0/4" meter counts, while the constraint still reaches step depth. */
      const blocked = !gate.open || taskIsBlocked(task, completed);
      if (blocked) {
        return {
          task,
          milestone,
          state: 'locked' as NodeState,
          blockedBy,
          promotable: best.leaf,
          fits: best.fits,
        };
      }
      const node: GraphNode = {
        task,
        milestone,
        state: 'available',
        promotable: best.leaf,
        fits: best.fits,
      };
      eligible.push({ node, score: best.score });
      return node;
    });

    const fitCount = nodes.filter((n) => n.state !== 'done' && n.fits).length;

    return {
      milestone,
      nodes,
      state: gate.state,
      doneCount: phaseDone,
      totalCount: tasks.length,
      depth: gate.depth,
      fitCount,
      // With no constraint set every unfinished action fits, so this is true
      // everywhere and nothing on the canvas recedes. The route only appears
      // once the person has said something about the state they are in.
      onRoute: fitCount > 0,
      gate: gate.upstream.length
        ? { open: gate.open, remaining: gate.remaining, upstream: gate.upstream }
        : undefined,
    };
  });

  /* Exactly one node is promoted to `current` — the whole point of the page.
     Anything on the route outranks anything off it: the canvas has just dimmed
     the work that does not suit this state, and promoting one of those dimmed
     actions to "Now" would have the drawing and the recommendation arguing.
     Scoring still decides the order within each group, and still gets the last
     word when nothing fits at all — a constraint with no work behind it must
     leave the person something to do, not an empty page.
     Deferred tasks sort last rather than out, so deferring the only remaining
     task still leaves something to work on. */
  eligible.sort((a, b) => {
    if (constrained && a.node.fits !== b.node.fits) return a.node.fits ? -1 : 1;
    const aDef = deferred.has(a.node.task.id) ? 1 : 0;
    const bDef = deferred.has(b.node.task.id) ? 1 : 0;
    if (aDef !== bDef) return aDef - bDef;
    return b.score - a.score;
  });
  const promoted = eligible[0]?.node ?? null;
  if (promoted) promoted.state = 'current';

  const onRoute = phases.filter((p) => p.onRoute);
  let ready = 0;
  let ahead = 0;
  for (const phase of onRoute) {
    for (const node of phase.nodes) {
      if (node.state === 'done' || !node.fits) continue;
      // `current` is `available` promoted a line ago, and both mean the gate
      // in front of this phase is open.
      if (node.state === 'locked') ahead += 1;
      else ready += 1;
    }
  }

  return {
    phases,
    promoted,
    dependencies,
    doneCount,
    totalCount,
    finished: totalCount > 0 && doneCount === totalCount,
    route: {
      constrained,
      filters,
      ready,
      ahead,
      phases: onRoute.length,
      relief:
        constrained && ready + ahead === 0
          ? nearestRelief(unfinished, filters)
          : undefined,
    },
  };
}

/* ------------------------------------------------------------------
   Canvas projection
   ------------------------------------------------------------------ */

/**
 * The route a node is or is not on.
 *
 * `off` is the only one that changes how a node is drawn; `on` and `none` both
 * leave it at full strength, because a canvas with no constraint set has no
 * route to distinguish and must not look like one where everything happens to
 * match.
 */
export type RoutePosition = 'on' | 'off' | 'none';

export interface FlowPhaseData extends Record<string, unknown> {
  phase: GraphPhase;
  index: number;
  /** The promoted task, when it lives in this phase. */
  currentTitle?: string;
  isCurrentPhase: boolean;
  /** True once the goal carries edges the user drew. */
  editable: boolean;
  route: RoutePosition;
  /**
   * Which stop this is along the lit route, so the tags can arrive in order
   * and the path reads as lighting up from its start rather than all at once.
   */
  routeStop: number;
  /**
   * The constraint that produced this route, as a value that changes when it
   * does. The fit tag is keyed on it so a filter change replays its entrance
   * on a node that was already lit and would otherwise never re-render.
   */
  routeKey: string;
  /** This phase's actions are drawn beneath it. */
  open: boolean;
}

/**
 * What the canvas has been asked to show the inside of.
 *
 * Every task arrives from the generator already broken into micro-steps, so
 * "has a breakdown" no longer says anything about what deserves a node — a
 * six-phase roadmap is two dozen tasks and seventy-odd steps, and drawing them
 * all is a hundred nodes nobody can read. Depth is opened one card at a time
 * instead, and this is the record of which.
 */
export interface CanvasExpansion {
  /** Phases whose actions are drawn beneath them. */
  phases: ReadonlySet<string>;
  /** Tasks whose micro-steps are drawn beneath them. */
  tasks: ReadonlySet<string>;
}

const NOTHING_OPEN: CanvasExpansion = { phases: new Set(), tasks: new Set() };

/**
 * A task or a step drawn on the canvas.
 *
 * A phase is the unit until someone opens it; a task is the unit until someone
 * opens that.
 */
export interface FlowTaskData extends Record<string, unknown> {
  task: TaskItem;
  /** 'detail' is a task under its phase; 'step' is one of its micro-steps. */
  kind: 'detail' | 'step';
  state: NodeState;
  /** Steps done / total, on a task node. */
  doneCount: number;
  totalCount: number;
  route: RoutePosition;
  /**
   * This card's own children are drawn. Absent on a step, which has none.
   */
  open?: boolean;
  /**
   * A step the constraint has ruled out, drawn stepped off the through line.
   *
   * This is what makes a task a fork rather than a list. Its steps carry
   * different costs and different energies, so under a constraint one of them
   * is the way through and the others are not — and the drawing says which by
   * where it puts them, not only by how brightly it paints them.
   */
  folded?: boolean;
}

export interface FlowNode {
  id: string;
  type: 'phase' | 'task';
  position: { x: number; y: number };
  data: FlowPhaseData | FlowTaskData;
  draggable: boolean;
  /**
   * Declared rather than measured.
   *
   * React Flow paints nodes with visibility:hidden until it has measured them
   * and recorded the result in its store. Supplying the size up front skips
   * that round trip entirely — which matters here because the node size is a
   * constant of the design, not something the content decides: .rc-node fixes
   * the width and clamps the title to two lines.
   */
  width: number;
  height: number;
  /** The same size again, in the field React Flow computes bounds from. */
  measured: { width: number; height: number };
}

export interface FlowGateData extends Record<string, unknown> {
  open: boolean;
  remaining: number;
  /** Part of the agent's chain, so it is drawn as fixed and cannot be cut. */
  generated: boolean;
  /**
   * A wire is on the route only when both of the phases it joins are. That is
   * what turns a set of lit cards into a path you can trace — the link between
   * two stops is as much a part of the route as the stops themselves.
   */
  route: RoutePosition;
}

export interface FlowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle: string;
  targetHandle: string;
  type: 'gate' | 'detail';
  data: FlowGateData;
}

export const NODE_W = 268;
export const NODE_H = 104;
/** A detailed task, drawn below its phase. */
export const TASK_W = 226;
export const TASK_H = 62;
export const STEP_W = 198;
export const STEP_H = 52;
const TASK_GAP_Y = 46;
const STEP_GAP_Y = 12;
/**
 * How far a ruled-out step steps off the through line.
 *
 * The live step stays centred under its task, so task → step reads as one
 * continuous descent. A folded one shifts left by this much, which is enough
 * that the wire to it visibly leaves the line and not so much that it collides
 * with the neighbouring column.
 */
const FOLD_X = 62;
/** The phase holding the promoted task shows one extra line for it. */
export const NODE_H_CURRENT = 146;
const GAP_X = 112;
const GAP_Y = 36;
const GAP_BAND = 84;
/**
 * Columns before the layout wraps to a new band.
 *
 * The generator emits a straight chain, and a straight chain laid out purely
 * by depth is one row six columns wide — 2300px of drawing that fits a 1440px
 * window only by zooming until the titles stop being readable. Four is what
 * fits a laptop at 1:1 with the inspector open.
 */
const PER_BAND = 4;

/** Stable id for the wire between two phases, both directions distinct. */
export function gateEdgeId(fromId: string, toId: string): string {
  return `gate-${fromId}-${toId}`;
}

function nodeHeight(isCurrentPhase: boolean): number {
  return isCurrentPhase ? NODE_H_CURRENT : NODE_H;
}

/**
 * How much vertical room a phase actually occupies.
 *
 * Its card, plus whatever has been unfolded beneath it. The layout has to
 * reserve this or the next band lands on top of the steps — the sub-graph is
 * drawn relative to its phase and is invisible to a layout that only measures
 * cards.
 */
function openTasks(phase: GraphPhase, open: CanvasExpansion): TaskItem[] {
  if (!open.phases.has(phase.milestone.id)) return [];
  return phase.milestone.tasks || [];
}

function drawnSteps(task: TaskItem, open: CanvasExpansion): TaskItem[] {
  return open.tasks.has(task.id) ? task.subtasks ?? [] : [];
}

function footprintHeight(phase: GraphPhase, open: CanvasExpansion): number {
  const own = nodeHeight(phase.nodes.some((n) => n.state === 'current'));
  const tasks = openTasks(phase, open);
  if (!tasks.length) return own;

  // Each run is one task node plus any steps unfolded under it; runs follow
  // one another down the column.
  const runs = tasks.reduce(
    (sum, t) =>
      sum +
      TASK_H +
      STEP_GAP_Y +
      drawnSteps(t, open).length * (STEP_H + STEP_GAP_Y),
    0
  );
  return own + TASK_GAP_Y + runs;
}

/**
 * Auto-layout for phases nobody has moved yet.
 *
 * Laid out in columns by depth, which is what a left-to-right dependency graph
 * wants — everything in column 2 waits on something in column 1, and parallel
 * branches stack in the same column instead of pretending to be sequential.
 * The old serpentine could not express that: it assumed one chain and wrapped
 * it, so two phases that genuinely run at once were drawn one after the other.
 *
 * A phase carrying `canvasX`/`canvasY` skips all of this. Its neighbours still
 * lay out around the gap it left rather than closing over it, so dragging one
 * node does not shuffle the rest of the drawing.
 */
function autoLayout(
  phases: GraphPhase[],
  open: CanvasExpansion
): Map<string, { x: number; y: number }> {
  const columns = new Map<number, GraphPhase[]>();
  for (const phase of phases) {
    if (!columns.has(phase.depth)) columns.set(phase.depth, []);
    columns.get(phase.depth)!.push(phase);
  }

  const stackHeight = (column: GraphPhase[]) =>
    column.reduce((sum, p, i) => sum + footprintHeight(p, open) + (i ? GAP_Y : 0), 0);

  // Each band is as tall as its deepest column, so bands never overlap however
  // many phases share a depth.
  const bandHeights = new Map<number, number>();
  for (const [depth, column] of columns) {
    const band = Math.floor(depth / PER_BAND);
    bandHeights.set(
      band,
      Math.max(bandHeights.get(band) ?? 0, stackHeight(column))
    );
  }

  const bandTop = new Map<number, number>();
  let cursor = 0;
  for (const band of [...bandHeights.keys()].sort((a, b) => a - b)) {
    bandTop.set(band, cursor);
    cursor += bandHeights.get(band)! + GAP_BAND;
  }

  const placed = new Map<string, { x: number; y: number }>();
  for (const [depth, column] of columns) {
    const band = Math.floor(depth / PER_BAND);
    const col = depth % PER_BAND;
    // Top-aligned rather than centred. Once a phase can carry a sub-graph its
    // column height varies wildly, and centring pushed the phase cards of
    // neighbouring columns out of line with each other — the top row of the
    // drawing stopped reading as a row.
    let y = bandTop.get(band) ?? 0;
    for (const phase of column) {
      placed.set(phase.milestone.id, { x: col * (NODE_W + GAP_X), y });
      y += footprintHeight(phase, open) + GAP_Y;
    }
  }
  return placed;
}

export function toFlowGraph(
  graph: WorkflowGraph,
  options: { editable?: boolean; expanded?: CanvasExpansion } = {}
): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const open = options.expanded ?? NOTHING_OPEN;
  const auto = autoLayout(graph.phases, open);
  const editable = options.editable ?? false;
  const { constrained, filters } = graph.route;
  const routeKey = `${filters.maxMinutes ?? 'any'}:${filters.energyLevel ?? 'any'}`;
  const positionOf = (onRoute: boolean): RoutePosition =>
    !constrained ? 'none' : onRoute ? 'on' : 'off';

  /* Stops, numbered from the start of the route. Depth is the honest ordering
     — a branching roadmap has no single sequence — and two phases that are
     equally next light at the same instant, which is the truth about them. */
  const routeDepths = [
    ...new Set(graph.phases.filter((p) => p.onRoute).map((p) => p.depth)),
  ].sort((a, b) => a - b);
  const stopOf = new Map(routeDepths.map((depth, i) => [depth, i]));

  const nodes: FlowNode[] = graph.phases.map((phase, index) => {
    const isCurrentPhase = phase.nodes.some((n) => n.state === 'current');
    const height = nodeHeight(isCurrentPhase);
    const { milestone } = phase;
    const position =
      typeof milestone.canvasX === 'number' && typeof milestone.canvasY === 'number'
        ? { x: milestone.canvasX, y: milestone.canvasY }
        : auto.get(milestone.id) ?? { x: 0, y: 0 };

    return {
      id: milestone.id,
      type: 'phase' as const,
      position,
      width: NODE_W,
      height,
      measured: { width: NODE_W, height },
      data: {
        phase,
        index,
        isCurrentPhase,
        editable,
        route: positionOf(phase.onRoute),
        routeStop: stopOf.get(phase.depth) ?? 0,
        routeKey,
        open: open.phases.has(milestone.id),
        /* The action, not the container holding it. When the promoted task has
           been broken down this is the step's own title — imperative and
           self-describing by the generator's contract — so the line the card
           labels `Now` names the same thing focus mode opens. */
        currentTitle: isCurrentPhase
          ? phase.nodes.find((n) => n.state === 'current')?.promotable.title
          : undefined,
      },
      draggable: editable,
    };
  });

  const live = new Set(nodes.map((n) => n.id));
  const remainingBefore = new Map(
    graph.phases.map((p) => [
      p.milestone.id,
      (p.milestone.tasks || []).filter((t) => !t.isCompleted).length,
    ])
  );

  const routed = new Set(
    graph.phases.filter((p) => p.onRoute).map((p) => p.milestone.id)
  );

  const edges: FlowEdge[] = graph.dependencies
    .filter((d) => live.has(d.fromId) && live.has(d.toId))
    .map((d) => ({
      id: gateEdgeId(d.fromId, d.toId),
      source: d.fromId,
      target: d.toId,
      sourceHandle: 'out',
      targetHandle: 'in',
      type: 'gate' as const,
      data: {
        open: (remainingBefore.get(d.fromId) ?? 0) === 0,
        remaining: remainingBefore.get(d.fromId) ?? 0,
        generated: Boolean(d.generated),
        route: positionOf(routed.has(d.fromId) && routed.has(d.toId)),
      },
    }));

  /* ---- what has been unfolded ----
     A phase opens into its actions; an action opens into its micro-steps. Both
     hang below their parent and point up into it, so the sub-graph reads as
     "these make up that". Nothing is drawn until it is asked for — every task
     now arrives from the generator already broken down, so drawing on the
     strength of "has steps" would put a hundred nodes on the sheet. */
  const phaseById = new Map(nodes.map((n) => [n.id, n]));

  for (const phase of graph.phases) {
    const tasks = openTasks(phase, open);
    if (!tasks.length) continue;

    const anchor = phaseById.get(phase.milestone.id);
    if (!anchor) continue;

    /* Stacked, not laid out in a row. A row of actions is as wide as the number
       of them, which overruns the next column the moment a phase has two — and
       the column spacing is uniform, so there is nothing to absorb it.
       Stacking keeps every sub-graph inside its own phase's width. */
    const x = anchor.position.x + (NODE_W - TASK_W) / 2;
    let y = anchor.position.y + anchor.height + TASK_GAP_Y;

    for (const task of tasks) {
      const steps = drawnSteps(task, open);
      const all = task.subtasks ?? [];
      const done = all.filter((sub) => sub.isCompleted).length;
      const node = phase.nodes.find((n) => n.task.id === task.id);

      /* `Now` belongs to whatever is actually being done, and a task that has
         been broken down is a container for its steps rather than an action in
         its own right. So the badge moves down to the promoted step and this
         node shows its step meter instead — one `Now` on the canvas, at the
         depth the work lives. */
      const own = node?.state ?? (task.isCompleted ? 'done' : 'available');
      const state: NodeState =
        own === 'current' && graph.promoted?.promotable.id !== task.id
          ? 'available'
          : own;

      nodes.push({
        id: task.id,
        type: 'task',
        position: { x, y },
        width: TASK_W,
        height: TASK_H,
        measured: { width: TASK_W, height: TASK_H },
        data: {
          task,
          kind: 'detail',
          state,
          doneCount: done,
          totalCount: all.length,
          route: positionOf(node?.fits ?? taskFits(task, filters)),
          open: open.tasks.has(task.id),
        },
        draggable: false,
      });

      // The task points up into its phase.
      edges.push({
        id: `detail-${task.id}`,
        source: task.id,
        target: phase.milestone.id,
        sourceHandle: 'up',
        targetHandle: 'down',
        type: 'detail',
        data: { open: true, remaining: 0, generated: false, route: 'none' },
      });

      /* The steps, and the fork between them.

         Unconstrained, they are a list: every step is a way through the task
         and none of them is *the* way. State a time or an energy level and the
         same list becomes a decision — the steps that suit you stay on the
         through line under their task, and the ones that do not step off it to
         the left. Which of the three is live changes when the constraint does,
         and that change is the canvas's one moving moment. */
      let stepY = y + TASK_H + STEP_GAP_Y;
      for (const sub of steps) {
        const fits = taskFits(sub, filters);
        const folded = constrained && !fits;
        nodes.push({
          id: sub.id,
          type: 'task',
          position: {
            x: x + (TASK_W - STEP_W) / 2 - (folded ? FOLD_X : 0),
            y: stepY,
          },
          width: STEP_W,
          height: STEP_H,
          measured: { width: STEP_W, height: STEP_H },
          data: {
            task: sub,
            kind: 'step',
            state: sub.isCompleted
              ? 'done'
              : graph.promoted?.promotable.id === sub.id
                ? 'current'
                : node?.state === 'locked'
                  ? 'locked'
                  : 'available',
            doneCount: 0,
            totalCount: 0,
            // Tested on its own terms: a step carries its own estimate and
            // energy, and a fifteen-minute step inside a two-hour task is
            // exactly the kind of thing a tight constraint is looking for.
            route: positionOf(fits),
            folded,
          },
          draggable: false,
        });

        edges.push({
          id: `detail-${sub.id}`,
          source: sub.id,
          target: task.id,
          sourceHandle: 'up',
          targetHandle: 'down',
          type: 'detail',
          data: {
            open: true,
            remaining: 0,
            generated: false,
            route: positionOf(fits),
          },
        });

        stepY += STEP_H + STEP_GAP_Y;
      }

      y = stepY;
    }
  }

  return { nodes, edges };
}
