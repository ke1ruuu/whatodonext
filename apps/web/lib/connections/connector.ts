import 'server-only';
import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { digest, normalizeCode, secret } from './security';
import { ConnectionError, connectionDb, rateLimit } from './store';
import { machineInput, type CheckJob, type MachineInput } from './types';

const credentialInput = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const checkResult = z.enum(['ok', 'not_allowed', 'missing', 'ssh_failed', 'timeout', 'unsupported', 'failed']);
const messages: Record<z.infer<typeof checkResult>, string> = {
  ok: 'Directory is accessible. Connected for setup; task execution is not available yet.',
  not_allowed: 'This directory is outside the connector’s allowed folders. Restart it with the matching --allow or --ssh option.',
  missing: 'The directory is missing or is not accessible to the connector user.',
  ssh_failed: 'SSH check failed. Verify the host alias, key access, known host key, and Python 3 in your terminal.',
  timeout: 'The connection check timed out. Check the host and try again.',
  unsupported: 'The connector does not support this check. Update it and try again.',
  failed: 'The directory check failed. Check the connector terminal and try again.',
};

export async function startPairing(name: string, source: string) {
  name = z.string().trim().min(1).max(80).parse(name);
  await rateLimit('pair-start:global', 60);
  await rateLimit(`pair-start:${digest(source)}`, 5);
  const sql = connectionDb();
  await sql.transaction([
    sql`DELETE FROM connector_pairings WHERE expires_at <= NOW()`,
    sql`DELETE FROM connection_rate_limits WHERE expires_at <= NOW()`,
    sql`DELETE FROM connector_checks WHERE expires_at < NOW() - INTERVAL '7 days'`,
  ]);
  const deviceSecret = secret();
  const code = randomBytes(6).toString('hex').toUpperCase();
  await sql`INSERT INTO connector_pairings (secret_hash, code_hash, name, expires_at)
    VALUES (${digest(deviceSecret)}, ${digest(code)}, ${name}, NOW() + INTERVAL '5 minutes')`;
  return { deviceSecret, code: code.match(/.{4}/g)!.join('-'), expiresIn: 300, interval: 5 };
}

export async function inspectPairing(userId: string, code: string): Promise<{ name: string }> {
  await rateLimit(`pair-approve:${userId}`, 10);
  const sql = connectionDb();
  const rows = await sql`SELECT name FROM connector_pairings
    WHERE code_hash = ${digest(normalizeCode(code))} AND expires_at > NOW() AND user_id IS NULL`;
  if (!rows.length) throw new ConnectionError('This code expired or was already used. Start pairing again in the terminal.');
  return { name: rows[0].name };
}

export async function approvePairing(userId: string, code: string): Promise<void> {
  await rateLimit(`pair-approve:${userId}`, 10);
  const sql = connectionDb();
  const rows = await sql`UPDATE connector_pairings SET user_id = ${userId}
    WHERE code_hash = ${digest(normalizeCode(code))} AND expires_at > NOW() AND user_id IS NULL
    RETURNING name`;
  if (!rows.length) throw new ConnectionError('This code expired or was already used. Start pairing again in the terminal.');
}

export async function pollPairing(deviceSecret: string) {
  credentialInput.parse(deviceSecret);
  const hash = digest(deviceSecret);
  await rateLimit(`pair-poll:${hash}`, 20);
  const token = secret(), deviceId = randomUUID();
  const sql = connectionDb();
  // DELETE ... RETURNING and device creation are one statement. Simultaneous
  // polls can consume a pairing only once, even across different app servers.
  const issued = await sql`WITH consumed AS (
    DELETE FROM connector_pairings WHERE secret_hash = ${hash} AND expires_at > NOW() AND user_id IS NOT NULL
    RETURNING user_id, name
  ) INSERT INTO connector_devices (id, user_id, name, secret_hash, last_seen_at)
    SELECT ${deviceId}, user_id, name, ${digest(token)}, NOW() FROM consumed RETURNING id`;
  if (issued.length) return { status: 'paired' as const, token, deviceId };
  // Approval may have committed after the consume statement's snapshot. The
  // still-present record remains retryable and can be consumed on the next poll.
  const pending = await sql`SELECT 1 FROM connector_pairings WHERE secret_hash = ${hash} AND expires_at > NOW()`;
  if (!pending.length) throw new ConnectionError('Pairing expired or was already consumed. Restart the connector.', 410);
  return { status: 'pending' as const };
}

export async function heartbeat(token: string): Promise<{ job: CheckJob | null }> {
  credentialInput.parse(token);
  const sql = connectionDb(), hash = digest(token);
  await rateLimit(`heartbeat:${hash}`, 30);
  const devices = await sql`UPDATE connector_devices SET last_seen_at = NOW()
    WHERE secret_hash = ${hash} AND revoked_at IS NULL RETURNING id, user_id`;
  if (!devices.length) throw new ConnectionError('Connector disconnected. Pair it again from Settings.', 401);
  const device = devices[0];
  const rows = await sql`WITH next_check AS (
    SELECT c.id FROM connector_checks c JOIN machine_profiles p ON p.check_id = c.id AND p.user_id = c.user_id
    JOIN connector_devices d ON d.id = c.device_id
    WHERE c.device_id = ${device.id} AND c.user_id = ${device.user_id} AND c.status = 'queued'
      AND c.expires_at > NOW() AND d.revoked_at IS NULL
    ORDER BY c.created_at FOR UPDATE OF c SKIP LOCKED LIMIT 1
  ), claimed AS (
    UPDATE connector_checks SET status = 'running' WHERE id IN (SELECT id FROM next_check)
    RETURNING id, profile_id, user_id
  ) SELECT c.id, p.kind, p.directory, p.host FROM claimed c
    JOIN machine_profiles p ON p.id = c.profile_id AND p.user_id = c.user_id AND p.check_id = c.id`;
  return { job: (rows[0] as CheckJob | undefined) ?? null };
}

