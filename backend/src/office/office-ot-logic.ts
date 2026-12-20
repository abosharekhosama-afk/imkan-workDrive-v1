/**
 * Pure decision logic for Office path-OT (engine "path-ot-v1"), extracted
 * from OfficeService.applyOfficeOperation so the hardening cases are unit
 * tested without a database:
 *
 * - duplicate opId (retry/reconnect) is acknowledged, never re-applied;
 * - per-client sequence must strictly increase (out-of-order rejected);
 * - concurrent edits on disjoint paths commute (transform = keep patches);
 * - concurrent edits on overlapping paths conflict and require rebase —
 *   they are never silently merged;
 * - reconnect catch-up returns only operations after the client's revision.
 *
 * This is path-level operational transform over the native document model,
 * not character-level OT/CRDT: two edits to the same block/cell/slide
 * object conflict by design and surface in the conflict dialog.
 */

export type OfficePatch = { op: 'set' | 'delete'; path: string; value?: unknown };

export type StoredOperationLike = {
  id: string;
  revision: number;
  payload?: unknown;
};

function payloadOf(operation: StoredOperationLike): Record<string, unknown> {
  const payload = operation.payload;
  return payload && typeof payload === 'object' && !Array.isArray(payload)
    ? (payload as Record<string, unknown>)
    : {};
}

/** Two patch paths overlap when equal or one contains the other. */
export function officePatchPathsOverlap(a: string, b: string): boolean {
  return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
}

/** The already-applied operation with this opId, if any (duplicate guard). */
export function findDuplicateOperation(
  operations: StoredOperationLike[],
  opId: string,
): StoredOperationLike | undefined {
  if (!opId) return undefined;
  return operations.find((operation) => String(payloadOf(operation).opId ?? '') === opId);
}

/**
 * Latest sequence seen for a client, or null. A new operation whose
 * sequence is <= this is out of order (or a duplicate) and must be rejected
 * rather than applied after newer edits from the same client.
 */
export function latestClientSequence(
  operations: StoredOperationLike[],
  clientId: string,
): { revision: number; sequence: number } | null {
  if (!clientId) return null;
  for (const operation of operations) {
    const payload = payloadOf(operation);
    if (String(payload.clientId ?? '') !== clientId) continue;
    const sequence = Number(payload.sequence);
    if (Number.isInteger(sequence)) return { revision: operation.revision, sequence };
  }
  return null;
}

export function isOutOfOrderSequence(
  operations: StoredOperationLike[],
  clientId: string | undefined,
  sequence: number | undefined,
): { revision: number; sequence: number } | null {
  if (!clientId || typeof sequence !== 'number' || !Number.isInteger(sequence) || sequence < 0) return null;
  const latest = latestClientSequence(operations, clientId);
  return latest && sequence <= latest.sequence ? latest : null;
}

/** Patch paths touched by a stored operation. */
export function operationPatchPaths(operation: StoredOperationLike): string[] {
  const patches = payloadOf(operation).patches;
  if (!Array.isArray(patches)) return [];
  return patches.map((patch: any) => String(patch?.path || '')).filter(Boolean);
}

/**
 * Concurrent-edit check: given the operations committed after the client's
 * baseRevision and the client's patches, return the first overlapping
 * stored operation (conflict → rebase required) or null when every
 * concurrent edit is path-disjoint and the patches commute as-is.
 */
export function findConcurrentOverlap(
  concurrent: StoredOperationLike[],
  patches: OfficePatch[],
): StoredOperationLike | null {
  const touched = patches.map((patch) => patch.path);
  for (const operation of concurrent) {
    const paths = operationPatchPaths(operation);
    if (paths.some((path) => touched.some((current) => officePatchPathsOverlap(path, current)))) {
      return operation;
    }
  }
  return null;
}

/** Reconnect catch-up: operations strictly after the client's revision, in order. */
export function operationsSinceRevision<T extends StoredOperationLike>(
  operations: T[],
  sinceRevision: number,
): T[] {
  return operations
    .filter((operation) => operation.revision > sinceRevision)
    .sort((a, b) => a.revision - b.revision);
}

/** Presence rows go idle after 90s without a heartbeat. */
export const PRESENCE_STALE_MS = 90_000;
export function isPresenceStale(lastSeenAt: Date | string, now: number = Date.now()): boolean {
  const seen = lastSeenAt instanceof Date ? lastSeenAt.getTime() : Date.parse(lastSeenAt);
  return !Number.isFinite(seen) || now - seen > PRESENCE_STALE_MS;
}
