'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { ArrowLeft } from 'lucide-react';
import { Goal, TaskItem } from '@/types';
import {
  addTaskAction,
  replaceSubtasksAction,
  toggleTaskAction,
  updateTaskAction,
  deleteTaskAction,
  reorderTasksAction,
  getUserStatsAction,
  updateUserStatsAction,
  deleteTaskResourceAction,
  addTaskResourcesAction,
} from '@/app/actions/goals';
import { breakDownTaskWithAIAction, researchTaskAction } from '@/app/actions/ai';
import { FocusPill } from '@/components/FocusPill';
import { buildWorkflowGraph } from '@/lib/workflowGraph';
import { PhaseView } from '@/components/workflow/PhaseView';
import { PhaseAgent, type AgentMode } from '@/components/workflow/PhaseAgent';
import type { Turn } from '@/components/workflow/TaskConversation';
import { soundFX } from '@/lib/soundFX';
import { counted } from '@/lib/intl';

const EditTaskModal = dynamic(() => import('@/components/EditTaskModal').then((m) => m.EditTaskModal));
const FocusModeModal = dynamic(() => import('@/components/FocusModeModal').then((m) => m.FocusModeModal));

/**
 * One phase, as the room you work in.
 *
 * The canvas answers "where am I". The sheet answers "what is in this box", in
 * a glance you close again. This is the third thing: an own URL and the whole
 * window, for when you sit down and actually do the phase.
 *
 * One column, and the action leads it. Context lives in a bar that stays with
 * you; everything past the action — what comes next, what is finished, where
 * this phase sits — is reference, and sits below.
 *
 * The agent is not a column. It mounts against whichever action it is working
 * on and unmounts when you close it, so `subjectId` here is "which action has
 * the thread open", not "which action is selected". Null is the resting state:
 * a phase page with no thread on it is the normal case.
 *
 * It does two things, deliberately in one conversation. It cuts an action into
 * steps you can start, and it opens a real browser in Bedrock AgentCore to find
 * the docs, articles and videos for it. Both answer "this is too big to begin",
 * which is the only reason anyone opens a phase page and then does nothing.
 */
const STEP = { one: 'step', other: 'steps' };

/** Keep a quoted title short enough that the toast stays one or two lines. */
function clip(title: string, max = 40): string {
  return title.length > max ? `${title.slice(0, max - 1).trimEnd()}…` : title;
}

/** A line of feedback, and optionally the way to take back what caused it. */
export interface Notice {
  id: string;
  message: string;
  undo?: () => void;
}

