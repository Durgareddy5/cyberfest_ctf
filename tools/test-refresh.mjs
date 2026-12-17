import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRefreshLoop } from '../js/refresh-loop.js';
import { requestJSON, readWithRetry } from '../js/request.js';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

test('an initial failure recovers automatically and polling never overlaps', async () => {
  let calls = 0, active = 0, maxActive = 0, recovered = false;
  const loop = createRefreshLoop(async () => {
    calls++; active++; maxActive = Math.max(maxActive, active);
    await delay(4); active--;
    if (calls === 1) throw new Error('temporary outage');
    return 'recovered';
  }, { intervalMs: 8, maxDelayMs: 16, onSuccess: value => { recovered = value === 'recovered'; } });
  try {
    await loop.start();
    await delay(40);
    await Promise.all([loop.refresh(), loop.refresh(), loop.refresh()]);
    assert.ok(recovered);
    assert.equal(maxActive, 1);
  } finally { loop.stop(); }
});

test('hidden pages pause requests and resume on visibility change', async () => {
  const page = new EventTarget(); page.visibilityState = 'hidden';
  let calls = 0;
  const loop = createRefreshLoop(async () => { calls++; }, { intervalMs: 5, page });
  try {
    await loop.start(); await delay(15); assert.equal(calls, 0);
    page.visibilityState = 'visible'; page.dispatchEvent(new Event('visibilitychange'));
    await delay(15); assert.ok(calls >= 1);
    page.visibilityState = 'hidden'; page.dispatchEvent(new Event('visibilitychange'));
    const before = calls; await delay(15); assert.equal(calls, before);
  } finally { loop.stop(); }
});

test('a hanging request times out without replaying a mutation', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (_, options) => new Promise((resolve, reject) => {
    calls++; options.signal.addEventListener('abort', () => reject(options.signal.reason));
  });
  try {
    await assert.rejects(requestJSON('/local-test', { method: 'POST', timeoutMs: 10 }), { code: 'REQUEST_TIMEOUT' });
    assert.equal(calls, 1);
  } finally { globalThis.fetch = original; }
});

test('initial reads recover from a transient error but do not retry denied access', async () => {
  let calls = 0;
  const value = await readWithRetry(async () => {
    if (++calls === 1) throw Object.assign(new Error('unavailable'), { status: 503 });
    return 'mission loaded';
  });
  assert.equal(value, 'mission loaded');
  assert.equal(calls, 2);
  calls = 0;
  await assert.rejects(readWithRetry(async () => {
    calls++; throw Object.assign(new Error('denied'), { status: 403 });
  }));
  assert.equal(calls, 1);
});
