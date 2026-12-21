/**
 * Shared Office frontend sync/presence timing + honest status text.
 * Pure logic (no DOM) so it can be unit-tested with node --test.
 */

export const OFFICE_PRESENCE_HEARTBEAT_MS = 10_000;
export const OFFICE_PRESENCE_POLL_MS = 15_000;
export const OFFICE_AUTOMATION_TICK_MS = 60_000;
export const OFFICE_SELECTION_HEARTBEAT_THROTTLE_MS = 1_500;

/** Backoff between automatic sync retries: 2s, 5s, 10s, 20s, then 30s cap. */
export function officeSyncRetryDelayMs(attempt: number): number {
  const steps = [2_000, 5_000, 10_000, 20_000, 30_000];
  const index = Math.min(Math.max(Math.trunc(attempt) || 0, 0), steps.length - 1);
  return steps[index];
}

type SyncErrorLike = { status?: unknown; code?: unknown; name?: unknown; message?: unknown } | null | undefined;

/**
 * Transient failures worth an automatic retry: network drops ("Failed to
 * fetch"), timeouts, rate limiting and server errors. Conflicts (409),
 * auth/permission and validation errors are NOT retried automatically —
 * they need reconciliation or a user decision, and looping would lie
 * about progress.
 */
export function isRetryableOfficeSyncError(error: unknown): boolean {
  const e = error as SyncErrorLike;
  const code = typeof e?.code === 'string' ? e.code : '';
  if (code.includes('CONFLICT')) return false;
  const status = typeof e?.status === 'number' ? e.status : undefined;
  if (status !== undefined) {
    return status === 408 || status === 425 || status === 429 || status >= 500;
  }
  const message = error instanceof Error ? error.message : typeof e?.message === 'string' ? e.message : '';
  if (/failed to fetch|network|load failed|timed? ?out|aborted|offline|econn|fetch failed/i.test(message)) return true;
  // Unknown errors with no HTTP status are treated as transient transport
  // failures; the queue stays local either way, so retrying is safe.
  return true;
}

export function isOfficeConflictError(error: unknown): boolean {
  const e = error as SyncErrorLike;
  const code = typeof e?.code === 'string' ? e.code : '';
  return e?.status === 409 || code.includes('CONFLICT');
}

/** Honest sync status: never claims "saved" while work is still queued. */
export function officeSyncStatusText(
  ar: boolean,
  input: { online: boolean; queueCount: number; retrying?: boolean; failed?: boolean },
): string {
  const queued = Math.max(0, Math.trunc(input.queueCount) || 0);
  if (!input.online) {
    return ar
      ? `غير متصل · ${queued} تغيير محفوظ محليًا وسيُزامَن عند عودة الاتصال`
      : `Offline · ${queued} change${queued === 1 ? '' : 's'} stored locally, will sync when you reconnect`;
  }
  if (input.failed && queued > 0) {
    return ar
      ? `تعذرت المزامنة · ${queued} تغيير محفوظ محليًا، ستتم إعادة المحاولة تلقائيًا`
      : `Sync failed · ${queued} change${queued === 1 ? '' : 's'} kept locally, retrying automatically`;
  }
  if (queued > 0) {
    return ar ? `جارٍ المزامنة · ${queued} في الانتظار` : `Syncing · ${queued} queued`;
  }
  return ar ? 'تم الحفظ' : 'Saved';
}

/** True for banner texts that describe sync state (safe to clear on drain). */
export function isOfficeSyncErrorText(text: string | null | undefined): boolean {
  if (!text) return false;
  return /failed to fetch|sync failed|sync is waiting|offline|unsaved|not saved|تعذرت المزامنة|فشلت المزامنة|المزامنة تنتظر|غير متصل|وضع عدم الاتصال|محفوظ محليًا|محفوظة محليًا|ستتم إعادة المحاولة|retrying/i.test(text);
}

/** Throttle gate for selectionchange-driven heartbeats. */
export function shouldRunThrottled(lastRunAt: number, now: number, throttleMs: number): boolean {
  return now - lastRunAt >= throttleMs;
}