export async function finishCheck(token: string, id: string, result: z.infer<typeof checkResult>): Promise<void> {
  credentialInput.parse(token); z.string().uuid().parse(id); checkResult.parse(result);
  const sql = connectionDb();
  const rows = await sql`UPDATE connector_checks c SET status = 'complete', success = ${result === 'ok'},
    message = ${messages[result]}, completed_at = NOW()
    FROM connector_devices d, machine_profiles p
    WHERE c.id = ${id} AND c.status = 'running' AND c.expires_at > NOW()
      AND d.id = c.device_id AND d.secret_hash = ${digest(token)} AND d.revoked_at IS NULL
      AND c.user_id = d.user_id AND p.id = c.profile_id AND p.user_id = d.user_id AND p.check_id = c.id
    RETURNING c.id`;
  if (!rows.length) throw new ConnectionError('This check expired, was replaced, or the connector was disconnected.', 409);
}

export async function saveMachine(userId: string, input: MachineInput, id?: string): Promise<void> {
  const profile = machineInput.parse(input);
  if (id) z.string().uuid().parse(id);
  await rateLimit(`machine-save:${userId}`, 20);
  const sql = connectionDb();
  const ownDevice = await sql`SELECT id FROM connector_devices WHERE id = ${profile.deviceId} AND user_id = ${userId} AND revoked_at IS NULL`;
  if (!ownDevice.length) throw new ConnectionError('Choose one of your paired connectors.', 404);
  if (id) {
    const existing = await sql`SELECT id FROM machine_profiles WHERE id = ${id} AND user_id = ${userId}`;
    if (!existing.length) throw new ConnectionError('Project profile not found.', 404);
  }
  const profileId = id || randomUUID();
  const queries = [];
  if (profile.isDefault) queries.push(sql`UPDATE machine_profiles SET is_default = FALSE WHERE user_id = ${userId}
    AND EXISTS (SELECT 1 FROM connector_devices WHERE id = ${profile.deviceId} AND user_id = ${userId} AND revoked_at IS NULL)
    AND (${id ?? null}::uuid IS NULL OR EXISTS (SELECT 1 FROM machine_profiles WHERE id = ${id ?? null}::uuid AND user_id = ${userId}))`);
  queries.push(id
    ? sql`UPDATE machine_profiles SET name = ${profile.name}, device_id = ${profile.deviceId}, kind = ${profile.kind},
        directory = ${profile.directory}, host = ${profile.host}, is_default = ${profile.isDefault}, check_id = NULL
        WHERE id = ${id} AND user_id = ${userId}
          AND EXISTS (SELECT 1 FROM connector_devices WHERE id = ${profile.deviceId} AND user_id = ${userId} AND revoked_at IS NULL)
        RETURNING id`
    : sql`INSERT INTO machine_profiles (id, user_id, device_id, name, kind, directory, host, is_default)
        SELECT ${profileId}, ${userId}, ${profile.deviceId}, ${profile.name}, ${profile.kind}, ${profile.directory}, ${profile.host}, ${profile.isDefault}
        WHERE EXISTS (SELECT 1 FROM connector_devices WHERE id = ${profile.deviceId} AND user_id = ${userId} AND revoked_at IS NULL) RETURNING id`);
  // Serializable also prevents competing changes from producing two defaults.
  const result = await sql.transaction(queries, { isolationLevel: 'Serializable' });
  if (!result.at(-1)?.length) throw new ConnectionError('The profile changed. Reload and try again.');
}

export async function deleteMachine(userId: string, id: string): Promise<void> {
  z.string().uuid().parse(id);
  const sql = connectionDb();
  await sql`DELETE FROM machine_profiles WHERE id = ${id} AND user_id = ${userId}`;
}

export async function queueCheck(userId: string, profileId: string): Promise<void> {
  z.string().uuid().parse(profileId);
  await rateLimit(`check:${userId}`, 20);
  const sql = connectionDb(), id = randomUUID();
  const rows = await sql`WITH changed AS (
    UPDATE machine_profiles p SET check_id = ${id}
    FROM connector_devices d WHERE p.id = ${profileId} AND p.user_id = ${userId}
      AND d.id = p.device_id AND d.user_id = p.user_id AND d.revoked_at IS NULL
      AND d.last_seen_at > NOW() - INTERVAL '30 seconds'
    RETURNING p.id, p.device_id, p.user_id
  ) INSERT INTO connector_checks (id, profile_id, device_id, user_id, expires_at)
    SELECT ${id}, id, device_id, user_id, NOW() + INTERVAL '90 seconds' FROM changed RETURNING id`;
  if (!rows.length) throw new ConnectionError('Start the paired connector in your terminal before testing this project.');
}

export async function revokeDevice(userId: string, id: string): Promise<void> {
  z.string().uuid().parse(id);
  const sql = connectionDb();
  await sql`UPDATE connector_devices SET revoked_at = NOW() WHERE id = ${id} AND user_id = ${userId}`;
}
