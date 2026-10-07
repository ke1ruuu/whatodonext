import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createConnectionPoller } from '../lib/connections/polling.ts';

test('slow status requests finish even when another polling interval fires', async () => {
  let finish, calls = 0;
  const poller = createConnectionPoller(async () => { calls++; await new Promise(resolve => { finish = resolve; }); });
  const first = poller.refresh();
  await Promise.resolve();
  const second = poller.refresh();
  assert.equal(calls, 1);
  finish();
  await Promise.all([first, second]);
  const third = poller.refresh();
  await Promise.resolve();
  assert.equal(calls, 2);
  finish(); await third;
});

test('cleanup cancels the old request without cancelling the next mount', async () => {
  const signals = [];
  const poller = createConnectionPoller(async signal => { signals.push(signal); await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true })); });
  const first = poller.refresh(); await Promise.resolve(); poller.cancel();
  const second = poller.refresh(); await Promise.resolve();
  assert.equal(signals[0].aborted, true);
  assert.equal(signals[1].aborted, false);
  poller.cancel(); await Promise.all([first, second]);
});
