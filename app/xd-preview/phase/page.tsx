'use client';
/** Temporary harness: the phase page against fixture data, no session needed. */
import React, { useEffect, useMemo, useState } from 'react';
import { Goal, TaskItem, TaskResource } from '@/types';
import { buildWorkflowGraph } from '@/lib/workflowGraph';
import { PhaseView, type Notice } from '@/components/workflow/PhaseView';
import { PhaseAgent, type AgentMode } from '@/components/workflow/PhaseAgent';
import type { Turn } from '@/components/workflow/TaskConversation';
import { FocusModeModal } from '@/components/FocusModeModal';
import { FocusPill } from '@/components/FocusPill';

const PHASES: [string, string[], number][] = [
  ['Schema & Auth Foundation', ['a', 'b', 'c'], 3],
  [
    'Core Product Engine',
    [
      'Scaffold the Next.js App Router project with TypeScript and Tailwind',
      'Implement create and read server actions for the core entity',
      'Wire the entity list to the dashboard route',
      'Add optimistic updates so the list never waits on the network',
    ],
    1,
  ],
  ['Stripe Billing & Entitlements', ['a', 'b', 'c', 'd'], 0],
  ['Production Rollout', ['a', 'b'], 0],
];

/* Real URLs, because the whole point of the resource list is that its links
   resolve — a fixture full of example.com would let a broken card look fine. */
