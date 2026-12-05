import 'server-only';
import { getDb } from '@/lib/db';
import { githubSetup } from './config';
import type { ConnectionSnapshot, DeviceSummary, GitHubSummary, MachineSummary } from './types';

export class ConnectionError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) { super(message); this.name = 'ConnectionError'; this.status = status; }
}

export function connectionDb() {
  const db = getDb();
  if (!db) throw new ConnectionError('Connections need a configured database.', 503);
  return db;
}

/** An atomic shared limit works across Next.js processes, unlike a JS Map. */
export async function rateLimit(key: string, limit: number, seconds = 60): Promise<void> {
  const sql = connectionDb();
  const bucket = Math.floor(Date.now() / (seconds * 1000));
  const rows = await sql`
    INSERT INTO connection_rate_limits (key, bucket, count, expires_at)
    VALUES (${key}, ${bucket}, 1, NOW() + ${seconds * 2} * INTERVAL '1 second')
    ON CONFLICT (key, bucket) DO UPDATE SET count = connection_rate_limits.count + 1
    RETURNING count
  `;
  if (Number(rows[0].count) > limit) throw new ConnectionError('Too many attempts. Wait a minute and try again.', 429);
}

export async function snapshot(userId: string): Promise<ConnectionSnapshot> {
  const sql = connectionDb();
  const [github, devices, machines] = await Promise.all([
    sql`SELECT login, scopes, repositories, checked_at AS "checkedAt", expires_at AS "expiresAt",
      CASE WHEN status = 'reconnect' OR expires_at <= NOW() THEN 'reconnect' ELSE 'connected' END AS status
      FROM github_connections WHERE user_id = ${userId}`,
    sql`SELECT id, name, last_seen_at AS "lastSeenAt", (last_seen_at > NOW() - INTERVAL '30 seconds') AS online
      FROM connector_devices WHERE user_id = ${userId} AND revoked_at IS NULL ORDER BY created_at`,
    sql`SELECT p.id, p.name, p.device_id AS "deviceId", p.kind, p.directory, p.host, p.is_default AS "isDefault",
      d.name AS "deviceName", (d.revoked_at IS NULL AND d.last_seen_at > NOW() - INTERVAL '30 seconds') AS "deviceOnline",
      CASE WHEN d.revoked_at IS NOT NULL THEN 'disconnected'
        WHEN c.id IS NULL THEN 'unverified'
        WHEN c.status <> 'complete' AND c.expires_at <= NOW() THEN 'expired'
        WHEN c.status = 'complete' AND c.success THEN 'ready'
        WHEN c.status = 'complete' THEN 'error'
        WHEN c.status = 'running' THEN 'checking' ELSE 'queued' END AS status,
      c.message, c.completed_at AS "checkedAt"
      FROM machine_profiles p JOIN connector_devices d ON d.id = p.device_id AND d.user_id = p.user_id
      LEFT JOIN connector_checks c ON c.id = p.check_id AND c.user_id = p.user_id
      WHERE p.user_id = ${userId} ORDER BY p.is_default DESC, p.created_at`,
  ]);
  return {
    github: (github[0] as GitHubSummary | undefined) ?? null,
    githubSetup: githubSetup(), devices: devices as DeviceSummary[], machines: machines as MachineSummary[],
  };
}
