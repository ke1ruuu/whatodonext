import { TaskItem } from '@/types';
import { formatDuration } from '@/lib/intl';
import {
  type NodeState,
  type RoutePosition,
  type WorkflowGraph,
  joinTitles,
  taskFits,
} from '@/lib/workflowGraph';

/**
 * The canvas: one tree per milestone, side by side.
 *
 * Each milestone stands at the top of its own tree. A rail drops from it, its
 * tasks branch off that rail one under the next, and each task's steps branch
 * off a rail of its own beneath it. The milestones run left to right in the
 * order the plan goes, and at the foot of each one's rail sits a circle that
 * slides the view on to the next.
 *
 * One milestone is in focus at a time — the one holding `Now`, until another
 * is chosen — and the rest of the plan is blurred around it. That is how a
 * plan of any length reads as one thing: the whole shape is there, and the
 * milestone you are in is the only part asking to be read.
 *
 * The ranking engine is untouched: `promoted`, the route and the gates are
 * computed across the plan in `workflowGraph` and only projected here.
 *
 * Milestone gates are not drawn as wires. The gates decide the order the
 * milestones stand in (dependency order, from `graph.phases`), and a gate that
 * is holding one back shows as its lock and the line saying what it waits on.
 */

export type Level = 'roadmap' | 'milestone' | 'task' | 'step';

export const ROOT_ID = 'roadmap';

export interface TreeNode {
  id: string;
  kind: Level;
  parentId?: string;
  /** In reading order. Empty on a step, and on a task not broken down yet. */
  childIds: string[];
  title: string;
  /** What it contains and what it costs, in one line. */
  subtitle: string;
  state: NodeState;
  route: RoutePosition;
  /** Unfinished children that suit the constraint, or absent when none is set. */
  fitCount?: number;
  doneCount: number;
  totalCount: number;
  /** This is the promoted action itself. */
  now: boolean;
  /** The promoted action is somewhere underneath. */
  holdsNow: boolean;
  /** On a locked milestone: what it waits on, and how much is left there. */
  waitsOn?: { titles: string[]; remaining: number };
}

export interface Tree {
  nodes: Map<string, TreeNode>;
  /** Every id, parent before children — which is also reading order. */
  order: string[];
}

/* ---- geometry ---------------------------------------------------------- */

/** A deeper level is a smaller object. The roadmap is never drawn. */
export const SIZE: Record<Level, { w: number; h: number }> = {
  roadmap: { w: 0, h: 0 },
  milestone: { w: 240, h: 72 },
  task: { w: 248, h: 66 },
  step: { w: 220, h: 44 },
};

/**
 * Where a rail leaves its node: this far in from the node's right edge.
 *
 * Near the trailing side rather than the leading one, so the children hang
 * out past the parent to the right — a staircase that reads, left to right,
 * as "this, then what it is made of".
 */
export const RAIL_IN = 56;
/** From a parent's right edge to its children's left edge. */
const REACH = 48;
/** From a milestone's foot to its first task. */
const TASK_LEAD = 32;
/** From a task's foot to its first step, and between steps. */
const STEP_LEAD = 12;
const STEP_GAP = 8;
/** Between the end of one task (steps and all) and the next task. */
const TASK_GAP = 24;
/** Between one milestone's tree and the next. */
const MILESTONE_GAP = 140;
/** From the foot of a milestone's tree to the centre of its circle. */
const NEXT_LEAD = 48;

/* ---- the projection ---------------------------------------------------- */

function minutesOf(tasks: TaskItem[]): number {
  return tasks.reduce((sum, t) => sum + (t.estimatedMinutes || 0), 0);
}


function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/**
 * The plan as a tree.
 *
 * Read entirely off the graph rather than the goal, so the intake preview —
 * which has a graph and no saved goal yet — draws through the same projection
 * as the workspace.
 *
 * The root is the roadmap itself. It is not drawn — the canvas is the
 * roadmap, and the caption floating over it names the goal — but it stays in
 * the tree as the milestones' parent, which is what folding, focus and the
 * inked path walk up to.
 */
