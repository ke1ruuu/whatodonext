'use server';

import {
  Goal,
  Milestone,
  Phase,
  PhaseDependency,
  TaskItem,
  TaskResource,
  UserStats,
  ContextType,
  EnergyLevel,
  ResourceKind,
} from '@/types';
import { linearChain, wouldCycle } from '@/lib/phaseGraph';
import { normalizeCategory } from '@/lib/categories';
import { getDb } from '@/lib/db';
import { requireUserId } from '@/lib/session';

interface GoalRow {
  id: string;
  user_id: string;
  title: string;
  original_prompt: string | null;
  description: string | null;
  category: string;
  target_date: string | null;
  created_at: string;
  updated_at: string;
  icon: string | null;
  color: string | null;
  why_statement: string | null;
  is_archived: boolean | null;
}

interface MilestoneRow {
  id: string;
  goal_id: string;
  title: string;
  description: string | null;
  order_num: number;
  is_completed: boolean;
  target_date: string | null;
  canvas_x: number | null;
  canvas_y: number | null;
}

interface PhaseRow {
  id: string;
  goal_id: string;
  title: string;
  description: string | null;
  order_num: number;
}

interface DependencyRow {
  goal_id: string;
  from_id: string;
  to_id: string;
  is_generated: boolean | null;
}

interface TaskResourceRow {
  id: string;
  task_id: string;
  title: string;
  url: string;
  kind: string;
  source: string | null;
  why: string | null;
  minutes: number | null;
  added_at: string;
}

interface TaskRow {
  id: string;
  milestone_id: string;
  goal_id: string;
  parent_task_id: string | null;
  prerequisites: string[] | null;
  title: string;
  description: string | null;
  estimated_minutes: number;
  energy_level: string;
  context: string;
  is_completed: boolean;
  completed_at: string | null;
  order_num: number;
  notes: string | null;
}

interface GoalSummaryRow extends GoalRow {
  total_tasks: number | string;
  completed_tasks: number | string;
  total_estimated_minutes: number | string;
  completed_minutes: number | string;
}

/* No session, no data: there is no shared guest account to fall back to. See
   `requireUserId`. Kept under this name because every read and write here
   already calls it. */
const getEffectiveUserId = requireUserId;

/** Whether this goal is the signed-in person's. Writes check before touching anything. */
async function ownsGoal(sql: NonNullable<ReturnType<typeof getDb>>, userId: string, goalId: string) {
  const rows = (await sql`
    SELECT 1 FROM goals WHERE id = ${goalId} AND user_id = ${userId} LIMIT 1
  `) as unknown[];
  return rows.length > 0;
}

