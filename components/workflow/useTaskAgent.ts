'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Goal, TaskItem } from '@/types';
import {
  addTaskResourcesAction,
  deleteTaskResourceAction,
  replaceSubtasksAction,
} from '@/app/actions/goals';
import { breakDownTaskWithAIAction, researchTaskAction } from '@/app/actions/ai';
import { soundFX } from '@/lib/soundFX';
import { counted } from '@/lib/intl';
import type { AgentMode, Turn } from './PhaseAgent';

/* What the screen calls a phase's steps. */
const STEP = { one: 'task', other: 'tasks' };

/** Keep a quoted title short enough that the toast stays one or two lines. */
export function clip(title: string, max = 40): string {
  return title.length > max ? `${title.slice(0, max - 1).trimEnd()}…` : title;
}

/** Rewrite the subtree of one task inside a goal. */
function mapTask(goal: Goal, taskId: string, fn: (t: TaskItem) => TaskItem): Goal {
  return {
    ...goal,
    milestones: goal.milestones.map((m) => ({
      ...m,
      tasks: m.tasks.map((t) => (t.id === taskId ? fn(t) : t)),
    })),
  };
}

/**
 * The agent, attached to whichever task the person is looking at.
 *
 * It does two things in one conversation: it re-splits a task into steps you
 * can start, and it searches the live web for the docs, articles and videos
 * that go with it. Both answer "this is too big to begin".
 *
 * Threads are kept per task for the session, so moving between phases and
 * back does not throw away what was just asked. Only one request runs at a
 * time — research drives a real browser for a minute or more, and two of them
 * racing to write the same task's links is not something anyone asked for —
 * and the task it is working on is named, so the others can say why they wait.
 *
 * What persists is what it produced: steps on the task, links in
 * `task_resources`. The transcript is how they got there.
 */
