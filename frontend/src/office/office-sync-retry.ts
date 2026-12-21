import { isRetryableOfficeSyncError, officeSyncRetryDelayMs } from './office-sync-logic.ts';

export type OfficeSyncCallbacks = {
  onRevision?: (revision: number) => void;
  onError?: (error: unknown) => void;
  /** Queue fully drained (no non-held operations left). */
  onDrained?: () => void;
};

export type OfficeQueueRunResult = {
  /** Non-held operations still queued after this run. */
  queueCount: number;
  error?: unknown;
};

type RunOnce = (
  fileId: string,
  sessionId: string | undefined,
  onRevision: (revision: number) => void,
) => Promise<OfficeQueueRunResult>;

type FlusherState = {
  attempt: number;
  timer: ReturnType<typeof setTimeout> | null;
  inFlight: Promise<void> | null;
  rerun: boolean;
  sessionId: string | undefined;
  callbacks: Set<OfficeSyncCallbacks>;
  onlineHandler: (() => void) | null;
};

/**
 * One retrying flusher per queue kind. Guarantees:
 * - concurrent flushes for a file are de-duplicated (callbacks fan out,
 *   a rerun is queued if new work arrived mid-flight);
 * - a transient failure keeps the queue dirty and retries with backoff,
 *   and immediately on the browser `online` event;
 * - non-retryable failures (conflict/auth/validation) stop and report;
 * - callers that registered callbacks are told when the queue drains,
 *   even if the successful attempt was an automatic retry.
 */
export function createOfficeQueueFlusher(runOnce: RunOnce) {
  const states = new Map<string, FlusherState>();

  const stateFor = (fileId: string): FlusherState => {
    let state = states.get(fileId);
    if (!state) {
      state = { attempt: 0, timer: null, inFlight: null, rerun: false, sessionId: undefined, callbacks: new Set(), onlineHandler: null };
      states.set(fileId, state);
    }
    return state;
  };

  const clearTimer = (state: FlusherState) => {
    if (state.timer) { clearTimeout(state.timer); state.timer = null; }
  };

  const detachOnline = (state: FlusherState) => {
    if (state.onlineHandler && typeof window !== 'undefined') {
      window.removeEventListener('online', state.onlineHandler);
    }
    state.onlineHandler = null;
  };

  const scheduleRetry = (fileId: string, state: FlusherState) => {
    clearTimer(state);
    const delay = officeSyncRetryDelayMs(state.attempt);
    state.attempt += 1;
    state.timer = setTimeout(() => { state.timer = null; void flush(fileId, state.sessionId, undefined, true); }, delay);
    if (typeof window !== 'undefined' && !state.onlineHandler) {
      state.onlineHandler = () => {
        detachOnline(state);
        clearTimer(state);
        state.attempt = 0;
        void flush(fileId, state.sessionId, undefined, true);
      };
      window.addEventListener('online', state.onlineHandler);
    }
  };

  async function runLoop(fileId: string, state: FlusherState): Promise<void> {
    for (;;) {
      state.rerun = false;
      let result: OfficeQueueRunResult;
      try {
        result = await runOnce(fileId, state.sessionId, (revision) => {
          for (const cb of [...state.callbacks]) cb.onRevision?.(revision);
        });
      } catch (error) {
        result = { queueCount: 1, error };
      }
      if (result.error !== undefined && result.queueCount > 0) {
        for (const cb of [...state.callbacks]) cb.onError?.(result.error);
        if (isRetryableOfficeSyncError(result.error)) {
          // Keep callbacks registered so the eventual drain clears the UI.
          scheduleRetry(fileId, state);
        } else {
          state.callbacks.clear();
          state.attempt = 0;
          detachOnline(state);
        }
        return;
      }
      if (result.queueCount === 0) {
        state.attempt = 0;
        clearTimer(state);
        detachOnline(state);
        const callbacks = [...state.callbacks];
        state.callbacks.clear();
        for (const cb of callbacks) cb.onDrained?.();
        return;
      }
      // Work remains but no error (e.g. held/conflict-pending ops only):
      // do not spin; the next edit/save/online flush will try again.
      if (!state.rerun) return;
    }
  }

  function flush(
    fileId: string,
    sessionId: string | undefined,
    callbacks?: OfficeSyncCallbacks,
    force = false,
  ): Promise<void> {
    const state = stateFor(fileId);
    if (sessionId) state.sessionId = sessionId;
    if (callbacks) {
      state.callbacks.add(callbacks);
      // Long offline sessions register a closure per edit; keep the
      // most recent ones so status callbacks stay bounded.
      while (state.callbacks.size > 20) {
        const oldest = state.callbacks.values().next().value;
        if (!oldest) break;
        state.callbacks.delete(oldest);
      }
    }
    if (state.inFlight) {
      state.rerun = true;
      return state.inFlight;
    }
    if (state.timer && !force) {
      // A backoff retry is already scheduled; new edits just register
      // their callbacks instead of hammering a failing server.
      return Promise.resolve();
    }
    clearTimer(state);
    if (force) state.attempt = 0;
    const promise = runLoop(fileId, state).finally(() => {
      if (state.inFlight === promise) state.inFlight = null;
    });
    state.inFlight = promise;
    return promise;
  }

  return { flush };
}