export function buildTree(graph: WorkflowGraph): Tree {
  const { constrained, filters } = graph.route;
  const positionOf = (onRoute: boolean): RoutePosition =>
    !constrained ? 'none' : onRoute ? 'on' : 'off';

  const promoted = graph.promoted;
  const nowId = promoted?.promotable.id;

  const nodes = new Map<string, TreeNode>();
  const order: string[] = [];
  const add = (node: TreeNode) => {
    nodes.set(node.id, node);
    order.push(node.id);
  };

  const allTasks = graph.phases.flatMap((p) => p.nodes.map((n) => n.task));
  add({
    id: ROOT_ID,
    kind: 'roadmap',
    childIds: graph.phases.map((p) => p.milestone.id),
    title: 'Roadmap',
    subtitle: `${plural(graph.phases.length, 'milestone')} · ${plural(
      graph.totalCount,
      'task'
    )} · ${formatDuration(minutesOf(allTasks))}`,
    state: graph.finished ? 'done' : 'available',
    // The trunk never recedes. Dimming it would dim every branch's origin.
    route: 'none',
    doneCount: graph.doneCount,
    totalCount: graph.totalCount,
    now: false,
    holdsNow: Boolean(promoted),
  });

  for (const phase of graph.phases) {
    const milestone = phase.milestone;
    const holdsNow = promoted?.milestone.id === milestone.id;
    const upstream = phase.gate?.upstream ?? [];
    const size = `${plural(phase.totalCount, 'task')} · ${formatDuration(
      minutesOf(phase.nodes.map((n) => n.task))
    )}`;

    add({
      id: milestone.id,
      kind: 'milestone',
      parentId: ROOT_ID,
      childIds: phase.nodes.map((n) => n.task.id),
      title: milestone.title,
      subtitle:
        phase.state === 'locked' && upstream.length
          ? `${plural(phase.totalCount, 'task')} · after ${joinTitles(
              upstream.map((u) => u.title)
            )}`
          : size,
      state:
        phase.state === 'done'
          ? 'done'
          : phase.state === 'locked'
            ? 'locked'
            : holdsNow
              ? 'current'
              : 'available',
      route: positionOf(phase.onRoute),
      fitCount: constrained ? phase.fitCount : undefined,
      doneCount: phase.doneCount,
      totalCount: phase.totalCount,
      now: false,
      holdsNow,
      waitsOn:
        phase.state === 'locked' && upstream.length
          ? { titles: upstream.map((u) => u.title), remaining: phase.gate?.remaining ?? 0 }
          : undefined,
    });

    for (const graphNode of phase.nodes) {
      const task = graphNode.task;
      const steps = [...(task.subtasks ?? [])].sort((a, b) => a.order - b.order);
      const stepsDone = steps.filter((s) => s.isCompleted).length;
      const now = nowId === task.id;
      const holdsTaskNow = !now && promoted?.task.id === task.id;

      add({
        id: task.id,
        kind: 'task',
        parentId: milestone.id,
        childIds: steps.map((s) => s.id),
        title: task.title,
        subtitle: steps.length
          ? `${plural(steps.length, 'step')} · ${formatDuration(task.estimatedMinutes)} · ${task.energyLevel}`
          : `${formatDuration(task.estimatedMinutes)} · ${task.energyLevel}`,
        state: task.isCompleted
          ? 'done'
          : graphNode.state === 'locked'
            ? 'locked'
            : now || holdsTaskNow
              ? 'current'
              : 'available',
        route: positionOf(graphNode.fits),
        // Only where there are steps to count. On a task with none, "0 fit"
        // reads as a verdict on the task when it is only the absence of steps.
        fitCount:
          constrained && steps.length
            ? steps.filter((s) => !s.isCompleted && taskFits(s, filters)).length
            : undefined,
        doneCount: stepsDone,
        totalCount: steps.length,
        now,
        holdsNow: holdsTaskNow,
      });

      for (const step of steps) {
        add({
          id: step.id,
          kind: 'step',
          parentId: task.id,
          childIds: [],
          title: step.title,
          subtitle: `${formatDuration(step.estimatedMinutes)} · ${step.energyLevel}`,
          state: step.isCompleted
            ? 'done'
            : nowId === step.id
              ? 'current'
              : graphNode.state === 'locked'
                ? 'locked'
                : 'available',
          route: positionOf(!step.isCompleted && taskFits(step, filters)),
          doneCount: step.isCompleted ? 1 : 0,
          totalCount: 1,
          now: nowId === step.id,
          holdsNow: false,
        });
      }
    }
  }

  return { nodes, order };
}