export async function getGoalsAction(goalId?: string): Promise<Goal[]> {
  const sql = getDb();
  if (!sql) return [];

  const userId = await getEffectiveUserId();

  try {
    const goalRows = goalId
      ? (await sql`
          SELECT id, user_id, title, original_prompt, description, category, target_date, created_at, updated_at, icon, color, why_statement, is_archived
          FROM goals WHERE user_id = ${userId} AND id = ${goalId}
        `) as GoalRow[]
      : (await sql`
          SELECT id, user_id, title, original_prompt, description, category, target_date, created_at, updated_at, icon, color, why_statement, is_archived
          FROM goals WHERE user_id = ${userId}
          ORDER BY created_at DESC
        `) as GoalRow[];

    if (goalRows.length === 0) {
      return [];
    }

    const goalIds = goalRows.map((g) => g.id);

    const [
      milestoneRows,
      dependencyRows,
      taskRows,
      resourceRows,
      phaseRows,
      membershipRows,
    ] = await Promise.all([
      sql`
      SELECT id, goal_id, title, description, order_num, is_completed, target_date, canvas_x, canvas_y
      FROM milestones
      WHERE goal_id = ANY(${goalIds})
      ORDER BY order_num ASC
    `.then((rows) => rows as MilestoneRow[]),
      sql`
      SELECT goal_id, from_id, to_id, is_generated
      FROM milestone_dependencies
      WHERE goal_id = ANY(${goalIds})
    `.then((rows) => rows as DependencyRow[]),
      sql`
      SELECT id, milestone_id, goal_id, parent_task_id, title, description, estimated_minutes, energy_level, context, is_completed, completed_at, order_num, notes, prerequisites
      FROM tasks
      WHERE goal_id = ANY(${goalIds})
      ORDER BY order_num ASC
    `.then((rows) => rows as TaskRow[]),

    // Joined through tasks rather than filtered by a task-id list, so this
    // stays one round trip whatever the roadmap's size.
      sql`
      SELECT r.id, r.task_id, r.title, r.url, r.kind, r.source, r.why, r.minutes, r.added_at
      FROM task_resources r
      JOIN tasks t ON t.id = r.task_id
      WHERE t.goal_id = ANY(${goalIds})
      ORDER BY r.added_at ASC
    `.then((rows) => rows as TaskResourceRow[]),
      /* Tolerant of the migration not having been run.

         `packages/db/migrations/001_phases.sql` creates this table; until it exists every
         goal still opens, because `effectivePhases` synthesizes a grouping from
         the milestone order. Failing the whole workspace read over a grouping
         that has a working fallback would be the wrong trade. */
      sql`
      SELECT id, goal_id, title, description, order_num
      FROM phases
      WHERE goal_id = ANY(${goalIds})
      ORDER BY order_num ASC
    `
        .then((rows) => rows as PhaseRow[])
        .catch(() => [] as PhaseRow[]),
      /* Membership, asked for separately and on its own.

         It lives in `milestones.phase_id`, which the same migration adds — and
         a column that does not exist yet fails the *whole* statement it appears
         in, not just itself. Selecting it beside the milestone columns
         therefore took the entire workspace down before the migration was run,
         which is exactly the failure the guard on the table above was meant to
         prevent. Its own query, its own catch. */
      sql`
      SELECT id, phase_id
      FROM milestones
      WHERE goal_id = ANY(${goalIds}) AND phase_id IS NOT NULL
    `
        .then((rows) => rows as { id: string; phase_id: string }[])
        .catch(() => [] as { id: string; phase_id: string }[]),
    ]);

    const resourcesByTask: Record<string, TaskResource[]> = {};
    for (const r of resourceRows) {
      (resourcesByTask[r.task_id] ||= []).push({
        id: r.id,
        taskId: r.task_id,
        title: r.title,
        url: r.url,
        kind: (r.kind as ResourceKind) || 'article',
        source: r.source || '',
        why: r.why || '',
        minutes: r.minutes ?? undefined,
        addedAt: r.added_at,
      });
    }

    // Group tasks and subtasks
    const tasksByMilestone: Record<string, TaskItem[]> = {};
    const subtasksByParent: Record<string, TaskItem[]> = {};

    for (const t of taskRows) {
      const item: TaskItem = {
        id: t.id,
        milestoneId: t.milestone_id,
        goalId: t.goal_id,
        parentTaskId: t.parent_task_id || undefined,
        title: t.title,
        description: t.description || undefined,
        estimatedMinutes: t.estimated_minutes,
        energyLevel: (t.energy_level as EnergyLevel) || 'medium',
        context: (t.context as ContextType) || 'quick_win',
        isCompleted: Boolean(t.is_completed),
        completedAt: t.completed_at || undefined,
        order: t.order_num,
        notes: t.notes || undefined,
        prerequisites: t.prerequisites || undefined,
        resources: resourcesByTask[t.id],
      };

      if (t.parent_task_id) {
        if (!subtasksByParent[t.parent_task_id]) {
          subtasksByParent[t.parent_task_id] = [];
        }
        subtasksByParent[t.parent_task_id].push(item);
      } else {
        if (!tasksByMilestone[t.milestone_id]) {
          tasksByMilestone[t.milestone_id] = [];
        }
        tasksByMilestone[t.milestone_id].push(item);
      }
    }

    // Attach subtasks to parents
    for (const milestoneTasks of Object.values(tasksByMilestone)) {
      for (const parent of milestoneTasks) {
        if (subtasksByParent[parent.id]) {
          parent.subtasks = subtasksByParent[parent.id];
        }
      }
    }

    /* Phases, grouped by goal, each carrying the milestones that name it.

       Built from the milestone's own `phase_id` rather than from a join table:
       a milestone belongs to exactly one phase, so the membership lives on the
       row that has the constraint. */
    const phasesByGoal: Record<string, Phase[]> = {};
    for (const row of phaseRows) {
      const members = membershipRows
        .filter((m) => m.phase_id === row.id)
        .map((m) => m.id);
      (phasesByGoal[row.goal_id] ||= []).push({
        id: row.id,
        goalId: row.goal_id,
        title: row.title,
        description: row.description ?? undefined,
        order: row.order_num,
        milestoneIds: members,
      });
    }

    // Group milestones by goal
    const milestonesByGoal: Record<string, Milestone[]> = {};
    for (const m of milestoneRows) {
      const milestone: Milestone = {
        id: m.id,
        goalId: m.goal_id,
        title: m.title,
        description: m.description || undefined,
        order: m.order_num,
        isCompleted: Boolean(m.is_completed),
        targetDate: m.target_date || undefined,
        tasks: tasksByMilestone[m.id] || [],
        canvasX: m.canvas_x ?? undefined,
        canvasY: m.canvas_y ?? undefined,
      };

      if (!milestonesByGoal[m.goal_id]) {
        milestonesByGoal[m.goal_id] = [];
      }
      milestonesByGoal[m.goal_id].push(milestone);
    }

    // Group the phase gates by goal. A goal with no rows is left `undefined`
    // rather than given an empty array, because the two mean different things:
    // absent asks for the linear chain a pre-canvas roadmap implies, while
    // empty is a roadmap whose wires were all deliberately cut.
    const dependenciesByGoal: Record<string, PhaseDependency[]> = {};
    for (const d of dependencyRows) {
      if (!dependenciesByGoal[d.goal_id]) dependenciesByGoal[d.goal_id] = [];
      dependenciesByGoal[d.goal_id].push({
        fromId: d.from_id,
        toId: d.to_id,
        generated: Boolean(d.is_generated),
      });
    }

    // Build Goal objects
    return goalRows.map((g) => ({
      id: g.id,
      title: g.title,
      originalPrompt: g.original_prompt || g.title,
      description: g.description || undefined,
      category: normalizeCategory(g.category),
      targetDate: g.target_date || undefined,
      createdAt: g.created_at,
      updatedAt: g.updated_at,
      icon: normalizeCategory(g.icon || g.category),
      color: g.color || undefined,
      whyStatement: g.why_statement || undefined,
      isArchived: Boolean(g.is_archived),
      milestones: milestonesByGoal[g.id] || [],
      // Absent rather than empty when nothing is stored, so `effectivePhases`
      // can tell "no grouping yet" from "deliberately none".
      phases: phasesByGoal[g.id],
      dependencies: dependenciesByGoal[g.id],
    }));
  } catch (error) {
    console.error('Error fetching user goals from Neon DB:', error);
    return [];
  }
}

