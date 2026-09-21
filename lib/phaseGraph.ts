import { Goal, Milestone, PhaseDependency } from '@/types';

/**
 * The phase DAG: what unlocks what.
 *
 * This is the single place that answers "is this phase open yet", read by
 * `lib/workflowGraph.ts` — which is now the single place that answers "so what
 * do I do". There were two of those once, and when they disagreed the app drew
 * one story and acted on another.
 *
 * Nothing here touches task-level `prerequisites`. Those stay the truth for a
 * task blocked inside its own phase; this file only decides whether the phase
 * containing it is reachable at all.
 */

/**
 * The chain `milestone.order` used to imply, as explicit edges.
 *
 * Marked generated: this is the agent's decomposition, and phase N genuinely
 * cannot start before phase N-1. Everything downstream treats these as the
 * roadmap's fixed spine.
 */
export function linearChain(milestones: Milestone[]): PhaseDependency[] {
  const ordered = [...milestones].sort((a, b) => a.order - b.order);
  const edges: PhaseDependency[] = [];
  for (let i = 1; i < ordered.length; i++) {
    edges.push({
      fromId: ordered[i - 1].id,
      toId: ordered[i].id,
      generated: true,
    });
  }
  return edges;
}

/** Is this gate part of the generated spine? */
export function isProtected(
  dependencies: PhaseDependency[],
  fromId: string,
  toId: string
): boolean {
  return dependencies.some(
    (d) => d.fromId === fromId && d.toId === toId && d.generated
  );
}

/**
 * The edges to draw and gate on.
 *
 * A goal created before the canvas has no stored edges, and gets the linear
 * chain — so an existing roadmap opens looking exactly like it did. An empty
 * array is not the same as absent: someone who cuts every wire has genuinely
 * chosen six independent phases, and that must survive a reload.
 */
export function effectiveDependencies(goal: Goal | null): PhaseDependency[] {
  if (!goal?.milestones?.length) return [];
  const stored = goal.dependencies;
  if (!stored) return linearChain(goal.milestones);

  // Edges can outlive the phase they pointed at if a delete raced a read.
  const live = new Set(goal.milestones.map((m) => m.id));
  return stored.filter((e) => live.has(e.fromId) && live.has(e.toId));
}

export type PhaseState = 'done' | 'active' | 'locked';

export interface PhaseGate {
  state: PhaseState;
  /** Phases feeding this one, in reading order. */
  upstream: Milestone[];
  /** Tasks still outstanding across every upstream phase. */
  remaining: number;
  /** True when nothing upstream is holding this phase back. */
  open: boolean;
  /** Longest path from a root. Drives auto-layout and next-action ordering. */
  depth: number;
}

function phaseIsDone(m: Milestone): boolean {
  const tasks = m.tasks || [];
  return tasks.length > 0 && tasks.every((t) => t.isCompleted);
}

/**
 * Resolve every phase's state in one pass.
 *
 * Depth is the longest path from a root rather than the shortest, so a phase
 * fed by both a one-step and a three-step branch sits after the three-step one
 * and the drawing does not double back on itself.
 */
export function resolveGates(
  milestones: Milestone[],
  dependencies: PhaseDependency[]
): Map<string, PhaseGate> {
  const byId = new Map(milestones.map((m) => [m.id, m]));
  const upstream = new Map<string, string[]>();
  const downstream = new Map<string, string[]>();
  for (const m of milestones) {
    upstream.set(m.id, []);
    downstream.set(m.id, []);
  }
  for (const e of dependencies) {
    if (!byId.has(e.fromId) || !byId.has(e.toId)) continue;
    upstream.get(e.toId)!.push(e.fromId);
    downstream.get(e.fromId)!.push(e.toId);
  }

  const order = topoOrder(milestones, dependencies);
  const depth = new Map<string, number>();
  for (const id of order) {
    const parents = upstream.get(id) ?? [];
    depth.set(
      id,
      parents.length ? Math.max(...parents.map((p) => (depth.get(p) ?? 0) + 1)) : 0
    );
  }

  const gates = new Map<string, PhaseGate>();
  for (const m of milestones) {
    const parents = (upstream.get(m.id) ?? [])
      .map((id) => byId.get(id)!)
      .sort((a, b) => a.order - b.order);

    const remaining = parents.reduce(
      (sum, p) => sum + (p.tasks || []).filter((t) => !t.isCompleted).length,
      0
    );
    const open = remaining === 0;
    const done = phaseIsDone(m);

    gates.set(m.id, {
      state: done ? 'done' : open ? 'active' : 'locked',
      upstream: parents,
      remaining,
      open,
      depth: depth.get(m.id) ?? 0,
    });
  }
  return gates;
}

/**
 * Phases in dependency order, with `milestone.order` as the tiebreak among
 * siblings. Cycles cannot be produced through the UI — `wouldCycle` rejects
 * them at the drop — but a hand-edited database can still carry one, so
 * whatever is left unvisited is appended rather than dropped.
 */
export function topoOrder(
  milestones: Milestone[],
  dependencies: PhaseDependency[]
): string[] {
  const indegree = new Map<string, number>();
  const children = new Map<string, string[]>();
  for (const m of milestones) {
    indegree.set(m.id, 0);
    children.set(m.id, []);
  }
  for (const e of dependencies) {
    if (!indegree.has(e.fromId) || !indegree.has(e.toId)) continue;
    indegree.set(e.toId, (indegree.get(e.toId) ?? 0) + 1);
    children.get(e.fromId)!.push(e.toId);
  }

  const rank = new Map(milestones.map((m) => [m.id, m.order]));
  const ready = milestones
    .filter((m) => indegree.get(m.id) === 0)
    .map((m) => m.id)
    .sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0));

  const out: string[] = [];
  const seen = new Set<string>();
  while (ready.length) {
    const id = ready.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    for (const child of children.get(id) ?? []) {
      indegree.set(child, (indegree.get(child) ?? 1) - 1);
      if (indegree.get(child) === 0) {
        ready.push(child);
        ready.sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0));
      }
    }
  }

  for (const m of milestones) if (!seen.has(m.id)) out.push(m.id);
  return out;
}

/**
 * Would adding `from → to` close a loop?
 *
 * Rejected at the drop rather than saved and repaired later: `resolveGates`
 * walks upstream, and a cycle makes a phase its own prerequisite — permanently
 * locked, with nothing in the UI able to explain why.
 */
export function wouldCycle(
  dependencies: PhaseDependency[],
  fromId: string,
  toId: string
): boolean {
  if (fromId === toId) return true;
  const children = new Map<string, string[]>();
  for (const e of dependencies) {
    if (!children.has(e.fromId)) children.set(e.fromId, []);
    children.get(e.fromId)!.push(e.toId);
  }
  // Reachable from `to` already? Then `from → to` completes the loop.
  const stack = [toId];
  const seen = new Set<string>();
  while (stack.length) {
    const id = stack.pop()!;
    if (id === fromId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const child of children.get(id) ?? []) stack.push(child);
  }
  return false;
}