/* ---- visibility -------------------------------------------------------- */

/** What is drawn: everything not inside a folded branch. */
export function visibleIds(tree: Tree, isFolded: (id: string) => boolean): Set<string> {
  const out = new Set<string>();
  const walk = (id: string) => {
    const node = tree.nodes.get(id);
    if (!node) return;
    out.add(id);
    if (isFolded(id)) return;
    for (const child of node.childIds) walk(child);
  };
  walk(ROOT_ID);
  return out;
}

/** The nearest drawn node at or above `id` — where a folded-away action shows. */
export function nearestVisible(
  tree: Tree,
  visible: Set<string>,
  id: string | undefined
): string | undefined {
  let at = id ? tree.nodes.get(id) : undefined;
  while (at && !visible.has(at.id)) {
    at = at.parentId ? tree.nodes.get(at.parentId) : undefined;
  }
  return at?.id;
}



/* ---- layout ------------------------------------------------------------ */

/**
 * Where every drawn node sits.
 *
 * Milestones stand in a row along the top, each as wide as its own tree, so a
 * folded one closes up to its card and everything after it moves in. Down a
 * tree, each task is followed by its steps and then the next task, so folding
 * a task's steps away closes the gap under it. A node's own position never
 * depends on anything after it, which is why a fold never moves the thing
 * that was pressed.
 */
export function layoutTree(
  tree: Tree,
  isFolded: (id: string) => boolean
): Map<string, { x: number; y: number }> {
  const placed = new Map<string, { x: number; y: number }>();
  const root = tree.nodes.get(ROOT_ID);
  if (!root) return placed;

  const childrenOf = (node: TreeNode): TreeNode[] =>
    isFolded(node.id)
      ? []
      : node.childIds
          .map((id) => tree.nodes.get(id))
          .filter((n): n is TreeNode => Boolean(n));

  let x = 0;
  for (const milestone of childrenOf(root)) {
    placed.set(milestone.id, { x, y: 0 });
    let right = x + SIZE.milestone.w;
    let cursor = SIZE.milestone.h + TASK_LEAD;
    const taskX = x + SIZE.milestone.w + REACH;
    const stepX = taskX + SIZE.task.w + REACH;

    for (const task of childrenOf(milestone)) {
      placed.set(task.id, { x: taskX, y: cursor });
      right = Math.max(right, taskX + SIZE.task.w);
      cursor += SIZE.task.h;
      childrenOf(task).forEach((step, i) => {
        cursor += i === 0 ? STEP_LEAD : STEP_GAP;
        placed.set(step.id, { x: stepX, y: cursor });
        right = Math.max(right, stepX + SIZE.step.w);
        cursor += SIZE.step.h;
      });
      cursor += TASK_GAP;
    }

    x = right + MILESTONE_GAP;
  }
  return placed;
}

/**
 * What the canvas needs to know about one milestone's tree as a whole.
 *
 * Its rail — where it runs and where its last task branches off — and the
 * circle below it that leads on to the next milestone.
 */
export interface MilestoneFrame {
  id: string;
  /** The tree's left and right edges, in canvas units. */
  left: number;
  right: number;
  /** The rail down from the milestone: its x, where it starts, and where its
      solid run ends — the last task's row, or the card's foot when folded. */
  trunkX: number;
  trunkStart: number;
  trunkEnd: number;
  /** The foot of everything drawn in the tree. */
  foot: number;
  /**
   * The circle to the next milestone. Absent on the last.
   *
   * Locked while the next milestone's gate is closed — the work it waits on,
   * which in a plan's own order is this milestone, is not finished yet. The
   * way on opens when the work does, not before.
   */
  next?: {
    y: number;
    targetId: string;
    locked: boolean;
    waitsOn?: { titles: string[]; remaining: number };
  };
}

