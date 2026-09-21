import assert from 'node:assert/strict';
import { test } from 'node:test';

const KEY = 'whatodonext_focus_session_v1';
const task = { id: 'task-1', goalId: 'goal-1', title: 'Focus task', estimatedMinutes: 1 };
let version = 0;

async function setup(t, saved) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1_000_000 });
  const storage = new Map(saved ? [[KEY, JSON.stringify(saved)]] : []);
  globalThis.window = {
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
  };
  t.after(() => { delete globalThis.window; });
  const focus = await import(`../lib/focusSession.ts?test=${++version}`);
  return { focus, storage };
}

test('countdown stops at zero even when no focus UI is mounted', async t => {
  const { focus, storage } = await setup(t);
  focus.startFocus(task);
  t.mock.timers.tick(26 * 60 * 60 * 1000);
  const session = focus.getFocusSnapshot();
  assert.equal(focus.elapsedMs(session), 60_000);
  assert.equal(session.running, false);
  assert.equal(session.startedAt, null);
  assert.equal(JSON.parse(storage.get(KEY)).running, false);
  assert.equal(focus.endFocus(), 1, 'Overnight inactivity must not earn focus minutes');
});

test('restoring an overdue saved session settles it at zero', async t => {
  const { focus, storage } = await setup(t, {
    taskId: task.id, goalId: task.goalId, title: task.title, totalSeconds: 60,
    bankedMs: 0, focusedMs: 0, startedAt: 1_000, running: true,
  });
  const session = focus.getFocusSnapshot();
  assert.equal(session.running, false);
  assert.equal(focus.elapsedMs(session), 60_000);
  assert.equal(focus.focusedMs(session), 60_000);
  assert.equal(JSON.parse(storage.get(KEY)).bankedMs, 60_000);
});

test('pause excludes idle time and resume uses only the remaining duration', async t => {
  const { focus } = await setup(t);
  focus.startFocus(task);
  t.mock.timers.tick(20_000);
  focus.pauseFocus();
  t.mock.timers.tick(300_000);
  assert.equal(focus.elapsedMs(focus.getFocusSnapshot()), 20_000);
  focus.resumeFocus();
  t.mock.timers.tick(40_000);
  assert.equal(focus.getFocusSnapshot().running, false);
  assert.equal(focus.endFocus(), 1);
});

test('reset preserves earned time without crediting time past the deadline', async t => {
  const { focus } = await setup(t);
  focus.startFocus(task);
  t.mock.timers.tick(30_000);
  focus.resetFocus();
  t.mock.timers.tick(3_600_000);
  assert.equal(focus.focusedMs(focus.getFocusSnapshot()), 90_000);
  assert.equal(focus.elapsedMs(focus.getFocusSnapshot()), 60_000);
});

test('an expired countdown requires reset before it can resume', async t => {
  const { focus } = await setup(t);
  focus.startFocus(task);
  t.mock.timers.tick(60_000);
  focus.resumeFocus();
  assert.equal(focus.getFocusSnapshot().running, false);
  focus.resetFocus();
  focus.resumeFocus();
  assert.equal(focus.getFocusSnapshot().running, true);
  assert.equal(focus.elapsedMs(focus.getFocusSnapshot()), 0);
});

test('deleting its roadmap clears the persisted session but other roadmaps do not', async t => {
  const { focus, storage } = await setup(t);
  focus.startFocus(task);
  focus.discardFocusForGoal('other-goal');
  assert.equal(focus.getFocusSnapshot().taskId, task.id);
  focus.discardFocusForGoal(task.goalId);
  assert.equal(focus.getFocusSnapshot(), null);
  assert.equal(storage.has(KEY), false);
  t.mock.timers.tick(60_000);
  assert.equal(focus.getFocusSnapshot(), null);
});

test('workspace reconciliation removes sessions for previously deleted roadmaps', async t => {
  const { focus, storage } = await setup(t);
  focus.startFocus(task);
  focus.reconcileFocusGoals(['goal-1', 'goal-2']);
  assert.equal(focus.getFocusSnapshot().goalId, 'goal-1');
  focus.reconcileFocusGoals(['goal-2']);
  assert.equal(focus.getFocusSnapshot(), null);
  assert.equal(storage.has(KEY), false);
});