/** Load one owned roadmap for a goal switch without fetching the entire account. */
export async function getGoalAction(goalId: string): Promise<Goal | null> {
  if (!goalId) return null;
  return (await getGoalsAction(goalId))[0] ?? null;
}

/**
 * Which of this person's goals holds a milestone. A link straight to one
 * resolves through the authenticated owner, not local storage, so it opens
 * the right roadmap on any device — and opens nothing for anyone else's.
 */
export async function getGoalIdByPhaseIdAction(phaseId: string): Promise<string | null> {
  const sql = getDb();
  if (!sql || !phaseId) return null;
  const userId = await getEffectiveUserId();
  try {
    const rows = (await sql`
      SELECT g.id
      FROM milestones m JOIN goals g ON g.id = m.goal_id
      WHERE m.id = ${phaseId} AND g.user_id = ${userId}
      LIMIT 1
    `) as { id: string }[];
    return rows[0]?.id ?? null;
  } catch (error) {
    console.error('Error finding phase owner:', error);
    return null;
  }
}

/** Lightweight account list plus the selected full roadmap in one action. */
export async function getWorkspaceAction(preferredGoalId?: string | null): Promise<{
  goals: Goal[];
  stats: UserStats;
  selectedGoalId: string | null;
}> {
  const sql = getDb();
  if (!sql) return { goals: [], stats: await getUserStatsAction(), selectedGoalId: null };
  const userId = await getEffectiveUserId();
  try {
    const [rows, stats] = await Promise.all([
      sql`
        SELECT g.id, g.user_id, g.title, g.original_prompt, g.description,
          g.category, g.target_date, g.created_at, g.updated_at, g.icon,
          g.color, g.why_statement, g.is_archived,
          COALESCE(p.total_tasks, 0) AS total_tasks,
          COALESCE(p.completed_tasks, 0) AS completed_tasks,
          COALESCE(p.total_estimated_minutes, 0) AS total_estimated_minutes,
          COALESCE(p.completed_minutes, 0) AS completed_minutes
        FROM goals g
        LEFT JOIN LATERAL (
          SELECT COUNT(*) AS total_tasks,
            COUNT(*) FILTER (WHERE t.is_completed) AS completed_tasks,
            SUM(COALESCE(t.estimated_minutes, 15)) AS total_estimated_minutes,
            SUM(COALESCE(t.estimated_minutes, 15)) FILTER (WHERE t.is_completed) AS completed_minutes
          FROM tasks t WHERE t.goal_id = g.id
        ) p ON true
        WHERE g.user_id = ${userId}
        ORDER BY g.created_at DESC
      `.then((results) => results as GoalSummaryRow[]),
      getUserStatsAction(),
    ]);

    if (!rows.length) return { goals: [], stats, selectedGoalId: null };
    const selected = rows.find((row) => row.id === preferredGoalId) ?? rows[0];
    const detailed = await getGoalAction(selected.id);
    const goals = rows.map((row): Goal => {
      if (row.id === selected.id && detailed) return detailed;
      return {
        id: row.id,
        title: row.title,
        originalPrompt: row.original_prompt || row.title,
        description: row.description || undefined,
        category: normalizeCategory(row.category),
        targetDate: row.target_date || undefined,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        icon: normalizeCategory(row.icon || row.category),
        color: row.color || undefined,
        whyStatement: row.why_statement || undefined,
        isArchived: Boolean(row.is_archived),
        milestones: [],
        progressSummary: {
          totalTasks: Number(row.total_tasks),
          completedTasks: Number(row.completed_tasks),
          totalEstimatedMinutes: Number(row.total_estimated_minutes),
          completedMinutes: Number(row.completed_minutes),
        },
      };
    });
    return { goals, stats, selectedGoalId: selected.id };
  } catch (error) {
    console.error('Error loading workspace:', error);
    return { goals: [], stats: await getUserStatsAction(), selectedGoalId: null };
  }
}