export function milestoneFrames(
  tree: Tree,
  visible: Set<string>,
  placement: Map<string, { x: number; y: number }>
): MilestoneFrame[] {
  const root = tree.nodes.get(ROOT_ID);
  if (!root) return [];
  const milestones = root.childIds.filter((id) => visible.has(id) && placement.has(id));

  return milestones.map((id, i) => {
    const at = placement.get(id)!;
    const node = tree.nodes.get(id)!;
    const tasks = node.childIds.filter((t) => visible.has(t) && placement.has(t));

    let right = at.x + SIZE.milestone.w;
    let foot = at.y + SIZE.milestone.h;
    const stack = [...tasks];
    while (stack.length) {
      const next = stack.pop()!;
      const p = placement.get(next);
      const kid = tree.nodes.get(next);
      if (!p || !kid || !visible.has(next)) continue;
      right = Math.max(right, p.x + SIZE[kid.kind].w);
      foot = Math.max(foot, p.y + SIZE[kid.kind].h);
      stack.push(...kid.childIds);
    }

    const last = tasks[tasks.length - 1];
    const trunkEnd = last
      ? placement.get(last)!.y + SIZE.task.h / 2
      : at.y + SIZE.milestone.h;
    const following = milestones[i + 1];
    const target = following ? tree.nodes.get(following) : undefined;

    return {
      id,
      left: at.x,
      right,
      trunkX: at.x + SIZE.milestone.w - RAIL_IN,
      trunkStart: at.y + SIZE.milestone.h,
      trunkEnd,
      foot,
      next:
        following && target
          ? {
              y: foot + NEXT_LEAD,
              targetId: following,
              locked: target.state === 'locked',
              waitsOn: target.waitsOn,
            }
          : undefined,
    };
  });
}

/* ---- the lines --------------------------------------------------------- */

/**
 * One rail branch: from a node's foot, down its rail, and in to one child.
 * A milestone's tasks hang off one, and a task's steps off another.
 */
export interface TreeLine {
  id: string;
  source: string;
  target: string;
  /** On the way to the node in focus. */
  lit: boolean;
}

/**
 * Every drawn line, with the way to one node lit.
 *
 * `toward` is the node being worked on in the milestone that is in focus —
 * `Now`, or whatever was clicked there — so the one inked path on the canvas
 * leads to it. The roadmap is not drawn, so nothing hangs a line off it.
 */
export function treeLines(
  tree: Tree,
  visible: Set<string>,
  toward: string | undefined
): TreeLine[] {
  const path = new Set<string>();
  for (let at = toward; at; at = tree.nodes.get(at)?.parentId) path.add(at);

  const lines: TreeLine[] = [];
  for (const id of tree.order) {
    const node = tree.nodes.get(id)!;
    if (!visible.has(id) || node.kind === 'roadmap') continue;
    for (const kid of node.childIds) {
      if (!visible.has(kid)) continue;
      lines.push({ id: `rail-${id}-${kid}`, source: id, target: kid, lit: path.has(kid) });
    }
  }
  return lines;
}

/* ---- focus ------------------------------------------------------------- */

/** The milestone a node belongs to — itself, when it is one. */
export function milestoneOf(tree: Tree, id: string | undefined): string | undefined {
  let node = id ? tree.nodes.get(id) : undefined;
  while (node && node.kind !== 'milestone') {
    node = node.parentId ? tree.nodes.get(node.parentId) : undefined;
  }
  return node?.id;
}

/**
 * What stays sharp while the rest of the plan is blurred: one milestone's
 * whole tree, and the roadmap above it.
 */
export function focusOf(tree: Tree, milestoneId: string | undefined): Set<string> | null {
  if (!milestoneId || !tree.nodes.has(milestoneId)) return null;
  const sharp = new Set<string>([ROOT_ID]);
  const stack = [milestoneId];
  while (stack.length) {
    const next = stack.pop()!;
    sharp.add(next);
    stack.push(...(tree.nodes.get(next)?.childIds ?? []));
  }
  return sharp;
}

/** A rectangle in the canvas container's own pixels. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
