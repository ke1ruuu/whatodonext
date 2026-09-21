'use client';
/** Temporary harness: the canvas and its inspector without signing in. */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FilterOptions, Goal, Milestone, PhaseDependency, TaskItem } from '@/types';
import { buildWorkflowGraph } from '@/lib/workflowGraph';
import { effectiveDependencies, wouldCycle } from '@/lib/phaseGraph';
import { RoadmapCanvas } from '@/components/workflow/RoadmapCanvas';
import { PhaseInspector } from '@/components/workflow/PhaseInspector';
import { Dock } from '@/components/Dock';
import { QuickFilterBar } from '@/components/QuickFilterBar';
import type { Turn } from '@/components/workflow/TaskConversation';

const P: [string, string[], number][] = [
  ['Schema & Auth Foundation', ['a', 'b', 'c'], 3],
  ['Core Product Engine', ['Implement create and read server actions for the core entity', 'b', 'c', 'd'], 1],
  ['Stripe Billing & Entitlements', ['a', 'b', 'c', 'd'], 0],
  ['Hardening the Money Paths', ['a', 'b', 'c'], 0],
  ['Production Rollout', ['a', 'b', 'c'], 0],
  ['First Customer', ['a', 'b'], 0],
];

/** Costs and energies spread across the seed, so the route has somewhere to go. */
const SHAPE: { minutes: number; energy: 'low' | 'medium' | 'high' }[] = [
  { minutes: 15, energy: 'low' },
  { minutes: 90, energy: 'high' },
  { minutes: 30, energy: 'medium' },
  { minutes: 60, energy: 'high' },
  { minutes: 15, energy: 'medium' },
  { minutes: 45, energy: 'low' },
  { minutes: 30, energy: 'high' },
];

/** Micro-step costs, rotated per task so no two actions fork the same way. */
const STEPS: { minutes: number; energy: 'low' | 'medium' | 'high' }[] = [
  { minutes: 15, energy: 'low' },
  { minutes: 40, energy: 'high' },
  { minutes: 25, energy: 'medium' },
];

const stepsFor = (mi: number, ti: number) =>
  STEPS.map((_, si) => STEPS[(si + mi + ti) % STEPS.length]);

const SEED: Goal = {
  id: 'g1',
  title: '30 Days to a Paid Next.js SaaS MVP',
  originalPrompt: 'x',
  category: 'tech',
  createdAt: '',
  updatedAt: '',
  milestones: P.map(([title, tasks, done], mi) => ({
    id: `m${mi}`,
    goalId: 'g1',
    title,
    order: mi + 1,
    isCompleted: done === tasks.length,
    tasks: tasks.map((t, ti) => ({
      id: `t${mi}-${ti}`,
      milestoneId: `m${mi}`,
      goalId: 'g1',
      title: ti === 0 && mi === 1 ? t : `${title} step ${ti + 1}`,
      // A real roadmap is a mix, and a harness where every action costs the
      // same hour at the same energy cannot show what a constraint does to the
      // canvas: either all of it lights or none of it does.
      //
      // The minutes are the sum of the steps below, the way the generator is
      // told to emit them — a task whose own estimate contradicts its
      // breakdown makes the whole second level read as decoration.
      estimatedMinutes: stepsFor(mi, ti).reduce((sum, s) => sum + s.minutes, 0),
      energyLevel: SHAPE[(mi * 3 + ti) % SHAPE.length].energy,
      context: 'deep_work' as const,
      isCompleted: ti < done,
      order: ti + 1,
      /* Every task carries its micro-steps, the way the generator now emits
         them. The harness has to match: with steps on one task only, the
         canvas's whole second level — the unfold, the fork, and the constraint
         reaching step depth — is exercised in exactly one place.
         The costs are rotated per task so no two tasks fork the same way. */
      subtasks: stepsFor(mi, ti).map((shape, si) => ({
        id: `s${mi}-${ti}-${si}`,
        milestoneId: `m${mi}`,
        goalId: 'g1',
        parentTaskId: `t${mi}-${ti}`,
        title: `${['Set up', 'Do the work', 'Check it'][si]} — ${title.split(' ')[0].toLowerCase()} ${ti + 1}`,
        estimatedMinutes: shape.minutes,
        energyLevel: shape.energy,
        context: 'deep_work' as const,
        // A finished action has finished steps. Leaving them open made every
        // completed task on the harness advertise "0/3 steps", which is a
        // state the real app only reaches by marking a parent done by hand.
        isCompleted: ti < done,
        order: si + 1,
      })),
    })),
  })),
};