export async function createGoalAction(goal: Goal): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;

  const userId = await getEffectiveUserId();

  try {
    const queries = [sql`
      INSERT INTO goals (id, user_id, title, original_prompt, description, category, target_date, created_at, updated_at, icon, color, why_statement, is_archived)
      VALUES (
        ${goal.id},
        ${userId},
        ${goal.title},
        ${goal.originalPrompt || null},
        ${goal.description || null},
        ${goal.category},
        ${goal.targetDate || null},
        ${goal.createdAt || new Date().toISOString()},
        ${goal.updatedAt || new Date().toISOString()},
        ${goal.icon || goal.category},
        ${goal.color || null},
        ${goal.whyStatement || null},
        ${Boolean(goal.isArchived)}
      )
    `];

    /* The grouping, written separately from the goal.

       Run outside the batch below and allowed to fail: `packages/db/migrations/001_phases.sql`
       creates the table, and a goal that saves everything except its grouping
       still opens correctly — `effectivePhases` synthesizes one. Taking the
       whole save down because a grouping could not be written would lose the
       plan over the least important part of it. */
    const phaseMembership = new Map<string, string>();
    for (const phase of goal.phases ?? []) {
      for (const milestoneId of phase.milestoneIds) {
        phaseMembership.set(milestoneId, phase.id);
      }
    }

    for (const milestone of goal.milestones || []) {
      queries.push(sql`
        INSERT INTO milestones (id, goal_id, title, description, order_num, is_completed, target_date)
        VALUES (
          ${milestone.id},
          ${goal.id},
          ${milestone.title},
          ${milestone.description || null},
          ${milestone.order || 1},
          ${Boolean(milestone.isCompleted)},
          ${milestone.targetDate || null}
        )
      `);

      for (const task of milestone.tasks || []) {
        queries.push(sql`
          INSERT INTO tasks (id, milestone_id, goal_id, parent_task_id, title, description, estimated_minutes, energy_level, context, is_completed, completed_at, order_num, notes, prerequisites)
          VALUES (
            ${task.id},
            ${milestone.id},
            ${goal.id},
            ${task.parentTaskId || null},
            ${task.title},
            ${task.description || null},
            ${task.estimatedMinutes || 15},
            ${task.energyLevel || 'medium'},
            ${task.context || 'quick_win'},
            ${Boolean(task.isCompleted)},
            ${task.completedAt || null},
            ${task.order || 1},
            ${task.notes || null},
            ${task.prerequisites || null}
          )
        `);

        if (task.subtasks) {
          for (const sub of task.subtasks) {
            queries.push(sql`
              INSERT INTO tasks (id, milestone_id, goal_id, parent_task_id, title, description, estimated_minutes, energy_level, context, is_completed, completed_at, order_num, notes, prerequisites)
              VALUES (
                ${sub.id},
                ${milestone.id},
                ${goal.id},
                ${task.id},
                ${sub.title},
                ${sub.description || null},
                ${sub.estimatedMinutes || 5},
                ${sub.energyLevel || 'low'},
                ${sub.context || 'quick_win'},
                ${Boolean(sub.isCompleted)},
                ${sub.completedAt || null},
                ${sub.order || 1},
                ${sub.notes || null},
                ${sub.prerequisites || null}
              )
            `);
          }
        }
      }
    }

    /* The generator emits a chain, so the chain is written down. Reading a goal
       with no rows here would synthesize the same edges anyway, but a roadmap
       whose wires exist only as an inference cannot have one of them cut —
       the first edit would have nothing to delete from. */
    if (goal.phases?.length) {
      try {
        await Promise.all([
          ...goal.phases.map(
            (phase) => sql`
              INSERT INTO phases (id, goal_id, title, description, order_num)
              VALUES (${phase.id}, ${goal.id}, ${phase.title}, ${phase.description ?? null}, ${phase.order})
              ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, order_num = EXCLUDED.order_num
            `
          ),
          ...[...phaseMembership].map(
            ([milestoneId, phaseId]) => sql`
              UPDATE milestones SET phase_id = ${phaseId} WHERE id = ${milestoneId}
            `
          ),
        ]);
      } catch (e) {
        console.warn(
          'Phases not saved — run packages/db/migrations/001_phases.sql. The plan is fine; the grouping will be synthesized.',
          e
        );
      }
    }

    const chain = goal.dependencies ?? linearChain(goal.milestones || []);
    for (const edge of chain) {
      queries.push(sql`
        INSERT INTO milestone_dependencies (goal_id, from_id, to_id, is_generated)
        VALUES (${goal.id}, ${edge.fromId}, ${edge.toId}, ${edge.generated ?? true})
        ON CONFLICT DO NOTHING
      `);
    }

    // Neon sends the ordered statements in one request and commits atomically.
    await sql.transaction(queries);
    return true;
  } catch (error) {
    console.error('Error inserting user goal into Neon DB:', error);
    return false;
  }
}

export async function updateGoalAction(goalId: string, updates: Partial<Goal>): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;

  const userId = await getEffectiveUserId();

  try {
    await sql`
      UPDATE goals
      SET
        title = COALESCE(${updates.title ?? null}, title),
        category = COALESCE(${updates.category ?? null}, category),
        description = COALESCE(${updates.description ?? null}, description),
        why_statement = COALESCE(${updates.whyStatement ?? null}, why_statement),
        target_date = COALESCE(${updates.targetDate ?? null}, target_date),
        icon = COALESCE(${updates.icon ?? null}, icon),
        color = COALESCE(${updates.color ?? null}, color),
        updated_at = NOW()
      WHERE id = ${goalId} AND user_id = ${userId}
    `;
    return true;
  } catch (error) {
    console.error('Error updating user goal in Neon DB:', error);
    return false;
  }
}

export async function deleteGoalAction(goalId: string): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;

  const userId = await getEffectiveUserId();

  try {
    await sql`DELETE FROM goals WHERE id = ${goalId} AND user_id = ${userId}`;
    return true;
  } catch (error) {
    console.error('Error deleting user goal from Neon DB:', error);
    return false;
  }
}

export async function addMilestoneAction(milestone: Milestone): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;
  const userId = await getEffectiveUserId();

  try {
    if (!(await ownsGoal(sql, userId, milestone.goalId))) return false;
    await sql`
      INSERT INTO milestones (id, goal_id, title, description, order_num, is_completed, target_date, canvas_x, canvas_y)
      VALUES (
        ${milestone.id},
        ${milestone.goalId},
        ${milestone.title},
        ${milestone.description || null},
        ${milestone.order || 1},
        ${Boolean(milestone.isCompleted)},
        ${milestone.targetDate || null},
        ${milestone.canvasX ?? null},
        ${milestone.canvasY ?? null}
      )
    `;
    return true;
  } catch (error) {
    console.error('Error adding milestone to Neon DB:', error);
    return false;
  }
}

/**
 * Rename a phase group.
 *
 * Silently a no-op until `packages/db/migrations/001_phases.sql` has been run — the
 * grouping is synthesized in memory before that, and a synthesized phase has
 * no row to rename. The canvas has already shown the new name optimistically,
 * so the failure a person sees is that it does not survive a reload, which is
 * the honest consequence of not having run the migration.
 */
