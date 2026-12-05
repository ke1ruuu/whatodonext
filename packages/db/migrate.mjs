import { neon } from '@neondatabase/serverless';
import nextEnv from '@next/env';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// The web app owns the environment file; DATABASE_URL already set in the
// shell (CI, Vercel) wins over it.
nextEnv.loadEnvConfig(fileURLToPath(new URL('../../apps/web', import.meta.url)));

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required to migrate the database');
}

const sql = neon(databaseUrl);

// Migrations run before the app starts, never during a user request. Each
// statement is idempotent so existing installations can run this again.
const statements = [
  `CREATE TABLE IF NOT EXISTS goals (
    id TEXT PRIMARY KEY, user_id TEXT DEFAULT 'guest', title TEXT NOT NULL,
    original_prompt TEXT, description TEXT, category TEXT NOT NULL DEFAULT 'tech',
    target_date TEXT, created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(), icon TEXT, color TEXT,
    why_statement TEXT, is_archived BOOLEAN DEFAULT FALSE
  )`,
  `ALTER TABLE goals ADD COLUMN IF NOT EXISTS user_id TEXT DEFAULT 'guest'`,
  `CREATE INDEX IF NOT EXISTS idx_goals_user_id ON goals(user_id)`,
  `CREATE TABLE IF NOT EXISTS milestones (
    id TEXT PRIMARY KEY, goal_id TEXT REFERENCES goals(id) ON DELETE CASCADE,
    title TEXT NOT NULL, description TEXT, order_num INT NOT NULL DEFAULT 1,
    is_completed BOOLEAN DEFAULT FALSE, target_date TEXT
  )`,
  `ALTER TABLE milestones ADD COLUMN IF NOT EXISTS canvas_x REAL`,
  `ALTER TABLE milestones ADD COLUMN IF NOT EXISTS canvas_y REAL`,
  `CREATE INDEX IF NOT EXISTS idx_milestones_goal_id ON milestones(goal_id)`,
  `CREATE TABLE IF NOT EXISTS milestone_dependencies (
    goal_id TEXT REFERENCES goals(id) ON DELETE CASCADE,
    from_id TEXT REFERENCES milestones(id) ON DELETE CASCADE,
    to_id TEXT REFERENCES milestones(id) ON DELETE CASCADE,
    is_generated BOOLEAN DEFAULT FALSE, PRIMARY KEY (from_id, to_id)
  )`,
  `ALTER TABLE milestone_dependencies ADD COLUMN IF NOT EXISTS is_generated BOOLEAN DEFAULT FALSE`,
  `CREATE INDEX IF NOT EXISTS idx_milestone_dependencies_goal ON milestone_dependencies(goal_id)`,
  `CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY, milestone_id TEXT REFERENCES milestones(id) ON DELETE CASCADE,
    goal_id TEXT REFERENCES goals(id) ON DELETE CASCADE,
    parent_task_id TEXT, title TEXT NOT NULL, description TEXT,
    estimated_minutes INT DEFAULT 15, energy_level TEXT DEFAULT 'medium',
    context TEXT DEFAULT 'quick_win', is_completed BOOLEAN DEFAULT FALSE,
    completed_at TIMESTAMPTZ, order_num INT DEFAULT 1, notes TEXT,
    prerequisites TEXT[]
  )`,
  `ALTER TABLE tasks ADD COLUMN IF NOT EXISTS prerequisites TEXT[]`,
  `CREATE INDEX IF NOT EXISTS idx_tasks_goal_id ON tasks(goal_id)`,
  `CREATE INDEX IF NOT EXISTS idx_tasks_milestone_id ON tasks(milestone_id)`,
  `CREATE TABLE IF NOT EXISTS task_resources (
    id TEXT PRIMARY KEY, task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
    title TEXT NOT NULL, url TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'article',
    source TEXT, why TEXT, minutes INT, added_at TIMESTAMPTZ DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_task_resources_task ON task_resources(task_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_task_resources_unique ON task_resources(task_id, url)`,
  `CREATE TABLE IF NOT EXISTS user_stats (
    id TEXT PRIMARY KEY DEFAULT 'default', user_id TEXT DEFAULT 'guest',
    completed_tasks_count INT DEFAULT 0, total_focus_minutes INT DEFAULT 0,
    streak_days INT DEFAULT 0, last_active_date TEXT DEFAULT '',
    goals_completed_count INT DEFAULT 0
  )`,
  `ALTER TABLE user_stats ADD COLUMN IF NOT EXISTS user_id TEXT DEFAULT 'guest'`,
  `CREATE INDEX IF NOT EXISTS idx_user_stats_user_id ON user_stats(user_id)`,
];

for (const statement of statements) {
  await sql.query(statement);
}

const connections = (await readFile(new URL('./migrations/002_connections.sql', import.meta.url), 'utf8'))
  .split(';').map(statement => statement.trim()).filter(Boolean);
for (const statement of connections) await sql.query(statement);

console.log(`Database migration complete (${statements.length + connections.length} statements).`);
