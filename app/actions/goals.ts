'use server';

import { Goal, Milestone, TaskItem, UserStats, ContextType, EnergyLevel } from '@/types';
import { normalizeCategory } from '@/lib/categories';
import { getDb, initDbSchema } from '@/lib/db';
import { auth } from '@clerk/nextjs/server';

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
}

interface TaskRow {
  id: string;
  milestone_id: string;
  goal_id: string;
  parent_task_id: string | null;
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

async function getEffectiveUserId(): Promise<string> {
  try {
    const { userId } = await auth();
    return userId || 'guest';
  } catch {
    return 'guest';
  }
}

export async function getGoalsAction(): Promise<Goal[]> {
  const sql = getDb();
  if (!sql) return [];

  await initDbSchema();
  const userId = await getEffectiveUserId();

  try {
    const goalRows = (await sql`
      SELECT id, user_id, title, original_prompt, description, category, target_date, created_at, updated_at, icon, color, why_statement, is_archived
      FROM goals
      WHERE user_id = ${userId}
      ORDER BY created_at DESC
    `) as GoalRow[];

    if (goalRows.length === 0) {
      return [];
    }

    const goalIds = goalRows.map((g) => g.id);

    const milestoneRows = (await sql`
      SELECT id, goal_id, title, description, order_num, is_completed, target_date
      FROM milestones
      WHERE goal_id = ANY(${goalIds})
      ORDER BY order_num ASC
    `) as MilestoneRow[];

    const taskRows = (await sql`
      SELECT id, milestone_id, goal_id, parent_task_id, title, description, estimated_minutes, energy_level, context, is_completed, completed_at, order_num, notes
      FROM tasks
      WHERE goal_id = ANY(${goalIds})
      ORDER BY order_num ASC
    `) as TaskRow[];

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
      };

      if (!milestonesByGoal[m.goal_id]) {
        milestonesByGoal[m.goal_id] = [];
      }
      milestonesByGoal[m.goal_id].push(milestone);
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
    }));
  } catch (error) {
    console.error('Error fetching user goals from Neon DB:', error);
    return [];
  }
}

export async function createGoalAction(goal: Goal): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;

  await initDbSchema();
  const userId = await getEffectiveUserId();

  try {
    // Insert Goal with user_id
    await sql`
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
    `;

    // Insert Milestones and Tasks
    for (const milestone of goal.milestones || []) {
      await sql`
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
      `;

      for (const task of milestone.tasks || []) {
        await sql`
          INSERT INTO tasks (id, milestone_id, goal_id, parent_task_id, title, description, estimated_minutes, energy_level, context, is_completed, completed_at, order_num, notes)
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
            ${task.notes || null}
          )
        `;

        if (task.subtasks) {
          for (const sub of task.subtasks) {
            await sql`
              INSERT INTO tasks (id, milestone_id, goal_id, parent_task_id, title, description, estimated_minutes, energy_level, context, is_completed, completed_at, order_num, notes)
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
                ${sub.notes || null}
              )
            `;
          }
        }
      }
    }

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

  try {
    await sql`
      INSERT INTO milestones (id, goal_id, title, description, order_num, is_completed, target_date)
      VALUES (
        ${milestone.id},
        ${milestone.goalId},
        ${milestone.title},
        ${milestone.description || null},
        ${milestone.order || 1},
        ${Boolean(milestone.isCompleted)},
        ${milestone.targetDate || null}
      )
    `;
    return true;
  } catch (error) {
    console.error('Error adding milestone to Neon DB:', error);
    return false;
  }
}

export async function updateMilestoneAction(milestoneId: string, updates: Partial<Milestone>): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;

  try {
    await sql`
      UPDATE milestones
      SET
        title = COALESCE(${updates.title ?? null}, title),
        description = COALESCE(${updates.description ?? null}, description),
        is_completed = COALESCE(${updates.isCompleted ?? null}, is_completed)
      WHERE id = ${milestoneId}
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

  try {
    await sql`DELETE FROM milestones WHERE id = ${milestoneId}`;
    return true;
  } catch (error) {
    console.error('Error deleting milestone from Neon DB:', error);
    return false;
  }
}

export async function addTaskAction(task: TaskItem): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;

  try {
    await sql`
      INSERT INTO tasks (id, milestone_id, goal_id, parent_task_id, title, description, estimated_minutes, energy_level, context, is_completed, completed_at, order_num, notes)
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
        ${task.notes || null}
      )
    `;
    return true;
  } catch (error) {
    console.error('Error adding task to Neon DB:', error);
    return false;
  }
}

export async function updateTaskAction(taskId: string, updates: Partial<TaskItem>): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;

  try {
    await sql`
      UPDATE tasks
      SET
        title = COALESCE(${updates.title ?? null}, title),
        description = COALESCE(${updates.description ?? null}, description),
        estimated_minutes = COALESCE(${updates.estimatedMinutes ?? null}, estimated_minutes),
        energy_level = COALESCE(${updates.energyLevel ?? null}, energy_level),
        context = COALESCE(${updates.context ?? null}, context),
        is_completed = COALESCE(${updates.isCompleted ?? null}, is_completed),
        completed_at = COALESCE(${updates.completedAt ?? null}, completed_at)
      WHERE id = ${taskId}
    `;
    return true;
  } catch (error) {
    console.error('Error updating task in Neon DB:', error);
    return false;
  }
}

export async function deleteTaskAction(taskId: string): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;

  try {
    await sql`DELETE FROM tasks WHERE id = ${taskId} OR parent_task_id = ${taskId}`;
    return true;
  } catch (error) {
    console.error('Error deleting task from Neon DB:', error);
    return false;
  }
}

export async function toggleTaskAction(taskId: string, isCompleted: boolean, completedAt?: string): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;

  try {
    await sql`
      UPDATE tasks
      SET
        is_completed = ${isCompleted},
        completed_at = ${isCompleted ? (completedAt || new Date().toISOString()) : null}
      WHERE id = ${taskId}
    `;
    return true;
  } catch (error) {
    console.error('Error toggling task in Neon DB:', error);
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

  await initDbSchema();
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