/** The band the dock occupies, matching its CSS at both breakpoints. */
function dockBand(): number {
  if (typeof window === 'undefined') return 80;
  return window.innerWidth < 640 ? 68 : 80;
}

export default function XD() {
  const [goal, setGoal] = useState<Goal>(SEED);
  const [sel, setSel] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [filters, setFilters] = useState<FilterOptions>({});
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [detailBusy, setDetailBusy] = useState(false);

  /* The real page sets this class from the OS preference; the harness has to
     do the same or it renders light-mode tokens on whatever ground the
     appearance happens to be. */
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => document.documentElement.classList.toggle('dark', mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const graph = useMemo(() => buildWorkflowGraph(goal, filters), [goal, filters]);
  const phase = graph.phases.find((p) => p.milestone.id === sel) ?? null;

  const [wide, setWide] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const inset = useMemo(() => {
    const left = dockBand();
    if (!phase || typeof window === 'undefined') return { left, right: 0, bottom: 0 };
    return wide
      ? {
          left,
          right: Math.round(Math.min(Math.max(window.innerWidth * 0.58, 420), 1040)) + 32,
          bottom: 0,
        }
      : { left, right: 0, bottom: Math.round(window.innerHeight * 0.86) };
  }, [phase, wide]);

  const say = useCallback((m: string) => {
    setNotice(m);
    window.setTimeout(() => setNotice((n) => (n === m ? null : n)), 4000);
  }, []);

  const deps = useCallback((): PhaseDependency[] => effectiveDependencies(goal), [goal]);

  /* A stand-in for the breakdown agent. The harness has no Python service and
     no model credentials; this exercises the sheet, the sub-graph and the
     persistence path shape without spending a call. */
  const fakeAgent = useCallback(
    (task: TaskItem, instruction: string): TaskItem[] => {
      const granular = /granular|detail|more|split/i.test(instruction);
      const titles = granular
        ? [
            'Open the repo and read the existing config',
            'Create the project with the CLI',
            'Wire Tailwind into the App Router layout',
            'Add the TypeScript path aliases',
            'Run the dev server and confirm it boots',
          ]
        : ['Gather the inputs', 'Do the main work', 'Check it over'];
      return titles.map((title, i) => ({
        id: `${task.id}-s${i}-${Date.now().toString(36)}`,
        milestoneId: task.milestoneId,
        goalId: task.goalId,
        parentTaskId: task.id,
        title,
        estimatedMinutes: granular ? 10 : 15,
        energyLevel: 'medium' as const,
        context: 'deep_work' as const,
        isCompleted: false,
        order: task.order * 10 + i + 1,
      }));
    },
    []
  );

  return (
    <div className="app-shell space-shell">
      <div className="app-column">
        {/* The real chrome, so the harness shows what /space actually shows:
            the dock floating on the left of the drawing, the inspector on the
            right, and the canvas running underneath both. */}
        <Dock
          onOpenPromptModal={() => say('Creating a goal needs a signed-in session.')}
          onOpenStatsModal={() => say('Progress needs a signed-in session.')}
          onOpenCommandPalette={() => say('The command palette needs a signed-in session.')}
          onToggleSidebar={() => say('Goals need a signed-in session.')}
          isSidebarVisible={false}
          isMuted={false}
          onToggleMute={() => {}}
          isDarkMode
          onToggleDarkMode={() => {}}
          streakDays={4}
        />
        <div className="space-canvas" data-inspector={phase ? 'open' : 'closed'}>
          <RoadmapCanvas
            graph={graph}
            selectedPhaseId={sel}
            onSelectPhase={(id) => {
              setSel(id);
              setRenaming(false);
              setConfirming(false);
            }}
            onMovePhase={(id, x, y) =>
              setGoal((g) => ({
                ...g,
                milestones: g.milestones.map((m) =>
                  m.id === id ? { ...m, canvasX: x, canvasY: y } : m
                ),
              }))
            }
            onConnectPhases={(fromId, toId) => {
              const before = deps();
              if (wouldCycle(before, fromId, toId)) {
                say('That connection would loop the roadmap back on itself.');
                return;
              }
              setGoal((g) => ({ ...g, dependencies: [...before, { fromId, toId }] }));
            }}
            onDisconnectPhases={(fromId, toId) =>
              setGoal((g) => ({
                ...g,
                dependencies: deps().filter(
                  (d) => !(d.fromId === fromId && d.toId === toId)
                ),
              }))
            }
            onCreatePhase={(at, fromId) => {
              const before = deps();
              const id = `m-${Date.now().toString(36)}`;
              const milestone: Milestone = {
                id,
                goalId: goal.id,
                title: 'New phase',
                order: goal.milestones.length + 1,
                isCompleted: false,
                tasks: [],
                canvasX: Math.round(at.x),
                canvasY: Math.round(at.y),
              };
              setGoal((g) => ({
                ...g,
                milestones: [...g.milestones, milestone],
                dependencies: fromId ? [...before, { fromId, toId: id }] : before,
              }));
              setSel(id);
              setRenaming(true);
            }}
            onDeletePhase={(id) => {
              setSel(id);
              setConfirming(true);
            }}
            onRenamePhase={(id) => {
              setSel(id);
              setRenaming(true);
            }}
            onOpenPhase={() => say('The full phase page needs a signed-in session.')}
            inset={inset}
            notice={notice}
            onNotice={say}
            fullBleed
            constraints={
              <QuickFilterBar
                filters={filters}
                onChangeFilters={setFilters}
                route={graph.route}
              />
            }
            caption={
              <div className="rc-caption">
                <span className="rc-caption-title">{goal.title}</span>
                <p className="rc-caption-sub">
                  {graph.doneCount} of {graph.totalCount} done ·{' '}
                  {Math.round((graph.doneCount / graph.totalCount) * 100)}%
                </p>
              </div>
            }
          />

          <PhaseInspector
            phase={phase}
            graph={graph}
            onClose={() => setSel(null)}
            onToggleTask={(taskId) =>
              setGoal((g) => ({
                ...g,
                milestones: g.milestones.map((m) => ({
                  ...m,
                  tasks: m.tasks.map((t) =>
                    t.id === taskId ? { ...t, isCompleted: !t.isCompleted } : t
                  ),
                })),
              }))
            }
            onEditTask={() => say('Task editing needs a signed-in session.')}
            onOpenPhase={() => say('The full phase page needs a signed-in session.')}
            onDeletePhase={(id) => {
              const before = deps();
              const up = before.filter((d) => d.toId === id).map((d) => d.fromId);
              const down = before.filter((d) => d.fromId === id).map((d) => d.toId);
              setGoal((g) => ({
                ...g,
                milestones: g.milestones.filter((m) => m.id !== id),
                dependencies: [
                  ...before.filter((d) => d.fromId !== id && d.toId !== id),
                  ...up.flatMap((f) =>
                    down.filter((t) => t !== f).map((t) => ({ fromId: f, toId: t }))
                  ),
                ],
              }));
              setSel(null);
              setConfirming(false);
            }}
            onRenamePhase={(id, title) =>
              setGoal((g) => ({
                ...g,
                milestones: g.milestones.map((m) =>
                  m.id === id ? { ...m, title } : m
                ),
              }))
            }
            detailTaskId={detailTaskId}
            onDetailTaskChange={(id) => {
              setDetailTaskId(id);
              setTurns([]);
            }}
            turns={turns}
            detailBusy={detailBusy}
            detailError={null}
            onAskAgent={(task, instruction) => {
              const stamp = Date.now().toString(36);
              setTurns((prev) => [
                ...prev,
                { id: `${stamp}-you`, role: 'you', text: instruction },
              ]);
              setDetailBusy(true);
              window.setTimeout(() => {
                const steps = fakeAgent(task, instruction);
                setTurns((prev) => [
                  ...prev,
                  {
                    id: `${stamp}-agent`,
                    role: 'agent',
                    text: `Broke this into ${steps.length} steps.`,
                    steps: steps.map((x) => x.title),
                  },
                ]);
                setGoal((g) => ({
                  ...g,
                  milestones: g.milestones.map((m) => ({
                    ...m,
                    tasks: m.tasks.map((t) =>
                      t.id === task.id ? { ...t, subtasks: steps } : t
                    ),
                  })),
                }));
                setDetailBusy(false);
              }, 900);
            }}
            renaming={renaming}
            onRenamingChange={setRenaming}
            confirmingDelete={confirming}
            onConfirmingDeleteChange={setConfirming}
          />
        </div>
      </div>
    </div>
  );
}