export function useTaskAgent({
  goal,
  milestoneTitle,
  patchGoal,
  notify,
}: {
  goal: Goal;
  milestoneTitle: string;
  patchGoal: (fn: (goal: Goal) => Goal) => void;
  notify: (message: string, undo?: () => void) => void;
}) {
  const [threads, setThreads] = useState<Record<string, Turn[]>>({});
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [busy, setBusy] = useState<{ taskId: string; mode: AgentMode } | null>(null);
  /* The last thing asked, per task, so a failure can be retried rather than retyped. */
  const [lastAsk, setLastAsk] = useState<Record<string, { mode: AgentMode; text: string }>>({});
  /* Read at send time rather than closed over: the task in `goal` is replaced
     on every optimistic edit, and a stale copy would hand the agent steps or
     links it had already replaced. */
  const goalRef = useRef(goal);
  useEffect(() => {
    goalRef.current = goal;
  }, [goal]);

  const say = (taskId: string, turn: Turn) =>
    setThreads((prev) => ({ ...prev, [taskId]: [...(prev[taskId] ?? []), turn] }));

  const send = useCallback(
    async (taskId: string, mode: AgentMode, instruction: string) => {
      if (busy) return;
      const subject = goalRef.current.milestones
        .flatMap((m) => m.tasks)
        .find((t) => t.id === taskId);
      if (!subject) return;

      const stamp = Date.now().toString(36);
      say(taskId, { id: `${stamp}-you`, role: 'you', text: instruction });
      setBusy({ taskId, mode });
      setErrors((prev) => ({ ...prev, [taskId]: null }));
      setLastAsk((prev) => ({ ...prev, [taskId]: { mode, text: instruction } }));

      try {
        if (mode === 'steps') {
          const replaced = subject.subtasks ?? [];
          const steps = await breakDownTaskWithAIAction(
            subject,
            goalRef.current.title,
            milestoneTitle,
            instruction,
            replaced.map((sub) => sub.title)
          );
          if (!steps.length) {
            setErrors((prev) => ({
              ...prev,
              [taskId]: 'The agent came back with no steps. Try rephrasing.',
            }));
            return;
          }

          const setSteps = (next: TaskItem[]) =>
            patchGoal((g) => mapTask(g, taskId, (t) => ({ ...t, subtasks: next })));

          setSteps(steps);
          soundFX.playPop();

          const saved = await replaceSubtasksAction(
            taskId,
            replaced.map((old) => old.id),
            steps
          );
          if (!saved) {
            setSteps(replaced);
            throw new Error('Could not save the new breakdown');
          }

          say(taskId, {
            id: `${stamp}-agent`,
            role: 'agent',
            text: replaced.length
              ? `Reworked into ${counted(steps.length, STEP)}. They're in the list now.`
              : `Broke this into ${counted(steps.length, STEP)}. They're in the list now.`,
            steps: steps.map((step) => step.title),
          });

          /* A re-split is destructive and does not look it: the previous steps
             are gone from the database by this line, and one of them may have
             been hand-edited. The composer warns before; this is the way back. */
          if (replaced.length) {
            notify(`Replaced ${counted(replaced.length, STEP)}.`, () => {
              setSteps(replaced);
              void replaceSubtasksAction(
                taskId,
                steps.map((step) => step.id),
                replaced
              ).then((restored) => {
                if (!restored) {
                  setSteps(steps);
                  notify('Could not restore those steps.');
                }
              });
            });
          }
          return;
        }

        // Research. Already saved server-side by the time this resolves, so
        // what comes back carries the ids the remove button will need.
        const found = await researchTaskAction(
          subject,
          goalRef.current.title,
          milestoneTitle,
          instruction
        );
        if (!found.ok) {
          // The service's own words: it knows whether a browser failed or a
          // search came back empty, where a message written here could only guess.
          setErrors((prev) => ({ ...prev, [taskId]: found.error }));
          return;
        }

        say(taskId, {
          id: `${stamp}-agent`,
          role: 'agent',
          text:
            found.reply ||
            (found.resources.length
              ? `Found ${counted(found.resources.length, { one: 'thing', other: 'things' })} worth opening.`
              : 'Nothing solid came back for that. Try narrower words.'),
        });

        if (found.resources.length) {
          patchGoal((g) =>
            mapTask(g, taskId, (t) => {
              // Merge by url, keeping the freshly saved row: the server
              // upserts, so a page found twice is one row with new copy.
              const byUrl = new Map((t.resources ?? []).map((r) => [r.url, r] as const));
              for (const r of found.resources) byUrl.set(r.url, r);
              return { ...t, resources: [...byUrl.values()] };
            })
          );
          soundFX.playPop();
        }
      } catch (err) {
        console.error(`The ${mode} agent failed:`, err);
        setErrors((prev) => ({
          ...prev,
          [taskId]:
            mode === 'research'
              ? 'Could not finish the search. Nothing was attached.'
              : 'Could not reach the agent. Your steps are unchanged.',
        }));
      } finally {
        setBusy(null);
      }
    },
    [busy, milestoneTitle, patchGoal, notify]
  );

  const retry = useCallback(
    (taskId: string) => {
      const ask = lastAsk[taskId];
      if (ask) void send(taskId, ask.mode, ask.text);
    },
    [send, lastAsk]
  );

  /** Drop one link from the task it is attached to, recoverably. */
  const removeResource = useCallback(
    async (resourceId: string) => {
      const dropped = goalRef.current.milestones
        .flatMap((m) => m.tasks)
        .flatMap((t) => t.resources ?? [])
        .find((r) => r.id === resourceId);
      if (!dropped) return;

      patchGoal((g) =>
        mapTask(g, dropped.taskId, (t) => ({
          ...t,
          resources: (t.resources ?? []).filter((r) => r.id !== resourceId),
        }))
      );
      const ok = await deleteTaskResourceAction(resourceId);
      if (!ok) {
        patchGoal((g) =>
          mapTask(g, dropped.taskId, (t) => ({
            ...t,
            resources: [...(t.resources ?? []), dropped],
          }))
        );
        notify('Could not remove that link.');
        return;
      }

      notify(`Removed "${clip(dropped.title)}".`, () => {
        void (async () => {
          const [back] = await addTaskResourcesAction(dropped.taskId, [dropped]);
          if (!back) {
            notify('Could not put that link back.');
            return;
          }
          // Re-inserted under a new id, so the restored row is the one the
          // remove button will address next time.
          patchGoal((g) =>
            mapTask(g, back.taskId, (t) => ({ ...t, resources: [...(t.resources ?? []), back] }))
          );
        })();
      });
    },
    [patchGoal, notify]
  );

  return {
    threadFor: (taskId: string) => threads[taskId] ?? [],
    errorFor: (taskId: string) => errors[taskId] ?? null,
    busy,
    send,
    retry,
    hasAsked: (taskId: string) => Boolean(lastAsk[taskId]),
    removeResource,
  };
}