export default function PhaseClient({ phaseId, initialGoal }: {
  phaseId: string;
  initialGoal: Goal | null;
}) {
  const router = useRouter();

  const [goals, setGoals] = useState<Goal[]>(initialGoal ? [initialGoal] : []);
  const [deferred, setDeferred] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<TaskItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [focusTask, setFocusTask] = useState<TaskItem | null>(null);
  const [hasOpenedFocus, setHasOpenedFocus] = useState(false);

  /* Which action has the agent thread open, or null for none — which is the
     resting state, not an unresolved one. */
  const [subjectId, setSubjectId] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [agentBusy, setAgentBusy] = useState<AgentMode | null>(null);
  const [agentError, setAgentError] = useState<string | null>(null);
  /* The last thing asked, so a failure can be retried rather than retyped. */
  const [lastAsk, setLastAsk] = useState<{ mode: AgentMode; text: string } | null>(null);

  /* Toggles already in flight, keyed by task. Two clicks on one checkbox
     inside a round trip would otherwise race, and whichever response landed
     last would win regardless of what the person last asked for. */
  const inFlight = useRef<Set<string>>(new Set());
  const noticeTimer = useRef<number | null>(null);

  const goal = useMemo(() => {
    if (!goals.length) return null;
    // The phase belongs to whichever goal contains it — resolving by phase id
    // rather than the stored active goal means a bookmarked phase URL still
    // opens correctly.
    return goals.find((g) => g.milestones?.some((m) => m.id === phaseId)) ?? null;
  }, [goals, phaseId]);

  const graph = useMemo(
    () => buildWorkflowGraph(goal ?? null, {}, deferred),
    [goal, deferred]
  );

  const index = graph.phases.findIndex((p) => p.milestone.id === phaseId);
  const phase = index >= 0 ? graph.phases[index] : null;

  /**
   * Say something, and optionally offer to take it back.
   *
   * Undo rather than confirmation is the deliberate choice for this page.
   * Deleting an action, replacing a breakdown and dropping a link are all
   * frequent and usually intended; a dialog in front of each one taxes the
   * ninety-nine correct uses to catch the one mistake. So the act goes
   * through immediately and stays reversible for a few seconds — which is
   * also the only shape that can rescue a destructive step the person did not
   * know they were taking, like a re-breakdown discarding the old steps.
   *
   * An undoable notice gets longer on screen than a plain one: four seconds is
   * enough to read a message, not enough to read it, decide, and reach for it.
   */
  const notify = useCallback((message: string, undo?: () => void) => {
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    const entry: Notice = { id: `${Date.now()}`, message, undo };
    setNotice(entry);
    noticeTimer.current = window.setTimeout(
      () => setNotice((n) => (n?.id === entry.id ? null : n)),
      undo ? 9000 : 4000
    );
  }, []);

  /** Clearing on unmount keeps the timer from writing to a gone component. */
  useEffect(
    () => () => {
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    },
    []
  );

  const dismissNotice = useCallback(() => {
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    setNotice(null);
  }, []);

  /** Rewrite the loaded goal in place. Every edit here is optimistic. */
  const patchGoal = useCallback(
    (fn: (g: Goal) => Goal) => {
      if (!goal) return;
      setGoals((prev) => prev.map((g) => (g.id === goal.id ? fn(g) : g)));
    },
    [goal]
  );

  const handleToggle = useCallback(
    async (taskId: string) => {
      if (!goal || inFlight.current.has(taskId)) return;
      /* Resolved before the update rather than assigned inside it: a state
         updater runs during render, so it has to stay pure. */
      const all = goal.milestones.flatMap((m) => [
        ...m.tasks,
        ...m.tasks.flatMap((t) => t.subtasks ?? []),
      ]);
      const target = all.find((t) => t.id === taskId);
      if (!target) return;

      const nextCompleted = !target.isCompleted;
      const completedAt = nextCompleted ? new Date().toISOString() : undefined;
      const mark = (t: TaskItem): TaskItem =>
        t.id === taskId ? { ...t, isCompleted: nextCompleted, completedAt } : t;
      const unmark = (t: TaskItem): TaskItem =>
        t.id === taskId
          ? { ...t, isCompleted: target.isCompleted, completedAt: target.completedAt }
          : t;

      patchGoal((g) => ({
        ...g,
        milestones: g.milestones.map((m) => ({
          ...m,
          tasks: m.tasks.map((t) =>
            mark({ ...t, subtasks: t.subtasks?.map(mark) })
          ),
        })),
      }));

      if (nextCompleted) soundFX.playComplete();
      inFlight.current.add(taskId);
      try {
        const ok = await toggleTaskAction(taskId, nextCompleted, completedAt);
        if (!ok) {
          // Put the checkbox back rather than leave the screen disagreeing
          // with the database about whether the work is done.
          patchGoal((g) => ({
            ...g,
            milestones: g.milestones.map((m) => ({
              ...m,
              tasks: m.tasks.map((t) =>
                unmark({ ...t, subtasks: t.subtasks?.map(unmark) })
              ),
            })),
          }));
          notify('Could not save that. The tick has been put back.');
        }
      } finally {
        inFlight.current.delete(taskId);
      }
    },
    [goal, patchGoal, notify]
  );

  /** Replace one task inside the loaded goal, locally and on the server. */
  const patchTask = useCallback(
    async (taskId: string, updates: Partial<TaskItem>) => {
      patchGoal((g) => ({
        ...g,
        milestones: g.milestones.map((m) => ({
          ...m,
          tasks: m.tasks.map((t) => (t.id === taskId ? { ...t, ...updates } : t)),
        })),
      }));
      await updateTaskAction(taskId, updates);
    },
    [patchGoal]
  );

  /** Clear the thread. The column stays; only the conversation goes. */
  const dismissAgent = useCallback(() => {
    setSubjectId(null);
    setTurns([]);
    setAgentError(null);
    setLastAsk(null);
  }, []);

  /**
   * Delete an action, and keep it recoverable for a few seconds.
   *
   * `deleteTaskAction` removes the row and every row whose `parent_task_id`
   * points at it, so undo has to put the steps back too — restoring only the
   * parent would silently strip a breakdown the person spent a model call on.
   * The whole subtree is captured before the delete for exactly that reason.
   */
  const handleDelete = useCallback(
    async (taskId: string) => {
      if (!goal) return;
      const removed = goal.milestones
        .flatMap((m) => m.tasks)
        .find((t) => t.id === taskId);
      if (!removed) return;

      patchGoal((g) => ({
        ...g,
        milestones: g.milestones.map((m) => ({
          ...m,
          tasks: m.tasks.filter((t) => t.id !== taskId),
        })),
      }));
      // The thread belonged to this action; there is nothing left to ask about.
      if (subjectId === taskId) dismissAgent();

      const ok = await deleteTaskAction(taskId);
      if (!ok) {
        patchGoal((g) => ({
          ...g,
          milestones: g.milestones.map((m) =>
            m.id === removed.milestoneId ? { ...m, tasks: [...m.tasks, removed] } : m
          ),
        }));
        notify('Could not delete that action.');
        return;
      }

      notify(`Deleted "${clip(removed.title)}".`, () => {
        patchGoal((g) => ({
          ...g,
          milestones: g.milestones.map((m) =>
            m.id === removed.milestoneId ? { ...m, tasks: [...m.tasks, removed] } : m
          ),
        }));
        void (async () => {
          const back = await addTaskAction(removed);
          for (const step of removed.subtasks ?? []) await addTaskAction(step);
          for (const link of removed.resources ?? []) {
            await addTaskResourcesAction(removed.id, [link]);
          }
          if (!back) notify('Could not restore that action.');
        })();
      });
    },
    [goal, subjectId, patchGoal, notify, dismissAgent]
  );

  /** Split the promoted action into smaller steps. */
  const handleBreakDown = useCallback(
    async (task: TaskItem) => {
      if (!goal || busy) return;
      setBusy(true);
      soundFX.playPop();
      try {
        const subtasks = await breakDownTaskWithAIAction(
          task,
          goal.title,
          phase?.milestone.title ?? 'Current phase'
        );
        patchGoal((g) => ({
          ...g,
          milestones: g.milestones.map((m) => ({
            ...m,
            tasks: m.tasks.map((t) =>
              t.id === task.id
                ? { ...t, subtasks: [...(t.subtasks || []), ...subtasks] }
                : t
            ),
          })),
        }));
        await Promise.all(subtasks.map((sub) => addTaskAction(sub)));
      } catch (err) {
        console.error('Could not break this task down:', err);
        notify('Could not reach the agent. Nothing was changed.');
      } finally {
        setBusy(false);
      }
    },
    [goal, busy, phase, patchGoal, notify]
  );

  /**
   * Start focus here, rather than navigating to it.
   *
   * This used to push `/space?focus=<id>`, and before that `/app?focus=<id>` —
   * a route that no longer existed. Neither ever worked: nothing in the app
   * reads a `focus` search param, so the push just landed on the canvas and
   * the session never started. Focus belongs on the surface you are working
   * from anyway; being thrown out to the roadmap to concentrate is backwards.
   */
  const openTask = useCallback((task: TaskItem) => {
    soundFX.playFocusStart();
    setHasOpenedFocus(true);
    setFocusTask(task);
  }, []);

  /** Completing from focus also banks the minutes that were spent. */
  const completeFromFocus = useCallback(
    async (taskId: string, minutes: number) => {
      setFocusTask(null);
      await handleToggle(taskId);
      if (minutes <= 0) return;
      try {
        const stats = await getUserStatsAction();
        await updateUserStatsAction({
          ...stats,
          totalFocusMinutes: stats.totalFocusMinutes + minutes,
        });
      } catch (err) {
        console.error('Failed to record focus minutes:', err);
      }
    },
    [handleToggle]
  );

  /* ---- the agent column ------------------------------------------------ */

  /**
   * The action the thread is about, resolved against the live graph.
   *
   * Derived rather than stored as an object: the task in `goal` is replaced on
   * every optimistic edit, so holding a reference would hand the agent a stale
   * copy — one whose `resources` still lacked the links it had just saved.
   * Finishing the action closes the thread, because a conversation about
   * completed work is a conversation about nothing.
   */
  const subject = useMemo(() => {
    if (!phase) return null;
    const held = phase.nodes.find(
      (n) => n.task.id === subjectId && n.state !== 'done'
    );
    if (held) return held.task;
    // The column stands whether or not anything has been chosen, so it falls
    // back to the action the page is already about. A pick holds only while
    // the action it names is open; finishing that action hands the column back
    // to the promoted one, which is the right subject again by then.
    const fallback =
      phase.nodes.find((n) => n.state === 'current') ??
      phase.nodes.find((n) => n.state !== 'done');
    return fallback?.task ?? null;
  }, [phase, subjectId]);

  /** Point the column at an action, and start its thread clean. */
  const handleAsk = useCallback((taskId: string) => {
    setSubjectId(taskId);
    setTurns([]);
    setAgentError(null);
    setLastAsk(null);
  }, []);

  /**
   * One turn of the conversation, routed by the mode the composer is in.
   *
   * Both branches write the person's message first and the agent's reply after,
   * so an error still leaves a transcript that reads like what happened. The
   * two differ in what they persist: steps replace the previous breakdown
   * wholesale, while links accumulate — a second search is meant to widen the
   * reading list, not reset it.
   */
  const handleAgentSend = useCallback(
    async (mode: AgentMode, instruction: string) => {
      if (!goal || !phase || !subject || agentBusy) return;

      const stamp = Date.now().toString(36);
      setTurns((prev) => [
        ...prev,
        { id: `${stamp}-you`, role: 'you', text: instruction },
      ]);
      setAgentBusy(mode);
      setAgentError(null);
      setLastAsk({ mode, text: instruction });

      try {
        if (mode === 'steps') {
          const previous = (subject.subtasks ?? []).map((sub) => sub.title);
          const replaced = subject.subtasks ?? [];

          const steps = await breakDownTaskWithAIAction(
            subject,
            goal.title,
            phase.milestone.title,
            instruction,
            previous
          );

          if (!steps.length) {
            setAgentError('The agent came back with no steps. Try rephrasing.');
            return;
          }

          const setSteps = (next: TaskItem[]) =>
            patchGoal((g) => ({
              ...g,
              milestones: g.milestones.map((m) => ({
                ...m,
                tasks: m.tasks.map((t) =>
                  t.id === subject.id ? { ...t, subtasks: next } : t
                ),
              })),
            }));

          setSteps(steps);
          soundFX.playPop();

          const saved = await replaceSubtasksAction(
            subject.id, replaced.map((old) => old.id), steps
          );
          if (!saved) throw new Error('Could not save the new breakdown');

          setTurns((prev) => [
            ...prev,
            {
              id: `${stamp}-agent`,
              role: 'agent',
              text: previous.length
                ? `Reworked into ${counted(steps.length, STEP)}.`
                : `Broke this into ${counted(steps.length, STEP)}.`,
              steps: steps.map((step) => step.title),
            },
          ]);

          /* A refinement is destructive and does not look it: the previous
             steps are gone from the database by this line, and one of them may
             have been hand-edited. The composer warns before the fact; this is
             the way back after it. */
          if (replaced.length) {
            notify(
              `Replaced ${counted(replaced.length, STEP)}.`,
              () => {
                setSteps(replaced);
                void replaceSubtasksAction(
                  subject.id, steps.map((step) => step.id), replaced
                ).then((restored) => {
                  if (!restored) {
                    setSteps(steps);
                    notify('Could not restore those steps.');
                  }
                });
              }
            );
          }
          return;
        }

        // Research. Already saved server-side by the time this resolves, so
        // what comes back carries the ids the remove button will need.
        const found = await researchTaskAction(
          subject,
          goal.title,
          phase.milestone.title,
          instruction
        );

        if (!found.ok) {
          // The service's own words. It knows whether this was a browser it
          // could not open or a search that came back empty; a message written
          // here could only guess.
          setAgentError(found.error);
          return;
        }

        setTurns((prev) => [
          ...prev,
          {
            id: `${stamp}-agent`,
            role: 'agent',
            text:
              found.reply ||
              (found.resources.length
                ? `Found ${counted(found.resources.length, { one: 'thing', other: 'things' })} worth opening.`
                : 'Nothing solid came back for that. Try narrower words.'),
            resources: found.resources,
          },
        ]);

        if (found.resources.length) {
          patchGoal((g) => ({
            ...g,
            milestones: g.milestones.map((m) => ({
              ...m,
              tasks: m.tasks.map((t) => {
                if (t.id !== subject.id) return t;
                // Merge by url, keeping the freshly saved row: the server
                // upserts, so a page found twice is one row with new copy.
                const byUrl = new Map(
                  (t.resources ?? []).map((r) => [r.url, r] as const)
                );
                for (const r of found.resources) byUrl.set(r.url, r);
                return { ...t, resources: [...byUrl.values()] };
              }),
            })),
          }));
          soundFX.playPop();
        }
      } catch (err) {
        console.error(`The ${mode} agent failed:`, err);
        if (mode === 'steps') {
          patchGoal((g) => ({
            ...g,
            milestones: g.milestones.map((m) => ({
              ...m,
              tasks: m.tasks.map((t) => t.id === subject.id
                ? { ...t, subtasks: subject.subtasks ?? [] } : t),
            })),
          }));
        }
        setAgentError(
          mode === 'research'
            ? 'Could not finish the search. Nothing was attached.'
            : 'Could not reach the agent. Your steps are unchanged.'
        );
      } finally {
        setAgentBusy(null);
      }
    },
    [goal, phase, subject, agentBusy, patchGoal, notify]
  );

  /** Drop one link from the action it is attached to. */
  const handleRemoveResource = useCallback(
    async (resourceId: string) => {
      const dropped = goal?.milestones
        .flatMap((m) => m.tasks)
        .flatMap((t) => t.resources ?? [])
        .find((r) => r.id === resourceId);

      patchGoal((g) => ({
        ...g,
        milestones: g.milestones.map((m) => ({
          ...m,
          tasks: m.tasks.map((t) =>
            t.resources?.some((r) => r.id === resourceId)
              ? { ...t, resources: t.resources.filter((r) => r.id !== resourceId) }
              : t
          ),
        })),
      }));
      // The transcript shows the same rows; leaving a removed one there would
      // offer a second remove button for something already gone.
      setTurns((prev) =>
        prev.map((turn) =>
          turn.resources
            ? { ...turn, resources: turn.resources.filter((r) => r.id !== resourceId) }
            : turn
        )
      );
      const ok = await deleteTaskResourceAction(resourceId);
      if (!ok) {
        notify('Could not remove that link.');
        return;
      }
      if (!dropped) return;

      notify(`Removed "${clip(dropped.title)}".`, () => {
        void (async () => {
          const [back] = await addTaskResourcesAction(dropped.taskId, [dropped]);
          if (!back) {
            notify('Could not put that link back.');
            return;
          }
          // Re-inserted under a new id, so the restored row is the one the
          // remove button will address next time.
          patchGoal((g) => ({
            ...g,
            milestones: g.milestones.map((m) => ({
              ...m,
              tasks: m.tasks.map((t) =>
                t.id === back.taskId
                  ? { ...t, resources: [...(t.resources ?? []), back] }
                  : t
              ),
            })),
          }));
        })();
      });
    },
    [goal, patchGoal, notify]
  );

  /* ---- ordering -------------------------------------------------------- */

  /**
   * Commit a new running order for this phase's actions.
   *
   * Order is priority, not decoration: `scoreTask` subtracts `(order - 1) * 5`
   * in both the canvas graph and the next-action engine, so moving something up
   * makes it likelier to be the one promoted. The whole list is renumbered so
   * the stored values stay dense however often it is rearranged.
   */
  const commitOrder = useCallback(
    async (ids: string[]) => {
      if (!phase) return;
      const ordered = ids.map((id, i) => ({ id, order: i + 1 }));
      const before = phase.milestone.tasks;

      patchGoal((g) => ({
        ...g,
        milestones: g.milestones.map((m) =>
          m.id !== phase.milestone.id
            ? m
            : {
                ...m,
                tasks: m.tasks.map((t) => {
                  const moved = ordered.find((o) => o.id === t.id);
                  return moved ? { ...t, order: moved.order } : t;
                }),
              }
        ),
      }));
      soundFX.playClick();

      const ok = await reorderTasksAction(ordered);
      if (!ok) {
        patchGoal((g) => ({
          ...g,
          milestones: g.milestones.map((m) =>
            m.id === phase.milestone.id ? { ...m, tasks: before } : m
          ),
        }));
        notify('Could not save the new order.');
      }
    },
    [phase, patchGoal, notify]
  );

  /** The view owns the field; this owns what happens to what it typed. */
  const handleAdd = useCallback(async (raw: string) => {
    const title = raw.trim();
    if (!title || !phase || !goal) return;

    const highest = phase.milestone.tasks.reduce((m, t) => Math.max(m, t.order), 0);
    const task: TaskItem = {
      id: `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      milestoneId: phase.milestone.id,
      goalId: goal.id,
      title,
      estimatedMinutes: 30,
      energyLevel: 'medium',
      context: 'deep_work',
      isCompleted: false,
      order: highest + 1,
    };

    patchGoal((g) => ({
      ...g,
      milestones: g.milestones.map((m) =>
        m.id === phase.milestone.id ? { ...m, tasks: [...m.tasks, task] } : m
      ),
    }));
    soundFX.playPop();

    const ok = await addTaskAction(task);
    if (!ok) {
      patchGoal((g) => ({
        ...g,
        milestones: g.milestones.map((m) =>
          m.id === phase.milestone.id
            ? { ...m, tasks: m.tasks.filter((t) => t.id !== task.id) }
            : m
        ),
      }));
      notify('Could not add that action.');
    }
  }, [phase, goal, patchGoal, notify]);

  if (!phase) {
    return (
      <main className="pp pp-alone">
        <button type="button" className="pp-back" onClick={() => router.push('/space')}>
          <ArrowLeft className="h-4 w-4" aria-hidden /> Roadmap
        </button>
        <h1 className="pp-gone-head">That phase is no longer here.</h1>
        <p className="pp-lede">It may belong to a goal that was deleted.</p>
      </main>
    );
  }

  return (
    <>
      <PhaseView
        graph={graph}
        phase={phase}
        index={index}
        goal={goal}
        notice={notice}
        onBack={() => router.push('/space')}
        onOpenPhase={(id: string) => router.push(`/space/phase/${id}`)}
        onToggle={handleToggle}
        onBreakDown={handleBreakDown}
        onEditTask={setEditing}
        onOpenFocus={openTask}
        onDefer={(id: string) => setDeferred((prev) => new Set(prev).add(id))}
        onDelete={handleDelete}
        onReorder={(ids: string[]) => void commitOrder(ids)}
        onAdd={handleAdd}
        onAsk={handleAsk}
        askingId={subject?.id ?? null}
        onDismissNotice={dismissNotice}
        agent={
          subject ? (
            <PhaseAgent
              key={subject.id}
              subject={subject}
              turns={turns}
              busy={agentBusy}
              error={agentError}
              onSend={(mode, instruction) => void handleAgentSend(mode, instruction)}
              onRemoveResource={(id) => void handleRemoveResource(id)}
              onRetry={
                lastAsk
                  ? () => void handleAgentSend(lastAsk.mode, lastAsk.text)
                  : undefined
              }
            />
          ) : null
        }
      />

      {/* A session that is still running while this window is closed. */}
      <FocusPill
        hidden={focusTask !== null}
        onOpen={(taskId) => {
          const all = (goal?.milestones ?? []).flatMap((m) => m.tasks);
          const found = all.find((t) => t.id === taskId);
          if (found) {
            setHasOpenedFocus(true);
            setFocusTask(found);
          }
        }}
      />

      {(focusTask || hasOpenedFocus) && <FocusModeModal
        key={focusTask?.id ?? 'focus'}
        isOpen={focusTask !== null}
        onClose={() => setFocusTask(null)}
        task={focusTask}
        goal={goal}
        onCompleteTask={completeFromFocus}
      />}

      {editing && <EditTaskModal
        isOpen={editing !== null}
        onClose={() => setEditing(null)}
        task={editing}
        onUpdateTask={(taskId, updates) => {
          void patchTask(taskId, updates);
          setEditing(null);
        }}
      />}
    </>
  );
}