export async function renamePhaseGroupAction(
  phaseId: string,
  title: string
): Promise<boolean> {
  const sql = getDb();
  const userId = await getEffectiveUserId();
  if (!sql || !userId) return false;
  try {
    await sql`
      UPDATE phases SET title = ${title}
      WHERE id = ${phaseId}
        AND goal_id IN (SELECT id FROM goals WHERE user_id = ${userId})
    `;
    return true;
  } catch (e) {
    console.error('Failed to rename phase group', e);
    return false;
  }
}

/** The phase groups, renumbered from the order the canvas is showing. */
export async function reorderPhaseGroupsAction(ids: string[]): Promise<boolean> {
  const sql = getDb();
  const userId = await getEffectiveUserId();
  if (!sql || !userId || !ids.length) return false;
  try {
    await Promise.all(
      ids.map((id, index) =>
        sql`
          UPDATE phases SET order_num = ${index}
          WHERE id = ${id}
            AND goal_id IN (SELECT id FROM goals WHERE user_id = ${userId})
        `
      )
    );
    return true;
  } catch (e) {
    console.error('Failed to reorder phase groups', e);
    return false;
  }
}

export async function updateMilestoneAction(milestoneId: string, updates: Partial<Milestone>): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;

  const userId = await getEffectiveUserId();

  try {
    await sql`
      UPDATE milestones AS m
      SET
        title = COALESCE(${updates.title ?? null}, m.title),
        description = COALESCE(${updates.description ?? null}, m.description),
        is_completed = COALESCE(${updates.isCompleted ?? null}, m.is_completed)
      FROM goals g
      WHERE m.id = ${milestoneId} AND g.id = m.goal_id AND g.user_id = ${userId}
    `;
    return true;
  } catch (error) {
    console.error('Error updating milestone in Neon DB:', error);
    return false;
  }
}

export async function deleteMilestoneAction(milestoneId: string): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;

  const userId = await getEffectiveUserId();

  try {
    await sql`
      DELETE FROM milestones m USING goals g
      WHERE m.id = ${milestoneId} AND g.id = m.goal_id AND g.user_id = ${userId}
    `;
    return true;
  } catch (error) {
    console.error('Error deleting milestone from Neon DB:', error);
    return false;
  }
}

/**
 * Write down the chain a pre-canvas roadmap only implied.
 *
 * A goal created before this table has no rows, and reading it synthesizes the
 * linear chain instead. The moment someone draws or cuts a single wire, that
 * inference has to become real rows — otherwise the one explicit edge would be
 * the *entire* graph on the next read, and five gates would vanish.
 *
 * `fallback` is what the client already resolved, so both sides agree on what
 * the implied chain was.
 */
async function ensureDependencyRows(
  sql: NonNullable<ReturnType<typeof getDb>>,
  goalId: string,
  fallback: PhaseDependency[]
): Promise<void> {
  if (!fallback.length) return;
  const existing = (await sql`
    SELECT 1 FROM milestone_dependencies WHERE goal_id = ${goalId} LIMIT 1
  `) as unknown[];
  if (existing.length > 0) return;

  for (const edge of fallback) {
    await sql`
      INSERT INTO milestone_dependencies (goal_id, from_id, to_id, is_generated)
      VALUES (${goalId}, ${edge.fromId}, ${edge.toId}, ${edge.generated ?? true})
      ON CONFLICT DO NOTHING
    `;
  }
}

/**
 * Where a phase sits on the canvas.
 *
 * Written on drop, not during the drag: the canvas holds the position
 * optimistically while the pointer is down, so one write lands per gesture
 * rather than one per frame.
 */
export async function updateMilestonePositionAction(
  milestoneId: string,
  x: number,
  y: number
): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;

  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const userId = await getEffectiveUserId();

  try {
    await sql`
      UPDATE milestones AS m SET canvas_x = ${x}, canvas_y = ${y}
      FROM goals g
      WHERE m.id = ${milestoneId} AND g.id = m.goal_id AND g.user_id = ${userId}
    `;
    return true;
  } catch (error) {
    console.error('Error saving phase position to Neon DB:', error);
    return false;
  }
}

/**
 * Draw a gate: `toId` now waits on `fromId`.
 *
 * The cycle check runs here as well as in the canvas. The canvas refuses the
 * drop so the user never sees an impossible wire, but this is the only guard
 * that survives a second tab, a replayed action, or a client that skipped the
 * check — and a cycle makes a phase its own prerequisite, locked forever with
 * nothing in the UI able to say why.
 */
export async function addPhaseDependencyAction(
  goalId: string,
  fromId: string,
  toId: string,
  fallback: PhaseDependency[] = []
): Promise<{ ok: boolean; reason?: string }> {
  const sql = getDb();
  if (!sql) return { ok: false, reason: 'No database connection.' };
  if (fromId === toId) return { ok: false, reason: 'A phase cannot wait on itself.' };
  const userId = await getEffectiveUserId();

  try {
    // Both ends must be milestones of a goal this person owns.
    const ends = (await sql`
      SELECT m.id FROM milestones m JOIN goals g ON g.id = m.goal_id
      WHERE g.id = ${goalId} AND g.user_id = ${userId} AND m.id IN (${fromId}, ${toId})
    `) as unknown[];
    if (ends.length !== 2) return { ok: false, reason: 'Could not save that connection.' };
    await ensureDependencyRows(sql, goalId, fallback);

    const existing = (await sql`
      SELECT goal_id, from_id, to_id FROM milestone_dependencies WHERE goal_id = ${goalId}
    `) as DependencyRow[];

    const edges: PhaseDependency[] = existing.map((d) => ({
      fromId: d.from_id,
      toId: d.to_id,
    }));

    if (edges.some((e) => e.fromId === fromId && e.toId === toId)) {
      return { ok: true };
    }
    if (wouldCycle(edges, fromId, toId)) {
      return { ok: false, reason: 'That connection would loop the roadmap back on itself.' };
    }

    await sql`
      INSERT INTO milestone_dependencies (goal_id, from_id, to_id, is_generated)
      VALUES (${goalId}, ${fromId}, ${toId}, FALSE)
      ON CONFLICT DO NOTHING
    `;
    return { ok: true };
  } catch (error) {
    console.error('Error adding phase dependency to Neon DB:', error);
    return { ok: false, reason: 'Could not save that connection.' };
  }
}

