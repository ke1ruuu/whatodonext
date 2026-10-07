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
  /**
   * How much of the frame the title bar takes, so the frame can draw its own
   * divider at the exact line the action grid starts below.
   */
  headHeight: number;
}

/**
 * What the canvas has been asked to show the inside of.
 *
 * A phase always shows its full list of actions — that is what makes the whole
 * roadmap legible from the first frame, and it is what the frame exists to
 * hold. Only the micro-steps are opened one card at a time: every task arrives
 * from the generator already broken into two to eight of them, so drawing them
 * all is a hundred-odd nodes nobody reads. A folded action states its depth in
 * words instead.
 *
 * `phases` is retained because the intake canvas and the roadmap sheet share
 * this projection and a phase can still be emptied out by a caller.
 */
export interface CanvasExpansion {
  /** Phases whose actions are drawn. Every phase, in the workspace. */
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
   * The promoted step's own title, shown on the action while its steps are
   * folded away. This is how there is still exactly one `Now` on the sheet
   * when the thing carrying it has no node of its own.
   */
  nowTitle?: string;
  /**
   * Unfinished steps inside this action that suit the constraint, or absent
   * when no constraint is set. A folded action has to be able to say what a
   * constraint did to its contents without being unfolded to show it.
   */
  fitCount?: number;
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
  /**
   * The frame this node lives inside.
   *
   * React Flow resolves a child's `position` against its parent's, so an
   * action carries frame-relative coordinates and a dragged frame takes its
   * contents with it without any of them being recomputed. Parents must be
   * listed before their children or the child is placed against nothing.
   */
  parentId?: string;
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
  /** A real dependency, or the generator's suggested order. */
  kind?: 'gate' | 'order';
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

/* ---- the frame, and what lives inside it -------------------------------
 *
 * A phase is a frame, not a card with wires radiating out of it.
 *
 * The reason is in the generator, not in taste: `services/agents/app/domain.py`
 * makes every task in phase N depend on *all* of phase N-1 and on nothing
 * inside its own phase. The actions of a phase are siblings. So the hundred-odd
 * lines that used to run from a phase card to each of its actions carried no
 * information at all — every one of them said "this belongs to that", which is
 * exactly what putting them inside a frame says, without drawing anything.
 *
 * Dropping them takes a real goal from 119 wires to the six that mean
 * something: the gates between phases, which carry open/closed, generated/
 * yours, and on-route/off-route.
 *
 * Siblinghood also decides the arrangement inside. A single row of actions
 * would imply an order that does not exist, and eight of them would make a
 * frame two thousand pixels wide. They wrap into a grid instead — truthful
 * about having no sequence, and roughly square whatever the count.
 */

/** The frame. Width is a function of how many columns its actions need. */
export const FRAME_PAD_X = 16;
export const FRAME_PAD_BOTTOM = 16;
/** The title bar: phase name, meter, and the gate's own port sits on it. */
export const FRAME_HEAD_H = 62;
/** The frame holding the promoted action gives its `Now` line a row of its own. */
export const FRAME_HEAD_H_CURRENT = 84;

/** An action card, inside the frame. */
export const TASK_W = 248;
export const TASK_H = 74;
/** A micro-step, drawn under its action only once that action is opened. */
export const STEP_W = 216;
export const STEP_H = 50;

const TASK_GAP_X = 14;
const TASK_GAP_Y = 14;
/** From an action down to the first of its steps. */
const STEP_LEAD_Y = 16;
const STEP_GAP_Y = 8;
/**
 * How far a ruled-out step steps off the through line.
 *
 * The live steps hold the column under their action, so action → step reads as
 * one clean descent. A folded one shifts left by this much — enough that the
 * wire to it visibly leaves the line, not so much that it escapes the frame.
 */
const FOLD_X = 34;

/**
 * Columns of actions inside a frame.
 *
 * Three is the widest that keeps a frame narrower than a laptop viewport at
 * 1:1 with the inspector open, and it squares up the common cases: four
 * actions become 3+1, six become 3+3, eight become 3+3+2. Below four there is
 * nothing to wrap and the frame is simply as wide as it needs to be.
 */
const MAX_COLS = 3;

/* ---- between frames ---- */
/** Between sibling phases in the same row — two ways forward, side by side. */
const GAP_X = 72;
/** Between one row of phases and the next. Room for the gate to breathe. */
const GAP_Y = 96;

/** How many columns this phase's actions occupy. */
function colsFor(count: number): number {
  return Math.min(count, MAX_COLS) || 1;
}

/** Where an action sits inside its frame, in frame-relative coordinates. */
function taskSlot(index: number, cols: number): { x: number; y: number } {
  return {
    x: FRAME_PAD_X + (index % cols) * (TASK_W + TASK_GAP_X),
    y: Math.floor(index / cols) * (TASK_H + TASK_GAP_Y),
  };
}

/** Stable id for the wire between two phases, both directions distinct. */
export function gateEdgeId(fromId: string, toId: string): string {
  return `gate-${fromId}-${toId}`;
}

function headHeight(isCurrentPhase: boolean): number {
  return isCurrentPhase ? FRAME_HEAD_H_CURRENT : FRAME_HEAD_H;
}

/** The actions inside a frame. A phase always shows its full list. */
function openTasks(phase: GraphPhase): TaskItem[] {
  return phase.milestone.tasks || [];
}

function drawnSteps(task: TaskItem, open: CanvasExpansion): TaskItem[] {
  return open.tasks.has(task.id) ? task.subtasks ?? [] : [];
}

/**
 * How much room one grid row of actions needs.
 *
 * The tallest opened action in the row decides it, because a row of cards with
 * one of them unfolded has to clear the deepest of them — the steps drop
 * straight down inside the frame rather than pushing their neighbours aside.
 */
function gridRowHeight(row: TaskItem[], open: CanvasExpansion): number {
  return row.reduce((tallest, task) => {
    const steps = drawnSteps(task, open);
    const own =
      TASK_H +
      (steps.length
        ? STEP_LEAD_Y + steps.length * STEP_H + (steps.length - 1) * STEP_GAP_Y
        : 0);
    return Math.max(tallest, own);
  }, TASK_H);
}

/** The grid of actions, split into rows of at most `MAX_COLS`. */
function gridRows(tasks: TaskItem[]): TaskItem[][] {
  const cols = colsFor(tasks.length);
  const rows: TaskItem[][] = [];
  for (let i = 0; i < tasks.length; i += cols) rows.push(tasks.slice(i, i + cols));
  return rows;
}

/** Frame width: the title bar's minimum, or whatever the grid needs. */
function frameWidth(phase: GraphPhase): number {
  const cols = colsFor(openTasks(phase).length);
  return FRAME_PAD_X * 2 + cols * TASK_W + (cols - 1) * TASK_GAP_X;
}

/**
 * Frame height: the title bar, plus every grid row, plus the bottom padding.
 *
 * Computed rather than measured. React Flow paints a node hidden until it has
 * measured it, and a frame that arrives with no size collapses to nothing on
 * the first paint and snaps open on the second — which is visible, and on a
 * six-frame roadmap looks like the page is broken.
 */
function frameHeight(phase: GraphPhase, open: CanvasExpansion): number {
  const head = headHeight(phase.nodes.some((n) => n.state === 'current'));
  const tasks = openTasks(phase);
  if (!tasks.length) return head + FRAME_PAD_BOTTOM;
  const rows = gridRows(tasks);
  const body = rows.reduce(
    (sum, row, i) => sum + gridRowHeight(row, open) + (i ? TASK_GAP_Y : 0),
    0
  );
  return head + body + FRAME_PAD_BOTTOM;
}

/**
 * Auto-layout for phases nobody has moved yet.
 *
 * Rows by depth, top to bottom. Everything in row N waits on something in row
 * N-1, and phases that are equally next share a row rather than being stacked
 * into a false sequence — which is what makes a branch look like a branch: one
 * frame above, two side by side beneath it.
 *
 * Rows are as tall as their tallest frame, so opening an action pushes the
 * rest of the roadmap down rather than letting the next row land on top of the
 * steps. Each row is centred on the same axis, so a chain with no branches
 * reads as a straight spine and a fork visibly splits off it.
 */
function autoLayout(
  phases: GraphPhase[],
  open: CanvasExpansion
): Map<string, { x: number; y: number }> {
  const rows = new Map<number, GraphPhase[]>();
  for (const phase of phases) {
    if (!rows.has(phase.depth)) rows.set(phase.depth, []);
    rows.get(phase.depth)!.push(phase);
  }

  const placed = new Map<string, { x: number; y: number }>();
  let y = 0;

  for (const depth of [...rows.keys()].sort((a, b) => a - b)) {
    const row = rows.get(depth)!;
    const widths = row.map((p) => frameWidth(p));

    // Laid out from zero first, then shifted as a unit so the row is centred.
    const xs: number[] = [];
    let cursor = 0;
    for (const width of widths) {
      xs.push(cursor);
      cursor += width + GAP_X;
    }
    const shift = -(xs[xs.length - 1] + widths[widths.length - 1]) / 2;
    for (let i = 0; i < row.length; i++) {
      placed.set(row[i].milestone.id, { x: xs[i] + shift, y });
    }

    y += Math.max(...row.map((p) => frameHeight(p, open))) + GAP_Y;
  }

  return placed;
}

/**
 * Where each phase actually goes — stored placement, or the auto-layout.
 *
 * A phase someone dragged carries `canvasX`/`canvasY` and keeps it. That was
 * straightforward while a phase was a lone card, and it stopped being so the
 * moment the roadmap turned top to bottom: every stored coordinate in every
 * existing goal describes a left-to-right chain, and a card from that chain
 * now fans its actions across the space the next card is sitting in. The
 * result is a plan that looks broken through no fault of the person who
 * arranged it.
 *
 * Rather than version-stamping the goal or silently throwing the arrangement
 * away, the arrangement is checked against the thing it has to do: keep the
 * phases apart. If the stored placement still does that, it is honoured in
 * full. If any two phases now collide it is abandoned for the whole goal —
 * all of it, not the offending pair, because half an arrangement is not one.
 *
 * Self-correcting either way. Drag the phases apart under the new layout and
 * the placement is kept again from the next projection on.
 */
function resolvePositions(
  phases: GraphPhase[],
  open: CanvasExpansion
): Map<string, { x: number; y: number }> {
  const auto = autoLayout(phases, open);
  const stored = new Map<string, { x: number; y: number }>();
  for (const phase of phases) {
    const { canvasX, canvasY } = phase.milestone;
    if (typeof canvasX === 'number' && typeof canvasY === 'number') {
      stored.set(phase.milestone.id, { x: canvasX, y: canvasY });
    }
  }
  if (!stored.size) return auto;

  const boxes = phases.map((phase) => {
    const at = stored.get(phase.milestone.id) ??
      auto.get(phase.milestone.id) ?? { x: 0, y: 0 };
    return {
      x: at.x,
      y: at.y,
      w: frameWidth(phase),
      h: frameHeight(phase, open),
    };
  });

  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      if (
        a.x < b.x + b.w &&
        b.x < a.x + a.w &&
        a.y < b.y + b.h &&
        b.y < a.y + a.h
      ) {
        return auto;
      }
    }
  }

  const placed = new Map(auto);
  for (const [id, at] of stored) placed.set(id, at);
  return placed;
}

