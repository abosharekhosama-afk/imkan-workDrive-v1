'use client';
import { useEffect, useState } from 'react';
import { getOfficePresence, type OfficePresence } from '@/lib/api/office';
import { OFFICE_PRESENCE_POLL_MS } from './office-sync-logic';

/**
 * Presence polling only. The Writer page owns the cursor heartbeat
 * (10s, throttled selectionchange, paused while hidden) — this hook used
 * to heartbeat too, doubling presence traffic.
 */
export function useOfficePresence(fileId: string, sessionId: string) {
  const [presence, setPresence] = useState<OfficePresence[]>([]);
  useEffect(() => {
    if (!fileId || !sessionId) return;
    let cancelled = false;
    let idlePollSent = false;
    const refresh = async () => {
      if (document.hidden) {
        // One last poll when the tab hides, then pause until visible.
        if (idlePollSent) return;
        idlePollSent = true;
      } else {
        idlePollSent = false;
      }
      try { const next = await getOfficePresence(fileId); if (!cancelled) setPresence(next); } catch {}
    };
    void refresh();
    const refreshTimer = setInterval(() => void refresh(), OFFICE_PRESENCE_POLL_MS);
    const onVisibility = () => { if (!document.hidden) void refresh(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => { cancelled = true; clearInterval(refreshTimer); document.removeEventListener('visibilitychange', onVisibility); };
  }, [fileId, sessionId]);
  return presence;
}

import { streamOfficeEvents, type OfficeRealtimeEvent } from '@/lib/api/office';

export function useOfficeRealtime(fileId: string, sessionId: string, userId: string | undefined, onRemoteSave: (event: OfficeRealtimeEvent) => void) {
  useEffect(() => {
    if (!fileId || !sessionId) return;
    const controller = new AbortController();
    let stopped = false;
    const connect = async () => {
      try {
        await streamOfficeEvents(fileId, (event) => {
          if (event.type === 'document-saved' && event.sessionId !== sessionId && event.userId !== userId) onRemoteSave(event);
        }, controller.signal);
      } catch {}
      if (!stopped && !controller.signal.aborted) {
        window.setTimeout(() => { if (!stopped) void connect(); }, 1000);
      }
    };
    void connect();
    return () => { stopped = true; controller.abort(); };
  }, [fileId, sessionId, userId, onRemoteSave]);
}

import { submitWriterOperation } from '@/lib/api/office';
import { createWriterOperation, diffWriterDocuments, queueWriterOperation, readWriterQueue, removeWriterOperation, type WriterOperation } from './writer/collaboration';
import type { WriterDocument } from './writer/model';
import { createOfficeQueueFlusher, type OfficeSyncCallbacks } from './office-sync-retry';

export function enqueueWriterChange(fileId: string, baseRevision: number, previous: WriterDocument, next: WriterDocument, _sessionId?: string) {
  const patches = diffWriterDocuments(previous, next);
  if (!patches.length) return null;
  const operation = createWriterOperation(fileId, baseRevision, patches);
  queueWriterOperation(operation);
  // Callers flush explicitly (with status callbacks); flushing here too
  // raced a second, callback-less attempt against the same queue.
  return operation;
}

async function runWriterQueueOnce(fileId: string, sessionId: string | undefined, onRevision: (revision: number) => void) {
  const pendingCount = () => readWriterQueue(fileId).filter(item => !item.held).length;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { queueCount: pendingCount(), error: pendingCount() ? new TypeError('Failed to fetch (offline)') : undefined };
  }
  for (const operation of [...readWriterQueue(fileId)]) {
    if (operation.held) continue;
    try {
      const result = await submitWriterOperation(fileId, { opId: operation.opId, baseRevision: operation.baseRevision, patches: operation.patches, sessionId });
      removeWriterOperation(fileId, operation.opId);
      const remaining = readWriterQueue(fileId).map(item => ({ ...item, baseRevision: result.revision }));
      if (remaining.length) localStorage.setItem(`imkan:writer:offline:${fileId}`, JSON.stringify(remaining));
      onRevision(result.revision);
    } catch (error) {
      // Keep the queue dirty; the flusher retries transient failures
      // with backoff / on reconnect instead of dropping to a stuck error.
      return { queueCount: pendingCount(), error };
    }
  }
  return { queueCount: pendingCount() };
}

const writerQueueFlusher = createOfficeQueueFlusher(runWriterQueueOnce);

/**
 * Flush queued Writer operations. `onDrained` fires when the queue
 * empties (including via an automatic retry) so the save status and
 * any "Failed to fetch" banner can clear. `{force:true}` (explicit
 * Save) skips the backoff wait.
 */
export function flushWriterQueue(fileId: string, sessionId?: string, onRevision?: (revision: number) => void, onConflict?: (error: any) => void, onDrained?: () => void, options?: { force?: boolean }) {
  const callbacks: OfficeSyncCallbacks = { onRevision, onError: onConflict, onDrained };
  return writerQueueFlusher.flush(fileId, sessionId, callbacks, options?.force);
}

export function writerOfflineQueueCount(fileId: string) { return readWriterQueue(fileId).length; }