/**
 * Cut a gate. The downstream phase unlocks if nothing else feeds it.
 *
 * Refuses on the generated spine. That chain is the roadmap the agent produced
 * — the order the work actually has to happen in — and cutting a link in it
 * would silently unlock everything downstream of the break. The UI does not
 * offer the cut, and this is the guard that holds when the UI is not the one
 * asking.
 */
export async function removePhaseDependencyAction(
  goalId: string,
  fromId: string,
  toId: string,
  fallback: PhaseDependency[] = []
): Promise<{ ok: boolean; reason?: string }> {
  const sql = getDb();
  if (!sql) return { ok: false, reason: 'No database connection.' };
  const userId = await getEffectiveUserId();

  try {
    if (!(await ownsGoal(sql, userId, goalId))) {
      return { ok: false, reason: 'Could not remove that connection.' };
    }
    await ensureDependencyRows(sql, goalId, fallback);

    const rows = (await sql`
      SELECT goal_id, from_id, to_id, is_generated
      FROM milestone_dependencies
      WHERE goal_id = ${goalId} AND from_id = ${fromId} AND to_id = ${toId}
    `) as DependencyRow[];

    if (rows.length === 0) return { ok: true };
    if (rows[0].is_generated) {
      return {
        ok: false,
        reason: 'That link is part of the generated roadmap and cannot be removed.',
      };
    }

    await sql`
      DELETE FROM milestone_dependencies
      WHERE goal_id = ${goalId} AND from_id = ${fromId} AND to_id = ${toId}
    `;
    return { ok: true };
  } catch (error) {
    console.error('Error removing phase dependency from Neon DB:', error);
    return { ok: false, reason: 'Could not remove that connection.' };
  }
}

/**
 * Delete a phase and heal the graph around it.
 *
 * Cutting a node out of a chain would otherwise strand everything downstream:
 * the rows vanish by cascade, the phase that waited on it now waits on nothing,
 * and a roadmap silently unlocks its own ending. Bridging first keeps the plan
 * the user drew — A → B → C, minus B, is A → C.
 */
export async function deletePhaseAction(
  goalId: string,
  milestoneId: string,
  fallback: PhaseDependency[] = []
): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;
  const userId = await getEffectiveUserId();

  try {
    if (!(await ownsGoal(sql, userId, goalId))) return false;
    await ensureDependencyRows(sql, goalId, fallback);

    const rows = (await sql`
      SELECT goal_id, from_id, to_id FROM milestone_dependencies WHERE goal_id = ${goalId}
    `) as DependencyRow[];

    const upstream = rows.filter((r) => r.to_id === milestoneId);
    const downstream = rows.filter((r) => r.from_id === milestoneId);

    for (const from of upstream) {
      for (const to of downstream) {
        if (from.from_id === to.to_id) continue;
        // The bridge is part of the spine only if both halves it replaces
        // were: removing a phase from the middle of the generated chain must
        // leave a generated chain, not a cuttable link where the spine was.
        const generated = Boolean(from.is_generated && to.is_generated);
        await sql`
          INSERT INTO milestone_dependencies (goal_id, from_id, to_id, is_generated)
          VALUES (${goalId}, ${from.from_id}, ${to.to_id}, ${generated})
          ON CONFLICT DO NOTHING
        `;
      }
    }

    // The edges touching this phase go with it, by cascade.
    await sql`DELETE FROM milestones WHERE id = ${milestoneId} AND goal_id = ${goalId}`;
    return true;
  } catch (error) {
    console.error('Error deleting phase from Neon DB:', error);
    return false;
  }
}

export async function addTaskAction(task: TaskItem): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;
  const userId = await getEffectiveUserId();

  try {
    // The milestone has to belong to the goal, and the goal to this person.
    const home = (await sql`
      SELECT 1 FROM milestones m JOIN goals g ON g.id = m.goal_id
      WHERE m.id = ${task.milestoneId} AND g.id = ${task.goalId} AND g.user_id = ${userId}
      LIMIT 1
    `) as unknown[];
    if (!home.length) return false;
    await sql`
      INSERT INTO tasks (id, milestone_id, goal_id, parent_task_id, title, description, estimated_minutes, energy_level, context, is_completed, completed_at, order_num, notes, prerequisites)
      VALUES (
        ${task.id},
        ${task.milestoneId},
        ${task.goalId},
        ${task.parentTaskId || null},
        ${task.title},
        ${task.description || null},
        ${task.estimatedMinutes || 15},
        ${task.energyLevel || 'medium'},
        ${task.context || 'quick_win'},
        ${Boolean(task.isCompleted)},
        ${task.completedAt || null},
        ${task.order || 1},
        ${task.notes || null},
        ${task.prerequisites || null}
      )
    `;
    return true;
  } catch (error) {
    console.error('Error adding task to Neon DB:', error);
    return false;
  }
}