export function toFlowGraph(
  graph: WorkflowGraph,
  options: { editable?: boolean; expanded?: CanvasExpansion } = {}
): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const open = options.expanded ?? NOTHING_OPEN;
  const placement = resolvePositions(graph.phases, open);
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

  /* Frames first.

     React Flow resolves a child's position against its parent, so a child
     listed before its parent is placed against nothing and lands at the origin
     for one frame. The order here is the contract. */
  const nodes: FlowNode[] = graph.phases.map((phase, index) => {
    const isCurrentPhase = phase.nodes.some((n) => n.state === 'current');
    const { milestone } = phase;
    const width = frameWidth(phase);
    const height = frameHeight(phase, open);

    return {
      id: milestone.id,
      type: 'phase' as const,
      position: placement.get(milestone.id) ?? { x: 0, y: 0 },
      width,
      height,
      measured: { width, height },
      data: {
        phase,
        index,
        isCurrentPhase,
        editable,
        route: positionOf(phase.onRoute),
        routeStop: stopOf.get(phase.depth) ?? 0,
        routeKey,
        headHeight: headHeight(isCurrentPhase),
        /* The action, not the container holding it. When the promoted task has
           been broken down this is the step's own title — imperative and
           self-describing by the generator's contract — so the line the frame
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

  /* The only wires left on the sheet.

     Phase to phase, and nothing else. Everything that used to be drawn between
     a phase and its contents is said by the frame now. */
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

  /* ---- the actions, inside their frames ----

     Positions are frame-relative: React Flow adds the parent's own position,
     so a dragged frame carries its contents without any of them being
     recomputed. Steps hang under the action that owns them, inside the same
     frame, and only once that action has been opened. */
  for (const phase of graph.phases) {
    const tasks = openTasks(phase);
    if (!tasks.length) continue;

    const frameId = phase.milestone.id;
    const cols = colsFor(tasks.length);
    const head = headHeight(phase.nodes.some((n) => n.state === 'current'));
    const rows = gridRows(tasks);

    // Where each grid row begins, once the rows above it have claimed theirs.
    const rowTop: number[] = [];
    let cursor = head;
    for (const row of rows) {
      rowTop.push(cursor);
      cursor += gridRowHeight(row, open) + TASK_GAP_Y;
    }

    tasks.forEach((task, index) => {
      const slot = taskSlot(index, cols);
      const x = slot.x;
      const y = rowTop[Math.floor(index / cols)];

      const steps = drawnSteps(task, open);
      const all = task.subtasks ?? [];
      const done = all.filter((sub) => sub.isCompleted).length;
      const node = phase.nodes.find((n) => n.task.id === task.id);

      /* `Now` belongs to whatever is actually being done. While a task's steps
         are folded away the promoted step has no node of its own, so the badge
         stays on the action and names the step in its own words. Open the task
         and the badge moves down to the step it was naming — one `Now` on the
         sheet either way, always on the deepest thing drawn. */
      const own = node?.state ?? (task.isCompleted ? 'done' : 'available');
      const promotedHere = graph.promoted?.promotable.id === task.id;
      const promotedStep = steps.length
        ? undefined
        : all.find((sub) => sub.id === graph.promoted?.promotable.id);
      const state: NodeState =
        own === 'current' && !promotedHere && !promotedStep ? 'available' : own;

      nodes.push({
        id: task.id,
        type: 'task',
        parentId: frameId,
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
          /* Named on the card while its steps are folded, so a constraint
             still visibly changes the roadmap without anything being
             unfolded to see it. */
          nowTitle: promotedStep?.title ?? (promotedHere ? task.title : undefined),
          fitCount: constrained
            ? all.filter((sub) => !sub.isCompleted && taskFits(sub, filters)).length
            : undefined,
        },
        draggable: false,
      });

      /* The steps, and the fork between them.

         Unconstrained they are a list: every step is a way through the task
         and none of them is *the* way. State a time or an energy level and the
         same list becomes a decision — the ones that suit you hold the line
         under their action, and the ones that do not step off it to the left.
         Which of them are live changes when the constraint does, and that is
         the canvas's one authored moment. */
      const stepLane = x + (TASK_W - STEP_W) / 2;
      let stepY = y + TASK_H + STEP_LEAD_Y;
      for (const sub of steps) {
        const fits = taskFits(sub, filters);
        const folded = constrained && !fits;
        nodes.push({
          id: sub.id,
          type: 'task',
          parentId: frameId,
          position: { x: stepLane - (folded ? FOLD_X : 0), y: stepY },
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
          sourceHandle: 'parent',
          targetHandle: 'child',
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
    });
  }

  return { nodes, edges };
}
