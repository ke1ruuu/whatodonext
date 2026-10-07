import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { seal, unseal, digest, normalizeCode } from '../lib/connections/security.ts';
import { machineInput } from '../lib/connections/types.ts';

test('provider secrets are authenticated and bound to their owner', () => {
  const key = randomBytes(32).toString('base64');
  const encrypted = seal('secret-token', key, 'user-a');
  assert.equal(unseal(encrypted, key, 'user-a'), 'secret-token');
  assert.ok(!encrypted.includes('secret-token'));
  assert.notEqual(encrypted, seal('secret-token', key, 'user-a'));
  assert.throws(() => unseal(encrypted, key, 'user-b'));
  assert.throws(() => unseal(encrypted, randomBytes(32).toString('base64'), 'user-a'));
  assert.throws(() => unseal(encrypted.slice(0, -4), key, 'user-a'));
});

test('missing encryption keys fail closed', () => {
  for (const key of ['', 'not-a-key', randomBytes(16).toString('base64')]) {
    assert.throws(() => seal('token', key, 'user-a'));
  }
});

test('pairing codes normalize presentation only; secrets are hashed', () => {
  assert.equal(normalizeCode(' abcd-1234-ef56 '), 'ABCD1234EF56');
  assert.throws(() => normalizeCode('abc'));
  assert.equal(digest('device-secret').length, 64);
  assert.notEqual(digest('device-secret'), digest('other-device'));
});

test('machine profiles require absolute directories and inert SSH aliases', () => {
  const base = { name: 'Project', deviceId: '11111111-1111-4111-8111-111111111111', kind: 'local', directory: '/work/project', host: '', isDefault: false };
  assert.equal(machineInput.parse(base).directory, '/work/project');
  assert.equal(machineInput.parse({ ...base, directory: '/work/project with spaces' }).directory, '/work/project with spaces');
  for (const directory of ['../project', '~/project', '/a\ncommand', '/a\0b']) {
    assert.equal(machineInput.safeParse({ ...base, directory }).success, false);
  }
  for (const host of ['-oProxyCommand=evil', 'user@host', 'host;ls', 'host\nls', '']) {
    assert.equal(machineInput.safeParse({ ...base, kind: 'ssh', host }).success, false);
  }
  assert.equal(machineInput.parse({ ...base, kind: 'ssh', host: 'dev-server' }).host, 'dev-server');
});