/** Replace a breakdown in one transaction, including links restored by Undo. */
export async function replaceSubtasksAction(
  parentTaskId: string,
  previousIds: string[],
  next: TaskItem[]
): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;
  const userId = await getEffectiveUserId();

  try {
    const [parent] = (await sql`
      SELECT t.goal_id, t.milestone_id
      FROM tasks t JOIN goals g ON g.id = t.goal_id
      WHERE t.id = ${parentTaskId} AND g.user_id = ${userId}
      LIMIT 1
    `) as { goal_id: string; milestone_id: string }[];
    if (!parent) return false;

    const queries = [sql`
      DELETE FROM tasks
      WHERE parent_task_id = ${parentTaskId} AND id = ANY(${previousIds})
    `];
    for (const step of next) {
      queries.push(sql`
        INSERT INTO tasks (id, milestone_id, goal_id, parent_task_id, title, description, estimated_minutes, energy_level, context, is_completed, completed_at, order_num, notes, prerequisites)
        VALUES (
          ${step.id}, ${parent.milestone_id}, ${parent.goal_id}, ${parentTaskId},
          ${step.title}, ${step.description || null}, ${step.estimatedMinutes || 5},
          ${step.energyLevel || 'low'}, ${step.context || 'quick_win'},
          ${Boolean(step.isCompleted)}, ${step.completedAt || null},
          ${step.order || 1}, ${step.notes || null}, ${step.prerequisites || null}
        )
      `);
      for (const resource of step.resources ?? []) {
        queries.push(sql`
          INSERT INTO task_resources (id, task_id, title, url, kind, source, why, minutes)
          VALUES (
            ${resource.id}, ${step.id}, ${resource.title}, ${resource.url},
            ${resource.kind || 'article'}, ${resource.source || null},
            ${resource.why || null}, ${resource.minutes ?? null}
          )
          ON CONFLICT (task_id, url) DO UPDATE SET
            title = EXCLUDED.title, kind = EXCLUDED.kind,
            source = EXCLUDED.source, why = EXCLUDED.why,
            minutes = EXCLUDED.minutes
        `);
      }
    }
    await sql.transaction(queries);
    return true;
  } catch (error) {
    console.error('Error replacing task breakdown:', error);
    return false;
  }
}

export async function updateTaskAction(taskId: string, updates: Partial<TaskItem>): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;

  const userId = await getEffectiveUserId();

  try {
    await sql`
      UPDATE tasks AS t
      SET
        title = COALESCE(${updates.title ?? null}, t.title),
        description = COALESCE(${updates.description ?? null}, t.description),
        estimated_minutes = COALESCE(${updates.estimatedMinutes ?? null}, t.estimated_minutes),
        energy_level = COALESCE(${updates.energyLevel ?? null}, t.energy_level),
        context = COALESCE(${updates.context ?? null}, t.context),
        is_completed = COALESCE(${updates.isCompleted ?? null}, t.is_completed),
        completed_at = COALESCE(${updates.completedAt ?? null}, t.completed_at),
        notes = COALESCE(${updates.notes ?? null}, t.notes),
        order_num = COALESCE(${updates.order ?? null}, t.order_num)
      FROM goals g
      WHERE t.id = ${taskId} AND g.id = t.goal_id AND g.user_id = ${userId}
    `;
    return true;
  } catch (error) {
    console.error('Error updating task in Neon DB:', error);
    return false;
  }
}

/**
 * Persist a new running order for one phase's actions.
 *
 * Order is not cosmetic here: `scoreTask` subtracts `(order - 1) * 5` in both
 * the canvas graph and the next-action engine, so moving an action up genuinely
 * makes it likelier to be promoted. Written as one batch because a reorder is
 * one gesture — leaving half of it applied would reshuffle the list under the
 * person who just arranged it.
 */
export async function reorderTasksAction(
  ordered: { id: string; order: number }[]
): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;
  if (!ordered.length) return true;
  const userId = await getEffectiveUserId();

  try {
    const ids = ordered.map((t) => t.id);
    const orders = ordered.map((t) => t.order);
    await sql`
      UPDATE tasks AS t
      SET order_num = v.order_num
      FROM (
        SELECT UNNEST(${ids}::text[]) AS id, UNNEST(${orders}::int[]) AS order_num
      ) AS v
      WHERE t.id = v.id
        AND t.goal_id IN (SELECT id FROM goals WHERE user_id = ${userId})
    `;
    return true;
  } catch (error) {
    console.error('Error reordering tasks in Neon DB:', error);
    return false;
  }
}

export async function deleteTaskAction(taskId: string): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;

  const userId = await getEffectiveUserId();

  try {
    await sql`
      DELETE FROM tasks t USING goals g
      WHERE (t.id = ${taskId} OR t.parent_task_id = ${taskId})
        AND g.id = t.goal_id AND g.user_id = ${userId}
    `;
    return true;
  } catch (error) {
    console.error('Error deleting task from Neon DB:', error);
    return false;
  }
}

export async function toggleTaskAction(taskId: string, isCompleted: boolean, completedAt?: string): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;

  const userId = await getEffectiveUserId();

  try {
    await sql`
      UPDATE tasks AS t
      SET
        is_completed = ${isCompleted},
        completed_at = ${isCompleted ? (completedAt || new Date().toISOString()) : null}
      FROM goals g
      WHERE t.id = ${taskId} AND g.id = t.goal_id AND g.user_id = ${userId}
    `;
    return true;
  } catch (error) {
    console.error('Error toggling task in Neon DB:', error);
    return false;
  }
}

