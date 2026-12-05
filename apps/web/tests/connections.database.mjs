import './helpers/connection-loader.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID, randomBytes } from 'node:crypto';
import nextEnv from '@next/env';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

nextEnv.loadEnvConfig(process.cwd());
const enabled = process.env.RUN_CONNECTION_DB_TESTS === '1';
const { connectionDb, snapshot } = await import('../lib/connections/store.ts');
const connector = await import('../lib/connections/connector.ts');
const { completeGitHub, beginGitHub, saveRepositories, disconnectGitHub, checkGitHub } = await import('../lib/connections/github.ts');
const { digest, seal } = await import('../lib/connections/security.ts');

test('pairing, ownership, diagnostics, expiry, and revocation use the real database', { skip: !enabled }, async t => {
  const sql = connectionDb(), marker = `connection-test-${randomUUID()}`;
  const a = `${marker}-a`, b = `${marker}-b`, secrets = [];
  t.after(async () => {
    await sql.transaction([
      sql`DELETE FROM connector_devices WHERE user_id = ANY(${[a, b]})`,
      sql`DELETE FROM connector_pairings WHERE name = ${marker}`,
      sql`DELETE FROM connection_rate_limits WHERE key LIKE ${`%${marker}%`}`,
      ...secrets.flatMap(value => [
        sql`DELETE FROM connection_rate_limits WHERE key = ${`pair-poll:${digest(value)}`}`,
        sql`DELETE FROM connection_rate_limits WHERE key = ${`heartbeat:${digest(value)}`}`,
      ]),
    ]);
  });
  const unknown = randomBytes(32).toString('base64url'); secrets.push(unknown);
  await assert.rejects(connector.pollPairing(unknown));
  await assert.rejects(connector.heartbeat(unknown));
  const randomBuckets = await sql`SELECT count(*)::int AS count FROM connection_rate_limits
    WHERE key = ANY(${[`pair-poll:${digest(unknown)}`, `heartbeat:${digest(unknown)}`]})`;
  assert.equal(randomBuckets[0].count, 0, 'Unknown credentials must not allocate rate-limit records');

  const pairing = await connector.startPairing(marker, marker); secrets.push(pairing.deviceSecret);
  assert.equal((await connector.pollPairing(pairing.deviceSecret)).status, 'pending');
  assert.equal((await connector.inspectPairing(a, pairing.code)).name, marker);
  await connector.approvePairing(a, pairing.code);
  await assert.rejects(connector.approvePairing(b, pairing.code), /expired|used/);
  const polls = await Promise.allSettled([connector.pollPairing(pairing.deviceSecret), connector.pollPairing(pairing.deviceSecret)]);
  assert.equal(polls.filter(result => result.status === 'fulfilled' && result.value.status === 'paired').length, 1);
  const { token, deviceId } = polls.find(result => result.status === 'fulfilled' && result.value.status === 'paired').value;
  secrets.push(token);
  await assert.rejects(connector.pollPairing(pairing.deviceSecret), /expired|consumed/);
  const profile = { name: 'Test project', deviceId, kind: 'local', directory: '/tmp/project', host: '', isDefault: true };
  await connector.saveMachine(a, profile);
  const first = await snapshot(a);
  const id = first.machines[0].id;
  assert.equal(first.devices[0].online, true);
  assert.equal(first.machines[0].status, 'unverified');
  assert.equal((await snapshot(b)).devices.length, 0);
  assert.equal((await snapshot(b)).machines.length, 0);
  assert.ok(!JSON.stringify(first).includes(token));
  await assert.rejects(connector.saveMachine(b, profile), /paired connectors/);
  await assert.rejects(connector.queueCheck(b, id));
  await connector.deleteMachine(b, id);
  await connector.revokeDevice(b, deviceId);
  assert.equal((await snapshot(a)).machines.length, 1);
  await connector.queueCheck(a, id);
  const { job } = await connector.heartbeat(token);
  assert.equal(job.directory, '/tmp/project');
  assert.equal((await connector.heartbeat(token)).job, null, 'A running check must not be delivered twice');
  await connector.finishCheck(token, job.id, 'ok');
  assert.equal((await snapshot(a)).machines[0].status, 'ready');
  await connector.queueCheck(a, id);
  const old = (await connector.heartbeat(token)).job;
  await connector.saveMachine(a, { ...profile, directory: '/tmp/new-project' }, id);
  await assert.rejects(connector.finishCheck(token, old.id, 'ok'), /expired|replaced|disconnected/);
  assert.equal((await snapshot(a)).machines[0].status, 'unverified');
  await connector.queueCheck(a, id);
  const current = (await connector.heartbeat(token)).job;
  await connector.revokeDevice(a, deviceId);
  await assert.rejects(connector.heartbeat(token), /disconnected/);
  await assert.rejects(connector.finishCheck(token, current.id, 'ok'));
  assert.equal((await snapshot(a)).machines[0].status, 'disconnected');
  const expired = await connector.startPairing(marker, marker); secrets.push(expired.deviceSecret);
  await sql`UPDATE connector_pairings SET expires_at = NOW() - INTERVAL '1 second' WHERE secret_hash = ${digest(expired.deviceSecret)}`;
  await assert.rejects(connector.approvePairing(a, expired.code), /expired|used/);
  await assert.rejects(connector.pollPairing(expired.deviceSecret), /expired|consumed/);

  const raced = await connector.startPairing(marker, marker); secrets.push(raced.deviceSecret);
  const originalFetch = globalThis.fetch;
  let approvedDuringPoll = false;
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    const response = await originalFetch(url, options);
    if (!approvedDuringPoll && String(options?.body).includes('WITH consumed AS')) {
      approvedDuringPoll = true;
      await connector.approvePairing(a, raced.code);
    }
    return response;
  });
  assert.equal((await connector.pollPairing(raced.deviceSecret)).status, 'pending', 'Approval between consume and lookup must remain retryable');
  fetchMock.mock.restore();
  const retried = await connector.pollPairing(raced.deviceSecret); secrets.push(retried.token);
  assert.equal(retried.status, 'paired');

});