const LINKS: TaskResource[] = [
  {
    id: 'r1',
    taskId: 't1-1',
    title: 'Server Actions and Mutations',
    url: 'https://nextjs.org/docs/app/getting-started/updating-data',
    kind: 'doc',
    source: 'nextjs.org',
    why: 'The reference for the exact pattern this action is implementing.',
    minutes: 12,
  },
  {
    id: 'r2',
    taskId: 't1-1',
    title: 'Optimistic updates with useOptimistic',
    url: 'https://react.dev/reference/react/useOptimistic',
    kind: 'doc',
    source: 'react.dev',
    why: 'What the next action in this phase depends on, worth reading first.',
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

const SEED: Goal = {
  id: 'g1',
  title: '30 Days to a Paid Next.js SaaS MVP',
  originalPrompt: 'x',
  category: 'tech',
  createdAt: '',
  updatedAt: '',
  milestones: PHASES.map(([title, tasks, done], mi) => ({
    id: `m${mi}`,
    goalId: 'g1',
    title,
    description:
      mi === 1
        ? 'Everything the product does before money is involved: the entity, the list, and the writes that keep them in step.'
        : undefined,
    order: mi + 1,
    isCompleted: done === tasks.length,
    tasks: tasks.map((t, ti) => ({
      id: `t${mi}-${ti}`,
      milestoneId: `m${mi}`,
      goalId: 'g1',
      title: mi === 1 ? t : `${title} step ${ti + 1}`,
      description:
        mi === 1 && ti === 0
          ? 'Use the CLI, then strip the starter page down to an empty shell you can build on.'
          : undefined,
      estimatedMinutes: [25, 60, 45, 90][ti % 4],
      energyLevel: (['low', 'medium', 'high'] as const)[ti % 3],
      context: 'deep_work' as const,
      isCompleted: ti < done,
      order: ti + 1,
      resources: mi === 1 && ti === 1 ? LINKS : undefined,
      subtasks:
        mi === 1 && ti === 1
          ? ['Define the row type', 'Write the read query', 'Write the insert'].map(
              (s, si) => ({
                id: `t${mi}-${ti}-s${si}`,
                milestoneId: `m${mi}`,
                goalId: 'g1',
                parentTaskId: `t${mi}-${ti}`,
                title: s,
                estimatedMinutes: 15,
                energyLevel: 'medium' as const,
                context: 'deep_work' as const,
                isCompleted: si === 0,
                order: si + 1,
              })
            )
          : undefined,
    })),
  })),
};

export default function PhasePreview() {
  const [goal, setGoal] = useState<Goal>(SEED);
  const [at, setAt] = useState(1);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [deferred, setDeferred] = useState<Set<string>>(new Set());
  const [focusTask, setFocusTask] = useState<TaskItem | null>(null);
  const [subjectId, setSubjectId] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => document.documentElement.classList.toggle('dark', mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const graph = useMemo(() => buildWorkflowGraph(goal, {}, deferred), [goal, deferred]);
  const phase = graph.phases[at];

  const mapTasks = (fn: (t: TaskItem) => TaskItem) =>
    setGoal((g) => ({
      ...g,
      milestones: g.milestones.map((m) => ({ ...m, tasks: m.tasks.map(fn) })),
    }));

  if (!phase) return null;

  /* Mirrors the live page: null is the resting state, and the thread only
     exists on the action it was opened against. */
  const subject =
    phase.nodes.find((n) => n.task.id === subjectId && n.state !== 'done')?.task ??
    (phase.nodes.find((n) => n.state === 'current') ??
      phase.nodes.find((n) => n.state !== 'done'))?.task ??
    null;

  const say = (message: string, undo?: () => void) =>
    setNotice({ id: `${Date.now()}`, message, undo });

  const dropResource = (id: string) =>
    mapTasks((t) =>
      t.resources?.some((r) => r.id === id)
        ? { ...t, resources: t.resources.filter((r) => r.id !== id) }
        : t
    );

  /* No service behind the harness, so a send is answered in the transcript
     rather than pretending to have run. The layout is what this page is for. */
  const answer = (mode: AgentMode, instruction: string) => {
    const stamp = Date.now().toString(36);
    setTurns((prev) => [
      ...prev,
      { id: `${stamp}-you`, role: 'you', text: instruction },
      {
        id: `${stamp}-agent`,
        role: 'agent',
        text:
          mode === 'research'
            ? 'Research needs the agent service and an AgentCore browser session.'
            : 'Breaking down needs the agent service running.',
        resources: mode === 'research' ? LINKS : undefined,
      },
    ]);
  };

  return (
    <>
    <PhaseView
      graph={graph}
      phase={phase}
      index={at}
      goal={goal}
      notice={notice}
      onBack={() => say('Back to the roadmap')}
      onOpenPhase={(id) => setAt(graph.phases.findIndex((p) => p.milestone.id === id))}
      onToggle={(taskId) =>
        mapTasks((t) => {
          if (t.id === taskId) return { ...t, isCompleted: !t.isCompleted };
          if (t.subtasks?.some((s) => s.id === taskId)) {
            return {
              ...t,
              subtasks: t.subtasks.map((s) =>
                s.id === taskId ? { ...s, isCompleted: !s.isCompleted } : s
              ),
            };
          }
          return t;
        })
      }
      onBreakDown={() => say('Breaking down needs the agent service')}
      onEditTask={() => say('Editing needs a signed-in session')}
      onOpenFocus={(task) => setFocusTask(task)}
      onDefer={(id) => setDeferred((prev) => new Set(prev).add(id))}
      onDelete={(taskId) => {
        const removed = goal.milestones
          .flatMap((m) => m.tasks)
          .find((t) => t.id === taskId);
        setGoal((g) => ({
          ...g,
          milestones: g.milestones.map((m) => ({
            ...m,
            tasks: m.tasks.filter((t) => t.id !== taskId),
          })),
        }));
        if (!removed) return;
        say(`Deleted "${removed.title.slice(0, 40)}".`, () =>
          setGoal((g) => ({
            ...g,
            milestones: g.milestones.map((m) =>
              m.id === removed.milestoneId
                ? { ...m, tasks: [...m.tasks, removed] }
                : m
            ),
          }))
        );
      }}
      onReorder={(ids) =>
        mapTasks((t) => {
          const i = ids.indexOf(t.id);
          return i >= 0 ? { ...t, order: i + 1 } : t;
        })
      }
      onAsk={(taskId: string) => {
        setSubjectId(taskId);
        setTurns([]);
      }}
      askingId={subject?.id ?? null}
      onDismissNotice={() => setNotice(null)}
      agent={
        subject ? (
          <PhaseAgent
            key={subject.id}
            subject={subject}
            turns={turns}
            busy={null}
            error={null}
            onSend={answer}
            onRemoveResource={dropResource}
          />
        ) : null
      }
      onAdd={(title) =>
        setGoal((g) => ({
          ...g,
          milestones: g.milestones.map((m) =>
            m.id !== phase.milestone.id
              ? m
              : {
                  ...m,
                  tasks: [
                    ...m.tasks,
                    {
                      id: `new-${Date.now().toString(36)}`,
                      milestoneId: m.id,
                      goalId: g.id,
                      title,
                      estimatedMinutes: 30,
                      energyLevel: 'medium' as const,
                      context: 'deep_work' as const,
                      isCompleted: false,
                      order: m.tasks.reduce((x, t) => Math.max(x, t.order), 0) + 1,
                    },
                  ],
                }
          ),
        }))
      }
    />
    <FocusPill
      hidden={focusTask !== null}
      onOpen={(taskId) => {
        const all = goal.milestones.flatMap((m) => m.tasks);
        const found = all.find((t) => t.id === taskId);
        if (found) setFocusTask(found);
      }}
    />
    <FocusModeModal
      key={focusTask?.id ?? 'focus'}
      isOpen={focusTask !== null}
      onClose={() => setFocusTask(null)}
      task={focusTask}
      goal={goal}
      onCompleteTask={(taskId) => {
        setFocusTask(null);
        mapTasks((t) => (t.id === taskId ? { ...t, isCompleted: true } : t));
      }}
    />
    </>
  );
}
