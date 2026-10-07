import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, symlink, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { runCheck, sshArguments } from '../scripts/connector/diagnostics.mjs';
import { parseOptions, connectorRequest } from '../scripts/connector/client.mjs';

test('local checks accept approved directories and reject symlink escapes', async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'wtdn-connector-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'allowed'));
  await mkdir(join(root, 'outside'));
  await mkdir(join(root, 'allowed', 'spaces;$(echo nope)'));
  await symlink(join(root, 'outside'), join(root, 'allowed', 'escape'));
  const grants = { local: [join(root, 'allowed')], ssh: [] };
  assert.equal(await runCheck({ kind: 'local', directory: join(root, 'allowed'), host: '' }, grants), 'ok');
  assert.equal(await runCheck({ kind: 'local', directory: join(root, 'allowed', 'spaces;$(echo nope)'), host: '' }, grants), 'ok');
  assert.equal(await runCheck({ kind: 'local', directory: join(root, 'allowed', 'escape'), host: '' }, grants), 'not_allowed');
  assert.equal(await runCheck({ kind: 'local', directory: join(root, 'allowed-sibling'), host: '' }, grants), 'missing');
  assert.equal(await runCheck({ kind: 'local', directory: join(root, 'outside'), host: '' }, grants), 'not_allowed');
  assert.equal(await runCheck({ kind: 'shell', command: 'touch bad' }, grants), 'unsupported');
});

test('SSH checks do not send unapproved aliases to a process', async () => {
  const grants = { local: [], ssh: [{ host: 'dev', directory: '/srv/project' }] };
  assert.equal(await runCheck({ kind: 'ssh', host: 'other', directory: '/srv/project' }, grants), 'not_allowed');
  assert.equal(await runCheck({ kind: 'ssh', host: '-oProxyCommand=evil', directory: '/srv/project' }, grants), 'unsupported');
});

test('SSH commands use strict host verification and encode all variable paths', () => {
  const directory = "/srv/project'; touch /tmp/not-run; echo '";
  const args = sshArguments('dev', directory, ['/srv/project']);
  assert.ok(args.includes('StrictHostKeyChecking=yes'));
  assert.ok(args.includes('BatchMode=yes'));
  assert.ok(args.includes('ForwardAgent=no'));
  assert.ok(!args.at(-1).includes(directory));
  const payload = JSON.parse(Buffer.from(args.at(-1).split(' ').at(-1), 'base64').toString());
  assert.equal(payload.directory, directory);
});

test('the actual remote program checks a quoted path without executing its contents', async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'wtdn-remote-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const directory = join(root, "project'; echo INJECTED; echo '");
  await mkdir(directory);
  const command = sshArguments('dev', directory, [root]).at(-1);
  const { stdout } = await promisify(execFile)('/bin/sh', ['-c', command], { timeout: 5_000 });
  assert.equal(stdout.trim(), 'ok');
});

test('connector accepts HTTPS or loopback HTTP, never remote plaintext or URL credentials', () => {
  const options = parseOptions(['--url', 'http://localhost:3000', '--allow', '/tmp/project', '--ssh', 'dev:/srv/my project']);
  assert.equal(options.url, 'http://localhost:3000');
  assert.deepEqual(options.ssh, [{ host: 'dev', directory: '/srv/my project' }]);
  for (const url of ['http://example.com', 'https://user:pass@example.com', 'https://example.com/path', 'file:///tmp']) {
    assert.throws(() => parseOptions(['--url', url, '--allow', '/tmp']));
  }
  assert.throws(() => parseOptions(['--url', 'https://example.com']));
  assert.throws(() => parseOptions(['--url', 'https://example.com', '--ssh', '-oProxyCommand=evil:/srv']));
});

test('connector requests do not redirect device credentials', async t => {
  let seen;
  t.mock.method(globalThis, 'fetch', async (url, options) => { seen = { url, options }; return Response.json({ job: null }); });
  await connectorRequest('https://example.com', 'heartbeat', {}, 'private-token');
  assert.equal(seen.options.redirect, 'error');
  assert.equal(seen.options.headers.Authorization, 'Bearer private-token');
  assert.equal(seen.url, 'https://example.com/api/connectors/heartbeat');
});
