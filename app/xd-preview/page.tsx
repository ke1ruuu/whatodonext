'use client';
/** Temporary harness: the canvas and its inspector without signing in. */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Goal, Milestone, PhaseDependency, TaskItem, TaskResource } from '@/types';
import { buildWorkflowGraph } from '@/lib/workflowGraph';
import { effectiveDependencies, wouldCycle } from '@/lib/phaseGraph';
import { RoadmapCanvas } from '@/components/workflow/RoadmapCanvas';
import { MilestoneView } from '@/components/workflow/MilestoneView';
import { Dock } from '@/components/Dock';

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

/** What the research agent would have found, on the task the harness promotes. */
const LINKS: TaskResource[] = [
  {
    id: 'r1',
    taskId: 't1-1',
    title: 'Server Actions and Mutations',
    url: 'https://nextjs.org/docs/app/getting-started/updating-data',
    kind: 'doc',
    source: 'nextjs.org',
    why: 'The reference for the exact pattern this task is implementing.',
    minutes: 12,
  },
  {
    id: 'r2',
    taskId: 't1-1',
    title: 'Optimistic updates with useOptimistic',
    url: 'https://react.dev/reference/react/useOptimistic',
    kind: 'doc',
    source: 'react.dev',
    why: 'What the next task in this milestone depends on, worth reading first.',
    minutes: 6,
  },
  {
    id: 'r3',
    taskId: 't1-1',
    title: 'Building a full-stack app with the App Router',
    url: 'https://www.youtube.com/watch?v=gSSsZReIFRk',
    kind: 'video',
    source: 'youtube.com',
    why: 'A walkthrough of the same shape end to end, if reading is not landing.',
    minutes: 43,
  },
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
      resources: mi === 1 && ti === 1 ? LINKS : undefined,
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
  /* The milestone open in the focus view, and how far into it. */
  const [open, setOpenState] = useState<string | null>(null);
  const [nav, setNav] = useState<{ part: string | null; leaf: string | null; zen?: boolean }>({
    part: null,
    leaf: null,
  });
  const setOpen = useCallback((id: string | null) => {
    setOpenState(id);
    setNav({ part: null, leaf: null });
  }, []);
  const [renameRequest, setRenameRequest] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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

  const graph = useMemo(() => buildWorkflowGraph(goal), [goal]);
  const phase = graph.phases.find((p) => p.milestone.id === open) ?? null;
  const inset = useMemo(() => ({ left: dockBand(), right: 0, bottom: 0 }), []);

  const patchGoal = useCallback((fn: (g: Goal) => Goal) => setGoal(fn), []);
  const setDone = useCallback((ids: string[], done: boolean) => {
    const set = new Set(ids);
    const mark = (t: TaskItem): TaskItem => (set.has(t.id) ? { ...t, isCompleted: done } : t);
    setGoal((g) => ({
      ...g,
      milestones: g.milestones.map((m) => ({
        ...m,
        tasks: m.tasks.map((t) => mark({ ...t, subtasks: t.subtasks?.map(mark) })),
      })),
    }));
  }, []);

  const say = useCallback((m: string) => {
    setNotice(m);
    window.setTimeout(() => setNotice((n) => (n === m ? null : n)), 4000);
  }, []);

  const deps = useCallback((): PhaseDependency[] => effectiveDependencies(goal), [goal]);

  const deleteMilestone = useCallback(
    (id: string) => {
      const before = deps();
      const up = before.filter((d) => d.toId === id).map((d) => d.fromId);
      const down = before.filter((d) => d.fromId === id).map((d) => d.toId);
      setGoal((g) => ({
        ...g,
        milestones: g.milestones.filter((m) => m.id !== id),
        dependencies: [
          ...before.filter((d) => d.fromId !== id && d.toId !== id),
          ...up.flatMap((f) => down.filter((t) => t !== f).map((t) => ({ fromId: f, toId: t }))),
        ],
      }));
      setSel(null);
      setOpen(null);
    },
    [deps, setOpen]
  );

  return (
    <div className="app-shell space-shell">
      <div className="app-column" inert={Boolean(phase)}>
        {/* The real chrome, so the harness shows what /space actually shows:
            the dock floating on the left of the drawing, and the canvas
            running underneath it. */}
        <Dock
          onOpenPromptModal={() => say('Creating a goal needs a signed-in session.')}
          onOpenSettings={() => say('Settings need a signed-in session.')}
          onOpenCommandPalette={() => say('The command palette needs a signed-in session.')}
          onToggleSidebar={() => say('Goals need a signed-in session.')}
          isSidebarVisible={false}
          isMuted={false}
          onToggleMute={() => {}}
          isDarkMode
          onToggleDarkMode={() => {}}
        />
        <div className="space-canvas">
          <RoadmapCanvas
            focusBlur
            suspended={Boolean(phase)}
            renameRequest={renameRequest}
            goal={goal}
            graph={graph}
            selectedPhaseId={sel}
            onSelectPhase={(id: string | null) => {
              setSel(id);
              if (id && graph.phases.some((p) => p.milestone.id === id)) setOpen(id);
            }}
            onConnectPhases={(fromId: string, toId: string) => {
              const before = deps();
              if (wouldCycle(before, fromId, toId)) {
                say('That connection would loop the plan back on itself.');
                return;
              }
              setGoal((g) => ({ ...g, dependencies: [...before, { fromId, toId }] }));
            }}
            onDisconnectPhases={(fromId: string, toId: string) =>
              setGoal((g) => ({
                ...g,
                dependencies: deps().filter(
                  (d) => !(d.fromId === fromId && d.toId === toId)
                ),
              }))
            }
            onRenameNode={(_kind: string, id: string, title: string) =>
              setGoal((g) => ({
                ...g,
                milestones: g.milestones.map((m) =>
                  m.id === id ? { ...m, title } : m
                ),
              }))
            }
            onReorderNodes={(_kind: string, _parentId: string | undefined, ids: string[]) =>
              setGoal((g) => ({
                ...g,
                milestones: [...g.milestones]
                  .map((m) => ({ ...m, order: ids.indexOf(m.id) }))
                  .sort((a, b) => a.order - b.order),
              }))
            }
            onCreateNode={() => {
              const id = `m-${Date.now().toString(36)}`;
              const milestone: Milestone = {
                id,
                goalId: goal.id,
                title: 'New milestone',
                order: goal.milestones.length + 1,
                isCompleted: false,
                tasks: [],
              };
              setGoal((g) => ({ ...g, milestones: [...g.milestones, milestone] }));
              setSel(id);
              setRenameRequest(id);
            }}
            onDeleteNode={(_kind: string, id: string) => deleteMilestone(id)}
            onOpenPhase={setOpen}
            inset={inset}
            notice={notice}
            fullBleed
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

        </div>
      </div>

      {phase && (
        <MilestoneView
          key={phase.milestone.id}
          goal={goal}
          graph={graph}
          phase={phase}
          partId={nav.part}
          leafId={nav.leaf}
          zen={Boolean(nav.zen)}
          onNavigate={setNav}
          onClose={() => setOpen(null)}
          onOpenMilestone={setOpen}
          onSetDone={setDone}
          onBankFocus={() => {}}
          onEditTask={() => say('Task editing needs a signed-in session.')}
          onRenameMilestone={(id, title) =>
            setGoal((g) => ({
              ...g,
              milestones: g.milestones.map((m) => (m.id === id ? { ...m, title } : m)),
            }))
          }
          onDeleteMilestone={deleteMilestone}
          patchGoal={patchGoal}
        />
      )}
    </div>
  );
}
