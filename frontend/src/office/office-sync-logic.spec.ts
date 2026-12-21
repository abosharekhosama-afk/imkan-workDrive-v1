import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OFFICE_AUTOMATION_TICK_MS,
  OFFICE_PRESENCE_HEARTBEAT_MS,
  OFFICE_PRESENCE_POLL_MS,
  isOfficeSyncErrorText,
  isRetryableOfficeSyncError,
  officeSyncRetryDelayMs,
  officeSyncStatusText,
  shouldRunThrottled,
} from './office-sync-logic.ts';
import { createOfficeQueueFlusher } from './office-sync-retry.ts';

test('presence/automation cadence is the slowed-down schedule', () => {
  assert.equal(OFFICE_PRESENCE_HEARTBEAT_MS, 10_000);
  assert.equal(OFFICE_PRESENCE_POLL_MS, 15_000);
  assert.equal(OFFICE_AUTOMATION_TICK_MS, 60_000);
});

test('retry backoff grows and caps', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 9].map(officeSyncRetryDelayMs), [2_000, 5_000, 10_000, 20_000, 30_000, 30_000]);
});

test('only transient sync errors retry automatically', () => {
  assert.equal(isRetryableOfficeSyncError(new TypeError('Failed to fetch')), true);
  assert.equal(isRetryableOfficeSyncError({ status: 503 }), true);
  assert.equal(isRetryableOfficeSyncError({ status: 429 }), true);
  assert.equal(isRetryableOfficeSyncError({ status: 409, code: 'OFFICE_OPERATION_CONFLICT' }), false);
  assert.equal(isRetryableOfficeSyncError({ status: 403 }), false);
  assert.equal(isRetryableOfficeSyncError({ status: 400 }), false);
});

test('status text never claims saved while queued (ar/en)', () => {
  assert.match(officeSyncStatusText(false, { online: false, queueCount: 2 }), /Offline · 2 changes stored locally/);
  assert.match(officeSyncStatusText(true, { online: true, queueCount: 1, failed: true }), /تعذرت المزامنة/);
  assert.equal(officeSyncStatusText(false, { online: true, queueCount: 0 }), 'Saved');
  assert.equal(isOfficeSyncErrorText('Failed to fetch'), true);
  assert.equal(isOfficeSyncErrorText('Word count: 12'), false);
});

test('selection heartbeat throttle gate', () => {
  assert.equal(shouldRunThrottled(1_000, 2_000, 1_500), false);
  assert.equal(shouldRunThrottled(1_000, 2_500, 1_500), true);
});

test('flusher retries transient failure, then drains and notifies', async () => {
  let runs = 0;
  const flusher = createOfficeQueueFlusher(async (_fileId, _sessionId, onRevision) => {
    runs += 1;
    if (runs === 1) return { queueCount: 1, error: new TypeError('Failed to fetch') };
    onRevision(7);
    return { queueCount: 0 };
  });
  const events: string[] = [];
  await flusher.flush('f1', 's1', {
    onRevision: (r) => events.push(`rev:${r}`),
    onError: () => events.push('error'),
    onDrained: () => events.push('drained'),
  });
  assert.deepEqual(events, ['error']);
  // Forced flush (Save button / online) succeeds and clears via onDrained.
  await flusher.flush('f1', 's1', undefined, true);
  assert.deepEqual(events, ['error', 'rev:7', 'drained']);
});

test('flusher does not retry conflicts and de-duplicates concurrent flushes', async () => {
  let runs = 0;
  const flusher = createOfficeQueueFlusher(async () => {
    runs += 1;
    await new Promise((resolve) => setTimeout(resolve, 5));
    return { queueCount: 1, error: { status: 409, code: 'OFFICE_OPERATION_CONFLICT' } };
  });
  const errors: unknown[] = [];
  await Promise.all([
    flusher.flush('f2', undefined, { onError: (e) => errors.push(e) }),
    flusher.flush('f2', undefined, { onError: (e) => errors.push(e) }),
  ]);
  assert.equal(runs, 1);
  assert.equal(errors.length, 2);
});
