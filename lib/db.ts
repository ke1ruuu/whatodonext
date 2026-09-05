import { neon, NeonQueryFunction } from '@neondatabase/serverless';

let sqlClient: NeonQueryFunction<false, false> | null = null;
let schemaInitialized = false;

export function getDb(): NeonQueryFunction<false, false> | null {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return null;
  }
  if (!sqlClient) {
    sqlClient = neon(databaseUrl);
  }
  return sqlClient;
}

export async function initDbSchema(): Promise<boolean> {
  const sql = getDb();
  if (!sql) return false;
  if (schemaInitialized) return true;

  try {
    // 1. Goals Table
    await sql`
      CREATE TABLE IF NOT EXISTS goals (
        id TEXT PRIMARY KEY,
        user_id TEXT DEFAULT 'guest',
        title TEXT NOT NULL,
        original_prompt TEXT,
        description TEXT,
        category TEXT NOT NULL DEFAULT 'tech',
        target_date TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        icon TEXT,
        color TEXT,
        why_statement TEXT,
        is_archived BOOLEAN DEFAULT FALSE
      )
    `;

    // Ensure user_id column exists if table existed previously
    await sql`
      ALTER TABLE goals ADD COLUMN IF NOT EXISTS user_id TEXT DEFAULT 'guest'
    `;

    // Index for quick user-scoped queries
    await sql`
      CREATE INDEX IF NOT EXISTS idx_goals_user_id ON goals(user_id)
    `;

    // 2. Milestones Table
    await sql`
      CREATE TABLE IF NOT EXISTS milestones (
        id TEXT PRIMARY KEY,
        goal_id TEXT REFERENCES goals(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT,
        order_num INT NOT NULL DEFAULT 1,
        is_completed BOOLEAN DEFAULT FALSE,
        target_date TEXT
      )
    `;

    // 3. Tasks Table
    await sql`
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        milestone_id TEXT REFERENCES milestones(id) ON DELETE CASCADE,
        goal_id TEXT REFERENCES goals(id) ON DELETE CASCADE,
        parent_task_id TEXT,
        title TEXT NOT NULL,
        description TEXT,
        estimated_minutes INT DEFAULT 15,
        energy_level TEXT DEFAULT 'medium',
        context TEXT DEFAULT 'quick_win',
        is_completed BOOLEAN DEFAULT FALSE,
        completed_at TIMESTAMPTZ,
        order_num INT DEFAULT 1,
        notes TEXT
      )
    `;

    // 4. User Stats Table
    await sql`
      CREATE TABLE IF NOT EXISTS user_stats (
        id TEXT PRIMARY KEY DEFAULT 'default',
        user_id TEXT DEFAULT 'guest',
        completed_tasks_count INT DEFAULT 0,
        total_focus_minutes INT DEFAULT 0,
        streak_days INT DEFAULT 0,
        last_active_date TEXT DEFAULT '',
        goals_completed_count INT DEFAULT 0
      )
    `;

    await sql`
      ALTER TABLE user_stats ADD COLUMN IF NOT EXISTS user_id TEXT DEFAULT 'guest'
    `;

    await sql`
      CREATE INDEX IF NOT EXISTS idx_user_stats_user_id ON user_stats(user_id)
    `;

    schemaInitialized = true;
    return true;
  } catch (error) {
    console.error('Failed to initialize Neon DB schema with user_id:', error);
    return false;
  }
}