test('the real CLI pairs and completes a local check over the production HTTP protocol', { skip: !enabled, timeout: 90_000 }, async t => {
  const { POST } = await import('../app/api/connectors/[operation]/route.ts');
  const sql = connectionDb(), marker = `connection-test-cli-${randomUUID()}`;
  const root = await realpath(await mkdtemp(join(tmpdir(), 'wtdn-cli-')));
  const server = createServer(async (incoming, outgoing) => {
    try {
      const chunks = [];
      for await (const chunk of incoming) chunks.push(chunk);
      const request = new Request(`http://127.0.0.1${incoming.url}`, { method: incoming.method, headers: incoming.headers, body: Buffer.concat(chunks) });
      const operation = incoming.url.split('/').at(-1);
      const response = await POST(request, { params: Promise.resolve({ operation }) });
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(await response.text());
    } catch { outgoing.writeHead(500); outgoing.end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const child = spawn(process.execPath, [fileURLToPath(new URL('../../../packages/connector/index.mjs', import.meta.url)), '--url', origin, '--name', marker, '--allow', root], { stdio: ['ignore', 'pipe', 'pipe'] });
  const exited = new Promise(resolve => child.once('exit', resolve));
  t.after(async () => {
    child.kill('SIGTERM'); await exited;
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    await sql.transaction([
      sql`DELETE FROM connector_devices WHERE user_id = ${marker}`,
      sql`DELETE FROM connector_pairings WHERE name = ${marker}`,
      sql`DELETE FROM connection_rate_limits WHERE key LIKE ${`%${marker}%`}`,
    ]);
    await rm(root, { recursive: true, force: true });
  });
  let output = '';
  const code = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('CLI did not produce a pairing code.')), 20_000);
    child.stdout.on('data', chunk => { output += chunk; const match = output.match(/code: ([A-F0-9-]{14})/); if (match) { clearTimeout(timer); resolve(match[1]); } });
    child.once('exit', () => { clearTimeout(timer); reject(new Error('CLI exited before pairing.')); });
  });
  await connector.approvePairing(marker, code);
  async function until(read, accept) {
    for (let i = 0; i < 25; i++) { const result = await read(); if (accept(result)) return result; await delay(1_000); }
    throw new Error('Connector did not reach the expected state.');
  }
  const connected = await until(() => snapshot(marker), state => state.devices.length === 1);
  await connector.saveMachine(marker, { name: 'CLI project', deviceId: connected.devices[0].id, kind: 'local', directory: root, host: '', isDefault: true });
  const profileId = (await snapshot(marker)).machines[0].id;
  await connector.queueCheck(marker, profileId);
  const checked = await until(() => snapshot(marker), state => state.machines[0].status === 'ready');
  assert.equal(checked.machines[0].deviceOnline, true);
  const blocked = await fetch(`${origin}/api/connectors/pair`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://other.example' }, body: '{}' });
  assert.equal(blocked.status, 403);
  const missingToken = await fetch(`${origin}/api/connectors/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(missingToken.status, 401);
});

test('GitHub OAuth states are owner-bound and single-use; selected repositories are revalidated', { skip: !enabled }, async t => {
  const sql = connectionDb(), userId = `connection-test-${randomUUID()}`;
  const settings = { GITHUB_CONNECTION_CLIENT_ID: 'test-client', GITHUB_CONNECTION_CLIENT_SECRET: 'test-client-secret',
    CONNECTIONS_APP_URL: 'https://example.com', CONNECTIONS_ENCRYPTION_KEY: randomBytes(32).toString('base64') };
  const previous = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
  Object.assign(process.env, settings);
  t.after(() => { for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  t.after(async () => {
    await sql.transaction([
      sql`DELETE FROM github_connections WHERE user_id = ${userId}`,
      sql`DELETE FROM connection_oauth_states WHERE user_id = ${userId}`,
      sql`DELETE FROM connection_rate_limits WHERE key LIKE ${`%${userId}%`}`,
    ]);
  });
  const url = new URL(await beginGitHub(userId, false));
  const state = url.searchParams.get('state');
  await assert.rejects(completeGitHub('somebody-else', null, state), /expired/);
  assert.equal(await completeGitHub(userId, null, state), 'cancelled');
  await assert.rejects(completeGitHub(userId, null, state), /expired/);
  const second = new URL(await beginGitHub(userId, false)).searchParams.get('state');
  await sql`UPDATE connection_oauth_states SET expires_at = NOW() - INTERVAL '1 second' WHERE state_hash = ${digest(second)}`;
  await assert.rejects(completeGitHub(userId, null, second), /expired/);
  const originalFetch = globalThis.fetch;
  let pauseExchange = false, exchangeStarted, releaseExchange;
  const started = new Promise(resolve => { exchangeStarted = resolve; });
  const release = new Promise(resolve => { releaseExchange = resolve; });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    // Real Neon requests still reach the fixture database. Only the external
    // provider boundary is replaced; persistence and policy remain real.
    if (String(url).startsWith('https://api.github.com/repositories/')) return Response.json({ id: 42, full_name: 'owner/project', private: false });
    if (String(url) === 'https://api.github.com/user') return Response.json({ id: 123, login: 'owner' });
    if (String(url) === 'https://github.com/login/oauth/access_token') {
      if (pauseExchange) { exchangeStarted(); await release; }
      return Response.json({ access_token: 'test-token', token_type: 'bearer', scope: 'read:user' });
    }
    return originalFetch(url, options);
  });
  const third = new URL(await beginGitHub(userId, false)).searchParams.get('state');
  assert.equal(await completeGitHub(userId, 'provider-code', third), 'connected');
  await saveRepositories(userId, [42]);
  assert.deepEqual((await snapshot(userId)).github.repositories, [{ id: 42, name: 'owner/project', private: false }]);
  assert.ok(!JSON.stringify(await snapshot(userId)).includes('test-token'));
  await checkGitHub(userId);
  await sql`UPDATE github_connections SET token_encrypted = ${seal('test-token', process.env.CONNECTIONS_ENCRYPTION_KEY, `github:${userId}`)}, expires_at = NOW() - INTERVAL '1 second' WHERE user_id = ${userId}`;
  assert.equal((await snapshot(userId)).github.status, 'reconnect');
  await assert.rejects(checkGitHub(userId), /Reconnect/);
  await disconnectGitHub(userId);
  assert.equal((await snapshot(userId)).github, null);
  const racingState = new URL(await beginGitHub(userId, false)).searchParams.get('state');
  pauseExchange = true;
  const completion = completeGitHub(userId, 'provider-code', racingState);
  await started;
  await disconnectGitHub(userId);
  releaseExchange();
  await assert.rejects(completion, /cancelled|expired|disconnected/i);
  assert.equal((await snapshot(userId)).github, null, 'An in-flight callback must not undo disconnect');
});