/**
 * Attach research findings to an action.
 *
 * Upsert rather than insert: researching the same action twice is a normal
 * thing to do, and the second run reliably turns up one or two pages the first
 * one already found. The unique index on (task_id, url) makes that a refresh of
 * the existing row instead of a duplicate, and `why` is worth refreshing —
 * the agent's reason is written against whatever was asked for this time.
 *
 * Returns the rows as stored, so the caller can render exactly what persisted
 * rather than what it hoped would.
 */
export async function addTaskResourcesAction(
  taskId: string,
  resources: Omit<TaskResource, 'id' | 'taskId' | 'addedAt'>[]
): Promise<TaskResource[]> {
  const sql = getDb();
  if (!sql || !resources.length) return [];

  const userId = await getEffectiveUserId();

  try {
    const uniqueResources = [...new Map(resources.map((resource) => [resource.url, resource])).values()];
    const queries = uniqueResources.map((resource) => {
      const id = `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      /* INSERT ... SELECT rather than VALUES, so the row only lands if the task
         belongs to this user. A resource id is guessable and the agent supplies
         the content, which is exactly the combination that should not be able
         to write into someone else's roadmap. A task that is not theirs selects
         no rows, so the statement is a silent no-op. */
      return sql`
        INSERT INTO task_resources (id, task_id, title, url, kind, source, why, minutes)
        SELECT
          ${id},
          t.id,
          ${resource.title},
          ${resource.url},
          ${resource.kind || 'article'},
          ${resource.source || null},
          ${resource.why || null},
          ${resource.minutes ?? null}
        FROM tasks t
        JOIN goals g ON g.id = t.goal_id
        WHERE t.id = ${taskId} AND g.user_id = ${userId}
        ON CONFLICT (task_id, url) DO UPDATE SET
          title = EXCLUDED.title,
          kind = EXCLUDED.kind,
          source = EXCLUDED.source,
          why = EXCLUDED.why,
          minutes = EXCLUDED.minutes
        RETURNING id, task_id, title, url, kind, source, why, minutes, added_at
      `;
    });
    const results = await sql.transaction(queries);
    const rows = results.flatMap((result) => result as TaskResourceRow[]);

    return rows.map((r) => ({
      id: r.id,
      taskId: r.task_id,
      title: r.title,
      url: r.url,
      kind: (r.kind as ResourceKind) || 'article',
      source: r.source || '',
      why: r.why || '',
      minutes: r.minutes ?? undefined,
      addedAt: r.added_at,
    }));
  } catch (error) {
    console.error('Error saving task resources to Neon DB:', error);
    return [];
  }
}

export async function deleteTaskResourceAction(resourceId: string): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;

  const userId = await getEffectiveUserId();

  try {
    // Scoped the same way the insert is: the id alone must not be enough.
    await sql`
      DELETE FROM task_resources r
      USING tasks t, goals g
      WHERE r.id = ${resourceId}
        AND t.id = r.task_id
        AND g.id = t.goal_id
        AND g.user_id = ${userId}
    `;
    return true;
  } catch (error) {
    console.error('Error deleting task resource from Neon DB:', error);
    return false;
  }
}

export async function getUserStatsAction(): Promise<UserStats> {
  const defaultStats: UserStats = {
    completedTasksCount: 0,
    totalFocusMinutes: 0,
    streakDays: 0,
    lastActiveDate: '',
    goalsCompletedCount: 0,
  };

  const sql = getDb();
  if (!sql) return defaultStats;

  const userId = await getEffectiveUserId();

  try {
    const rows = (await sql`
      SELECT completed_tasks_count, total_focus_minutes, streak_days, last_active_date, goals_completed_count
      FROM user_stats
      WHERE user_id = ${userId}
      LIMIT 1
    `) as {
      completed_tasks_count: number;
      total_focus_minutes: number;
      streak_days: number;
      last_active_date: string;
      goals_completed_count: number;
    }[];

    if (rows.length > 0) {
      return {
        completedTasksCount: rows[0].completed_tasks_count || 0,
        totalFocusMinutes: rows[0].total_focus_minutes || 0,
        streakDays: rows[0].streak_days || 0,
        lastActiveDate: rows[0].last_active_date || '',
        goalsCompletedCount: rows[0].goals_completed_count || 0,
      };
    }
    return defaultStats;
  } catch (error) {
    console.error('Error fetching user stats from Neon DB:', error);
    return defaultStats;
  }
}

export async function updateUserStatsAction(stats: UserStats): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;

  const userId = await getEffectiveUserId();
  const statId = `stat_${userId}`;

  try {
    await sql`
      INSERT INTO user_stats (id, user_id, completed_tasks_count, total_focus_minutes, streak_days, last_active_date, goals_completed_count)
      VALUES (${statId}, ${userId}, ${stats.completedTasksCount}, ${stats.totalFocusMinutes}, ${stats.streakDays}, ${stats.lastActiveDate}, ${stats.goalsCompletedCount})
      ON CONFLICT (id) DO UPDATE SET
        completed_tasks_count = ${stats.completedTasksCount},
        total_focus_minutes = ${stats.totalFocusMinutes},
        streak_days = ${stats.streakDays},
        last_active_date = ${stats.lastActiveDate},
        goals_completed_count = ${stats.goalsCompletedCount}
    `;
    return true;
  } catch (error) {
    console.error('Error updating user stats in Neon DB:', error);
    return false;
  }
}
